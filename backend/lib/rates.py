"""Default fee & commission table (XAF). Edit here to change the rates for every vendor.

fee = amount * fee_pct / 100 + fee_flat         (what the customer pays the kiosk/operator)
commission = amount * commission_pct / 100 + commission_flat   (what the agent earns)
"""

import os
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from models.schemas import RateRule

RULES: list[RateRule] = [
    RateRule(transaction_type="Deposit", provider="None", fee_pct=0, fee_flat=0, commission_pct=0.5, commission_flat=0),
    RateRule(transaction_type="Withdrawal", provider="None", fee_pct=2.0, fee_flat=0, commission_pct=1.0, commission_flat=0),
    RateRule(transaction_type="Airtime", provider="None", fee_pct=0, fee_flat=0, commission_pct=3.0, commission_flat=0),
    RateRule(transaction_type="Data", provider="None", fee_pct=0, fee_flat=0, commission_pct=3.0, commission_flat=0),
    RateRule(transaction_type="Bill_Pay", provider="ENEO", fee_pct=0, fee_flat=100, commission_pct=0, commission_flat=100),
    RateRule(transaction_type="Bill_Pay", provider="Camwater", fee_pct=0, fee_flat=100, commission_pct=0, commission_flat=100),
    RateRule(transaction_type="Bill_Pay", provider="Canal+", fee_pct=0, fee_flat=0, commission_pct=2.0, commission_flat=0),
]


def find_rule(tx_type: str, provider: str) -> RateRule | None:
    for r in RULES:
        if r.transaction_type == tx_type and (tx_type != "Bill_Pay" or r.provider == provider):
            return r
    return None


def quote(tx_type: str, provider: str, amount: int) -> tuple[int, int]:
    r = find_rule(tx_type, provider)
    if not r:
        return 0, 0
    fee = round(amount * r.fee_pct / 100 + r.fee_flat)
    com = round(amount * r.commission_pct / 100 + r.commission_flat)
    return fee, com


def _tz() -> ZoneInfo:
    return ZoneInfo(os.environ.get("APP_TZ", "UTC"))


def local_day_bounds(day_iso: str) -> tuple[datetime, datetime]:
    """UTC-aware [start, end) of a local calendar day."""
    d = datetime.strptime(day_iso, "%Y-%m-%d").date()
    start = datetime.combine(d, time.min, tzinfo=_tz())
    return start, start + timedelta(days=1)


def local_month_start() -> datetime:
    now = datetime.now(_tz())
    return datetime(now.year, now.month, 1, tzinfo=_tz())


FLOAT_FOR_NETWORK = {"MTN": "MTN_MoMo_Float", "Orange": "Orange_Money_Float"}


def cash_delta(tx_type: str, amount: int, fee: int) -> int:
    """Effect on the physical cash drawer."""
    if tx_type == "Withdrawal":
        return -amount
    if tx_type == "Bill_Pay":
        return amount + fee
    return amount


def float_delta(tx_type: str, amount: int) -> int:
    """Effect on the e-money float of the network used."""
    return amount if tx_type == "Withdrawal" else -amount
