"""Users repository wrappers."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from bson import ObjectId

from app.db.collections import get_users_collection


async def find_by_email(email: str) -> Optional[Dict[str, Any]]:
    return await get_users_collection().find_one({"email": email})


async def find_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    if not ObjectId.is_valid(user_id):
        return None
    return await get_users_collection().find_one({"_id": ObjectId(user_id)})


async def list_users(limit: int = 500) -> List[Dict[str, Any]]:
    cursor = get_users_collection().find({}).sort("createdAt", -1)
    return await cursor.to_list(length=limit)


__all__ = ["find_by_email", "find_by_id", "list_users"]
