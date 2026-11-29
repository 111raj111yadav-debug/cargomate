"""Helpers for wiring legacy endpoints into modular routers."""

from __future__ import annotations

from typing import Callable, Iterable

from fastapi import APIRouter


def attach_legacy_route(router: APIRouter, path: str, methods: Iterable[str], endpoint: Callable) -> None:
    router.add_api_route(path=path, endpoint=endpoint, methods=list(methods))


__all__ = ["attach_legacy_route"]
