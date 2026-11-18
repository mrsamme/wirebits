import secrets

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from lib.auth import session_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import local_day_bounds
from models.schemas import EodClosing, InviteCode, KioskSummary, LinkIn, Profile, SignupIn, now_utc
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
