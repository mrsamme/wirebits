"""Idempotent demo seed: recreates the demo vendor and its data. Run: cd /app/backend && python seed.py"""

import asyncio
import random
from datetime import timedelta

from lib.auth import hash_password
from lib.db import db, ensure_indexes
from lib.rates import DEFAULT_RULES, _tz, quote
from models.schemas import EodClosing, FloatBalance, Profile, Transaction, now_utc

DEMO_EMAIL = "demo@kioskflow.cm"
DEMO_PASSWORD = "Demo1234!"


async def main():
    await ensure_indexes()
    old = await db.users.find_one({"email": DEMO_EMAIL})
    if old:
        pid = old["id"]
        for c in ["transactions", "floats", "eod_closings", "float_movements", "payments", "rate_settings", "profiles"]:
            await db[c].delete_many({"profile_id": pid} if c != "profiles" else {"id": pid})
        await db.users.delete_one({"id": pid})

    pid = "demo-vendor-0001"
    await db.users.insert_one({"id": pid, "email": DEMO_EMAIL, "password_hash": hash_password(DEMO_PASSWORD)})
    await db.profiles.insert_one(Profile(
        id=pid, email=DEMO_EMAIL, business_name="Kiosque Akwa Express", operator_name="Mireille Ngono",
        phone_number="+237 677 12 34 56", city_region="Douala, Littoral", created_at=now_utc() - timedelta(days=40),
        float_alerts={"Physical_Cash": 100000, "MTN_MoMo_Float": 150000, "Orange_Money_Float": 300000},
    ).model_dump())

    rnd = random.Random(42)
    now = now_utc()
    txs = []
    specs = [
        ("MTN", "Deposit", "None", [5000, 10000, 25000, 50000, 15000]),
        ("Orange", "Deposit", "None", [3000, 20000, 7500]),
        ("MTN", "Withdrawal", "None", [10000, 30000, 5000, 60000]),
        ("Orange", "Withdrawal", "None", [15000, 8000]),
        ("MTN", "Airtime", "None", [1000, 500, 2000]),
        ("Orange", "Data", "None", [1500, 3000]),
        ("MTN", "Bill_Pay", "ENEO", [12500, 8200]),
        ("Orange", "Bill_Pay", "Camwater", [6400]),
        ("MTN", "Bill_Pay", "Canal+", [5000, 10000]),
    ]
    i = 0
    for net, typ, prov, amounts in specs:
        for amt in amounts:
            fee, com = quote(DEFAULT_RULES, typ, net, prov, amt)
            prefix = "67" if net == "MTN" else "69"
            hours = rnd.randint(0, 6) if i % 3 == 0 else rnd.randint(8, 160)
            txs.append(Transaction(
                profile_id=pid, network=net, transaction_type=typ, provider=prov, amount=amt, fee_charged=fee,
                commission_earned=com, customer_phone=f"+237 {prefix}{rnd.randint(1000000, 9999999)}",
                reference_code=f"{'MP' if net == 'MTN' else 'OM'}{rnd.randint(10**9, 10**10 - 1)}",
                account_number=(f"0{rnd.randint(10**9, 10**10 - 1)}" if prov == "ENEO" else
                                f"CW{rnd.randint(100000, 999999)}" if prov == "Camwater" else
                                f"{rnd.randint(10**13, 10**14 - 1)}" if prov == "Canal+" else ""),
                bill_plan={"ENEO": "Prepaid", "Camwater": "Postpaid", "Canal+": "Access"}.get(prov, ""),
                created_at=now - timedelta(hours=hours, minutes=rnd.randint(0, 59)),
            ).model_dump())
            i += 1
    await db.transactions.insert_many(txs)

    balances = {"Physical_Cash": 412500, "MTN_MoMo_Float": 685000, "Orange_Money_Float": 298000}
    await db.floats.insert_many([
        FloatBalance(profile_id=pid, float_type=t, current_balance=b).model_dump() for t, b in balances.items()
    ])
    yday = (now - timedelta(days=1)).astimezone(_tz()).strftime("%Y-%m-%d")
    await db.eod_closings.insert_one(EodClosing(
        profile_id=pid, closing_date=yday, opening_cash=350000, cash_deposits_in=118000, cash_withdrawals_out=73000,
        expected_closing_cash=395000, actual_counted_cash=394500, discrepancy_shortage=-500, status="shortage",
        notes="Billet de 500 manquant", created_at=now - timedelta(days=1),
    ).model_dump())
    print(f"Seeded {DEMO_EMAIL} with {len(txs)} transactions")


if __name__ == "__main__":
    asyncio.run(main())
