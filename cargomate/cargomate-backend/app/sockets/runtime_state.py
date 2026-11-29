"""Tracking runtime state wrappers."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional, Set

import asyncio
from app.legacy import server_impl as legacy

TRACKING_RUNTIME_STATE: Dict[str, Dict[str, Any]] = legacy.TRACKING_RUNTIME_STATE
TRACKING_DRIVER_SIDS: Dict[str, Set[str]] = legacy.TRACKING_DRIVER_SIDS
TRACKING_LAST_EMIT_AT: Dict[str, datetime] = legacy.TRACKING_LAST_EMIT_AT


def get_tracking_monitor_task() -> Optional[asyncio.Task]:
    return legacy.tracking_monitor_task


def set_tracking_monitor_task(task: Optional[asyncio.Task]) -> None:
    legacy.tracking_monitor_task = task


__all__ = [
    "TRACKING_DRIVER_SIDS",
    "TRACKING_LAST_EMIT_AT",
    "TRACKING_RUNTIME_STATE",
    "get_tracking_monitor_task",
    "set_tracking_monitor_task",
]

