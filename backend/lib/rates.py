"""Fee & commission table (XAF). DEFAULT_RULES apply until a vendor saves their own in Settings.

fee = amount * fee_pct / 100 + fee_flat                        (what the customer pays)
commission = amount * commission_pct / 100 + commission_flat   (what the agent earns)
Non-bill operations have one rule per network (MTN / Orange / Other); bill payments one per provider (network "Any").
"""

import os
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from models.schemas import RateRule

_BASE = {
    "Deposit": (0, 0, 0.5, 0),
    "Withdrawal": (2.0, 0, 1.0, 0),
    "Airtime": (0, 0, 3.0, 0),
    "Data": (0, 0, 3.0, 0),
}
_BILLS = {"ENEO": (0, 100, 0, 100), "Camwater": (0, 100, 0, 100), "Canal+": (0, 0, 2.0, 0)}

DEFAULT_RULES: list[RateRule] = [
    RateRule(transaction_type=ty, network=net, provider="None", fee_pct=v[0], fee_flat=v[1],
             commission_pct=v[2], commission_flat=v[3])
    for ty, v in _BASE.items() for net in ("MTN", "Orange", "Other")
] + [
    RateRule(transaction_type="Bill_Pay", network="Any", provider=p, fee_pct=v[0], fee_flat=v[1],
             commission_pct=v[2], commission_flat=v[3])
    for p, v in _BILLS.items()
]


def rule_key(r: RateRule) -> tuple[str, str, str]:
    return (r.transaction_type, r.network, r.provider)


def merge_rules(saved: list[dict] | None) -> list[RateRule]:
    """Vendor overrides on top of defaults; unknown keys ignored, missing keys keep defaults."""
    by_key = {rule_key(RateRule(**s)): RateRule(**s) for s in (saved or [])}
    return [by_key.get(rule_key(d), d) for d in DEFAULT_RULES]


def find_rule(rules: list[RateRule], tx_type: str, network: str, provider: str) -> RateRule | None:
    for r in rules:
        if r.transaction_type != tx_type:
            continue
        if tx_type == "Bill_Pay" and r.provider == provider:
            return r
        if tx_type != "Bill_Pay" and r.network == network:
            return r
    return None


def quote(rules: list[RateRule], tx_type: str, network: str, provider: str, amount: int) -> tuple[int, int]:
    r = find_rule(rules, tx_type, network, provider)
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
