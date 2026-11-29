"""Admin service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict, Optional

from app.legacy import server_impl as legacy


async def dashboard_overview(authorization: Optional[str]) -> Dict[str, Any]:
    return await legacy.admin_dashboard_overview(authorization=authorization)


async def list_users(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.list_users_for_admin(*args, **kwargs)


async def list_vehicles(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.list_vehicles_for_admin(*args, **kwargs)


async def list_transport_requests(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.list_transport_requests_for_admin(*args, **kwargs)


__all__ = ["dashboard_overview", "list_transport_requests", "list_users", "list_vehicles"]

