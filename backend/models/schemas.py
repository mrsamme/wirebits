"""Pydantic models for KioskFlow Africa. Mirrored by hand in frontend/src/lib/types.ts."""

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


class Profile(BaseModel):
    id: str
    email: str
    business_name: str
    operator_name: str
    phone_number: str
    city_region: str
    subscription_status: Plan = "free"
    pro_until: Optional[datetime] = None
    created_at: datetime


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
    provider: Provider
    fee_pct: float
    fee_flat: int
    commission_pct: float
    commission_flat: int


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
    kind: Literal["adjust", "rebalance"]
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


class EodCreate(BaseModel):
    opening_cash: int = Field(ge=0, le=500_000_000)
    actual_counted_cash: int = Field(ge=0, le=500_000_000)
    notes: str = Field(default="", max_length=300)
    sync_drawer: bool = True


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
    created_at: datetime = Field(default_factory=now_utc)


class CheckoutOut(BaseModel):
    profile: Profile
    payment: Payment
