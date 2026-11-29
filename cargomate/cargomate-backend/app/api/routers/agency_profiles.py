"""Agency profile router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.services import document_service, profile_service
from ._legacy import attach_legacy_route

router = APIRouter(tags=["agency-profiles"])

attach_legacy_route(router, "/api/agency/profile-status", ["GET"], profile_service.get_agency_profile_status)
attach_legacy_route(router, "/api/driver/profile-status", ["GET"], profile_service.get_agency_profile_status)
attach_legacy_route(router, "/api/agency/documents/{document_id}", ["GET"], document_service.stream_agency_document)
attach_legacy_route(router, "/api/driver/documents/{document_id}", ["GET"], document_service.stream_agency_document)
attach_legacy_route(router, "/api/agency/company-logo", ["GET"], document_service.stream_agency_company_logo)
attach_legacy_route(router, "/api/driver/company-logo", ["GET"], document_service.stream_agency_company_logo)
attach_legacy_route(router, "/api/agency/profile", ["GET"], profile_service.get_agency_profile)
attach_legacy_route(router, "/api/driver/profile", ["GET"], profile_service.get_agency_profile)
attach_legacy_route(router, "/api/agency/profile", ["POST"], profile_service.update_agency_profile)
attach_legacy_route(router, "/api/driver/profile", ["POST"], profile_service.update_agency_profile)

__all__ = ["router"]

