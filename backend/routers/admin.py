"""Platform admin console (ADMIN_EMAILS only): usage numbers, every account, support inbox."""

from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query

from lib.auth import admin_profile
from lib.dates import today_iso
from lib.db import db
from lib.rates import _tz, local_day_bounds
from models.schemas import ReplyTemplate, ReplyTemplateIn, AdminAccount, AdminStats, Profile, ReplyIn, SignupDay, SupportReply, SupportTicket, TicketStatusIn, now_utc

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


DEFAULT_TEMPLATES = [
    ("Import SMS",
     "Bonjour, pour l'import automatique : ouvrez « Import auto », copiez votre lien privé et collez-le dans une appli de transfert de SMS sur le téléphone Android du kiosque (filtre : MobileMoney et OrangeMoney). Utilisez « Tester un SMS » pour vérifier. Cordialement, le support Wirebits.",
     "Hello, for automatic import: open \"Auto import\", copy your private link and paste it into an SMS forwarder app on the kiosk's Android phone (filter: MobileMoney and OrangeMoney). Use \"Try an SMS\" to check. Kind regards, Wirebits support."),
    ("Mot de passe",
     "Bonjour, sur la page de connexion, touchez « Mot de passe oublié ? » et saisissez l'e-mail de votre compte. Vous recevrez un lien valable 1 heure. Pensez à vérifier les spams. Cordialement, le support Wirebits.",
     "Hello, on the login page tap \"Forgot password?\" and enter your account email. You'll receive a link that works for 1 hour. Please check your spam folder too. Kind regards, Wirebits support."),
    ("Commission à 0",
     "Bonjour, les commissions sont fixées et versées par MTN, Orange et les fournisseurs de factures. Wirebits affiche seulement la commission indiquée dans le SMS de l'opérateur ; si le SMS n'en mentionne pas, elle reste à 0. Cordialement, le support Wirebits.",
     "Hello, commissions are set and paid by MTN, Orange and the bill providers. Wirebits only shows the commission the operator reports in its SMS; if the SMS doesn't mention one, it stays at 0. Kind regards, Wirebits support."),
    ("Clôture",
     "Bonjour, allez dans « Clôture », suivez les 5 étapes et comptez vos billets et pièces. Vous pouvez ensuite partager le résumé sur WhatsApp ou l'imprimer. Cordialement, le support Wirebits.",
     "Hello, go to \"Closing\", follow the 5 steps and count your notes and coins. You can then share the summary on WhatsApp or print it. Kind regards, Wirebits support."),
]
_DEFAULT_EN = {title: en for title, _, en in DEFAULT_TEMPLATES}


@router.get("/templates", response_model=list[ReplyTemplate])
async def list_templates(_: Profile = Depends(admin_profile)):
    if not await db.reply_templates.count_documents({}) and not await db.app_flags.find_one({"_id": "templates_seeded"}):
        await db.reply_templates.insert_many([ReplyTemplate(title=t, body=b, body_en=en).model_dump() for t, b, en in DEFAULT_TEMPLATES])
        await db.app_flags.insert_one({"_id": "templates_seeded"})  # seed once; deleted defaults stay deleted
    if not await db.app_flags.find_one({"_id": "templates_en_added"}):
        # One-time upgrade: defaults seeded before English versions existed get their English text.
        for title, en in _DEFAULT_EN.items():
            await db.reply_templates.update_many({"title": title, "$or": [{"body_en": {"$exists": False}}, {"body_en": ""}]},
                                                 {"$set": {"body_en": en}})
        await db.app_flags.insert_one({"_id": "templates_en_added"})
    docs = await db.reply_templates.find({}, {"_id": 0}).sort("created_at", 1).to_list(100)
    return [ReplyTemplate(**d) for d in docs]


@router.post("/templates", response_model=ReplyTemplate)
async def add_template(body: ReplyTemplateIn, _: Profile = Depends(admin_profile)):
    t = ReplyTemplate(title=body.title.strip(), body=body.body.strip(), body_en=body.body_en.strip())
    await db.reply_templates.insert_one(t.model_dump())
    return t


@router.put("/templates/{template_id}", response_model=ReplyTemplate)
async def update_template(template_id: str, body: ReplyTemplateIn, _: Profile = Depends(admin_profile)):
    doc = await db.reply_templates.find_one_and_update(
        {"id": template_id}, {"$set": {"title": body.title.strip(), "body": body.body.strip(), "body_en": body.body_en.strip()}},
        projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(status_code=404, detail="Template not found")
    return ReplyTemplate(**doc)


@router.delete("/templates/{template_id}")
async def delete_template(template_id: str, _: Profile = Depends(admin_profile)):
    res = await db.reply_templates.delete_one({"id": template_id})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Template not found")
    return {"ok": True}
