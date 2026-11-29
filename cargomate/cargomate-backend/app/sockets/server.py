"""Socket.IO server compatibility layer."""

from __future__ import annotations

from typing import Any

import socketio
from app.legacy import server_impl as legacy

from app.core.config import SOCKET_IO_PATH
from .events_tracking import register_tracking_handlers

sio = legacy.sio
register_tracking_handlers()


def create_asgi_app(other_asgi_app: Any) -> socketio.ASGIApp:
    return socketio.ASGIApp(
        sio,
        other_asgi_app=other_asgi_app,
        socketio_path=SOCKET_IO_PATH,
    )


__all__ = ["SOCKET_IO_PATH", "create_asgi_app", "sio"]

