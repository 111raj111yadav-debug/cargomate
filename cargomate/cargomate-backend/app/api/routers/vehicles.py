"""Vehicle router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.legacy import server_impl as legacy
from ._legacy import attach_legacy_route

router = APIRouter(tags=["vehicles"])

attach_legacy_route(router, "/api/agency/vehicles", ["GET"], legacy.list_agency_vehicles)
attach_legacy_route(router, "/api/driver/vehicles", ["GET"], legacy.list_agency_vehicles)
attach_legacy_route(router, "/api/agency/vehicles", ["POST"], legacy.create_agency_vehicle)
attach_legacy_route(router, "/api/driver/vehicles", ["POST"], legacy.create_agency_vehicle)
attach_legacy_route(router, "/api/agency/vehicles/{vehicle_id}", ["PUT"], legacy.update_agency_vehicle)
attach_legacy_route(router, "/api/driver/vehicles/{vehicle_id}", ["PUT"], legacy.update_agency_vehicle)
attach_legacy_route(router, "/api/agency/vehicles/{vehicle_id}/status", ["PATCH"], legacy.update_agency_vehicle_status)
attach_legacy_route(router, "/api/driver/vehicles/{vehicle_id}/status", ["PATCH"], legacy.update_agency_vehicle_status)
attach_legacy_route(router, "/api/agency/vehicles/{vehicle_id}", ["DELETE"], legacy.delete_agency_vehicle)
attach_legacy_route(router, "/api/driver/vehicles/{vehicle_id}", ["DELETE"], legacy.delete_agency_vehicle)

__all__ = ["router"]

