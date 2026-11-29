"""Tracking service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.legacy import server_impl as legacy

_build_tracking_snapshot = legacy._build_tracking_snapshot
_ensure_tracking_locations = legacy._ensure_tracking_locations
_resolve_pickup_stage_events = legacy._resolve_pickup_stage_events
_is_trip_access_allowed_for_payload = legacy._is_trip_access_allowed_for_payload


def build_tracking_snapshot(booking: Dict[str, Any]) -> Dict[str, Any]:
    return _build_tracking_snapshot(booking)


async def ensure_tracking_locations(booking: Dict[str, Any]) -> Dict[str, Any]:
    return await _ensure_tracking_locations(booking)


def resolve_pickup_stage_events(trip_id: str, distance_meters: Optional[float]) -> List[str]:
    return _resolve_pickup_stage_events(trip_id, distance_meters)


def is_trip_access_allowed_for_payload(booking: Dict[str, Any], payload: Dict[str, Any]) -> bool:
    return _is_trip_access_allowed_for_payload(booking, payload)


__all__ = [
    "_build_tracking_snapshot",
    "_ensure_tracking_locations",
    "_is_trip_access_allowed_for_payload",
    "_resolve_pickup_stage_events",
    "build_tracking_snapshot",
    "ensure_tracking_locations",
    "is_trip_access_allowed_for_payload",
    "resolve_pickup_stage_events",
]

