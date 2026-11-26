"""Platform admin console (ADMIN_EMAILS only): usage numbers, every account, support inbox."""

from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query

from lib.auth import admin_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import _tz, local_day_bounds
from models.schemas import AdminAccount, AdminStats, Profile, ReplyIn, SignupDay, SupportReply, SupportTicket, TicketStatusIn, now_utc

router = APIRouter(prefix="/admin", tags=["admin"])
ONLINE_WINDOW = timedelta(minutes=5)


@router.get("/stats", response_model=AdminStats)
async def stats(_: Profile = Depends(admin_profile)):
    now = now_utc()
    day_start, _end = local_day_bounds(today_iso())
    owner_ids = await db.owner_links.distinct("owner_id")
    total = await db.profiles.count_documents({})
    pro = await db.profiles.count_documents({"subscription_status": "pro"})
    count = lambda f: db.profiles.count_documents(f)  # noqa: E731
    first_day = datetime.now(_tz()).date() - timedelta(days=13)
    start14, _ = local_day_bounds(first_day.isoformat())
    by_day = {d: 0 for d in ((first_day + timedelta(days=i)).isoformat() for i in range(14))}
    async for p in db.profiles.find({"created_at": {"$gte": start14}}, {"_id": 0, "created_at": 1}):
        c = p["created_at"]
        d = (c if c.tzinfo else c.replace(tzinfo=now.tzinfo)).astimezone(_tz()).date().isoformat()
        if d in by_day:
            by_day[d] += 1
    return AdminStats(
        total_accounts=total, owners=len(owner_ids), kiosks=total - len(owner_ids), free=total - pro, pro=pro,
        signups_today=await count({"created_at": {"$gte": day_start}}),
        signups_7d=await count({"created_at": {"$gte": now - timedelta(days=7)}}),
        signups_30d=await count({"created_at": {"$gte": now - timedelta(days=30)}}),
        online_now=await count({"last_seen_at": {"$gte": now - ONLINE_WINDOW}}),
        active_today=await count({"last_seen_at": {"$gte": day_start}}),
        active_7d=await count({"last_seen_at": {"$gte": now - timedelta(days=7)}}),
        open_tickets=await db.support_tickets.count_documents({"status": "open"}),
        signups_by_day=[SignupDay(date=d, count=n) for d, n in by_day.items()],
    )


@router.get("/accounts", response_model=list[AdminAccount])
async def accounts(q: Optional[str] = Query(default=None, max_length=60), _: Profile = Depends(admin_profile)):
    f: dict = {}
    if q and q.strip():
        import re
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        f = {"$or": [{"email": rx}, {"business_name": rx}, {"operator_name": rx}, {"city_region": rx}, {"phone_number": rx}]}
    docs = await db.profiles.find(f, {"_id": 0}).sort("created_at", -1).to_list(500)
    owner_ids = set(await db.owner_links.distinct("owner_id"))
    linked = set(await db.owner_links.distinct("kiosk_id"))
    counts = {r["_id"]: r["n"] for r in await db.transactions.aggregate(
        [{"$match": {"profile_id": {"$in": [d["id"] for d in docs]}}}, {"$group": {"_id": "$profile_id", "n": {"$sum": 1}}}]).to_list(None)}
    cutoff = now_utc() - ONLINE_WINDOW
    out = []
    for d in docs:
        seen = d.get("last_seen_at")
        if seen and not seen.tzinfo:
            seen = seen.replace(tzinfo=cutoff.tzinfo)
        out.append(AdminAccount(
            id=d["id"], email=d["email"], business_name=d["business_name"], operator_name=d["operator_name"],
            phone_number=d.get("phone_number", ""), city_region=d.get("city_region", ""),
            role="owner" if d["id"] in owner_ids else "kiosk", linked_to_owner=d["id"] in linked,
            subscription_status=d.get("subscription_status", "free"), created_at=d["created_at"], last_seen_at=seen,
            online=bool(seen and seen >= cutoff), tx_count=counts.get(d["id"], 0)))
    return out


@router.get("/support", response_model=list[SupportTicket])
async def tickets(_: Profile = Depends(admin_profile)):
    docs = await db.support_tickets.find({}, {"_id": 0}).sort([("status", -1), ("created_at", -1)]).to_list(200)
    return [SupportTicket(**d) for d in docs]


@router.patch("/support/{ticket_id}", response_model=SupportTicket)
async def set_status(ticket_id: str, body: TicketStatusIn, _: Profile = Depends(admin_profile)):
    doc = await db.support_tickets.find_one_and_update({"id": ticket_id}, {"$set": {"status": body.status}},
                                                       projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return SupportTicket(**doc)


@router.post("/support/{ticket_id}/reply", response_model=SupportTicket)
async def reply(ticket_id: str, body: ReplyIn, background: BackgroundTasks, _: Profile = Depends(admin_profile)):
    """Answer inside Wirebits: the user sees it on the Help page and gets an email telling them to look."""
    r = SupportReply(author="support", name="Wirebits support", message=body.message.strip())
    doc = await db.support_tickets.find_one_and_update(
        {"id": ticket_id}, {"$push": {"replies": r.model_dump()}, "$set": {"status": "closed", "user_unread": True}},
        projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(status_code=404, detail="Ticket not found")
    from routers.support import notify_user_reply  # local import avoids a router import cycle
    background.add_task(notify_user_reply, SupportTicket(**doc), r.message)
    return SupportTicket(**doc)
