from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from lib.auth import current_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import cash_delta, local_day_bounds
from models.schemas import DENOMINATIONS, EodClosing, EodCreate, EodPreview, Profile, SmsGap, now_utc
from routers.floats import get_floats

router = APIRouter(tags=["eod"])


async def day_flows(profile_id: str, day: str) -> tuple[int, int, int, int]:
    start, end = local_day_bounds(day)
    txs = await db.transactions.find(
        {"profile_id": profile_id, "created_at": {"$gte": start, "$lt": end}}, {"_id": 0}
    ).to_list(5000)
    cash_in = cash_out = com = 0
    for t in txs:
        d = cash_delta(t["transaction_type"], t["amount"], t["fee_charged"])
        if d >= 0:
            cash_in += d
        else:
            cash_out += -d
        com += t["commission_earned"]
    return cash_in, cash_out, len(txs), com


@router.get("/eod/preview", response_model=EodPreview)
async def preview(profile: Profile = Depends(current_profile)):
    day = today_iso()
    last = await db.eod_closings.find_one(
        {"profile_id": profile.id, "closing_date": {"$lt": day}}, {"_id": 0}, sort=[("closing_date", -1)]
    )
    cash_in, cash_out, count, com = await day_flows(profile.id, day)
    floats = await get_floats(profile.id)
    drawer = next(f.current_balance for f in floats if f.float_type == "Physical_Cash")
    closed = await db.eod_closings.count_documents({"profile_id": profile.id, "closing_date": day}) > 0
    return EodPreview(
        closing_date=day,
        opening_cash=last["actual_counted_cash"] if last else 0,
        opening_source="last_closing" if last else "none",
        cash_deposits_in=cash_in, cash_withdrawals_out=cash_out, tx_count=count, commission_total=com,
        current_drawer_cash=drawer, already_closed=closed, sms_gaps=await day_gaps(profile.id, day),
    )


async def day_gaps(profile_id: str, day: str) -> list[SmsGap]:
    docs = await db.sms_gaps.find({"profile_id": profile_id, "closing_date": day}, {"_id": 0}).sort("created_at", 1).to_list(100)
    return [SmsGap(**d) for d in docs]


@router.post("/eod", response_model=EodClosing)
async def close_day(body: EodCreate, request: Request, background: BackgroundTasks, profile: Profile = Depends(current_profile)):
    day = today_iso()
    cash_in, cash_out, _, _ = await day_flows(profile.id, day)
    expected = body.opening_cash + cash_in - cash_out
    breakdown = {k: v for k, v in body.cash_breakdown.items() if k in DENOMINATIONS and v > 0}
    if any(v > 100_000 for v in breakdown.values()):
        raise HTTPException(status_code=422, detail="Unrealistic banknote count")
    diff = body.actual_counted_cash - expected
    closing = EodClosing(
        profile_id=profile.id, closing_date=day, opening_cash=body.opening_cash, cash_deposits_in=cash_in,
        cash_withdrawals_out=cash_out, expected_closing_cash=expected, actual_counted_cash=body.actual_counted_cash,
        discrepancy_shortage=diff, status="balanced" if diff == 0 else ("surplus" if diff > 0 else "shortage"),
        notes=body.notes.strip(), cash_breakdown=breakdown,
        closed_by=getattr(request.state, "actor", "") or "", closed_by_staff_id=getattr(request.state, "staff_id", None),
        sms_gap_count=len(await day_gaps(profile.id, day)),
    )
    try:
        await db.eod_closings.insert_one(closing.model_dump())
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Today has already been closed")
    if diff < 0:
        from routers.daily_email import send_shortage_alert  # local import avoids a router import cycle
        background.add_task(send_shortage_alert, profile.id, closing.id)
    if body.sync_drawer:
        await get_floats(profile.id)
        await db.floats.update_one(
            {"profile_id": profile.id, "float_type": "Physical_Cash"},
            {"$set": {"current_balance": body.actual_counted_cash, "last_updated": now_utc()}},
        )
    return closing


@router.get("/eod", response_model=list[EodClosing])
async def history(profile: Profile = Depends(current_profile)):
    docs = await db.eod_closings.find({"profile_id": profile.id}, {"_id": 0}).sort("closing_date", -1).to_list(60)
    return [EodClosing(**d) for d in docs]
