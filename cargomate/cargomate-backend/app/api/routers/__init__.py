"""Router registry."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.routing import APIRoute

from .admin import router as admin_router
from .agency_profiles import router as agency_profiles_router
from .auth import router as auth_router
from .bookings import router as bookings_router
from .customer_profiles import router as customer_profiles_router
from .tracking import router as tracking_router
from .utils_google import router as utils_google_router
from .vehicles import router as vehicles_router

ROUTERS = [
    auth_router,
    admin_router,
    agency_profiles_router,
    customer_profiles_router,
    vehicles_router,
    bookings_router,
    tracking_router,
    utils_google_router,
]


def _normalized_methods(methods: set[str] | None) -> set[str]:
    normalized = {str(method).upper() for method in (methods or set())}
    return {method for method in normalized if method not in {"HEAD", "OPTIONS"}}


def _existing_route_signatures(app: FastAPI) -> set[tuple[str, str]]:
    signatures: set[tuple[str, str]] = set()
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        for method in _normalized_methods(route.methods):
            signatures.add((route.path, method))
    return signatures


def include_all_routers(app: FastAPI) -> None:
    """Attach modular routers to the given app without duplicate route registration."""
    if getattr(app.state, "_cm_routers_included", False):
        return

    existing_signatures = _existing_route_signatures(app)
    for router in ROUTERS:
        for route in router.routes:
            if not isinstance(route, APIRoute):
                continue
            route_methods = _normalized_methods(route.methods)
            missing_methods = sorted(
                method
                for method in route_methods
                if (route.path, method) not in existing_signatures
            )
            if not missing_methods:
                continue

            app.add_api_route(
                path=route.path,
                endpoint=route.endpoint,
                methods=missing_methods,
                name=route.name,
                response_model=route.response_model,
                status_code=route.status_code,
                tags=list(route.tags or []),
                dependencies=list(route.dependencies),
                summary=route.summary,
                description=route.description,
                response_description=route.response_description,
                responses=dict(route.responses or {}),
                deprecated=route.deprecated,
                operation_id=route.operation_id,
                include_in_schema=route.include_in_schema,
            )
            for method in missing_methods:
                existing_signatures.add((route.path, method))

    app.state._cm_routers_included = True


__all__ = ["ROUTERS", "include_all_routers"]
