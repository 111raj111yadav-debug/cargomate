"""Admin router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.legacy import server_impl as legacy
from ._legacy import attach_legacy_route

router = APIRouter(tags=["admin"])

attach_legacy_route(router, "/api/admin/dashboard/overview", ["GET"], legacy.admin_dashboard_overview)
attach_legacy_route(router, "/api/admin/users", ["GET"], legacy.list_users_for_admin)
attach_legacy_route(router, "/api/admin/vehicles", ["GET"], legacy.list_vehicles_for_admin)
attach_legacy_route(router, "/api/admin/transport-requests", ["GET"], legacy.list_transport_requests_for_admin)
attach_legacy_route(router, "/api/admin/documents/{document_id}", ["GET"], legacy.stream_admin_document)
attach_legacy_route(router, "/api/admin/users/{user_id}/review", ["GET"], legacy.get_user_review_for_admin)
attach_legacy_route(router, "/api/admin/transport-requests/{request_id}/review", ["GET"], legacy.get_transport_request_review_for_admin)
attach_legacy_route(router, "/api/admin/agency-profiles", ["GET"], legacy.list_agency_profiles_for_admin)
attach_legacy_route(router, "/api/admin/driver-profiles", ["GET"], legacy.list_agency_profiles_for_admin)
attach_legacy_route(router, "/api/admin/agency-profiles/{profile_id}", ["GET"], legacy.get_agency_profile_for_admin)
attach_legacy_route(router, "/api/admin/driver-profiles/{profile_id}", ["GET"], legacy.get_agency_profile_for_admin)
attach_legacy_route(router, "/api/admin/agency-profiles/{profile_id}/status", ["PATCH"], legacy.review_agency_profile)
attach_legacy_route(router, "/api/admin/driver-profiles/{profile_id}/status", ["PATCH"], legacy.review_agency_profile)
attach_legacy_route(router, "/api/admin/customer-profiles", ["GET"], legacy.list_customer_profiles_for_admin)
attach_legacy_route(router, "/api/admin/customer-profiles/{profile_id}", ["GET"], legacy.get_customer_profile_for_admin)
attach_legacy_route(router, "/api/admin/customer-profiles/{profile_id}/status", ["PATCH"], legacy.review_customer_profile)

__all__ = ["router"]

