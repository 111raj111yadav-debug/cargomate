"""Profile service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict

from app.legacy import server_impl as legacy

_validate_agency_profile_form = legacy._validate_agency_profile_form
_validate_agency_documents = legacy._validate_agency_documents
_validate_customer_profile_form = legacy._validate_customer_profile_form
_validate_customer_documents = legacy._validate_customer_documents
_resolve_agency_profile_context = legacy._resolve_agency_profile_context
_resolve_customer_profile_context = legacy._resolve_customer_profile_context
_ensure_agency_is_verified = legacy._ensure_agency_is_verified
_ensure_customer_is_verified = legacy._ensure_customer_is_verified


def validate_agency_profile_form(form_data: Dict[str, Any]) -> None:
    _validate_agency_profile_form(form_data)


def validate_agency_documents(documents: Dict[str, Any]) -> None:
    _validate_agency_documents(documents)


def validate_customer_profile_form(form_data: Dict[str, Any]) -> str:
    return _validate_customer_profile_form(form_data)


def validate_customer_documents(user_type: str, documents: Dict[str, Any]) -> None:
    _validate_customer_documents(user_type, documents)


async def resolve_agency_profile_context(payload: Dict[str, Any]) -> Dict[str, Any]:
    return await _resolve_agency_profile_context(payload)


async def resolve_customer_profile_context(payload: Dict[str, Any]) -> Dict[str, Any]:
    return await _resolve_customer_profile_context(payload)


async def ensure_agency_is_verified(payload: Dict[str, Any], profile: Dict[str, Any] | None = None) -> Dict[str, Any]:
    return await _ensure_agency_is_verified(payload, profile)


async def ensure_customer_is_verified(payload: Dict[str, Any], profile: Dict[str, Any] | None = None) -> Dict[str, Any]:
    return await _ensure_customer_is_verified(payload, profile)


async def get_agency_profile_status(*args: Any, **kwargs: Any):
    return await legacy.get_agency_profile_status(*args, **kwargs)


async def get_agency_profile(*args: Any, **kwargs: Any):
    return await legacy.get_agency_profile(*args, **kwargs)


async def update_agency_profile(*args: Any, **kwargs: Any):
    return await legacy.update_agency_profile(*args, **kwargs)


async def get_customer_profile_status(*args: Any, **kwargs: Any):
    return await legacy.get_customer_profile_status(*args, **kwargs)


async def get_customer_profile(*args: Any, **kwargs: Any):
    return await legacy.get_customer_profile(*args, **kwargs)


async def submit_customer_profile(*args: Any, **kwargs: Any):
    return await legacy.submit_customer_profile(*args, **kwargs)


__all__ = [
    "_ensure_agency_is_verified",
    "_ensure_customer_is_verified",
    "_resolve_agency_profile_context",
    "_resolve_customer_profile_context",
    "_validate_agency_documents",
    "_validate_agency_profile_form",
    "_validate_customer_documents",
    "_validate_customer_profile_form",
    "ensure_agency_is_verified",
    "ensure_customer_is_verified",
    "get_agency_profile",
    "get_agency_profile_status",
    "get_customer_profile",
    "get_customer_profile_status",
    "resolve_agency_profile_context",
    "resolve_customer_profile_context",
    "submit_customer_profile",
    "update_agency_profile",
    "validate_agency_documents",
    "validate_agency_profile_form",
    "validate_customer_documents",
    "validate_customer_profile_form",
]

