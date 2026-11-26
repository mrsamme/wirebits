"""In-app support: users write to the Wirebits team; admins get an email and see it in the admin inbox."""

import logging
import os
from html import escape

from fastapi import APIRouter, BackgroundTasks, Depends, Request

from lib.auth import session_profile
from lib.db import db
from lib.email import send_email
from models.schemas import Profile, SupportIn, SupportTicket, now_utc
from routers.daily_email import T, _wrap

router = APIRouter(tags=["support"])
logger = logging.getLogger(__name__)


async def _notify(t: SupportTicket) -> None:
    admins = [e.strip() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()]
    body = (f'<tr><td style="padding:14px 16px;font-size:14px;color:#1B2631">'
            f'<b>{escape(t.sender)}</b> · {escape(t.business_name)} · {escape(t.email)}'
            f'<div style="margin-top:10px;font-weight:bold">{escape(t.subject)}</div>'
            f'<div style="margin-top:6px;white-space:pre-wrap">{escape(t.message)}</div>'
            f'<div style="margin-top:12px;font-size:12px;color:#5D6D7E">Reply to this email to answer the user.</div></td></tr>')
    html = _wrap(T["en"], "New support request", t.business_name, body)
    for a in admins:
        try:
            await send_email(to=a, subject=f"Wirebits support — {t.subject}", html=html, reply_to=t.email)
        except Exception as e:  # noqa: BLE001
            logger.error(f"Support email to admin failed: {e}")


@router.post("/support", response_model=SupportTicket)
async def create_ticket(body: SupportIn, request: Request, background: BackgroundTasks, profile: Profile = Depends(session_profile)):
    recent = await db.support_tickets.count_documents({"profile_id": profile.id, "created_at": {"$gte": now_utc().replace(minute=0, second=0, microsecond=0)}})
    if recent >= 5:
        from fastapi import HTTPException
        raise HTTPException(status_code=429, detail="Too many messages this hour — please wait a little")
    t = SupportTicket(profile_id=profile.id, email=profile.email, business_name=profile.business_name,
                      sender=getattr(request.state, "actor", "") or profile.operator_name,
                      subject=body.subject.strip(), message=body.message.strip())
    await db.support_tickets.insert_one(t.model_dump())
    background.add_task(_notify, t)
    return t


@router.get("/support", response_model=list[SupportTicket])
async def my_tickets(profile: Profile = Depends(session_profile)):
    docs = await db.support_tickets.find({"profile_id": profile.id}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return [SupportTicket(**d) for d in docs]
