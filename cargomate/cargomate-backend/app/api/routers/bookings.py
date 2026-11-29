"""Booking router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.legacy import server_impl as legacy
from ._legacy import attach_legacy_route

router = APIRouter(tags=["bookings"])

attach_legacy_route(router, "/api/customer/transports", ["GET"], legacy.search_customer_transports)
attach_legacy_route(router, "/api/customer/bookings", ["GET"], legacy.list_customer_bookings)
attach_legacy_route(router, "/api/customer/bookings/{booking_id}", ["DELETE"], legacy.delete_customer_booking)
attach_legacy_route(router, "/api/customer/bookings", ["POST"], legacy.create_customer_booking)
attach_legacy_route(router, "/api/agency/requests", ["GET"], legacy.list_agency_requests)
attach_legacy_route(router, "/api/driver/requests", ["GET"], legacy.list_agency_requests)
attach_legacy_route(router, "/api/agency/bookings", ["GET"], legacy.list_agency_bookings)
attach_legacy_route(router, "/api/driver/bookings", ["GET"], legacy.list_agency_bookings)
attach_legacy_route(router, "/api/agency/requests/{booking_id}/accept", ["POST"], legacy.accept_agency_request)
attach_legacy_route(router, "/api/driver/requests/{booking_id}/accept", ["POST"], legacy.accept_agency_request)
attach_legacy_route(router, "/api/agency/bookings/{booking_id}/driver-link", ["POST"], legacy.create_driver_tracking_link)
attach_legacy_route(router, "/api/driver/bookings/{booking_id}/driver-link", ["POST"], legacy.create_driver_tracking_link)
attach_legacy_route(router, "/api/agency/bookings/{booking_id}/complete", ["PATCH"], legacy.complete_agency_booking)
attach_legacy_route(router, "/api/driver/bookings/{booking_id}/complete", ["PATCH"], legacy.complete_agency_booking)

__all__ = ["router"]

