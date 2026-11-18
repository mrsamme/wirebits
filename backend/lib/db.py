"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url, tz_aware=True)  # datetimes come back UTC-aware
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "users": [IndexModel([("email", ASCENDING)], name="email", unique=True),
              IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "profiles": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                 IndexModel([("invite_code", ASCENDING)], name="invite_code", unique=True,
                            partialFilterExpression={"invite_code": {"$type": "string"}}),
                 IndexModel([("staff_code", ASCENDING)], name="staff_code", unique=True,
                            partialFilterExpression={"staff_code": {"$type": "string"}})],
    "attendants": [IndexModel([("kiosk_id", ASCENDING), ("active", ASCENDING)], name="kiosk_active"),
                   IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "staff_login_attempts": [IndexModel([("code", ASCENDING)], name="code", unique=True)],
    "owner_links": [IndexModel([("owner_id", ASCENDING), ("kiosk_id", ASCENDING)], name="owner_kiosk", unique=True)],
    "transactions": [IndexModel([("profile_id", ASCENDING), ("created_at", DESCENDING)], name="profile_created")],
    "floats": [IndexModel([("profile_id", ASCENDING), ("float_type", ASCENDING)], name="profile_type", unique=True)],
    "float_movements": [IndexModel([("profile_id", ASCENDING), ("created_at", DESCENDING)], name="profile_created")],
    "eod_closings": [IndexModel([("profile_id", ASCENDING), ("closing_date", DESCENDING)], name="profile_date",
                                unique=True)],
    "payments": [IndexModel([("profile_id", ASCENDING), ("created_at", DESCENDING)], name="profile_created"),
                 IndexModel([("provider", ASCENDING), ("provider_ref", ASCENDING)], name="provider_ref")],
    "rate_settings": [IndexModel([("profile_id", ASCENDING)], name="profile_id", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
