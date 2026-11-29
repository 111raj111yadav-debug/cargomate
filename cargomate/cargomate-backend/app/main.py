"""FastAPI app bootstrap for incremental refactor.

This module is intentionally compatibility-first:
- It still reuses the legacy monolithic FastAPI instance from ``server.py``.
- It exposes an app-factory style API so domain modules can migrate safely.
"""

from __future__ import annotations

import os

from fastapi import FastAPI

from app.legacy import server_impl as legacy
from app.api.routers import include_all_routers
from app.core.exceptions import register_exception_handlers
from app.core.middleware import configure_middleware


def create_app() -> FastAPI:
    """Return the running FastAPI app without changing route contracts."""
    app_instance = legacy.app
    configure_middleware(app_instance)
    register_exception_handlers(app_instance)
    # Modular routers are feature-flagged during strangler migration.
    if os.getenv("CM_ENABLE_MODULAR_ROUTERS", "0") == "1":
        include_all_routers(app_instance)
    return app_instance


app = create_app()
application = app

# Compatibility exports for existing tooling/scripts.
sio = legacy.sio
asgi_app = legacy.asgi_app
SOCKET_IO_PATH = legacy.SOCKET_IO_PATH

__all__ = [
    "SOCKET_IO_PATH",
    "app",
    "application",
    "asgi_app",
    "create_app",
    "sio",
]

