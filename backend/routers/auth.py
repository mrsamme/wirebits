from fastapi import APIRouter, Depends, HTTPException, Response
from pymongo.errors import DuplicateKeyError

from lib.auth import clear_session, hash_password, session_profile, set_session, verify_password
from lib.db import db
from models.schemas import FloatBalance, LoginIn, Profile, ProfileUpdate, SignupIn, new_id, now_utc

router = APIRouter(tags=["auth"])

FLOAT_TYPES = ["Physical_Cash", "MTN_MoMo_Float", "Orange_Money_Float"]


async def create_account(body: SignupIn) -> Profile:
    """Creates user + profile + 3 empty floats. Used by signup and by owners creating kiosk accounts."""
    email = body.email.lower()
    pid = new_id()
    try:
        await db.users.insert_one({"id": pid, "email": email, "password_hash": hash_password(body.password)})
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


@router.post("/auth/signup", response_model=Profile)
async def signup(body: SignupIn, response: Response):
    profile = await create_account(body)
    set_session(response, profile.id)
    return profile


@router.post("/auth/login", response_model=Profile)
async def login(body: LoginIn, response: Response):
    user = await db.users.find_one({"email": body.email.lower()})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    doc = await db.profiles.find_one({"id": user["id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=401, detail="Account not found")
    set_session(response, user["id"])
    return Profile(**doc)


@router.post("/auth/logout")
async def logout(response: Response):
    clear_session(response)
    return {"ok": True}


@router.get("/auth/me", response_model=Profile)
async def me(profile: Profile = Depends(session_profile)):
    return profile


@router.patch("/profile", response_model=Profile)
async def update_profile(body: ProfileUpdate, profile: Profile = Depends(session_profile)):
    changes = body.model_dump(exclude_none=True)
    if changes:
        await db.profiles.update_one({"id": profile.id}, {"$set": changes})
    return profile.model_copy(update=changes)
