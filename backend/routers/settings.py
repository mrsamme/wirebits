from fastapi import APIRouter, Depends

from lib.auth import current_profile
from lib.db import db
from lib.rates import merge_rules
from models.schemas import Profile, RateRule, RatesUpdate, RateSettings, now_utc

router = APIRouter(tags=["settings"])


async def get_rules(profile_id: str) -> tuple[list[RateRule], bool]:
    doc = await db.rate_settings.find_one({"profile_id": profile_id}, {"_id": 0})
    return merge_rules(doc["rules"] if doc else None), doc is not None


@router.get("/rates", response_model=RateSettings)
async def read_rates(profile: Profile = Depends(current_profile)):
    rules, custom = await get_rules(profile.id)
    return RateSettings(rules=rules, customized=custom)


@router.put("/rates", response_model=RateSettings)
async def save_rates(body: RatesUpdate, profile: Profile = Depends(current_profile)):
    rules = merge_rules([r.model_dump() for r in body.rules])
    await db.rate_settings.update_one(
        {"profile_id": profile.id},
        {"$set": {"profile_id": profile.id, "rules": [r.model_dump() for r in rules], "updated_at": now_utc()}},
        upsert=True,
    )
    return RateSettings(rules=rules, customized=True)


@router.delete("/rates", response_model=RateSettings)
async def reset_rates(profile: Profile = Depends(current_profile)):
    await db.rate_settings.delete_one({"profile_id": profile.id})
    return RateSettings(rules=merge_rules(None), customized=False)
