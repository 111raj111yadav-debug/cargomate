"""Vehicle repository wrappers."""

from __future__ import annotations

from typing import Any, Dict, List

from bson import ObjectId

from app.db.collections import get_vehicles_collection


async def list_by_driver(driver_user_id: str, limit: int = 500) -> List[Dict[str, Any]]:
    cursor = get_vehicles_collection().find({"driverUserId": driver_user_id}).sort("createdAt", -1)
    return await cursor.to_list(length=limit)


async def find_by_id(vehicle_id: str) -> Dict[str, Any] | None:
    if not ObjectId.is_valid(vehicle_id):
        return None
    return await get_vehicles_collection().find_one({"_id": ObjectId(vehicle_id)})


__all__ = ["find_by_id", "list_by_driver"]
