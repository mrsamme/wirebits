"""Password hashing, JWT session cookie, and the profile dependencies (tenant boundary).

session_profile  -> the logged-in account (owner identity, subscription, linking).
current_profile  -> the kiosk whose data is being read/written. Equals the logged-in account unless the
                    request carries X-Kiosk-Id for a kiosk linked to this owner; acting owners may only
                    read (GET) and record transactions (POST /api/transactions).
"""

import hashlib
import hmac
import os
import secrets
from datetime import timedelta

import jwt
from fastapi import HTTPException, Request, Response

from lib.db import db
from models.schemas import Profile, now_utc

COOKIE_NAME = "kf_session"
SESSION_DAYS = 7
ACT_HEADER = "x-kiosk-id"
ACT_ALLOWED_WRITES = {("POST", "/api/transactions")}
# Attendants (PIN login) run daily operations only: no owner tools, billing, rates, alerts or profile edits.
STAFF_BLOCKED_PREFIXES = ("/api/owner", "/api/subscription", "/api/account")
STAFF_BLOCKED_WRITES = {"/api/rates", "/api/floats/alerts", "/api/profile", "/api/ingest/token", "/api/account"}
_ALGO = "HS256"


def _secret() -> str:
    return os.environ["JWT_SECRET"]


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 240_000).hex()
    return f"pbkdf2${salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
    except ValueError:
        return False
    check = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 240_000).hex()
    return hmac.compare_digest(check, digest)


def set_session(response: Response, profile_id: str, staff_id: str | None = None, ver: int = 0) -> None:
    # `ver` = users.session_ver; bumping it (password reset/change) signs out every older session.
    claims = {"sub": profile_id, "ver": ver, "exp": now_utc() + timedelta(days=1 if staff_id else SESSION_DAYS)}
    if staff_id:
        claims["staff"] = staff_id
    token = jwt.encode(claims, _secret(), algorithm=_ALGO)
    response.set_cookie(
        COOKIE_NAME, token, httponly=True, secure=True, samesite="lax",
        max_age=SESSION_DAYS * 86400, path="/",
    )


def clear_session(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, samesite="lax", httponly=True)


async def load_profile(pid: str) -> Profile | None:
    doc = await db.profiles.find_one({"id": pid}, {"_id": 0})
    if not doc:
        return None
    # Lazy downgrade when a Pro period has lapsed.
    if doc.get("subscription_status") == "pro" and doc.get("pro_until") and doc["pro_until"] < now_utc():
        await db.profiles.update_one({"id": doc["id"]}, {"$set": {"subscription_status": "free"}})
        doc["subscription_status"] = "free"
    return Profile(**doc)


async def session_profile(request: Request) -> Profile:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, _secret(), algorithms=[_ALGO])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Session expired")
    p = await load_profile(payload.get("sub", ""))
    if not p:
        raise HTTPException(status_code=401, detail="Account not found")
    u = await db.users.find_one({"id": p.id}, {"_id": 0, "session_ver": 1})
    if payload.get("ver", 0) != (u or {}).get("session_ver", 0):
        raise HTTPException(status_code=401, detail="Session expired")
    request.state.actor = p.operator_name
    request.state.staff_id = None
    await _touch(p.id)
    staff_id = payload.get("staff")
    if staff_id:
        a = await db.attendants.find_one({"id": staff_id, "kiosk_id": p.id, "active": True})
        if not a:
            raise HTTPException(status_code=401, detail="Attendant access was removed")
        path, method = request.url.path, request.method
        if path.startswith(STAFF_BLOCKED_PREFIXES) or (method != "GET" and path in STAFF_BLOCKED_WRITES):
            raise HTTPException(status_code=403, detail="Attendants cannot change this — ask the owner")
        request.state.actor = a["name"]
        request.state.staff_id = a["id"]
        p = p.model_copy(update={"staff_name": a["name"]})
    return p


async def current_profile(request: Request) -> Profile:
    me = await session_profile(request)
    kid = request.headers.get(ACT_HEADER)
    if not kid or kid == me.id:
        return me
    if not await db.owner_links.find_one({"owner_id": me.id, "kiosk_id": kid}):
        raise HTTPException(status_code=403, detail="This kiosk is not linked to your account")
    if request.method != "GET" and (request.method, request.url.path) not in ACT_ALLOWED_WRITES:
        raise HTTPException(status_code=403, detail="Owners can only view and record transactions for linked kiosks")
    kiosk = await load_profile(kid)
    if not kiosk:
        raise HTTPException(status_code=404, detail="Kiosk not found")
    request.state.actor = f"{me.operator_name} (owner)"
    return kiosk


async def _touch(profile_id: str) -> None:
    """Record activity for the admin 'online now' count — at most one write per minute per account."""
    now = now_utc()
    await db.profiles.update_one(
        {"id": profile_id, "$or": [{"last_seen_at": {"$exists": False}}, {"last_seen_at": {"$lt": now - timedelta(seconds=60)}}]},
        {"$set": {"last_seen_at": now}},
    )


def is_admin(profile: Profile) -> bool:
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}
    return not profile.staff_name and profile.email.lower() in admins


async def admin_profile(request: Request) -> Profile:
    p = await session_profile(request)
    if not is_admin(p):
        raise HTTPException(status_code=403, detail="Admins only")
    return p


async def session_ver(user_id: str) -> int:
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "session_ver": 1})
    return (u or {}).get("session_ver", 0)
