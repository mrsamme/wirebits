"""Password hashing, JWT session cookie, and the current-profile dependency (tenant boundary)."""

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


def set_session(response: Response, profile_id: str) -> None:
    token = jwt.encode(
        {"sub": profile_id, "exp": now_utc() + timedelta(days=SESSION_DAYS)}, _secret(), algorithm=_ALGO
    )
    response.set_cookie(
        COOKIE_NAME, token, httponly=True, secure=True, samesite="lax",
        max_age=SESSION_DAYS * 86400, path="/",
    )


def clear_session(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, samesite="lax", httponly=True)


async def current_profile(request: Request) -> Profile:
    """Every tenant-scoped route depends on this; all queries filter by the returned profile.id."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, _secret(), algorithms=[_ALGO])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Session expired")
    doc = await db.profiles.find_one({"id": payload.get("sub")}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=401, detail="Account not found")
    # Lazy downgrade when a Pro period has lapsed.
    if doc.get("subscription_status") == "pro" and doc.get("pro_until") and doc["pro_until"] < now_utc():
        await db.profiles.update_one({"id": doc["id"]}, {"$set": {"subscription_status": "free"}})
        doc["subscription_status"] = "free"
    return Profile(**doc)
