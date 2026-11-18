from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_profile
from lib.db import db
from models.schemas import FloatAdjust, FloatAlertsIn, FloatBalance, FloatMovement, FloatType, Profile, RebalanceIn, now_utc

router = APIRouter(tags=["floats"])

ORDER = ["Physical_Cash", "MTN_MoMo_Float", "Orange_Money_Float"]


async def get_floats(profile_id: str) -> list[FloatBalance]:
    docs = await db.floats.find({"profile_id": profile_id}, {"_id": 0}).to_list(10)
    by_type = {d["float_type"]: d for d in docs}
    out = []
    for t in ORDER:
        if t in by_type:
            out.append(FloatBalance(**by_type[t]))
        else:
            fb = FloatBalance(profile_id=profile_id, float_type=t)  # type: ignore[arg-type]
            await db.floats.update_one({"profile_id": profile_id, "float_type": t},
                                       {"$setOnInsert": fb.model_dump()}, upsert=True)
            out.append(fb)
    return out


@router.get("/floats", response_model=list[FloatBalance])
async def list_floats(profile: Profile = Depends(current_profile)):
    return await get_floats(profile.id)


@router.put("/floats/alerts", response_model=Profile)
async def set_alerts(body: FloatAlertsIn, profile: Profile = Depends(current_profile)):
    alerts = body.model_dump()
    await db.profiles.update_one({"id": profile.id}, {"$set": {"float_alerts": alerts}})
    return profile.model_copy(update={"float_alerts": alerts})


@router.put("/floats/{float_type}", response_model=FloatBalance)
async def adjust_float(float_type: FloatType, body: FloatAdjust, profile: Profile = Depends(current_profile)):
    await get_floats(profile.id)
    ts = now_utc()
    await db.floats.update_one({"profile_id": profile.id, "float_type": float_type},
                               {"$set": {"current_balance": body.current_balance, "last_updated": ts}})
    await db.float_movements.insert_one(FloatMovement(
        profile_id=profile.id, kind="adjust", to_type=float_type, amount=body.current_balance, note=body.note,
    ).model_dump())
    doc = await db.floats.find_one({"profile_id": profile.id, "float_type": float_type}, {"_id": 0})
    return FloatBalance(**doc)


@router.post("/floats/rebalance", response_model=list[FloatBalance])
async def rebalance(body: RebalanceIn, profile: Profile = Depends(current_profile)):
    if body.from_type == body.to_type:
        raise HTTPException(status_code=422, detail="Source and destination must differ")
    await get_floats(profile.id)
    ts = now_utc()
    res = await db.floats.update_one(
        {"profile_id": profile.id, "float_type": body.from_type, "current_balance": {"$gte": body.amount}},
        {"$inc": {"current_balance": -body.amount}, "$set": {"last_updated": ts}},
    )
    if res.modified_count == 0:
        raise HTTPException(status_code=400, detail="Insufficient balance in source account")
    await db.floats.update_one(
        {"profile_id": profile.id, "float_type": body.to_type},
        {"$inc": {"current_balance": body.amount}, "$set": {"last_updated": ts}},
    )
    await db.float_movements.insert_one(FloatMovement(
        profile_id=profile.id, kind="rebalance", from_type=body.from_type, to_type=body.to_type,
        amount=body.amount, note=body.note,
    ).model_dump())
    return await get_floats(profile.id)


@router.get("/floats/movements", response_model=list[FloatMovement])
async def movements(profile: Profile = Depends(current_profile)):
    docs = await db.float_movements.find({"profile_id": profile.id}, {"_id": 0}).sort("created_at", -1).to_list(30)
    return [FloatMovement(**d) for d in docs]
