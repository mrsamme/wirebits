import secrets
from datetime import datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from lib.auth import session_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import _tz, local_day_bounds
from typing import Optional

from fastapi import Query

from lib.auth import hash_password, verify_password
from models.schemas import (
    Attendant, AttendantIn, EodClosing, InviteCode, KioskComparison, KioskRank, KioskSummary, LinkIn, Profile, SignupIn,
    StaffList, StaffPerf, StaffPerformance, new_id, now_utc,
)
from routers.reports import MONTH_RX, compute_month
from routers.auth import create_account
from routers.floats import get_floats

router = APIRouter(tags=["owner"])


class _Ok(BaseModel):
    ok: bool = Field(default=True)


@router.post("/owner/invite-code", response_model=InviteCode)
async def new_invite_code(profile: Profile = Depends(session_profile)):
    code = f"WB-{secrets.token_hex(3).upper()}"
    await db.profiles.update_one({"id": profile.id}, {"$set": {"invite_code": code}})
    return InviteCode(code=code)


@router.post("/owner/link", response_model=_Ok)
async def link_kiosk(body: LinkIn, profile: Profile = Depends(session_profile)):
    kiosk = await db.profiles.find_one({"invite_code": body.code.strip().upper()}, {"_id": 0, "id": 1})
    if not kiosk:
        raise HTTPException(status_code=404, detail="Invite code not found")
    if kiosk["id"] == profile.id:
        raise HTTPException(status_code=400, detail="This is your own kiosk code")
    await db.owner_links.update_one(
        {"owner_id": profile.id, "kiosk_id": kiosk["id"]},
        {"$setOnInsert": {"owner_id": profile.id, "kiosk_id": kiosk["id"], "created_at": now_utc()}}, upsert=True,
    )
    return _Ok()


@router.post("/owner/kiosks", response_model=_Ok)
async def create_kiosk(body: SignupIn, profile: Profile = Depends(session_profile)):
    kiosk = await create_account(body)
    await db.owner_links.insert_one({"owner_id": profile.id, "kiosk_id": kiosk.id, "created_at": now_utc()})
    return _Ok()


@router.delete("/owner/kiosks/{kiosk_id}", response_model=_Ok)
async def unlink(kiosk_id: str, profile: Profile = Depends(session_profile)):
    res = await db.owner_links.delete_one({"owner_id": profile.id, "kiosk_id": kiosk_id})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Kiosk not linked")
    return _Ok()


@router.get("/owner/kiosks", response_model=list[KioskSummary])
async def list_kiosks(profile: Profile = Depends(session_profile)):
    links = await db.owner_links.find({"owner_id": profile.id}, {"_id": 0}).sort("created_at", 1).to_list(100)
    start, end = local_day_bounds(today_iso())
    out: list[KioskSummary] = []
    for link in links:
        k = await db.profiles.find_one({"id": link["kiosk_id"]}, {"_id": 0})
        if not k:
            continue
        floats = await get_floats(k["id"])
        alerts = {a: v for a, v in (k.get("float_alerts") or {}).items() if v > 0}
        agg = await db.transactions.aggregate([
            {"$match": {"profile_id": k["id"], "created_at": {"$gte": start, "$lt": end}}},
            {"$group": {"_id": None, "c": {"$sum": 1}, "com": {"$sum": "$commission_earned"}}},
        ]).to_list(1)
        t = agg[0] if agg else {"c": 0, "com": 0}
        last = await db.eod_closings.find_one({"profile_id": k["id"]}, {"_id": 0}, sort=[("closing_date", -1)])
        out.append(KioskSummary(
            kiosk_id=k["id"], business_name=k["business_name"], operator_name=k["operator_name"],
            city_region=k["city_region"], phone_number=k["phone_number"], email=k["email"],
            subscription_status=k.get("subscription_status", "free"), floats=floats,
            total_working_capital=sum(f.current_balance for f in floats),
            today_commission=t["com"], today_tx_count=t["c"],
            low_floats=[f.float_type for f in floats if f.float_type in alerts and f.current_balance < alerts[f.float_type]],
            last_closing=EodClosing(**last) if last else None, closed_today=bool(last and last["closing_date"] == today_iso()),
        ))
    return out


async def _linked_kiosk(owner: Profile, kiosk_id: str) -> dict:
    if not await db.owner_links.find_one({"owner_id": owner.id, "kiosk_id": kiosk_id}):
        raise HTTPException(status_code=404, detail="Kiosk not linked")
    k = await db.profiles.find_one({"id": kiosk_id}, {"_id": 0})
    if not k:
        raise HTTPException(status_code=404, detail="Kiosk not found")
    if not k.get("staff_code"):
        k["staff_code"] = f"K-{secrets.token_hex(3).upper()}"
        await db.profiles.update_one({"id": kiosk_id}, {"$set": {"staff_code": k["staff_code"]}})
    return k


async def _staff_list(k: dict) -> StaffList:
    docs = await db.attendants.find({"kiosk_id": k["id"], "active": True}, {"_id": 0, "pin_hash": 0}).sort("created_at", 1).to_list(50)
    return StaffList(staff_code=k["staff_code"], staff=[Attendant(**d) for d in docs])


@router.get("/owner/kiosks/{kiosk_id}/staff", response_model=StaffList)
async def list_staff(kiosk_id: str, profile: Profile = Depends(session_profile)):
    return await _staff_list(await _linked_kiosk(profile, kiosk_id))


@router.post("/owner/kiosks/{kiosk_id}/staff", response_model=StaffList)
async def add_staff(kiosk_id: str, body: AttendantIn, profile: Profile = Depends(session_profile)):
    k = await _linked_kiosk(profile, kiosk_id)
    async for a in db.attendants.find({"kiosk_id": kiosk_id, "active": True}):
        if verify_password(body.pin, a["pin_hash"]):
            raise HTTPException(status_code=409, detail="Another attendant already uses this PIN")
    await db.attendants.insert_one({"id": new_id(), "kiosk_id": kiosk_id, "name": body.name.strip(),
                                    "pin_hash": hash_password(body.pin), "active": True, "created_at": now_utc()})
    return await _staff_list(k)


@router.delete("/owner/kiosks/{kiosk_id}/staff/{staff_id}", response_model=StaffList)
async def remove_staff(kiosk_id: str, staff_id: str, profile: Profile = Depends(session_profile)):
    k = await _linked_kiosk(profile, kiosk_id)
    res = await db.attendants.update_one({"id": staff_id, "kiosk_id": kiosk_id, "active": True}, {"$set": {"active": False}})
    if not res.modified_count:
        raise HTTPException(status_code=404, detail="Attendant not found")
    return await _staff_list(k)


@router.get("/owner/comparison", response_model=KioskComparison)
async def comparison(month: Optional[str] = Query(default=None, pattern=MONTH_RX), profile: Profile = Depends(session_profile)):
    links = await db.owner_links.find({"owner_id": profile.id}, {"_id": 0}).to_list(100)
    rows: list[KioskRank] = []
    m = month
    for link in links:
        k = await db.profiles.find_one({"id": link["kiosk_id"]}, {"_id": 0, "id": 1, "business_name": 1, "city_region": 1})
        if not k:
            continue
        r = await compute_month(k["id"], month)
        m = r.month
        rows.append(KioskRank(kiosk_id=k["id"], business_name=k["business_name"], city_region=k["city_region"],
                              commission=r.commission, bill_fees=r.bill_fees, shortage_total=r.shortage_total,
                              surplus_total=r.surplus_total, net_profit=r.net_profit, tx_count=r.tx_count,
                              shortage_days=r.shortage_days, closings=r.closings))
    rows.sort(key=lambda x: x.net_profit, reverse=True)
    if m is None:
        m = (await compute_month(profile.id, None)).month
    return KioskComparison(month=m, kiosks=rows)


def _range(first, nxt):
    tz = _tz()
    return datetime.combine(first, time.min, tzinfo=tz), datetime.combine(nxt, time.min, tzinfo=tz)


async def _linked_names(owner_id: str) -> dict[str, str]:
    links = await db.owner_links.find({"owner_id": owner_id}, {"_id": 0}).to_list(100)
    return {k["id"]: k["business_name"] for k in await db.profiles.find(
        {"id": {"$in": [lk["kiosk_id"] for lk in links]}}, {"_id": 0, "id": 1, "business_name": 1}).to_list(100)}


async def staff_stats(owner_id: str, first, nxt) -> list[StaffPerf]:
    """Per-attendant operations, commissions and closing shortages for local dates [first, nxt)."""
    start, end = _range(first, nxt)
    names = await _linked_names(owner_id)
    staff = await db.attendants.find({"kiosk_id": {"$in": list(names)}}, {"_id": 0, "pin_hash": 0}).to_list(500)
    ids = [a["id"] for a in staff]
    tx = {r["_id"]: r for r in await db.transactions.aggregate([
        {"$match": {"recorded_by_staff_id": {"$in": ids}, "created_at": {"$gte": start, "$lt": end}}},
        {"$group": {"_id": "$recorded_by_staff_id", "c": {"$sum": 1}, "v": {"$sum": "$amount"}, "com": {"$sum": "$commission_earned"}}},
    ]).to_list(500)}
    cl = {r["_id"]: r for r in await db.eod_closings.aggregate([
        {"$match": {"closed_by_staff_id": {"$in": ids}, "closing_date": {"$gte": first.isoformat(), "$lt": nxt.isoformat()}}},
        {"$group": {"_id": "$closed_by_staff_id", "n": {"$sum": 1},
                    "short": {"$sum": {"$cond": [{"$lt": ["$discrepancy_shortage", 0]}, {"$multiply": ["$discrepancy_shortage", -1]}, 0]}},
                    "sd": {"$sum": {"$cond": [{"$lt": ["$discrepancy_shortage", 0]}, 1, 0]}}}},
    ]).to_list(500)}
    rows = []
    for a in staff:
        t, c = tx.get(a["id"], {}), cl.get(a["id"], {})
        if not a.get("active") and not t and not c:
            continue
        rows.append(StaffPerf(staff_id=a["id"], name=a["name"], kiosk_id=a["kiosk_id"], business_name=names[a["kiosk_id"]],
                              active=bool(a.get("active")), tx_count=t.get("c", 0), volume=t.get("v", 0),
                              commission=t.get("com", 0), closings=c.get("n", 0), shortage_total=c.get("short", 0),
                              shortage_days=c.get("sd", 0)))
    rows.sort(key=lambda r: (r.commission, r.tx_count), reverse=True)
    return rows


async def kiosk_stats(owner_id: str, first, nxt) -> list[dict]:
    """Per linked kiosk: commission, bill fees, shortages and net profit for local dates [first, nxt), best first."""
    start, end = _range(first, nxt)
    out = []
    for kid, name in (await _linked_names(owner_id)).items():
        t = await db.transactions.aggregate([
            {"$match": {"profile_id": kid, "created_at": {"$gte": start, "$lt": end}}},
            {"$group": {"_id": None, "c": {"$sum": 1}, "com": {"$sum": "$commission_earned"},
                        "fees": {"$sum": {"$cond": [{"$eq": ["$transaction_type", "Bill_Pay"]}, "$fee_charged", 0]}}}},
        ]).to_list(1)
        t = t[0] if t else {}
        diffs = [c["discrepancy_shortage"] for c in await db.eod_closings.find(
            {"profile_id": kid, "closing_date": {"$gte": first.isoformat(), "$lt": nxt.isoformat()}},
            {"_id": 0, "discrepancy_shortage": 1}).to_list(40)]
        short = sum(-d for d in diffs if d < 0)
        com, fees = t.get("com", 0), t.get("fees", 0)
        out.append({"name": name, "tx_count": t.get("c", 0), "commission": com, "shortage": short,
                    "net": com + fees - short + sum(d for d in diffs if d > 0)})
    out.sort(key=lambda r: r["net"], reverse=True)
    return out


@router.get("/owner/staff-performance", response_model=StaffPerformance)
async def staff_performance(month: Optional[str] = Query(default=None, pattern=MONTH_RX), profile: Profile = Depends(session_profile)):
    m = month or today_iso()[:7]
    first = datetime.strptime(m + "-01", "%Y-%m-%d").date()
    nxt = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    return StaffPerformance(month=m, staff=await staff_stats(profile.id, first, nxt))
