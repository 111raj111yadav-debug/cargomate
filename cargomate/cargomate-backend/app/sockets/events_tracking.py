"""Tracking socket event handlers (legacy compatibility)."""

from __future__ import annotations

from app.legacy import server_impl as legacy

connect = legacy.connect
disconnect = legacy.disconnect
handle_driver_tracking_location = legacy.handle_driver_tracking_location
tracking_offline_monitor = legacy._tracking_offline_monitor


def register_tracking_handlers() -> None:
    """Handlers are already registered on import in legacy mode."""
    return None


__all__ = [
    "connect",
    "disconnect",
    "handle_driver_tracking_location",
    "register_tracking_handlers",
    "tracking_offline_monitor",
]

