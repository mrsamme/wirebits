"""Low-balance email alerts: sent once when a float crosses below the vendor's alert level, re-armed when it recovers."""

import logging
from html import escape

from lib.db import db
from lib.email import send_email
from routers.daily_email import T, _fcfa, _settings, _table, _wrap, alert_recipients

logger = logging.getLogger(__name__)


async def check_low_floats(kiosk_id: str) -> None:
    try:
        k = await db.profiles.find_one({"id": kiosk_id}, {"_id": 0})
        if not k:
            return
        alerts = {f: v for f, v in (k.get("float_alerts") or {}).items() if v > 0}
        sent = dict(k.get("low_alert_sent") or {})
        changed, newly_low = False, []
        async for f in db.floats.find({"profile_id": kiosk_id}, {"_id": 0}):
            ft, bal = f["float_type"], f["current_balance"]
            low = ft in alerts and bal < alerts[ft]
            if low and not sent.get(ft):
                # Claim atomically so concurrent transactions don't send twice.
                res = await db.profiles.update_one({"id": kiosk_id, f"low_alert_sent.{ft}": {"$ne": True}},
                                                   {"$set": {f"low_alert_sent.{ft}": True}})
                if res.modified_count:
                    newly_low.append((ft, bal, alerts[ft]))
            elif not low and sent.get(ft):
                sent[ft] = False
                changed = True
        if changed:
            await db.profiles.update_one({"id": kiosk_id}, {"$set": {f"low_alert_sent.{f}": v for f, v in sent.items() if not v}})
        for ft, bal, lvl in newly_low:
            for doc in await alert_recipients(kiosk_id):
                tr = T[_settings(doc).lang]
                body = (f'<tr><td style="padding:14px 16px;font-size:15px;color:#1B2631"><b>{escape(k["business_name"])}</b> · '
                        f'{tr[ft]} {tr["low_m"]}.</td></tr>'
                        + _table(tr[ft], ["", ""], [[tr["bal"], f'<b style="color:#C0392B">{escape(_fcfa(bal))}</b>'],
                                                    [tr["lvl"], escape(_fcfa(lvl))]]))
                html = _wrap(tr, f'{tr["low_t"]} · {tr[ft]}', k["business_name"], body)
                await send_email(to=doc["email"], subject=f"Wirebits — {tr['low_t']}: {k['business_name']} ({tr[ft]})", html=html)
    except Exception as e:  # noqa: BLE001
        logger.error(f"Low-float alert for {kiosk_id} failed: {e}")
