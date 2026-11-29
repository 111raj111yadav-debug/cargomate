"""Auth service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict, Optional

from app.legacy import server_impl as legacy

from app.core.security import (
    create_access_token,
    create_expiring_token,
    decode_access_token,
    extract_bearer_token,
)


async def register_user(payload: Any) -> Dict[str, Any]:
    return await legacy.register(payload)


async def login_user(payload: Any) -> Dict[str, Any]:
    return await legacy.login(payload)


async def login_admin(payload: Any) -> Dict[str, Any]:
    return await legacy.admin_login(payload)


async def get_admin_session(authorization: Optional[str]) -> Dict[str, Any]:
    return await legacy.admin_session(authorization=authorization)


__all__ = [
    "create_access_token",
    "create_expiring_token",
    "decode_access_token",
    "extract_bearer_token",
    "get_admin_session",
    "login_admin",
    "login_user",
    "register_user",
]

