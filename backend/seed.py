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
                bill_plan={"ENEO": "Prepaid", "Camwater": "Postpaid", "Canal+": "Access"}.get(prov, ""), source="sms",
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
    await seed_owner(pid)


OWNER_EMAIL = "securbits@gmail.com"
OWNER_PASSWORD = "Wirebits2026!"
KIOSK2_EMAIL = "mvogmbi@wirebits.cm"


async def seed_owner(demo_pid: str):
    """Owner account linked to the demo kiosk + a second kiosk it created."""
    for email in (OWNER_EMAIL, KIOSK2_EMAIL):
        u = await db.users.find_one({"email": email})
        if u:
            for c in ["transactions", "floats", "eod_closings", "float_movements", "payments", "rate_settings"]:
                await db[c].delete_many({"profile_id": u["id"]})
            await db.owner_links.delete_many({"$or": [{"owner_id": u["id"]}, {"kiosk_id": u["id"]}]})
            await db.profiles.delete_one({"id": u["id"]})
            await db.users.delete_one({"id": u["id"]})
    await db.owner_links.delete_many({"kiosk_id": demo_pid})
    now = now_utc()
    accounts = [
        ("owner-0001", OWNER_EMAIL, OWNER_PASSWORD, "Securbits Holding", "Securbits", "+237 699 00 11 22", "Douala, Littoral"),
        ("kiosk-0002", KIOSK2_EMAIL, "Kiosk2026!", "Kiosque Mvog-Mbi", "Paul Essomba", "+237 655 44 33 22", "Yaoundé, Centre"),
    ]
    for kid, email, pw, biz, op, phone, city in accounts:
        await db.users.insert_one({"id": kid, "email": email, "password_hash": hash_password(pw)})
        await db.profiles.insert_one(Profile(id=kid, email=email, business_name=biz, operator_name=op,
                                             phone_number=phone, city_region=city, created_at=now).model_dump())
    k2 = {"Physical_Cash": 186000, "MTN_MoMo_Float": 92000, "Orange_Money_Float": 240000}
    await db.floats.insert_many([FloatBalance(profile_id="kiosk-0002", float_type=t, current_balance=b).model_dump()
                                 for t, b in k2.items()])
    await db.floats.insert_many([FloatBalance(profile_id="owner-0001", float_type=t).model_dump() for t in k2])
    await db.profiles.update_one({"id": "kiosk-0002"}, {"$set": {"float_alerts": {"MTN_MoMo_Float": 100000}}})
    for i, (net, typ, amt) in enumerate([("MTN", "Deposit", 15000), ("Orange", "Withdrawal", 20000), ("MTN", "Airtime", 2000)]):
        fee, com = quote(DEFAULT_RULES, typ, net, "None", amt)
        await db.transactions.insert_one(Transaction(
            profile_id="kiosk-0002", network=net, transaction_type=typ, provider="None", amount=amt, fee_charged=fee,
            commission_earned=com, customer_phone=f"+237 6{i}0000000", reference_code=f"SEED-K2-{i}", source="sms",
            created_at=now - timedelta(hours=i + 1)).model_dump())
    await db.owner_links.insert_many([
        {"owner_id": "owner-0001", "kiosk_id": demo_pid, "created_at": now},
        {"owner_id": "owner-0001", "kiosk_id": "kiosk-0002", "created_at": now},
    ])
    await db.profiles.update_one({"id": demo_pid}, {"$set": {"invite_code": "WB-DEMO01", "staff_code": "K-AKWA01"}})
    await db.attendants.delete_many({"kiosk_id": demo_pid})
    await db.attendants.insert_many([
        {"id": "staff-0001", "kiosk_id": demo_pid, "name": "Brice", "pin_hash": hash_password("1234"), "active": True, "created_at": now},
        {"id": "staff-0002", "kiosk_id": demo_pid, "name": "Aïcha", "pin_hash": hash_password("5678"), "active": True, "created_at": now},
    ])
    # Attribute demo history to attendants so the performance table has data.
    demo_tx = await db.transactions.find({"profile_id": demo_pid}, {"_id": 0, "id": 1}).sort("created_at", 1).to_list(100)
    for i, t in enumerate(demo_tx):
        who = [("staff-0001", "Brice"), ("staff-0002", "Aïcha"), (None, None)][i % 3]
        if who[0]:
            await db.transactions.update_one({"id": t["id"]}, {"$set": {"recorded_by_staff_id": who[0], "recorded_by": who[1]}})
    await db.eod_closings.update_many({"profile_id": demo_pid}, {"$set": {"closed_by_staff_id": "staff-0001", "closed_by": "Brice"}})
    await db.profiles.update_one({"id": "owner-0001"}, {"$set": {"daily_email": {"enabled": False, "time": "20:00", "lang": "fr"}}})
    await db.staff_login_attempts.delete_many({})
    print(f"Seeded owner {OWNER_EMAIL} linked to 2 kiosks")


if __name__ == "__main__":
    asyncio.run(main())
