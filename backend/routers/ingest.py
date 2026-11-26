"""Automatic transaction import: SMS forwarding (works today) and an operator API feed (ready for MTN/Orange keys).

Each kiosk has a secret ingest token. The token in the URL is the only credential, and it maps to exactly one kiosk,
so a forwarded message can never land in another tenant's books.
"""

import os
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import current_profile, session_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import local_day_bounds
from lib.sms_parser import parse_sms
from lib.rates import FLOAT_FOR_NETWORK
from models.schemas import (
    FloatMovement, GapResolveIn, OwnerGap, SmsGap, ApiTxIn, IngestResult, IngestSettings, InboxItem, OperatorStatus, Profile, SmsIn, SmsPreview, TransactionCreate,
    new_id, now_utc,
)
from routers.transactions import record_transaction

router = APIRouter(tags=["ingest"])

OPERATORS = {
    "MTN": (["MTN_MOMO_SUBSCRIPTION_KEY", "MTN_MOMO_API_USER", "MTN_MOMO_API_KEY", "MTN_MOMO_TARGET_ENV"],
            "MTN Cameroon partner approval for agent transaction notifications (MoMo Open API go-live + callback URL whitelisting)"),
    "Orange": (["ORANGE_CLIENT_ID", "ORANGE_CLIENT_SECRET", "ORANGE_MERCHANT_KEY"],
               "Orange Cameroon partner approval for Orange Money agent API access (Orange Developer portal + callback URL)"),
}


def operator_status() -> list[OperatorStatus]:
    out = []
    for net, (keys, approval) in OPERATORS.items():
        missing = [k for k in keys if not os.environ.get(k)]
        out.append(OperatorStatus(network=net, connected=not missing, missing_keys=missing, approval=approval))
    return out


async def _token_for(profile_id: str, rotate: bool = False) -> str:
    doc = await db.profiles.find_one({"id": profile_id}, {"_id": 0, "ingest_token": 1})
    token = (doc or {}).get("ingest_token")
    if rotate or not token:
        token = secrets.token_urlsafe(24)
        await db.profiles.update_one({"id": profile_id}, {"$set": {"ingest_token": token}})
    return token


async def _kiosk_by_token(token: str) -> dict:
    if len(token) < 20:
        raise HTTPException(status_code=404, detail="Unknown link")
    k = await db.profiles.find_one({"ingest_token": token}, {"_id": 0, "id": 1, "operator_name": 1})
    if not k:
        raise HTTPException(status_code=404, detail="Unknown link")
    return k


async def _sync_balance(kiosk_id: str, network: str, reported: int, ref: str) -> int | None:
    """Set the e-float to the operator's 'new balance'. A mismatch means an operation was missed; log it for the closing."""
    ftype = FLOAT_FOR_NETWORK[network]
    f = await db.floats.find_one({"profile_id": kiosk_id, "float_type": ftype}, {"_id": 0})
    expected = (f or {}).get("current_balance", 0)
    diff = reported - expected
    if diff == 0:
        return None
    await db.floats.update_one({"profile_id": kiosk_id, "float_type": ftype},
                               {"$set": {"current_balance": reported, "last_updated": now_utc()}}, upsert=True)
    await db.float_movements.insert_one(FloatMovement(
        profile_id=kiosk_id, kind="sync", to_type=ftype, amount=reported, note=f"SMS {ref}: {diff:+d} FCFA").model_dump())
    gap = SmsGap(network=network, expected=expected, reported=reported, diff=diff, reference_code=ref)
    await db.sms_gaps.insert_one({**gap.model_dump(), "profile_id": kiosk_id, "closing_date": today_iso()})
    from routers.alerts import check_low_floats  # local import avoids a router import cycle
    await check_low_floats(kiosk_id)
    return diff


async def _import(kiosk_id: str, body: TransactionCreate, *, source: str, sender: str, text: str,
                  created_at: datetime | None, new_balance: int | None = None) -> IngestResult:
    item = {"id": new_id(), "profile_id": kiosk_id, "source": source, "sender": sender[:60], "text": text[:1000],
            "received_at": now_utc(), "amount": body.amount, "transaction_type": body.transaction_type, "network": body.network}
    if await db.transactions.find_one({"profile_id": kiosk_id, "reference_code": body.reference_code}, {"_id": 1}):
        item.update(status="duplicate", reason="Already imported")
    else:
        tx = await record_transaction(kiosk_id, body, actor="SMS" if source == "sms" else "API", source=source, created_at=created_at)
        item.update(status="imported", transaction_id=tx.id)
        if new_balance is not None and body.network in FLOAT_FOR_NETWORK:
            item["gap"] = await _sync_balance(kiosk_id, body.network, new_balance, body.reference_code)
    await db.sms_inbox.insert_one(item)
    return IngestResult(status=item["status"], reason=item.get("reason", ""), transaction_id=item.get("transaction_id"))


async def _log_ignored(kiosk_id: str, source: str, sender: str, text: str, reason: str) -> IngestResult:
    await db.sms_inbox.insert_one({"id": new_id(), "profile_id": kiosk_id, "source": source, "sender": sender[:60],
                                   "text": text[:1000], "status": "ignored", "reason": reason, "received_at": now_utc()})
    return IngestResult(status="ignored", reason=reason)


async def _sms_payload(request: Request) -> tuple[str, str]:
    """Accept JSON or form bodies from common Android SMS-forwarder apps."""
    ctype = request.headers.get("content-type", "")
    try:
        data = await request.json() if "json" in ctype else dict(await request.form())
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Send JSON or form data with the SMS text")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Send JSON or form data with the SMS text")
    pick = lambda *keys: next((str(data[k]) for k in keys if data.get(k)), "")  # noqa: E731
    text = pick("text", "message", "msg", "body", "content", "sms")
    sender = pick("from", "sender", "phone", "number", "address", "title")
    if not text.strip():
        raise HTTPException(status_code=422, detail="SMS text is missing")
    return sender, text


@router.post("/ingest/sms/{token}", response_model=IngestResult)
async def ingest_sms(token: str, request: Request):
    k = await _kiosk_by_token(token)
    sender, text = await _sms_payload(request)
    parsed, reason = parse_sms(sender, text)
    if not parsed:
        return await _log_ignored(k["id"], "sms", sender, text, reason)
    body = TransactionCreate(**parsed.model_dump(exclude={"new_balance"}), note="Auto-import SMS")
    return await _import(k["id"], body, source="sms", sender=sender, text=text, created_at=None, new_balance=parsed.new_balance)


@router.post("/ingest/api/{token}", response_model=IngestResult)
async def ingest_api(token: str, body: ApiTxIn):
    k = await _kiosk_by_token(token)
    tx = TransactionCreate(network=body.network, transaction_type=body.transaction_type, amount=body.amount,
                           reference_code=body.reference_code, customer_phone=body.customer_phone,
                           commission_earned=body.commission_earned, note="Auto-import API")
    occurred = body.occurred_at.astimezone(timezone.utc) if body.occurred_at and body.occurred_at.tzinfo else None
    return await _import(k["id"], tx, source="api", sender=body.network, text=body.model_dump_json(), created_at=occurred)


@router.post("/webhooks/{operator}")
async def operator_webhook(operator: str):
    """Connection point for direct MTN / Orange callbacks. Disabled until the operator keys and approval exist."""
    net = {"mtn-momo": "MTN", "orange-money": "Orange"}.get(operator)
    if not net:
        raise HTTPException(status_code=404, detail="Not found")
    st = next(o for o in operator_status() if o.network == net)
    raise HTTPException(status_code=503, detail=f"{net} API not connected yet — missing: {', '.join(st.missing_keys) or 'payload mapping'}")


@router.post("/ingest/test-sms", response_model=SmsPreview)
async def test_sms(body: SmsIn, profile: Profile = Depends(current_profile)):
    """Preview how an SMS would be read — nothing is saved."""
    parsed, reason = parse_sms(body.sender, body.text)
    return SmsPreview(ok=parsed is not None, reason=reason, parsed=parsed)


async def _settings(profile_id: str, token: str) -> IngestSettings:
    docs = await db.sms_inbox.find({"profile_id": profile_id}, {"_id": 0, "profile_id": 0}).sort("received_at", -1).to_list(30)
    start, end = local_day_bounds(today_iso())
    n = await db.transactions.count_documents({"profile_id": profile_id, "source": {"$in": ["sms", "api"]},
                                               "created_at": {"$gte": start, "$lt": end}})
    return IngestSettings(token=token, sms_path=f"/api/ingest/sms/{token}", api_path=f"/api/ingest/api/{token}",
                          operators=operator_status(), inbox=[InboxItem(**d) for d in docs], imported_today=n)


@router.get("/ingest", response_model=IngestSettings)
async def get_ingest(profile: Profile = Depends(current_profile)):
    return await _settings(profile.id, await _token_for(profile.id))


@router.post("/ingest/token", response_model=IngestSettings)
async def rotate_token(profile: Profile = Depends(current_profile)):
    return await _settings(profile.id, await _token_for(profile.id, rotate=True))


@router.get("/sms-gaps", response_model=list[SmsGap])
async def list_gaps(profile: Profile = Depends(current_profile)):
    docs = await db.sms_gaps.find({"profile_id": profile.id}, {"_id": 0}).sort("created_at", -1).to_list(60)
    return [SmsGap(**d) for d in docs]


@router.post("/sms-gaps/{gap_id}/resolve", response_model=SmsGap)
async def resolve_gap(gap_id: str, body: GapResolveIn, request: Request, profile: Profile = Depends(current_profile)):
    """Vendor explains a flagged gap; the note is shown to the owner. Re-explaining updates the note."""
    res = await db.sms_gaps.find_one_and_update(
        {"id": gap_id, "profile_id": profile.id},
        {"$set": {"resolved": True, "note": body.note.strip(), "resolved_at": now_utc(),
                  "resolved_by": getattr(request.state, "actor", "") or ""}},
        projection={"_id": 0}, return_document=True,
    )
    if not res:
        raise HTTPException(status_code=404, detail="Gap not found")
    return SmsGap(**res)


@router.get("/owner/sms-gaps", response_model=list[OwnerGap])
async def owner_gaps(profile: Profile = Depends(session_profile)):
    links = await db.owner_links.find({"owner_id": profile.id}, {"_id": 0}).to_list(100)
    ids = [lk["kiosk_id"] for lk in links]
    names = {k["id"]: k["business_name"] for k in await db.profiles.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "business_name": 1}).to_list(100)}
    docs = await db.sms_gaps.find({"profile_id": {"$in": ids}}, {"_id": 0}).sort("created_at", -1).to_list(60)
    return [OwnerGap(**d, kiosk_id=d["profile_id"], business_name=names.get(d["profile_id"], "")) for d in docs]
