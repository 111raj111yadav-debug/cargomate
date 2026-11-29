"""Motor client and database lifecycle wrappers."""

from __future__ import annotations

from typing import Any

from app.legacy import server_impl as legacy


def get_client() -> Any:
    return legacy.client


def get_db() -> Any:
    return legacy.db


async def ensure_connected() -> None:
    await legacy.ensure_indexes()


async def close_connection() -> None:
    await legacy.close_mongo_connection()


__all__ = ["close_connection", "ensure_connected", "get_client", "get_db"]

