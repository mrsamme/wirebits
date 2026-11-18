import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends

from lib.auth import current_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import _tz, local_day_bounds
from models.schemas import (
    FREE_MONTHLY_LIMIT, CheckoutIn, CheckoutOut, Dashboard, Payment, Profile, Transaction, WeeklyEarnings,
    WeeklyPoint, now_utc,
)
from routers.floats import get_floats
from routers.transactions import month_count

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard", response_model=Dashboard)
async def dashboard(profile: Profile = Depends(current_profile)):
    floats = await get_floats(profile.id)
    alerts = {k: v for k, v in profile.float_alerts.items() if v > 0}
    low = [f.float_type for f in floats if f.float_type in alerts and f.current_balance < alerts[f.float_type]]
    start, end = local_day_bounds(today_iso())
    agg = await db.transactions.aggregate([
        {"$match": {"profile_id": profile.id, "created_at": {"$gte": start, "$lt": end}}},
        {"$group": {"_id": None, "c": {"$sum": 1}, "v": {"$sum": "$amount"}, "com": {"$sum": "$commission_earned"}}},
    ]).to_list(1)
    t = agg[0] if agg else {"c": 0, "v": 0, "com": 0}
    recent = await db.transactions.find({"profile_id": profile.id}, {"_id": 0}).sort("created_at", -1).to_list(8)
    return Dashboard(
        total_working_capital=sum(f.current_balance for f in floats),
        today_commission=t["com"], today_tx_count=t["c"], today_volume=t["v"],
        recent=[Transaction(**d) for d in recent],
        month_tx_count=await month_count(profile.id),
        month_limit=FREE_MONTHLY_LIMIT if profile.subscription_status == "free" else None,
        subscription_status=profile.subscription_status,
        float_alerts=alerts,
        low_floats=low,
        floats=floats,
    )


@router.get("/dashboard/weekly", response_model=WeeklyEarnings)
async def weekly(profile: Profile = Depends(current_profile)):
    """Commission per network for the last 7 local days (oldest first)."""
    today = datetime.strptime(today_iso(), "%Y-%m-%d").date()
    days = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    start, _ = local_day_bounds(days[0])
    _, end = local_day_bounds(days[-1])
    tz = _tz()
    txs = await db.transactions.find(
        {"profile_id": profile.id, "created_at": {"$gte": start, "$lt": end}},
        {"_id": 0, "network": 1, "commission_earned": 1, "created_at": 1},
    ).to_list(20000)
    buckets = {d: {"MTN": 0, "Orange": 0, "Other": 0} for d in days}
    for t in txs:
        d = t["created_at"].astimezone(tz).date().isoformat()
        if d in buckets:
            buckets[d][t["network"]] += t["commission_earned"]
    totals = {n: sum(b[n] for b in buckets.values()) for n in ("MTN", "Orange", "Other")}
    top = max(totals, key=lambda n: totals[n]) if any(totals.values()) else None
    return WeeklyEarnings(days=[WeeklyPoint(date=d, **buckets[d]) for d in days], totals=totals, top_network=top)


@router.post("/subscription/checkout", response_model=CheckoutOut)
async def checkout(body: CheckoutIn, profile: Profile = Depends(current_profile)):
    """SIMULATED mobile-money checkout: no real money moves; account becomes Pro for 30 days."""
    payment = Payment(profile_id=profile.id, network=body.network, phone=body.phone.strip(),
                      reference=f"{'MP' if body.network == 'MTN' else 'OM'}{secrets.token_hex(5).upper()}")
    await db.payments.insert_one(payment.model_dump())
    base = profile.pro_until if profile.subscription_status == "pro" and profile.pro_until else now_utc()
    until = base + timedelta(days=30)
    await db.profiles.update_one({"id": profile.id}, {"$set": {"subscription_status": "pro", "pro_until": until}})
    return CheckoutOut(profile=profile.model_copy(update={"subscription_status": "pro", "pro_until": until}),
                       payment=payment)


@router.post("/subscription/cancel", response_model=Profile)
async def cancel(profile: Profile = Depends(current_profile)):
    await db.profiles.update_one({"id": profile.id}, {"$set": {"subscription_status": "free", "pro_until": None}})
    return profile.model_copy(update={"subscription_status": "free", "pro_until": None})


@router.get("/subscription/payments", response_model=list[Payment])
async def payments(profile: Profile = Depends(current_profile)):
    docs = await db.payments.find({"profile_id": profile.id}, {"_id": 0}).sort("created_at", -1).to_list(24)
    return [Payment(**d) for d in docs]
