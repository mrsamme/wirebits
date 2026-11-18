import hashlib
import hmac
import json
import os
import secrets
from datetime import timedelta

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import load_profile, session_profile
from lib.db import db
from lib.payments import PaymentError, normalize_phone, notch_collect, campay_collect, provider_mode, provider_status
from models.schemas import CheckoutIn, CheckoutOut, Payment, PaymentConfig, Profile, now_utc

router = APIRouter(tags=["subscription"])


async def activate(payment_id: str) -> None:
    """Idempotent: only the pending→successful transition extends Pro by 30 days."""
    pay = await db.payments.find_one_and_update(
        {"id": payment_id, "status": "pending"}, {"$set": {"status": "successful", "updated_at": now_utc()}}
    )
    if pay:
        await extend_pro(pay["profile_id"])


async def extend_pro(profile_id: str) -> None:
    p = await load_profile(profile_id)
    if not p:
        return
    base = p.pro_until if p.subscription_status == "pro" and p.pro_until else now_utc()
    await db.profiles.update_one({"id": p.id}, {"$set": {"subscription_status": "pro", "pro_until": base + timedelta(days=30)}})


async def refresh(pay: dict) -> dict:
    if pay["status"] == "pending" and pay.get("provider") in ("campay", "notchpay") and pay.get("provider_ref"):
        try:
            st = await provider_status(pay["provider"], pay["provider_ref"])
        except PaymentError:
            return pay
        if st == "successful":
            await activate(pay["id"])
        elif st == "failed":
            await db.payments.update_one({"id": pay["id"], "status": "pending"}, {"$set": {"status": "failed"}})
        pay = await db.payments.find_one({"id": pay["id"]}, {"_id": 0})
    return pay


@router.get("/subscription/config", response_model=PaymentConfig)
async def config(_: Profile = Depends(session_profile)):
    mode = provider_mode()
    return PaymentConfig(mode=mode, test_mode=mode == "simulated" or (
        mode == "campay" and "demo." in os.environ.get("CAMPAY_BASE_URL", "https://demo.campay.net/api")
    ) or (mode == "notchpay" and "test" in os.environ.get("NOTCHPAY_PUBLIC_KEY", "")))


@router.post("/subscription/checkout", response_model=CheckoutOut)
async def checkout(body: CheckoutIn, profile: Profile = Depends(session_profile)):
    mode = provider_mode()
    if mode == "simulated":
        pay = Payment(profile_id=profile.id, network=body.network, phone=body.phone.strip(), status="successful",
                      provider="simulated", reference=f"{'MP' if body.network == 'MTN' else 'OM'}{secrets.token_hex(5).upper()}")
        await db.payments.insert_one(pay.model_dump())
        await extend_pro(profile.id)
    else:
        try:
            phone = normalize_phone(body.phone)
            ref = f"WB-{secrets.token_hex(6).upper()}"
            if mode == "campay":
                provider_ref, ussd = await campay_collect(phone, ref)
            else:
                provider_ref, ussd = await notch_collect(phone, body.network, ref, profile.operator_name, profile.email), ""
        except PaymentError as e:
            raise HTTPException(status_code=400 if "valid" in str(e) else 502, detail=str(e))
        pay = Payment(profile_id=profile.id, network=body.network, phone=phone, status="pending", provider=mode,
                      provider_ref=provider_ref, reference=ref, ussd_code=ussd)
        await db.payments.insert_one(pay.model_dump())
    return CheckoutOut(profile=await load_profile(profile.id), payment=pay)  # type: ignore[arg-type]


@router.get("/subscription/payments/{payment_id}", response_model=CheckoutOut)
async def payment_status(payment_id: str, profile: Profile = Depends(session_profile)):
    pay = await db.payments.find_one({"id": payment_id, "profile_id": profile.id}, {"_id": 0})
    if not pay:
        raise HTTPException(status_code=404, detail="Payment not found")
    pay = await refresh(pay)
    return CheckoutOut(profile=await load_profile(profile.id), payment=Payment(**pay))  # type: ignore[arg-type]


@router.post("/subscription/cancel", response_model=Profile)
async def cancel(profile: Profile = Depends(session_profile)):
    await db.profiles.update_one({"id": profile.id}, {"$set": {"subscription_status": "free", "pro_until": None}})
    return profile.model_copy(update={"subscription_status": "free", "pro_until": None})


@router.get("/subscription/payments", response_model=list[Payment])
async def payments(profile: Profile = Depends(session_profile)):
    docs = await db.payments.find({"profile_id": profile.id}, {"_id": 0}).sort("created_at", -1).to_list(24)
    return [Payment(**d) for d in docs]


async def _webhook_refresh(provider: str, provider_ref: str) -> None:
    pay = await db.payments.find_one({"provider": provider, "provider_ref": provider_ref}, {"_id": 0})
    if pay:
        await refresh(pay)  # status always re-read from the provider, never trusted from the callback


@router.api_route("/webhooks/campay", methods=["GET", "POST"])
async def campay_webhook(request: Request):
    data = dict(request.query_params)
    if request.method == "POST":
        try:
            data.update(await request.json())
        except Exception:
            pass
    key = os.environ.get("CAMPAY_WEBHOOK_KEY")
    sig, ref = data.get("signature"), data.get("reference")
    if not key or not sig or not ref:
        raise HTTPException(status_code=400, detail="Missing webhook fields")
    try:
        jwt.decode(sig, key, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid signature")
    await _webhook_refresh("campay", ref)
    return {"received": True}


@router.post("/webhooks/notchpay")
async def notch_webhook(request: Request):
    raw = await request.body()
    key = os.environ.get("NOTCHPAY_WEBHOOK_HASH")
    sig = request.headers.get("x-notch-signature", "")
    if not key or not hmac.compare_digest(hmac.new(key.encode(), raw, hashlib.sha256).hexdigest(), sig.strip()):
        raise HTTPException(status_code=403, detail="Invalid signature")
    event = json.loads(raw or b"{}")
    tx = event.get("data") or event.get("transaction") or {}
    ref = tx.get("reference") or event.get("reference")
    if ref:
        await _webhook_refresh("notchpay", ref)
    return {"received": True}
