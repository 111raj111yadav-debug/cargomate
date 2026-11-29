"""Tracking router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.legacy import server_impl as legacy
from ._legacy import attach_legacy_route

router = APIRouter(tags=["tracking"])

attach_legacy_route(router, "/api/tracking/trips/{trip_id}/bootstrap", ["GET"], legacy.get_driver_tracking_bootstrap)
attach_legacy_route(router, "/api/tracking/trips/{trip_id}", ["GET"], legacy.get_trip_tracking_snapshot)

__all__ = ["router"]

