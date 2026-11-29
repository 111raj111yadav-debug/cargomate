"""Vehicle service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict, List

from app.legacy import server_impl as legacy

_normalize_vehicle_payload = legacy._normalize_vehicle_payload
_reconcile_vehicle_capacity_status = legacy._reconcile_vehicle_capacity_status
_reconcile_all_vehicle_capacity_status = legacy._reconcile_all_vehicle_capacity_status
_match_truck_for_pickup = legacy.matchTruckForPickup


def normalize_vehicle_payload(raw_data: Dict[str, Any]) -> Dict[str, Any]:
    return _normalize_vehicle_payload(raw_data)


async def reconcile_vehicle_capacity_status(vehicles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return await _reconcile_vehicle_capacity_status(vehicles)


async def reconcile_all_vehicle_capacity_status(batch_size: int = 500) -> None:
    await _reconcile_all_vehicle_capacity_status(batch_size=batch_size)


def match_truck_for_pickup(*args: Any, **kwargs: Any):
    return _match_truck_for_pickup(*args, **kwargs)


__all__ = [
    "_match_truck_for_pickup",
    "_normalize_vehicle_payload",
    "_reconcile_all_vehicle_capacity_status",
    "_reconcile_vehicle_capacity_status",
    "match_truck_for_pickup",
    "normalize_vehicle_payload",
    "reconcile_all_vehicle_capacity_status",
    "reconcile_vehicle_capacity_status",
]

