"""Middleware setup utilities."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import CORS_ORIGINS


def _has_cors_middleware(app: FastAPI) -> bool:
    for middleware in getattr(app, "user_middleware", []):
        if getattr(middleware, "cls", None) is CORSMiddleware:
            return True
    return False


def configure_middleware(app: FastAPI) -> None:
    """Apply CORS middleware only when missing (idempotent)."""
    if _has_cors_middleware(app):
        return

    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


__all__ = ["configure_middleware"]
