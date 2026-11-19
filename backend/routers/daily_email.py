"""Owner evening email: settings, manual send, and the platform cron webhook."""

import hmac
import logging
import os
from datetime import datetime, timedelta
from html import escape

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from lib.auth import session_profile
from lib.dates import today_iso
from lib.db import db
from lib.email import EMAIL_FROM_NAME, send_email
from lib.rates import _tz
from models.schemas import DailyEmailIn, DailyEmailSettings, EmailSent, Profile, now_utc
from routers.owner import kiosk_stats, list_kiosks, staff_stats

router = APIRouter(tags=["daily-email"])
logger = logging.getLogger(__name__)

T = {
    "fr": {"title": "Résumé du soir", "com": "Commissions du jour", "cap": "Capital total", "ops": "opérations",
           "closed": "Clôturé", "notclosed": "Pas encore clôturé", "diff": "écart", "low": "Solde bas",
           "total": "Total de vos kiosques", "open": "Ouvrir Wirebits", "foot": "Envoyé par Wirebits à votre demande. "
           "Vous pouvez désactiver cet e-mail dans Mes kiosques.",
           "Physical_Cash": "Espèces", "MTN_MoMo_Float": "MTN MoMo", "Orange_Money_Float": "Orange Money",
           "none": "Aucun kiosque lié pour le moment.",
           "short_t": "Manquant de caisse", "short_m": "a clôturé la journée avec un manquant de",
           "exp": "Attendu", "counted": "Compté", "by": "Clôturé par",
           "week_t": "Bilan de la semaine", "kr": "Classement des kiosques", "sr": "Classement des employés",
           "low_t": "Solde bas", "low_m": "est passé sous votre seuil d'alerte", "bal": "Solde actuel", "lvl": "Seuil",
           "net": "Bénéfice net", "shorts": "Manquants", "nostaff": "Aucune activité d'employé cette semaine."},
    "en": {"title": "Evening summary", "com": "Today's commissions", "cap": "Total capital", "ops": "operations",
           "closed": "Closed", "notclosed": "Not closed yet", "diff": "discrepancy", "low": "Low balance",
           "total": "All your kiosks", "open": "Open Wirebits", "foot": "Sent by Wirebits at your request. "
           "You can turn this email off in My kiosks.",
           "Physical_Cash": "Cash", "MTN_MoMo_Float": "MTN MoMo", "Orange_Money_Float": "Orange Money",
           "none": "No linked kiosks yet.",
           "short_t": "Cash shortage", "short_m": "closed the day with a shortage of",
           "exp": "Expected", "counted": "Counted", "by": "Closed by",
           "week_t": "Weekly digest", "kr": "Kiosk ranking", "sr": "Attendant ranking",
           "low_t": "Low balance", "low_m": "dropped below your alert level", "bal": "Current balance", "lvl": "Alert level",
           "net": "Net profit", "shorts": "Shortages", "nostaff": "No attendant activity this week."},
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
    body = "".join(rows) + (
        f'<tr><td style="padding:14px 16px;border-top:2px solid #1B2631;font-size:15px;color:#1B2631">'
        f'{tr["total"]} ({len(kiosks)}): <b style="color:#1E8449">+{escape(_fcfa(total))}</b></td></tr>')
    return f"Wirebits — {tr['title']} {day}", _wrap(tr, f'{tr["title"]} · {day}', owner.business_name, body)


def _wrap(tr: dict, title: str, sub: str, body: str) -> str:
    """Shared email shell. `body` is server-built table rows with every value already escaped."""
    app_url = os.environ.get("APP_URL", "")
    link = (f'<p style="margin:20px 16px 0"><a href="{escape(app_url)}/kiosks" style="background:#F4C430;color:#1B2631;'
            f'padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">{tr["open"]}</a></p>'
            if app_url.startswith("https://") else "")
    return (
        '<table role="presentation" width="100%" style="background:#F6F8FA;padding:24px 0;font-family:Arial,sans-serif">'
        '<tr><td align="center"><table role="presentation" width="560" style="max-width:560px;background:#FFFFFF;'
        'border-radius:12px;border:1px solid #E8ECEF">'
        f'<tr><td style="padding:20px 16px 6px"><div style="font-size:12px;letter-spacing:1px;color:#5D6D7E">'
        f'{escape(EMAIL_FROM_NAME).upper()}</div><div style="font-size:20px;font-weight:bold;color:#1B2631">'
        f'{escape(title)}</div><div style="font-size:13px;color:#5D6D7E">{escape(sub)}</div></td></tr>{body}'
        f'<tr><td>{link}<p style="padding:16px;font-size:12px;color:#99A3A4">{tr["foot"]}</p></td></tr>'
        '</table></td></tr></table>'
    )


def _row(cells: list[str], head: bool = False) -> str:
    style = "font-size:12px;color:#5D6D7E;text-transform:uppercase" if head else "font-size:14px;color:#1B2631"
    tds = "".join(f'<td style="padding:6px 8px;{style}{";text-align:right" if i else ""}">{c}</td>' for i, c in enumerate(cells))
    return f'<tr>{tds}</tr>'


def _table(title: str, head: list[str], rows: list[list[str]]) -> str:
    inner = _row(head, True) + "".join(_row(r) for r in rows)
    return (f'<tr><td style="padding:14px 16px;border-top:1px solid #E8ECEF"><div style="font-weight:bold;color:#1B2631;'
            f'margin-bottom:6px">{title}</div><table role="presentation" width="100%" style="border-collapse:collapse">'
            f'{inner}</table></td></tr>')


async def build_weekly(owner: Profile, lang: str, first, nxt) -> tuple[str, str]:
    tr = T[lang]
    ks = await kiosk_stats(owner.id, first, nxt)
    ss = await staff_stats(owner.id, first, nxt)
    period = f"{first.isoformat()} → {(nxt - timedelta(days=1)).isoformat()}"
    body = _table(tr["kr"], ["#", tr["net"], tr["com"], tr["shorts"]], [
        [f"{i + 1}. {escape(k['name'])}", escape(_fcfa(k["net"])), escape(_fcfa(k["commission"])),
         escape(f"−{_fcfa(k['shortage'])}") if k["shortage"] else "—"] for i, k in enumerate(ks)])
    if ss:
        body += _table(tr["sr"], ["#", tr["ops"], tr["com"], tr["shorts"]], [
            [f"{i + 1}. {escape(a.name)} <span style='color:#99A3A4'>· {escape(a.business_name)}</span>", str(a.tx_count),
             escape(_fcfa(a.commission)), escape(f"−{_fcfa(a.shortage_total)}") if a.shortage_total else "—"]
            for i, a in enumerate(ss)])
    else:
        body += f'<tr><td style="padding:14px 16px;color:#5D6D7E">{tr["nostaff"]}</td></tr>'
    return f"Wirebits — {tr['week_t']} {period}", _wrap(tr, f'{tr["week_t"]} · {period}', owner.business_name, body)


def last_week() -> tuple:
    today = datetime.now(_tz()).date()
    this_monday = today - timedelta(days=today.weekday())
    return this_monday - timedelta(days=7), this_monday


async def send_weekly_digests() -> int:
    """Monday digest for every owner with the evening email on, once per week (claimed on last_weekly)."""
    first, nxt = last_week()
    sent = 0
    async for doc in db.profiles.find({"daily_email.enabled": True, "daily_email.last_weekly": {"$ne": first.isoformat()}}, {"_id": 0}):
        if not await db.owner_links.find_one({"owner_id": doc["id"]}):
            continue
        prev = (doc.get("daily_email") or {}).get("last_weekly")
        claim = await db.profiles.update_one({"id": doc["id"], "daily_email.last_weekly": prev},
                                             {"$set": {"daily_email.last_weekly": first.isoformat()}})
        if not claim.modified_count:
            continue
        try:
            owner = Profile(**doc)
            subject, html = await build_weekly(owner, _settings(doc).lang, first, nxt)
            await send_email(to=owner.email, subject=subject, html=html)
            sent += 1
        except Exception as e:  # noqa: BLE001
            logger.error(f"Weekly digest to {doc['id']} failed: {e}")
            await db.profiles.update_one({"id": doc["id"]}, {"$set": {"daily_email.last_weekly": prev}})
    return sent


async def alert_recipients(kiosk_id: str) -> list[dict]:
    """Linked owners of a kiosk; a kiosk with no owner is its own owner."""
    ids = [lk["owner_id"] async for lk in db.owner_links.find({"kiosk_id": kiosk_id}, {"_id": 0})] or [kiosk_id]
    return await db.profiles.find({"id": {"$in": ids}}, {"_id": 0}).to_list(50)


async def send_shortage_alert(kiosk_id: str, closing_id: str) -> None:
    """Email every owner linked to this kiosk right after a closing with a cash shortage."""
    try:
        c = await db.eod_closings.find_one({"id": closing_id}, {"_id": 0})
        k = await db.profiles.find_one({"id": kiosk_id}, {"_id": 0, "business_name": 1})
        if not c or not k or c["discrepancy_shortage"] >= 0:
            return
        for doc in await alert_recipients(kiosk_id):
            tr = T[_settings(doc).lang]
            amt = _fcfa(-c["discrepancy_shortage"])
            body = (f'<tr><td style="padding:14px 16px;font-size:15px;color:#1B2631"><b>{escape(k["business_name"])}</b> '
                    f'{tr["short_m"]} <b style="color:#C0392B">{escape(amt)}</b>.</td></tr>'
                    + _table(escape(c["closing_date"]), ["", ""], [
                        [tr["exp"], escape(_fcfa(c["expected_closing_cash"]))],
                        [tr["counted"], escape(_fcfa(c["actual_counted_cash"]))],
                        [tr["by"], escape(c.get("closed_by") or "—")]]))
            if c.get("notes"):
                body += f'<tr><td style="padding:0 16px 8px;font-size:13px;color:#5D6D7E">“{escape(c["notes"])}”</td></tr>'
            html = _wrap(tr, f'{tr["short_t"]} · {amt}', k["business_name"], body)
            await send_email(to=doc["email"], subject=f"Wirebits — {tr['short_t']}: {k['business_name']} −{amt}", html=html)
    except Exception as e:  # noqa: BLE001
        logger.error(f"Shortage alert for closing {closing_id} failed: {e}")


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


async def _run(run_id: str, job) -> None:
    n = await job()
    await db.cron_runs.update_one({"_id": run_id}, {"$set": {"done_at": now_utc(), "sent": n}})


async def _accept_cron(request: Request, job: str) -> str | None:
    """Validate the platform cron call; return run_id, or None when it's a duplicate delivery."""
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
        await db.cron_runs.insert_one({"_id": str(run_id), "job": job, "received_at": now_utc()})
    except DuplicateKeyError:
        return None
    return str(run_id)


@router.post("/cron/daily-email", status_code=202)
async def cron_daily_email(request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    run_id = await _accept_cron(request, "daily-email")
    if not run_id:
        return {"accepted": True, "duplicate": True}
    background.add_task(_run, run_id, send_due_emails)
    return {"accepted": True}


@router.post("/cron/weekly-digest", status_code=202)
async def cron_weekly_digest(request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    run_id = await _accept_cron(request, "weekly-digest")
    if not run_id:
        return {"accepted": True, "duplicate": True}
    background.add_task(_run, run_id, send_weekly_digests)
    return {"accepted": True}
