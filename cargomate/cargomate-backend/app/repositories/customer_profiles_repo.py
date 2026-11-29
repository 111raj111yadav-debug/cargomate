"""Customer profile repository wrappers."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from bson import ObjectId

from app.db.collections import get_customer_profiles_collection


async def find_by_id(profile_id: str) -> Optional[Dict[str, Any]]:
    if not ObjectId.is_valid(profile_id):
        return None
    return await get_customer_profiles_collection().find_one({"_id": ObjectId(profile_id)})


async def list_by_status(status: Optional[str], limit: int = 500) -> List[Dict[str, Any]]:
    query: Dict[str, Any] = {}
    if status and status != "all":
        query["verificationStatus"] = status
    cursor = get_customer_profiles_collection().find(query).sort("submittedAt", -1)
    return await cursor.to_list(length=limit)


__all__ = ["find_by_id", "list_by_status"]
