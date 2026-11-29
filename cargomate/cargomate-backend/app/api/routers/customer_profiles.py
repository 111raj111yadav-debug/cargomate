"""Customer profile router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.services import document_service, profile_service
from ._legacy import attach_legacy_route

router = APIRouter(tags=["customer-profiles"])

attach_legacy_route(router, "/api/customer/profile-status", ["GET"], profile_service.get_customer_profile_status)
attach_legacy_route(router, "/api/customer/profile-photo", ["GET"], document_service.stream_customer_profile_photo)
attach_legacy_route(router, "/api/customer/profile", ["GET"], profile_service.get_customer_profile)
attach_legacy_route(router, "/api/customer/profile", ["POST"], profile_service.submit_customer_profile)

__all__ = ["router"]

