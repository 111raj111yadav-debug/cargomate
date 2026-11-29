"""Booking service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict

from app.legacy import server_impl as legacy

_booking_status_query = legacy._booking_status_query
_booking_status_message = legacy._booking_status_message


async def create_booking(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.create_customer_booking(*args, **kwargs)


async def delete_booking(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.delete_customer_booking(*args, **kwargs)


async def accept_booking(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.accept_agency_request(*args, **kwargs)


async def complete_booking(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.complete_agency_booking(*args, **kwargs)


__all__ = [
    "_booking_status_message",
    "_booking_status_query",
    "accept_booking",
    "complete_booking",
    "create_booking",
    "delete_booking",
]

