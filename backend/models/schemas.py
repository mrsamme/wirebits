"""Pydantic models for Wirebits. Mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field

Network = Literal["MTN", "Orange", "Other"]
TxType = Literal["Deposit", "Withdrawal", "Airtime", "Data", "Bill_Pay"]
Provider = Literal["None", "ENEO", "Camwater", "Canal+"]
FloatType = Literal["Physical_Cash", "MTN_MoMo_Float", "Orange_Money_Float"]
Plan = Literal["free", "pro"]

FREE_MONTHLY_LIMIT = 50
PRO_PRICE_XAF = 1500


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


# ---------- auth / profile ----------
class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    business_name: str = Field(min_length=2, max_length=80)
    operator_name: str = Field(min_length=2, max_length=80)
    phone_number: str = Field(min_length=6, max_length=20)
    city_region: str = Field(min_length=2, max_length=80)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    lang: Literal["fr", "en"] = "fr"


class Profile(BaseModel):
    id: str
    email: str
    business_name: str
    operator_name: str
    phone_number: str
    city_region: str
    subscription_status: Plan = "free"
    pro_until: Optional[datetime] = None
    float_alerts: dict[str, int] = Field(default_factory=dict)
    invite_code: Optional[str] = None
    staff_code: Optional[str] = None
    staff_name: Optional[str] = None  # set on /auth/me when an attendant is signed in (never stored)
    is_admin: bool = False  # set on /auth/me for ADMIN_EMAILS (never stored)
    created_at: datetime


class FloatAlertsIn(BaseModel):
    Physical_Cash: int = Field(default=0, ge=0, le=500_000_000)
    MTN_MoMo_Float: int = Field(default=0, ge=0, le=500_000_000)
    Orange_Money_Float: int = Field(default=0, ge=0, le=500_000_000)


class DayStat(BaseModel):
    date: str
    commission: int
    fees: int
    tx_count: int
    volume: int
    discrepancy: Optional[int] = None


class MonthlyReport(BaseModel):
    month: str
    tx_count: int
    volume: int
    commission: int
    bill_fees: int
    shortage_total: int
    surplus_total: int
    net_profit: int
    closings: int
    shortage_days: int
    by_network: dict[str, int]
    by_type: dict[str, int]
    days: list[DayStat]
    best_days: list[DayStat]


class ProfileUpdate(BaseModel):
    business_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    operator_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    phone_number: Optional[str] = Field(default=None, min_length=6, max_length=20)
    city_region: Optional[str] = Field(default=None, min_length=2, max_length=80)


# ---------- transactions ----------
class TransactionCreate(BaseModel):
    network: Network
    transaction_type: TxType
    provider: Provider = "None"
    amount: int = Field(gt=0, le=50_000_000)
    fee_charged: Optional[int] = Field(default=None, ge=0, le=5_000_000)
    commission_earned: Optional[int] = Field(default=None, ge=0, le=5_000_000)
    customer_phone: str = Field(default="", max_length=20)
    reference_code: str = Field(default="", max_length=40)
    account_number: str = Field(default="", max_length=40)
    bill_plan: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=200)


class Transaction(BaseModel):
    id: str = Field(default_factory=new_id)
    profile_id: str
    network: Network
    transaction_type: TxType
    provider: Provider
    amount: int
    fee_charged: int
    commission_earned: int
    customer_phone: str
    reference_code: str
    account_number: str = ""
    bill_plan: str = ""
    note: str = ""
    recorded_by: str = ""
    recorded_by_staff_id: Optional[str] = None
    source: Literal["manual", "sms", "api"] = "manual"
    created_at: datetime = Field(default_factory=now_utc)


class TxTotals(BaseModel):
    count: int
    amount: int
    fees: int
    commission: int


class TransactionList(BaseModel):
    items: list[Transaction]
    totals: TxTotals


class RateRule(BaseModel):
    transaction_type: TxType
    network: Literal["MTN", "Orange", "Other", "Any"]
    provider: Provider
    fee_pct: float = Field(ge=0, le=20)
    fee_flat: int = Field(ge=0, le=100_000)
    commission_pct: float = Field(ge=0, le=20)
    commission_flat: int = Field(ge=0, le=100_000)


class RateSettings(BaseModel):
    rules: list[RateRule]
    customized: bool


class RatesUpdate(BaseModel):
    rules: list[RateRule] = Field(min_length=1, max_length=50)


class WeeklyPoint(BaseModel):
    date: str
    MTN: int
    Orange: int
    Other: int


class WeeklyEarnings(BaseModel):
    days: list[WeeklyPoint]
    totals: dict[str, int]
    top_network: Optional[str]


# ---------- floats ----------
class FloatBalance(BaseModel):
    id: str = Field(default_factory=new_id)
    profile_id: str
    float_type: FloatType
    current_balance: int = 0
    last_updated: datetime = Field(default_factory=now_utc)


class FloatAdjust(BaseModel):
    current_balance: int = Field(ge=0, le=500_000_000)
    note: str = Field(default="", max_length=200)


class RebalanceIn(BaseModel):
    from_type: FloatType
    to_type: FloatType
    amount: int = Field(gt=0, le=500_000_000)
    note: str = Field(default="", max_length=200)


class FloatMovement(BaseModel):
    id: str = Field(default_factory=new_id)
    profile_id: str
    kind: Literal["adjust", "rebalance", "sync"]
    from_type: Optional[FloatType] = None
    to_type: Optional[FloatType] = None
    amount: int
    note: str = ""
    created_at: datetime = Field(default_factory=now_utc)


# ---------- EOD ----------
class EodPreview(BaseModel):
    closing_date: str
    opening_cash: int
    opening_source: Literal["last_closing", "none"]
    cash_deposits_in: int
    cash_withdrawals_out: int
    tx_count: int
    commission_total: int
    current_drawer_cash: int
    already_closed: bool
    sms_gaps: list["SmsGap"] = Field(default_factory=list)


DENOMINATIONS = {
    "note_10000": 10000, "note_5000": 5000, "note_2000": 2000, "note_1000": 1000, "note_500": 500,
    "coin_500": 500, "coin_100": 100, "coin_50": 50, "coin_25": 25, "coin_10": 10,
}


class EodCreate(BaseModel):
    opening_cash: int = Field(ge=0, le=500_000_000)
    actual_counted_cash: int = Field(ge=0, le=500_000_000)
    notes: str = Field(default="", max_length=300)
    sync_drawer: bool = True
    cash_breakdown: dict[str, int] = Field(default_factory=dict)


class EodClosing(BaseModel):
    id: str = Field(default_factory=new_id)
    profile_id: str
    closing_date: str
    opening_cash: int
    cash_deposits_in: int
    cash_withdrawals_out: int
    expected_closing_cash: int
    actual_counted_cash: int
    discrepancy_shortage: int
    status: Literal["balanced", "surplus", "shortage"]
    notes: str = ""
    cash_breakdown: dict[str, int] = Field(default_factory=dict)
    closed_by: str = ""
    closed_by_staff_id: Optional[str] = None
    sms_gap_count: int = 0
    created_at: datetime = Field(default_factory=now_utc)


# ---------- dashboard ----------
class Dashboard(BaseModel):
    floats: list[FloatBalance]
    total_working_capital: int
    today_commission: int
    today_tx_count: int
    today_volume: int
    recent: list[Transaction]
    month_tx_count: int
    month_limit: Optional[int]
    subscription_status: Plan
    float_alerts: dict[str, int] = Field(default_factory=dict)
    low_floats: list[FloatType] = Field(default_factory=list)


# ---------- subscription ----------
class CheckoutIn(BaseModel):
    network: Literal["MTN", "Orange"]
    phone: str = Field(min_length=8, max_length=20)


class Payment(BaseModel):
    id: str = Field(default_factory=new_id)
    profile_id: str
    amount: int = PRO_PRICE_XAF
    network: Literal["MTN", "Orange"]
    phone: str
    reference: str
    status: Literal["pending", "successful", "failed"] = "successful"
    provider: Literal["simulated", "campay", "notchpay"] = "simulated"
    provider_ref: str = ""
    ussd_code: str = ""
    created_at: datetime = Field(default_factory=now_utc)


class PaymentConfig(BaseModel):
    mode: Literal["simulated", "campay", "notchpay"]
    test_mode: bool


class InviteCode(BaseModel):
    code: str


class LinkIn(BaseModel):
    code: str = Field(min_length=4, max_length=20)


class KioskSummary(BaseModel):
    kiosk_id: str
    business_name: str
    operator_name: str
    city_region: str
    phone_number: str
    email: str
    subscription_status: Plan
    floats: list[FloatBalance]
    total_working_capital: int
    today_commission: int
    today_tx_count: int
    low_floats: list[FloatType]
    last_closing: Optional[EodClosing]
    closed_today: bool


class CheckoutOut(BaseModel):
    profile: Profile
    payment: Payment


# ---------- attendants ----------
class StaffLoginIn(BaseModel):
    kiosk_code: str = Field(min_length=4, max_length=20)
    pin: str = Field(pattern=r"^\d{4,6}$")


class AttendantIn(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    pin: str = Field(pattern=r"^\d{4,6}$")


class Attendant(BaseModel):
    id: str
    kiosk_id: str
    name: str
    created_at: datetime


class StaffList(BaseModel):
    staff_code: str
    staff: list[Attendant]


class KioskRank(BaseModel):
    kiosk_id: str
    business_name: str
    city_region: str
    commission: int
    bill_fees: int
    shortage_total: int
    surplus_total: int
    net_profit: int
    tx_count: int
    shortage_days: int
    closings: int


class KioskComparison(BaseModel):
    month: str
    kiosks: list[KioskRank]


class StaffPerf(BaseModel):
    staff_id: str
    name: str
    kiosk_id: str
    business_name: str
    active: bool
    tx_count: int
    volume: int
    commission: int
    closings: int
    shortage_total: int
    shortage_days: int


class StaffPerformance(BaseModel):
    month: str
    staff: list[StaffPerf]


class DailyEmailIn(BaseModel):
    enabled: bool
    time: str = Field(pattern=r"^([01]\d|2[0-3]):(00|15|30|45)$")
    lang: Literal["fr", "en"] = "fr"


class DailyEmailSettings(DailyEmailIn):
    email: str
    last_sent_date: Optional[str] = None


class EmailSent(BaseModel):
    ok: bool = True
    sent_to: str


class SmsIn(BaseModel):
    text: str = Field(min_length=5, max_length=1000)
    sender: str = Field(default="", max_length=60)


class ApiTxIn(BaseModel):
    """Normalized operator feed: what an MTN/Orange adapter (or an aggregator) posts for one transaction."""
    network: Literal["MTN", "Orange"]
    transaction_type: Literal["Deposit", "Withdrawal", "Airtime", "Data"]
    amount: int = Field(gt=0, le=50_000_000)
    reference_code: str = Field(min_length=3, max_length=40)
    customer_phone: str = Field(default="", max_length=20)
    commission_earned: Optional[int] = Field(default=None, ge=0, le=5_000_000)
    occurred_at: Optional[datetime] = None


class ParsedSms(BaseModel):
    network: Literal["MTN", "Orange"]
    transaction_type: Literal["Deposit", "Withdrawal", "Airtime"]
    amount: int
    reference_code: str
    customer_phone: str = ""
    commission_earned: Optional[int] = None
    new_balance: Optional[int] = None


class SmsPreview(BaseModel):
    ok: bool
    reason: str = ""
    parsed: Optional[ParsedSms] = None


class InboxItem(BaseModel):
    id: str
    source: Literal["sms", "api"]
    sender: str = ""
    text: str = ""
    status: Literal["imported", "duplicate", "ignored", "error"]
    reason: str = ""
    transaction_id: Optional[str] = None
    amount: Optional[int] = None
    transaction_type: Optional[str] = None
    network: Optional[str] = None
    gap: Optional[int] = None
    received_at: datetime


class OperatorStatus(BaseModel):
    network: Literal["MTN", "Orange"]
    connected: bool
    missing_keys: list[str]
    approval: str


class IngestSettings(BaseModel):
    token: str
    sms_path: str
    api_path: str
    operators: list[OperatorStatus]
    inbox: list[InboxItem]
    imported_today: int


class IngestResult(BaseModel):
    status: Literal["imported", "duplicate", "ignored", "error"]
    reason: str = ""
    transaction_id: Optional[str] = None


class SmsGap(BaseModel):
    """Operator-reported float balance didn't match Wirebits' books → an operation was probably not recorded."""
    id: str = Field(default_factory=new_id)
    network: Literal["MTN", "Orange"]
    expected: int
    reported: int
    diff: int
    reference_code: str
    created_at: datetime = Field(default_factory=now_utc)
    resolved: bool = False
    note: str = ""
    resolved_by: str = ""
    resolved_at: Optional[datetime] = None


class GapResolveIn(BaseModel):
    note: str = Field(min_length=3, max_length=300)


class OwnerGap(SmsGap):
    kiosk_id: str
    business_name: str
    closing_date: str


EodPreview.model_rebuild()


class DeleteAccountIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    confirm: Literal["DELETE"]


class SupportIn(BaseModel):
    subject: str = Field(min_length=3, max_length=120)
    message: str = Field(min_length=10, max_length=2000)
    lang: Literal["fr", "en"] = "fr"


class SupportReply(BaseModel):
    author: Literal["support", "user"]
    name: str
    message: str
    created_at: datetime = Field(default_factory=now_utc)


class ReplyIn(BaseModel):
    message: str = Field(min_length=2, max_length=2000)


class SupportTicket(BaseModel):
    id: str = Field(default_factory=new_id)
    profile_id: str
    email: str
    business_name: str
    sender: str
    subject: str
    message: str
    status: Literal["open", "closed"] = "open"
    created_at: datetime = Field(default_factory=now_utc)
    replies: list[SupportReply] = Field(default_factory=list)
    user_unread: bool = False
    lang: Literal["fr", "en"] = "fr"  # language the user wrote from; picks the ready-made reply version


class UnreadCount(BaseModel):
    count: int


class TicketStatusIn(BaseModel):
    status: Literal["open", "closed"]


class SignupDay(BaseModel):
    date: str
    count: int


class AdminStats(BaseModel):
    total_accounts: int
    owners: int
    kiosks: int
    free: int
    pro: int
    signups_today: int
    signups_7d: int
    signups_30d: int
    online_now: int
    active_today: int
    active_7d: int
    open_tickets: int
    signups_by_day: list[SignupDay]


class AdminAccount(BaseModel):
    id: str
    email: str
    business_name: str
    operator_name: str
    phone_number: str
    city_region: str
    role: Literal["owner", "kiosk"]
    linked_to_owner: bool
    subscription_status: str
    created_at: datetime
    last_seen_at: Optional[datetime] = None
    online: bool
    tx_count: int


class ForgotIn(BaseModel):
    email: EmailStr
    lang: Literal["fr", "en"] = "fr"


class ResetIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str = Field(min_length=8, max_length=128)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class TwoFactorChallenge(BaseModel):
    two_factor: Literal[True] = True
    challenge_id: str
    email_hint: str


class TwoFactorVerifyIn(BaseModel):
    challenge_id: str = Field(min_length=10, max_length=60)
    code: str = Field(pattern=r"^\d{6}$")


class TwoFactorResendIn(BaseModel):
    challenge_id: str = Field(min_length=10, max_length=60)


class VerificationSent(BaseModel):
    verification_sent: Literal[True] = True
    email: str


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class ReplyTemplateIn(BaseModel):
    title: str = Field(min_length=2, max_length=60)
    body: str = Field(min_length=5, max_length=2000)  # French version
    body_en: str = Field(default="", max_length=2000)  # English version (optional; French is used when empty)


class ReplyTemplate(ReplyTemplateIn):
    id: str = Field(default_factory=new_id)
    created_at: datetime = Field(default_factory=now_utc)
