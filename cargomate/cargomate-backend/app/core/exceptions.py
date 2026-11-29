"""Domain exceptions and optional FastAPI handlers."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class AppDomainError(Exception):
    """Controlled domain error for service-level validation issues."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


async def _app_domain_error_handler(request: Request, exc: AppDomainError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


def register_exception_handlers(app: FastAPI) -> None:
    """Register custom handlers once without changing existing behavior."""
    if getattr(app.state, "_cm_exception_handlers_registered", False):
        return
    app.add_exception_handler(AppDomainError, _app_domain_error_handler)
    app.state._cm_exception_handlers_registered = True


__all__ = ["AppDomainError", "register_exception_handlers"]
