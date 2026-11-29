"""Mongo index bootstrap wrappers."""

from __future__ import annotations

from app.legacy import server_impl as legacy


async def ensure_indexes() -> None:
    await legacy.ensure_indexes()


__all__ = ["ensure_indexes"]

