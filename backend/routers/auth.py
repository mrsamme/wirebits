import csv
import io
import zipfile

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import StreamingResponse
from pymongo.errors import DuplicateKeyError

from lib.auth import clear_session, hash_password, is_admin, session_profile, set_session, verify_password
from lib.db import db
from datetime import timedelta

from models.schemas import DeleteAccountIn, FloatBalance, LoginIn, Profile, ProfileUpdate, SignupIn, StaffLoginIn, new_id, now_utc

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
    set_session(response, kiosk["id"], staff_id=match["id"])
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
