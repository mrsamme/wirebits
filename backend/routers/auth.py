import csv
import io
import zipfile

import hashlib
import hmac
import logging
import os
import secrets
from html import escape

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pymongo.errors import DuplicateKeyError

from lib.auth import clear_session, hash_password, is_admin, session_profile, session_ver, set_session, verify_password
from lib.db import db
from datetime import timedelta

from lib.security_mail import hash_token, note_device, send_verification
from models.schemas import VerificationSent, VerifyEmailIn, TwoFactorChallenge, TwoFactorResendIn, TwoFactorVerifyIn, ChangePasswordIn, DeleteAccountIn, ForgotIn, ResetIn, FloatBalance, LoginIn, Profile, ProfileUpdate, SignupIn, StaffLoginIn, new_id, now_utc

router = APIRouter(tags=["auth"])

FLOAT_TYPES = ["Physical_Cash", "MTN_MoMo_Float", "Orange_Money_Float"]


async def create_account(body: SignupIn, verified: bool = True) -> Profile:
    """Creates user + profile + 3 empty floats. Used by signup (unverified until the email link is opened)
    and by owners creating kiosk accounts (vouched for by the owner)."""
    email = body.email.lower()
    pid = new_id()
    try:
        await db.users.insert_one({"id": pid, "email": email, "password_hash": hash_password(body.password),
                                   "email_verified": verified})
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Email already registered")
    profile = Profile(
        id=pid, email=email, business_name=body.business_name, operator_name=body.operator_name,
        phone_number=body.phone_number, city_region=body.city_region, created_at=now_utc(),
    )
    doc = profile.model_dump()
    doc.pop("invite_code")  # absent (not null) so the partial unique index ignores it
    await db.profiles.insert_one(doc)
    await db.floats.insert_many([FloatBalance(profile_id=pid, float_type=t).model_dump() for t in FLOAT_TYPES])
    return profile


@router.post("/auth/signup", response_model=VerificationSent)
async def signup(body: SignupIn, request: Request, background: BackgroundTasks, lang: str = "fr"):
    """No session yet: the account can be used once the emailed confirmation link is opened."""
    profile = await create_account(body, verified=False)
    await send_verification(profile.id, profile.email, _app_origin(request), "en" if lang == "en" else "fr", background)
    return VerificationSent(email=profile.email)


@router.post("/auth/verify-email", response_model=Profile)
async def verify_email(body: VerifyEmailIn, request: Request, response: Response, background: BackgroundTasks):
    now = now_utc()
    rec = await db.email_verifications.find_one_and_update(
        {"token_hash": hash_token(body.token), "used": False, "expires_at": {"$gt": now}},
        {"$set": {"used": True, "used_at": now}}, projection={"_id": 0})
    if not rec:
        raise HTTPException(status_code=400, detail="VERIFY_LINK_INVALID")
    await db.users.update_one({"id": rec["user_id"]}, {"$set": {"email_verified": True}})
    doc = await db.profiles.find_one({"id": rec["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=400, detail="VERIFY_LINK_INVALID")
    set_session(response, rec["user_id"], ver=await session_ver(rec["user_id"]))
    await note_device(request, response, rec["user_id"], doc["email"], "fr", _app_origin(request), background)
    return Profile(**doc)


@router.post("/auth/verify-email/resend")
async def resend_verification(body: ForgotIn, request: Request, background: BackgroundTasks):
    """Same answer for every email, so it can't be used to discover accounts."""
    email = body.email.lower()
    user = await db.users.find_one({"email": email}, {"_id": 0, "id": 1, "email_verified": 1})
    since = now_utc() - timedelta(hours=1)
    if user and user.get("email_verified") is False and await db.email_verifications.count_documents(
            {"user_id": user["id"], "created_at": {"$gte": since}}) < 3:
        await send_verification(user["id"], email, _app_origin(request), body.lang, background)
    return {"ok": True}


@router.post("/auth/login", response_model=Profile | TwoFactorChallenge)
async def login(body: LoginIn, request: Request, response: Response, background: BackgroundTasks):
    user = await db.users.find_one({"email": body.email.lower()})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.get("email_verified") is False:  # accounts created before this check have no field and stay usable
        raise HTTPException(status_code=403, detail="EMAIL_NOT_VERIFIED")
    doc = await db.profiles.find_one({"id": user["id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=401, detail="Account not found")
    profile = Profile(**doc)
    if await needs_two_factor(profile):
        return await _start_challenge(user["id"], profile.email, body.lang, background)
    set_session(response, user["id"], ver=user.get("session_ver", 0))
    await note_device(request, response, user["id"], profile.email, body.lang, _app_origin(request), background)
    return profile


# ---- Two-step sign-in: owners and admins get a 6-digit code by email after the password ----
CODE_TTL = timedelta(minutes=10)
CODE_MAX_TRIES = 5
CODE_MAX_SENDS = 3
_CODE_TXT = {
    "fr": ("Votre code de connexion Wirebits", "Voici votre code pour terminer la connexion à",
           "Il est valable 10 minutes. Si vous n'essayez pas de vous connecter, changez votre mot de passe."),
    "en": ("Your Wirebits sign-in code", "Here is your code to finish signing in to",
           "It works for 10 minutes. If you are not trying to sign in, change your password."),
}


async def needs_two_factor(profile: Profile) -> bool:
    return is_admin(profile) or bool(await db.owner_links.find_one({"owner_id": profile.id}, {"_id": 1}))


def _aware(dt):
    """Mongo returns naive UTC datetimes; make them comparable with now_utc()."""
    return dt if dt.tzinfo else dt.replace(tzinfo=now_utc().tzinfo)


def _code_hash(challenge_id: str, code: str) -> str:
    return hashlib.sha256(f"{challenge_id}:{code}".encode()).hexdigest()


def _mask(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:2]}{'•' * max(1, len(name) - 2)}@{domain}"


async def _send_code(email: str, code: str, lang: str) -> None:
    from lib.email import send_email
    subject, intro, foot = _CODE_TXT[lang]
    html = (
        '<table role="presentation" width="100%" style="background:#F6F8FA;padding:24px 0;font-family:Arial,sans-serif">'
        '<tr><td align="center"><table role="presentation" width="520" style="max-width:520px;background:#FFFFFF;'
        'border-radius:12px;border:1px solid #E8ECEF"><tr><td style="padding:24px">'
        '<div style="font-size:12px;letter-spacing:1px;color:#5D6D7E">WIREBITS</div>'
        f'<div style="font-size:20px;font-weight:bold;color:#1B2631;margin-top:4px">{escape(subject)}</div>'
        f'<p style="font-size:14px;color:#1B2631;margin-top:14px">{escape(intro)} <b>{escape(email)}</b> :</p>'
        f'<div style="font-family:Courier New,monospace;font-size:34px;font-weight:bold;letter-spacing:8px;color:#1B2631;'
        f'background:#F6F8FA;border-radius:8px;padding:14px;text-align:center;margin:18px 0">{code}</div>'
        f'<p style="font-size:12px;color:#5D6D7E">{escape(foot)}</p>'
        '</td></tr></table></td></tr></table>'
    )
    try:
        await send_email(to=email, subject=f"{subject}: {code}", html=html)
    except Exception as e:  # noqa: BLE001
        logger.error(f"Sign-in code email failed: {e}")


async def _start_challenge(user_id: str, email: str, lang: str, background: BackgroundTasks) -> TwoFactorChallenge:
    cid = secrets.token_urlsafe(18)
    code = f"{secrets.randbelow(10**6):06d}"
    await db.login_challenges.delete_many({"user_id": user_id})  # one pending sign-in per account
    await db.login_challenges.insert_one({"id": cid, "user_id": user_id, "email": email, "lang": lang,
                                          "code_hash": _code_hash(cid, code), "tries": 0, "sends": 1,
                                          "last_sent_at": now_utc(), "expires_at": now_utc() + CODE_TTL})
    background.add_task(_send_code, email, code, lang)
    return TwoFactorChallenge(challenge_id=cid, email_hint=_mask(email))


@router.post("/auth/login/verify", response_model=Profile)
async def verify_code(body: TwoFactorVerifyIn, request: Request, response: Response, background: BackgroundTasks):
    ch = await db.login_challenges.find_one({"id": body.challenge_id}, {"_id": 0})
    if not ch or _aware(ch["expires_at"]) < now_utc():
        raise HTTPException(status_code=400, detail="CODE_EXPIRED")
    if not hmac.compare_digest(ch["code_hash"], _code_hash(body.challenge_id, body.code)):
        tries = ch["tries"] + 1
        if tries >= CODE_MAX_TRIES:
            await db.login_challenges.delete_one({"id": body.challenge_id})
            raise HTTPException(status_code=400, detail="CODE_EXPIRED")
        await db.login_challenges.update_one({"id": body.challenge_id}, {"$set": {"tries": tries}})
        raise HTTPException(status_code=401, detail="Wrong code")
    await db.login_challenges.delete_one({"id": body.challenge_id})
    doc = await db.profiles.find_one({"id": ch["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=400, detail="CODE_EXPIRED")
    set_session(response, ch["user_id"], ver=await session_ver(ch["user_id"]))
    await note_device(request, response, ch["user_id"], doc["email"], ch.get("lang", "fr"), _app_origin(request), background)
    return Profile(**doc)


@router.post("/auth/login/resend")
async def resend_code(body: TwoFactorResendIn, background: BackgroundTasks):
    ch = await db.login_challenges.find_one({"id": body.challenge_id}, {"_id": 0})
    if not ch:
        raise HTTPException(status_code=400, detail="CODE_EXPIRED")
    last = _aware(ch["last_sent_at"])
    if ch["sends"] >= CODE_MAX_SENDS:
        raise HTTPException(status_code=429, detail="Too many codes — log in again")
    if (now_utc() - last).total_seconds() < 30:
        raise HTTPException(status_code=429, detail="Wait 30 seconds before asking for a new code")
    code = f"{secrets.randbelow(10**6):06d}"
    await db.login_challenges.update_one({"id": body.challenge_id}, {
        "$set": {"code_hash": _code_hash(body.challenge_id, code), "tries": 0, "last_sent_at": now_utc(),
                 "expires_at": now_utc() + CODE_TTL}, "$inc": {"sends": 1}})
    background.add_task(_send_code, ch["email"], code, ch.get("lang", "fr"))
    return {"ok": True}


@router.post("/auth/staff-login", response_model=Profile)
async def staff_login(body: StaffLoginIn, response: Response):
    code = body.kiosk_code.strip().upper()
    lock = await db.staff_login_attempts.find_one({"code": code})
    now = now_utc()
    if lock and lock.get("locked_until") and lock["locked_until"] > now:
        raise HTTPException(status_code=429, detail="Too many wrong PINs. Try again in 10 minutes.")
    kiosk = await db.profiles.find_one({"staff_code": code}, {"_id": 0})
    match = None
    if kiosk:
        async for a in db.attendants.find({"kiosk_id": kiosk["id"], "active": True}):
            if verify_password(body.pin, a["pin_hash"]):
                match = a
                break
    if not match:
        fails = (lock or {}).get("fails", 0) + 1
        upd = {"fails": 0, "locked_until": now + timedelta(minutes=10)} if fails >= 5 else {"fails": fails, "locked_until": None}
        await db.staff_login_attempts.update_one({"code": code}, {"$set": upd}, upsert=True)
        raise HTTPException(status_code=401, detail="Wrong kiosk code or PIN")
    await db.staff_login_attempts.delete_one({"code": code})
    set_session(response, kiosk["id"], staff_id=match["id"], ver=await session_ver(kiosk["id"]))
    return Profile(**kiosk).model_copy(update={"staff_name": match["name"]})


@router.post("/auth/logout")
async def logout(response: Response):
    clear_session(response)
    return {"ok": True}


@router.get("/auth/me", response_model=Profile)
async def me(profile: Profile = Depends(session_profile)):
    return profile.model_copy(update={"is_admin": is_admin(profile)})


@router.patch("/profile", response_model=Profile)
async def update_profile(body: ProfileUpdate, profile: Profile = Depends(session_profile)):
    changes = body.model_dump(exclude_none=True)
    if changes:
        await db.profiles.update_one({"id": profile.id}, {"$set": changes})
    return profile.model_copy(update=changes)


@router.delete("/account")
async def delete_account(body: DeleteAccountIn, response: Response, profile: Profile = Depends(session_profile)):
    """Permanently erase the signed-in account and everything it owns. Linked kiosks keep their own data;
    only the owner link is removed. Attendants are blocked from this route by the staff guard."""
    user = await db.users.find_one({"id": profile.id})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Wrong password")
    pid = profile.id
    for coll in ("transactions", "floats", "float_movements", "eod_closings", "sms_inbox", "sms_gaps", "payments"):
        await db[coll].delete_many({"profile_id": pid})
    await db.attendants.delete_many({"kiosk_id": pid})
    await db.owner_links.delete_many({"$or": [{"owner_id": pid}, {"kiosk_id": pid}]})
    await db.profiles.delete_one({"id": pid})
    await db.users.delete_one({"id": pid})
    clear_session(response)
    return {"ok": True}


def _csv(header: list[str], rows: list[list]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return buf.getvalue()


@router.get("/account/export")
async def export_account(profile: Profile = Depends(session_profile)):
    """One zip with every transaction, closing and flagged SMS gap of the signed-in account (free and Pro)."""
    pid = profile.id
    txs = await db.transactions.find({"profile_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(None)
    eods = await db.eod_closings.find({"profile_id": pid}, {"_id": 0}).sort("closing_date", 1).to_list(None)
    gaps = await db.sms_gaps.find({"profile_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(None)
    ts = lambda d: d.strftime("%Y-%m-%d %H:%M") if d else ""  # noqa: E731
    z = io.BytesIO()
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("transactions.csv", _csv(
            ["Date (UTC)", "Source", "Network", "Type", "Provider", "Customer phone", "Account/Meter", "Reference",
             "Amount (XAF)", "Fee (XAF)", "Commission (XAF)", "Note", "Recorded by"],
            [[ts(d["created_at"]), d.get("source", "manual"), d["network"], d["transaction_type"], d["provider"],
              d.get("customer_phone", ""), d.get("account_number", ""), d["reference_code"], d["amount"],
              d["fee_charged"], d["commission_earned"], d.get("note", ""), d.get("recorded_by", "")] for d in txs]))
        zf.writestr("closings.csv", _csv(
            ["Date", "Opening cash", "Deposits in", "Withdrawals out", "Expected cash", "Counted cash",
             "Discrepancy", "Status", "Closed by", "SMS gaps", "Notes"],
            [[d["closing_date"], d["opening_cash"], d["cash_deposits_in"], d["cash_withdrawals_out"],
              d["expected_closing_cash"], d["actual_counted_cash"], d["discrepancy_shortage"], d["status"],
              d.get("closed_by", ""), d.get("sms_gap_count", 0), d.get("notes", "")] for d in eods]))
        zf.writestr("sms_gaps.csv", _csv(
            ["Date (UTC)", "Network", "Reference", "Expected", "Operator balance", "Difference", "Explained", "Note", "Explained by"],
            [[ts(d["created_at"]), d["network"], d["reference_code"], d["expected"], d["reported"], d["diff"],
              "yes" if d.get("resolved") else "no", d.get("note", ""), d.get("resolved_by", "")] for d in gaps]))
    name = f"wirebits-{profile.business_name}-{now_utc().strftime('%Y%m%d')}".replace(" ", "_").replace('"', "")
    return StreamingResponse(iter([z.getvalue()]), media_type="application/zip",
                             headers={"Content-Disposition": f'attachment; filename="{name}.zip"'})


# ---- Password reset (email link, 1 hour, single use) ----
logger = logging.getLogger(__name__)
RESET_TTL = timedelta(hours=1)
RESET_PER_HOUR = 3
_RESET_TXT = {
    "fr": ("Réinitialiser votre mot de passe Wirebits", "Vous avez demandé à choisir un nouveau mot de passe pour",
           "Choisir un nouveau mot de passe", "Ce lien est valable 1 heure et ne fonctionne qu'une fois. "
           "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas."),
    "en": ("Reset your Wirebits password", "You asked to choose a new password for",
           "Choose a new password", "This link works for 1 hour and only once. "
           "If you didn't ask for this, ignore this email — your password stays the same."),
}


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _app_origin(request: Request) -> str:
    """Base URL for the link, taken from the public host the request came in on (the ingress routes by host, so a
    forged Host never reaches this app). APP_URL is only a last resort, because it points at the preview site."""
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host", "")).split(",")[0].strip()
    name = host.split(":")[0]
    if "." in name and name != "localhost" and not name.replace(".", "").isdigit():
        return f"https://{host}"
    return os.environ.get("APP_URL", "").rstrip("/")


async def _send_reset(email: str, link: str, lang: str) -> None:
    from lib.email import send_email  # local import: email key is only needed when a reset is requested
    subject, intro, button, foot = _RESET_TXT[lang]
    html = (
        '<table role="presentation" width="100%" style="background:#F6F8FA;padding:24px 0;font-family:Arial,sans-serif">'
        '<tr><td align="center"><table role="presentation" width="520" style="max-width:520px;background:#FFFFFF;'
        'border-radius:12px;border:1px solid #E8ECEF"><tr><td style="padding:24px">'
        '<div style="font-size:12px;letter-spacing:1px;color:#5D6D7E">WIREBITS</div>'
        f'<div style="font-size:20px;font-weight:bold;color:#1B2631;margin-top:4px">{escape(subject)}</div>'
        f'<p style="font-size:14px;color:#1B2631;margin-top:14px">{escape(intro)} <b>{escape(email)}</b>.</p>'
        f'<p style="margin:22px 0"><a href="{escape(link)}" style="background:#F4C430;color:#1B2631;padding:12px 20px;'
        f'border-radius:8px;text-decoration:none;font-weight:bold">{escape(button)}</a></p>'
        f'<p style="font-size:12px;color:#5D6D7E">{escape(foot)}</p>'
        '</td></tr></table></td></tr></table>'
    )
    try:
        await send_email(to=email, subject=subject, html=html)
    except Exception as e:  # noqa: BLE001
        logger.error(f"Reset email failed: {e}")


@router.post("/auth/forgot")
async def forgot_password(body: ForgotIn, request: Request, background: BackgroundTasks):
    """Always the same answer, so the form never reveals which emails have an account."""
    email = body.email.lower()
    since = now_utc() - timedelta(hours=1)
    recent = await db.password_resets.count_documents({"email": email, "created_at": {"$gte": since}})
    user = await db.users.find_one({"email": email}, {"_id": 0, "id": 1})
    origin = _app_origin(request)
    if user and recent < RESET_PER_HOUR and origin.startswith("https://"):
        token = secrets.token_urlsafe(32)
        # A new link cancels older ones; they're kept (marked used) so the hourly limit still counts them.
        await db.password_resets.update_many({"user_id": user["id"], "used": False}, {"$set": {"used": True, "cancelled": True}})
        await db.password_resets.insert_one({"token_hash": _hash_token(token), "user_id": user["id"], "email": email,
                                             "used": False, "origin": origin, "created_at": now_utc(), "expires_at": now_utc() + RESET_TTL})
        background.add_task(_send_reset, email, f"{origin}/reset-password?token={token}", body.lang)
    elif user and recent >= RESET_PER_HOUR:
        logger.warning("Password reset rate limit reached")
    return {"ok": True}


@router.post("/auth/reset", response_model=Profile)
async def reset_password(body: ResetIn, request: Request, response: Response, background: BackgroundTasks):
    now = now_utc()
    rec = await db.password_resets.find_one_and_update(
        {"token_hash": _hash_token(body.token), "used": False, "expires_at": {"$gt": now}},
        {"$set": {"used": True, "used_at": now}}, projection={"_id": 0},
    )
    if not rec:
        raise HTTPException(status_code=400, detail="RESET_LINK_INVALID")
    uid = rec["user_id"]
    res = await db.users.find_one_and_update(
        {"id": uid}, {"$set": {"password_hash": hash_password(body.password)}, "$inc": {"session_ver": 1}},
        projection={"_id": 0, "session_ver": 1}, return_document=True,
    )
    doc = await db.profiles.find_one({"id": uid}, {"_id": 0})
    if not res or not doc:
        raise HTTPException(status_code=400, detail="RESET_LINK_INVALID")
    await db.password_resets.update_many({"user_id": uid, "used": False}, {"$set": {"used": True, "cancelled": True}})
    await db.users.update_one({"id": uid}, {"$set": {"email_verified": True}})  # the reset link proves the address
    set_session(response, uid, ver=res["session_ver"])
    await note_device(request, response, uid, doc["email"], "fr", _app_origin(request), background)
    return Profile(**doc)


@router.post("/account/password")
async def change_password(body: ChangePasswordIn, response: Response, profile: Profile = Depends(session_profile)):
    user = await db.users.find_one({"id": profile.id})
    if not user or not verify_password(body.current_password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Current password is wrong")
    res = await db.users.find_one_and_update(
        {"id": profile.id}, {"$set": {"password_hash": hash_password(body.new_password)}, "$inc": {"session_ver": 1}},
        projection={"_id": 0, "session_ver": 1}, return_document=True,
    )
    set_session(response, profile.id, ver=res["session_ver"])  # this device stays signed in, others are signed out
    return {"ok": True}
