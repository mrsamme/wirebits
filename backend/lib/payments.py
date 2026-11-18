"""Pro subscription collection through CamPay or Notch Pay (MTN MoMo / Orange Money).

Mode is picked from backend/.env: PAYMENT_PROVIDER (campay|notchpay|simulated) if its keys exist, otherwise
whichever provider has keys, otherwise "simulated" (no real money moves).
"""

import os
import re

import httpx

from models.schemas import PRO_PRICE_XAF


class PaymentError(Exception):
    pass


def _has_campay() -> bool:
    return bool(os.environ.get("CAMPAY_APP_USERNAME") and os.environ.get("CAMPAY_APP_PASSWORD"))


def _has_notch() -> bool:
    return bool(os.environ.get("NOTCHPAY_PUBLIC_KEY"))


def provider_mode() -> str:
    forced = os.environ.get("PAYMENT_PROVIDER", "").lower()
    if forced == "simulated" or (forced == "campay" and _has_campay()) or (forced == "notchpay" and _has_notch()):
        return forced
    if _has_campay():
        return "campay"
    if _has_notch():
        return "notchpay"
    return "simulated"


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 9 and digits.startswith("6"):
        digits = "237" + digits
    if not re.fullmatch(r"2376\d{8}", digits):
        raise PaymentError("Enter a valid Cameroon mobile number (6XX XX XX XX)")
    return digits


# ---------- CamPay ----------
def _campay_base() -> str:
    return os.environ.get("CAMPAY_BASE_URL", "https://demo.campay.net/api").rstrip("/")


async def _campay_headers(c: httpx.AsyncClient) -> dict:
    r = await c.post(f"{_campay_base()}/token/", json={
        "username": os.environ["CAMPAY_APP_USERNAME"], "password": os.environ["CAMPAY_APP_PASSWORD"],
    })
    if r.is_error:
        raise PaymentError("CamPay authentication failed — check the app keys")
    return {"Authorization": f"Token {r.json()['token']}", "Content-Type": "application/json"}


async def campay_collect(phone: str, external_ref: str) -> tuple[str, str]:
    async with httpx.AsyncClient(timeout=25) as c:
        r = await c.post(f"{_campay_base()}/collect/", headers=await _campay_headers(c), json={
            "amount": str(PRO_PRICE_XAF), "currency": "XAF", "from": phone,
            "description": "Wirebits Pro - 30 days", "external_reference": external_ref,
        })
    data = r.json() if r.content else {}
    if r.is_error or not data.get("reference"):
        raise PaymentError(data.get("message") or "CamPay could not start the payment")
    return data["reference"], data.get("ussd_code", "")


async def campay_status(ref: str) -> str:
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(f"{_campay_base()}/transaction/{ref}/", headers=await _campay_headers(c))
    if r.is_error:
        raise PaymentError("CamPay status check failed")
    s = str(r.json().get("status", "PENDING")).upper()
    return "successful" if s == "SUCCESSFUL" else "failed" if s == "FAILED" else "pending"


# ---------- Notch Pay ----------
def _notch_base() -> str:
    return os.environ.get("NOTCHPAY_API_BASE", "https://api.notchpay.co").rstrip("/")


def _notch_headers() -> dict:
    return {"Authorization": os.environ["NOTCHPAY_PUBLIC_KEY"], "Content-Type": "application/json",
            "Accept": "application/json"}


async def notch_collect(phone: str, network: str, ref: str, name: str, email: str) -> str:
    channel = "cm.mtn" if network == "MTN" else "cm.orange"
    async with httpx.AsyncClient(timeout=25) as c:
        r = await c.post(f"{_notch_base()}/payments", headers=_notch_headers(), json={
            "amount": PRO_PRICE_XAF, "currency": "XAF", "reference": ref,
            "customer": {"name": name, "phone": f"+{phone}", "email": email},
            "description": "Wirebits Pro - 30 days", "locked_channel": channel, "locked_country": "CM",
        })
        data = r.json() if r.content else {}
        if r.is_error:
            raise PaymentError(data.get("message") or "Notch Pay could not start the payment")
        notch_ref = (data.get("transaction") or {}).get("reference") or ref
        r2 = await c.post(f"{_notch_base()}/payments/{notch_ref}", headers=_notch_headers(),
                          json={"channel": channel, "data": {"phone": f"+{phone}"}})
        if r2.is_error:
            d2 = r2.json() if r2.content else {}
            raise PaymentError(d2.get("message") or "Notch Pay could not send the payment prompt")
    return notch_ref


async def notch_status(ref: str) -> str:
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(f"{_notch_base()}/payments/{ref}", headers=_notch_headers())
    if r.is_error:
        raise PaymentError("Notch Pay status check failed")
    data = r.json()
    s = str((data.get("transaction") or data).get("status", "pending")).lower()
    return "successful" if s == "complete" else "failed" if s in ("failed", "canceled", "expired") else "pending"


async def provider_status(provider: str, ref: str) -> str:
    return await (campay_status(ref) if provider == "campay" else notch_status(ref))
