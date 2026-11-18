"""Owner evening email: settings, manual send, and the platform cron webhook."""

import hmac
import logging
import os
from datetime import datetime
from html import escape

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from lib.auth import session_profile
from lib.dates import today_iso
from lib.db import db
from lib.email import EMAIL_FROM_NAME, send_email
from lib.rates import _tz
from models.schemas import DailyEmailIn, DailyEmailSettings, EmailSent, Profile, now_utc
from routers.owner import list_kiosks

router = APIRouter(tags=["daily-email"])
logger = logging.getLogger(__name__)

T = {
    "fr": {"title": "Résumé du soir", "com": "Commissions du jour", "cap": "Capital total", "ops": "opérations",
           "closed": "Clôturé", "notclosed": "Pas encore clôturé", "diff": "écart", "low": "Solde bas",
           "total": "Total de vos kiosques", "open": "Ouvrir Wirebits", "foot": "Envoyé par Wirebits à votre demande. "
           "Vous pouvez désactiver cet e-mail dans Mes kiosques.",
           "Physical_Cash": "Espèces", "MTN_MoMo_Float": "MTN MoMo", "Orange_Money_Float": "Orange Money",
           "none": "Aucun kiosque lié pour le moment."},
    "en": {"title": "Evening summary", "com": "Today's commissions", "cap": "Total capital", "ops": "operations",
           "closed": "Closed", "notclosed": "Not closed yet", "diff": "discrepancy", "low": "Low balance",
           "total": "All your kiosks", "open": "Open Wirebits", "foot": "Sent by Wirebits at your request. "
           "You can turn this email off in My kiosks.",
           "Physical_Cash": "Cash", "MTN_MoMo_Float": "MTN MoMo", "Orange_Money_Float": "Orange Money",
           "none": "No linked kiosks yet."},
}


def _fcfa(n: int) -> str:
    return f"{n:,}".replace(",", " ") + " FCFA"


def _settings(doc: dict) -> DailyEmailSettings:
    s = doc.get("daily_email") or {}
    return DailyEmailSettings(enabled=s.get("enabled", False), time=s.get("time", "20:00"), lang=s.get("lang", "fr"),
                              email=doc["email"], last_sent_date=s.get("last_sent_date"))


async def build_email(owner: Profile, lang: str) -> tuple[str, str]:
    tr = T[lang]
    kiosks = await list_kiosks(owner)
    day = today_iso()
    rows, total = [], 0
    for k in kiosks:
        total += k.today_commission
        lc = k.last_closing
        if k.closed_today and lc:
            color = "#C0392B" if lc.discrepancy_shortage < 0 else "#1E8449"
            sign = "+" if lc.discrepancy_shortage > 0 else ""
            closing = (f'{tr["closed"]} · {tr["diff"]} <span style="color:{color};font-weight:bold">'
                       f'{sign}{escape(_fcfa(lc.discrepancy_shortage))}</span>')
        else:
            closing = f'<span style="color:#B9770E">{tr["notclosed"]}</span>'
        low = ""
        if k.low_floats:
            low = (f'<div style="color:#C0392B;font-size:13px;margin-top:4px">⚠ {tr["low"]}: '
                   f'{escape(", ".join(tr[f] for f in k.low_floats))}</div>')
        rows.append(
            f'<tr><td style="padding:14px 16px;border-top:1px solid #E8ECEF">'
            f'<div style="font-weight:bold;font-size:15px;color:#1B2631">{escape(k.business_name)}</div>'
            f'<div style="font-size:13px;color:#5D6D7E;margin-top:4px">{tr["com"]}: '
            f'<b style="color:#1E8449">+{escape(_fcfa(k.today_commission))}</b> · {k.today_tx_count} {tr["ops"]}</div>'
            f'<div style="font-size:13px;color:#5D6D7E">{tr["cap"]}: {escape(_fcfa(k.total_working_capital))}</div>'
            f'<div style="font-size:13px;color:#5D6D7E">{closing}</div>{low}</td></tr>'
        )
    if not rows:
        rows.append(f'<tr><td style="padding:14px 16px;color:#5D6D7E">{tr["none"]}</td></tr>')
    app_url = os.environ.get("APP_URL", "")
    link = (f'<p style="margin:20px 16px 0"><a href="{escape(app_url)}/kiosks" style="background:#F4C430;color:#1B2631;'
            f'padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">{tr["open"]}</a></p>'
            if app_url.startswith("https://") else "")
    html = (
        '<table role="presentation" width="100%" style="background:#F6F8FA;padding:24px 0;font-family:Arial,sans-serif">'
        '<tr><td align="center"><table role="presentation" width="560" style="max-width:560px;background:#FFFFFF;'
        'border-radius:12px;border:1px solid #E8ECEF">'
        f'<tr><td style="padding:20px 16px 6px"><div style="font-size:12px;letter-spacing:1px;color:#5D6D7E">'
        f'{escape(EMAIL_FROM_NAME).upper()}</div><div style="font-size:20px;font-weight:bold;color:#1B2631">'
        f'{tr["title"]} · {escape(day)}</div><div style="font-size:13px;color:#5D6D7E">{escape(owner.business_name)}</div>'
        f'</td></tr>{"".join(rows)}'
        f'<tr><td style="padding:14px 16px;border-top:2px solid #1B2631;font-size:15px;color:#1B2631">'
        f'{tr["total"]} ({len(kiosks)}): <b style="color:#1E8449">+{escape(_fcfa(total))}</b></td></tr>'
        f'<tr><td>{link}<p style="padding:16px;font-size:12px;color:#99A3A4">{tr["foot"]}</p></td></tr>'
        '</table></td></tr></table>'
    )
    return f"Wirebits — {tr['title']} {day}", html


@router.get("/owner/daily-email", response_model=DailyEmailSettings)
async def get_daily_email(profile: Profile = Depends(session_profile)):
    return _settings(await db.profiles.find_one({"id": profile.id}, {"_id": 0}))


@router.put("/owner/daily-email", response_model=DailyEmailSettings)
async def put_daily_email(body: DailyEmailIn, profile: Profile = Depends(session_profile)):
    await db.profiles.update_one({"id": profile.id}, {"$set": {
        "daily_email.enabled": body.enabled, "daily_email.time": body.time, "daily_email.lang": body.lang}})
    return _settings(await db.profiles.find_one({"id": profile.id}, {"_id": 0}))


@router.post("/owner/daily-email/send-now", response_model=EmailSent)
async def send_now(profile: Profile = Depends(session_profile)):
    doc = await db.profiles.find_one({"id": profile.id}, {"_id": 0})
    last = (doc.get("daily_email") or {}).get("last_manual_at")
    if last and (now_utc() - last.replace(tzinfo=now_utc().tzinfo)).total_seconds() < 60:
        raise HTTPException(status_code=429, detail="Please wait a minute before sending again")
    await db.profiles.update_one({"id": profile.id}, {"$set": {"daily_email.last_manual_at": now_utc()}})
    subject, html = await build_email(profile, _settings(doc).lang)
    await send_email(to=profile.email, subject=subject, html=html)
    return EmailSent(sent_to=profile.email)


async def send_due_emails() -> int:
    """Send to every owner whose chosen time has passed today and who hasn't received today's email."""
    now_local = datetime.now(_tz())
    day, hhmm = now_local.strftime("%Y-%m-%d"), now_local.strftime("%H:%M")
    sent = 0
    cursor = db.profiles.find({"daily_email.enabled": True, "daily_email.time": {"$lte": hhmm},
                               "daily_email.last_sent_date": {"$ne": day}}, {"_id": 0})
    async for doc in cursor:
        if not await db.owner_links.find_one({"owner_id": doc["id"]}):
            continue
        prev = (doc.get("daily_email") or {}).get("last_sent_date")
        claim = await db.profiles.update_one({"id": doc["id"], "daily_email.last_sent_date": prev},
                                             {"$set": {"daily_email.last_sent_date": day}})
        if not claim.modified_count:
            continue  # another run already took it
        try:
            owner = Profile(**doc)
            subject, html = await build_email(owner, _settings(doc).lang)
            await send_email(to=owner.email, subject=subject, html=html)
            sent += 1
        except Exception as e:  # noqa: BLE001
            logger.error(f"Daily email to {doc['id']} failed: {e}")
            await db.profiles.update_one({"id": doc["id"]}, {"$set": {"daily_email.last_sent_date": prev}})
    return sent


async def _run(run_id: str) -> None:
    n = await send_due_emails()
    await db.cron_runs.update_one({"_id": run_id}, {"$set": {"done_at": now_utc(), "sent": n}})


@router.post("/cron/daily-email", status_code=202)
async def cron_daily_email(request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.startswith("Bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token.encode(), secret.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid body")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    run_id = request.headers.get("x-webhook-id") or body.get("run_id")
    if not run_id:
        raise HTTPException(status_code=400, detail="Missing run id")
    try:
        await db.cron_runs.insert_one({"_id": str(run_id), "job": "daily-email", "received_at": now_utc()})
    except DuplicateKeyError:
        return {"accepted": True, "duplicate": True}
    background.add_task(_run, str(run_id))
    return {"accepted": True}
