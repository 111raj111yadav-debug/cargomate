"""Booking repository wrappers."""

from __future__ import annotations

from typing import Any, Dict, List

from bson import ObjectId

from app.db.collections import get_bookings_collection


async def find_by_id(booking_id: str) -> Dict[str, Any] | None:
    if not ObjectId.is_valid(booking_id):
        return None
    return await get_bookings_collection().find_one({"_id": ObjectId(booking_id)})


async def list_by_customer(customer_user_id: str, limit: int = 500) -> List[Dict[str, Any]]:
    cursor = get_bookings_collection().find({"customerUserId": customer_user_id}).sort("createdAt", -1)
    return await cursor.to_list(length=limit)


__all__ = ["find_by_id", "list_by_customer"]
