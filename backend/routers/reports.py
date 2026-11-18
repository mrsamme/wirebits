from datetime import date, datetime, time, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query

from lib.auth import current_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import _tz
from models.schemas import DayStat, MonthlyReport, Profile

router = APIRouter(tags=["reports"])


MONTH_RX = r"^\d{4}-(0[1-9]|1[0-2])$"


@router.get("/reports/monthly", response_model=MonthlyReport)
async def monthly(
    month: Optional[str] = Query(default=None, pattern=MONTH_RX),
    profile: Profile = Depends(current_profile),
):
    return await compute_month(profile.id, month)


async def compute_month(profile_id: str, month: Optional[str]) -> MonthlyReport:
    """Commission + bill service fees + net cash discrepancies for one local calendar month."""
    tz = _tz()
    today = datetime.strptime(today_iso(), "%Y-%m-%d").date()
    m = month or today.strftime("%Y-%m")
    first = datetime.strptime(m + "-01", "%Y-%m-%d").date()
    nxt = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    last = min(nxt - timedelta(days=1), today) if first <= today else first - timedelta(days=1)
    start = datetime.combine(first, time.min, tzinfo=tz)
    end = datetime.combine(nxt, time.min, tzinfo=tz)

    txs = await db.transactions.find(
        {"profile_id": profile_id, "created_at": {"$gte": start, "$lt": end}},
        {"_id": 0, "network": 1, "transaction_type": 1, "amount": 1, "fee_charged": 1, "commission_earned": 1,
         "created_at": 1},
    ).to_list(50000)
    closings = await db.eod_closings.find(
        {"profile_id": profile_id, "closing_date": {"$gte": first.isoformat(), "$lt": nxt.isoformat()}},
        {"_id": 0, "closing_date": 1, "discrepancy_shortage": 1},
    ).to_list(40)

    days: dict[str, DayStat] = {}
    d: date = first
    while d <= last:
        days[d.isoformat()] = DayStat(date=d.isoformat(), commission=0, fees=0, tx_count=0, volume=0)
        d += timedelta(days=1)

    by_network = {"MTN": 0, "Orange": 0, "Other": 0}
    by_type = {"Deposit": 0, "Withdrawal": 0, "Airtime": 0, "Data": 0, "Bill_Pay": 0}
    bill_fees = 0
    for t in txs:
        key = t["created_at"].astimezone(tz).date().isoformat()
        ds = days.get(key)
        if ds is None:
            continue
        ds.commission += t["commission_earned"]
        ds.tx_count += 1
        ds.volume += t["amount"]
        by_network[t["network"]] += t["commission_earned"]
        by_type[t["transaction_type"]] += t["commission_earned"]
        if t["transaction_type"] == "Bill_Pay":
            ds.fees += t["fee_charged"]
            bill_fees += t["fee_charged"]

    shortage = surplus = 0
    for c in closings:
        diff = c["discrepancy_shortage"]
        if c["closing_date"] in days:
            days[c["closing_date"]].discrepancy = diff
        if diff < 0:
            shortage += -diff
        else:
            surplus += diff

    day_list = list(days.values())
    commission = sum(x.commission for x in day_list)
    best = sorted([x for x in day_list if x.commission > 0], key=lambda x: x.commission, reverse=True)[:3]
    return MonthlyReport(
        month=m,
        tx_count=sum(x.tx_count for x in day_list),
        volume=sum(x.volume for x in day_list),
        commission=commission,
        bill_fees=bill_fees,
        shortage_total=shortage,
        surplus_total=surplus,
        net_profit=commission + bill_fees - shortage + surplus,
        closings=len(closings),
        shortage_days=sum(1 for c in closings if c["discrepancy_shortage"] < 0),
        by_network=by_network,
        by_type=by_type,
        days=day_list,
        best_days=best,
    )
