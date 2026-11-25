"""Best-effort parser for MTN MoMo / Orange Money agent confirmation SMS (Cameroon, French or English).

Operators change their wording often, so this looks for keywords instead of exact templates:
network (sender or text), type (retrait/withdrawal vs dépôt/deposit/transfert), amount, transaction id,
customer phone and — when present — the commission. Anything it can't read is kept in the inbox as "ignored".
"""

import hashlib
import re
import unicodedata

from models.schemas import ParsedSms

_AMOUNT = r"(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?\s*(?:FCFA|F\.?\s?CFA|XAF|CFA|F\b)"
_ID = re.compile(r"(?:transaction\s*id|id\s*(?:de\s*)?transaction|txn\s*id|trans\.?\s*id|reference|ref|id)\s*[:#.]?\s*([A-Z0-9][A-Z0-9.\-]{5,})", re.I)
_PHONE = re.compile(r"(?<!\d)(?:\+?237[\s.]?)?(6\d{8})(?!\d)")
_COMMISSION = re.compile(r"commission[^\d]{0,25}" + _AMOUNT, re.I)
_BALANCE = re.compile(r"(?:nouveau\s+solde|new\s+balance|solde\s+(?:actuel|disponible)|balance)[^\d]{0,25}" + _AMOUNT, re.I)
_FEE_WORDS = ("frais", "fee", "commission", "solde", "balance")

WITHDRAWAL = ("retrait", "withdraw", "cash out", "cashout", "cash-out")
DEPOSIT = ("depot", "deposit", "cash in", "cashin", "cash-in", "transfert", "transfere", "transferred", "envoye", "sent")
AIRTIME = ("credit de communication", "airtime", "recharge", "top up", "topup")


def _plain(s: str) -> str:
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def _num(raw: str) -> int:
    return int(re.sub(r"\D", "", raw))


def _main_amount(text: str) -> int | None:
    """First amount that isn't labelled as fee, commission or balance."""
    for m in re.finditer(_AMOUNT, text, re.I):
        before = _plain(text[max(0, m.start() - 22):m.start()])
        if not any(w in before for w in _FEE_WORDS):
            return _num(m.group(1))
    return None


def parse_sms(sender: str, text: str) -> tuple[ParsedSms | None, str]:
    """Return (parsed, "") or (None, reason)."""
    low = _plain(f"{sender} {text}")
    if "orange" in low:
        network = "Orange"
    elif any(w in low for w in ("mtn", "momo", "mobile money", "mobilemoney")):
        network = "MTN"
    else:
        return None, "Not an MTN MoMo or Orange Money message"
    body = _plain(text)
    if any(w in body for w in ("echec", "echoue", "failed", "annule", "cancelled", "insuffisant", "insufficient")):
        return None, "Failed or cancelled operation"
    if any(w in body for w in WITHDRAWAL):
        tx_type = "Withdrawal"
    elif any(w in body for w in AIRTIME):
        tx_type = "Airtime"
    elif any(w in body for w in DEPOSIT):
        tx_type = "Deposit"
    else:
        return None, "Could not tell if this is a deposit or a withdrawal"
    amount = _main_amount(text)
    if not amount:
        return None, "No amount found"
    ref_m = _ID.search(text)
    ref = ref_m.group(1).rstrip(".") if ref_m else "SMS-" + hashlib.sha1(text.strip().encode()).hexdigest()[:10].upper()
    phone_m = _PHONE.search(text)
    com_m = _COMMISSION.search(text)
    bal_m = _BALANCE.search(text)
    return ParsedSms(network=network, transaction_type=tx_type, amount=amount, reference_code=ref[:40],
                     customer_phone=phone_m.group(1) if phone_m else "",
                     commission_earned=_num(com_m.group(1)) if com_m else None,
                     new_balance=_num(bal_m.group(1)) if bal_m else None), ""
