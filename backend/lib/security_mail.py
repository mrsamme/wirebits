"""Account-security emails: confirm-your-email link and new-device sign-in alert. Templates are server-built (G4)."""

import hashlib
import logging
import secrets
from datetime import datetime
from html import escape

from fastapi import BackgroundTasks, Request, Response

from lib.db import db
from lib.rates import _tz
from models.schemas import now_utc

logger = logging.getLogger(__name__)
DEVICE_COOKIE = "kf_device"
MAX_DEVICES = 20

TXT = {
    "fr": {
        "v_subject": "Confirmez votre adresse e-mail Wirebits",
        "v_intro": "Bienvenue sur Wirebits ! Confirmez que cette adresse vous appartient pour activer le compte",
        "v_button": "Confirmer mon e-mail",
        "v_foot": "Ce lien est valable 24 heures et ne fonctionne qu'une fois. Si vous n'avez pas créé de compte, ignorez cet e-mail.",
        "d_subject": "Nouvelle connexion à votre compte Wirebits",
        "d_intro": "Votre compte a été connecté depuis un nouvel appareil.",
        "d_when": "Date", "d_device": "Appareil",
        "d_foot": "Si c'était vous, rien à faire. Sinon, changez tout de suite votre mot de passe :",
        "d_button": "Choisir un nouveau mot de passe",
    },
    "en": {
        "v_subject": "Confirm your Wirebits email address",
        "v_intro": "Welcome to Wirebits! Confirm this address belongs to you to activate the account",
        "v_button": "Confirm my email",
        "v_foot": "This link works for 24 hours and only once. If you didn't create an account, ignore this email.",
        "d_subject": "New sign-in to your Wirebits account",
        "d_intro": "Your account was signed in from a new device.",
        "d_when": "When", "d_device": "Device",
        "d_foot": "If this was you, there's nothing to do. If not, change your password right away:",
        "d_button": "Choose a new password",
    },
}


def shell(title: str, body: str) -> str:
    return (
        '<table role="presentation" width="100%" style="background:#F6F8FA;padding:24px 0;font-family:Arial,sans-serif">'
        '<tr><td align="center"><table role="presentation" width="520" style="max-width:520px;background:#FFFFFF;'
        'border-radius:12px;border:1px solid #E8ECEF"><tr><td style="padding:24px">'
        '<div style="font-size:12px;letter-spacing:1px;color:#5D6D7E">WIREBITS</div>'
        f'<div style="font-size:20px;font-weight:bold;color:#1B2631;margin-top:4px">{escape(title)}</div>{body}'
        '</td></tr></table></td></tr></table>'
    )


def button(link: str, label: str) -> str:
    return (f'<p style="margin:22px 0"><a href="{escape(link)}" style="background:#F4C430;color:#1B2631;padding:12px 20px;'
            f'border-radius:8px;text-decoration:none;font-weight:bold">{escape(label)}</a></p>')


async def _send(to: str, subject: str, html: str) -> None:
    from lib.email import send_email
    try:
        await send_email(to=to, subject=subject, html=html)
    except Exception as e:  # noqa: BLE001
        logger.error(f"Security email failed: {e}")


def hash_token(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


async def send_verification(user_id: str, email: str, origin: str, lang: str, background: BackgroundTasks) -> None:
    from datetime import timedelta
    token = secrets.token_urlsafe(32)
    await db.email_verifications.update_many({"user_id": user_id, "used": False}, {"$set": {"used": True, "cancelled": True}})
    await db.email_verifications.insert_one({"token_hash": hash_token(token), "user_id": user_id, "email": email, "used": False,
                                             "created_at": now_utc(), "expires_at": now_utc() + timedelta(hours=24)})
    t = TXT[lang]
    body = (f'<p style="font-size:14px;color:#1B2631;margin-top:14px">{escape(t["v_intro"])} <b>{escape(email)}</b>.</p>'
            + button(f"{origin}/verify-email?token={token}", t["v_button"])
            + f'<p style="font-size:12px;color:#5D6D7E">{escape(t["v_foot"])}</p>')
    background.add_task(_send, email, t["v_subject"], shell(t["v_subject"], body))


def _device_label(ua: str) -> str:
    ua_l = ua.lower()
    os_ = next((n for k, n in (("android", "Android"), ("iphone", "iPhone"), ("ipad", "iPad"), ("windows", "Windows"),
                               ("mac os", "Mac"), ("linux", "Linux")) if k in ua_l), "")
    br = next((n for k, n in (("edg/", "Edge"), ("opr/", "Opera"), ("chrome/", "Chrome"), ("firefox/", "Firefox"),
                              ("safari/", "Safari")) if k in ua_l), "")
    return " · ".join(x for x in (br, os_) if x) or "Unknown browser"


async def note_device(request: Request, response: Response, user_id: str, email: str, lang: str, origin: str,
                      background: BackgroundTasks) -> None:
    """Remember this browser; email the user when a sign-in comes from one we haven't seen.
    Accounts with no remembered device yet (first sign-in, or created before this feature) are recorded silently."""
    device = request.cookies.get(DEVICE_COOKIE) or secrets.token_urlsafe(24)
    response.set_cookie(DEVICE_COOKIE, device, httponly=True, secure=True, samesite="lax", max_age=2 * 365 * 86400, path="/")
    h = hash_token(device)
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "known_devices": 1})
    known = (user or {}).get("known_devices") or []
    if h in known:
        return
    await db.users.update_one({"id": user_id}, {"$push": {"known_devices": {"$each": [h], "$slice": -MAX_DEVICES}}})
    if not known:
        return
    t = TXT[lang]
    when = datetime.now(_tz()).strftime("%d/%m/%Y %H:%M")
    body = (f'<p style="font-size:14px;color:#1B2631;margin-top:14px">{escape(t["d_intro"])}</p>'
            f'<p style="font-size:14px;color:#1B2631">{escape(t["d_when"])} : <b>{escape(when)}</b> (Douala)<br>'
            f'{escape(t["d_device"])} : <b>{escape(_device_label(request.headers.get("user-agent", "")))}</b></p>'
            f'<p style="font-size:13px;color:#5D6D7E">{escape(t["d_foot"])}</p>'
            + (button(f"{origin}/forgot-password", t["d_button"]) if origin.startswith("https://") else ""))
    background.add_task(_send, email, t["d_subject"], shell(t["d_subject"], body))
