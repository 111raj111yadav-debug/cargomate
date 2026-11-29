"""Google utilities router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.services import google_places_service
from ._legacy import attach_legacy_route

router = APIRouter(tags=["utils-google"])

attach_legacy_route(router, "/api/utils/google/places/autocomplete", ["GET"], google_places_service.autocomplete_proxy)
attach_legacy_route(router, "/utils/google/places/autocomplete", ["GET"], google_places_service.autocomplete_proxy)
attach_legacy_route(router, "/api/utils/google/places/details", ["GET"], google_places_service.place_details_proxy)
attach_legacy_route(router, "/utils/google/places/details", ["GET"], google_places_service.place_details_proxy)

__all__ = ["router"]

