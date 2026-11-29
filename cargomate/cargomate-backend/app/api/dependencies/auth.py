"""Auth dependency helpers extracted from legacy server module."""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import HTTPException

from app.core.security import _decode_access_token, _extract_bearer_token


def _normalize_account_role(value: Any) -> str:
    normalized = str(value or "").strip().lower()
    if normalized == "driver":
        return "agency"
    return normalized


def _is_agency_role(value: Any) -> bool:
    return _normalize_account_role(value) == "agency"


def _require_admin_payload(authorization: Optional[str]) -> Dict[str, Any]:
    token = _extract_bearer_token(authorization)
    payload = _decode_access_token(token)
    if payload.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return payload


def _require_authenticated_payload(authorization: Optional[str]) -> Dict[str, Any]:
    token = _extract_bearer_token(authorization)
    return _decode_access_token(token)


def _require_agency_payload(authorization: Optional[str]) -> Dict[str, Any]:
    payload = _require_authenticated_payload(authorization)
    if not _is_agency_role(payload.get("role")):
        raise HTTPException(status_code=403, detail="Agency access required")
    payload["role"] = "agency"
    if not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Invalid token payload")
    return payload


def _require_customer_payload(authorization: Optional[str]) -> Dict[str, Any]:
    payload = _require_authenticated_payload(authorization)
    if payload.get("role") != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    if not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Invalid token payload")
    return payload


require_admin_payload = _require_admin_payload
require_agency_payload = _require_agency_payload
require_authenticated_payload = _require_authenticated_payload
require_customer_payload = _require_customer_payload

__all__ = [
    "_require_admin_payload",
    "_require_agency_payload",
    "_require_authenticated_payload",
    "_require_customer_payload",
    "require_admin_payload",
    "require_agency_payload",
    "require_authenticated_payload",
    "require_customer_payload",
]
