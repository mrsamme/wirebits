import asyncio
import csv
import io
import re
import secrets
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse

from lib.auth import current_profile
from lib.db import db
from lib.rates import FLOAT_FOR_NETWORK, cash_delta, float_delta, local_day_bounds, local_month_start
from models.schemas import (
    FREE_MONTHLY_LIMIT, Profile, Transaction, TransactionCreate, TransactionList, TxTotals, now_utc,
)

router = APIRouter(tags=["transactions"])

FLOAT_LABEL = {"Physical_Cash": "cash drawer", "MTN_MoMo_Float": "MTN MoMo float", "Orange_Money_Float": "Orange Money float"}


async def month_count(profile_id: str) -> int:
    return await db.transactions.count_documents(
        {"profile_id": profile_id, "created_at": {"$gte": local_month_start()}}
    )


@router.post("/transactions", response_model=Transaction)
async def create_transaction(body: TransactionCreate, request: Request, profile: Profile = Depends(current_profile)):
    if profile.subscription_status == "free" and await month_count(profile.id) >= FREE_MONTHLY_LIMIT:
        raise HTTPException(status_code=403, detail="FREE_LIMIT_REACHED")
    return await record_transaction(profile.id, body, actor=getattr(request.state, "actor", "") or "",
                                    staff_id=getattr(request.state, "staff_id", None))


async def record_transaction(profile_id: str, body: TransactionCreate, *, actor: str, staff_id: Optional[str] = None,
                             source: str = "manual", created_at: Optional[datetime] = None) -> Transaction:
    """Validate, price, store a transaction and move the floats. Manual entries can't push a balance below zero;
    auto-imported ones (SMS/API) already happened at the operator, so they always apply."""
    if body.transaction_type == "Bill_Pay" and body.provider == "None":
        raise HTTPException(status_code=422, detail="Select a bill provider (ENEO, Camwater, Canal+)")
    provider = body.provider if body.transaction_type == "Bill_Pay" else "None"
    if body.transaction_type == "Bill_Pay" and not body.account_number.strip():
        raise HTTPException(status_code=422, detail="Meter number / card ID is required for bill payments")

    # Wirebits never computes earnings: commissions and fees are set by MTN, Orange and the bill providers, so only
    # figures the operator itself reported (SMS/API) are kept. Manual entries record the operation only.
    reported = source != "manual"
    fee = (body.fee_charged or 0) if reported else 0
    com = (body.commission_earned or 0) if reported else 0

    deltas: dict[str, int] = {"Physical_Cash": cash_delta(body.transaction_type, body.amount, fee)}
    if body.network in FLOAT_FOR_NETWORK:
        deltas[FLOAT_FOR_NETWORK[body.network]] = float_delta(body.transaction_type, body.amount)

    if source == "manual":
        floats = {f["float_type"]: f for f in await db.floats.find({"profile_id": profile_id}).to_list(10)}
        for ftype, d in deltas.items():
            bal = floats.get(ftype, {}).get("current_balance", 0)
            if bal + d < 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient {FLOAT_LABEL[ftype]}: balance {bal} FCFA, needs {-d} FCFA",
                )

    tx = Transaction(
        profile_id=profile_id, network=body.network, transaction_type=body.transaction_type, provider=provider,
        amount=body.amount, fee_charged=fee, commission_earned=com, customer_phone=body.customer_phone.strip(),
        reference_code=body.reference_code.strip() or f"KF-{secrets.token_hex(4).upper()}",
        account_number=body.account_number.strip(), bill_plan=body.bill_plan.strip(), note=body.note.strip(),
        recorded_by=actor, recorded_by_staff_id=staff_id, source=source,
        **({"created_at": created_at} if created_at else {}),
    )
    await db.transactions.insert_one(tx.model_dump())
    ts = now_utc()
    for ftype, d in deltas.items():
        await db.floats.update_one(
            {"profile_id": profile_id, "float_type": ftype},
            {"$inc": {"current_balance": d}, "$set": {"last_updated": ts}},
            upsert=True,
        )
    from routers.alerts import check_low_floats  # local import avoids a router import cycle
    asyncio.create_task(check_low_floats(profile_id))
    return tx


def build_filter(profile_id: str, q, network, tx_type, provider, date_from, date_to) -> dict:
    f: dict = {"profile_id": profile_id}
    if network:
        f["network"] = network
    if tx_type:
        f["transaction_type"] = tx_type
    if provider:
        f["provider"] = provider
    rng: dict = {}
    if date_from:
        rng["$gte"] = local_day_bounds(date_from)[0]
    if date_to:
        rng["$lt"] = local_day_bounds(date_to)[1]
    if rng:
        f["created_at"] = rng
    if q:
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        f["$or"] = [{"customer_phone": rx}, {"reference_code": rx}, {"account_number": rx}, {"note": rx}]
    return f


DATE_RX = r"^\d{4}-\d{2}-\d{2}$"


@router.get("/transactions", response_model=TransactionList)
async def list_transactions(
    q: Optional[str] = None,
    network: Optional[str] = None,
    transaction_type: Optional[str] = None,
    provider: Optional[str] = None,
    date_from: Optional[str] = Query(default=None, pattern=DATE_RX),
    date_to: Optional[str] = Query(default=None, pattern=DATE_RX),
    limit: int = Query(default=200, ge=1, le=1000),
    profile: Profile = Depends(current_profile),
):
    f = build_filter(profile.id, q, network, transaction_type, provider, date_from, date_to)
    docs = await db.transactions.find(f, {"_id": 0}).sort("created_at", -1).to_list(limit)
    agg = await db.transactions.aggregate([
        {"$match": f},
        {"$group": {"_id": None, "count": {"$sum": 1}, "amount": {"$sum": "$amount"},
                    "fees": {"$sum": "$fee_charged"}, "commission": {"$sum": "$commission_earned"}}},
    ]).to_list(1)
    t = agg[0] if agg else {"count": 0, "amount": 0, "fees": 0, "commission": 0}
    return TransactionList(
        items=[Transaction(**d) for d in docs],
        totals=TxTotals(count=t["count"], amount=t["amount"], fees=t["fees"], commission=t["commission"]),
    )


@router.get("/transactions/export")
async def export_csv(
    q: Optional[str] = None,
    network: Optional[str] = None,
    transaction_type: Optional[str] = None,
    provider: Optional[str] = None,
    date_from: Optional[str] = Query(default=None, pattern=DATE_RX),
    date_to: Optional[str] = Query(default=None, pattern=DATE_RX),
    profile: Profile = Depends(current_profile),
):
    if profile.subscription_status != "pro":
        raise HTTPException(status_code=403, detail="PRO_REQUIRED")
    f = build_filter(profile.id, q, network, transaction_type, provider, date_from, date_to)
    docs = await db.transactions.find(f, {"_id": 0}).sort("created_at", -1).to_list(10000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Date (UTC)", "Network", "Type", "Provider", "Customer phone", "Account/Meter", "Reference",
                "Amount (XAF)", "Fee (XAF)", "Commission (XAF)", "Note", "Recorded by"])
    for d in docs:
        created: datetime = d["created_at"]
        w.writerow([created.strftime("%Y-%m-%d %H:%M"), d["network"], d["transaction_type"], d["provider"],
                    d.get("customer_phone", ""), d.get("account_number", ""), d["reference_code"],
                    d["amount"], d["fee_charged"], d["commission_earned"], d.get("note", ""), d.get("recorded_by", "")])
    filename = f"wirebits-ledger-{now_utc().strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]), media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
