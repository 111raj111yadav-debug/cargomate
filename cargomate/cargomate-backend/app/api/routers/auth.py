"""Auth router (legacy endpoint binding)."""

from fastapi import APIRouter

from app.legacy import server_impl as legacy
from ._legacy import attach_legacy_route

router = APIRouter(tags=["auth"])

attach_legacy_route(router, "/api/auth/register", ["POST"], legacy.register)
attach_legacy_route(router, "/api/auth/login", ["POST"], legacy.login)
attach_legacy_route(router, "/api/admin/login", ["POST"], legacy.admin_login)
attach_legacy_route(router, "/api/admin/session", ["GET"], legacy.admin_session)

__all__ = ["router"]

