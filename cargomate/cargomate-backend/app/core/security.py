"""Token and bearer helpers extracted from legacy server module."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import HTTPException

from app.core.config import JWT_EXPIRES_MINUTES, JWT_SECRET


def _base64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _base64url_decode(data: str) -> bytes:
    padded = data + ("=" * ((4 - len(data) % 4) % 4))
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _create_access_token(payload: Dict[str, Any]) -> str:
    now = int(datetime.utcnow().timestamp())
    exp = now + max(JWT_EXPIRES_MINUTES, 1) * 60

    token_header = {"alg": "HS256", "typ": "JWT"}
    token_payload = {**payload, "iat": now, "exp": exp}

    encoded_header = _base64url_encode(
        json.dumps(token_header, separators=(",", ":")).encode("utf-8")
    )
    encoded_payload = _base64url_encode(
        json.dumps(token_payload, separators=(",", ":")).encode("utf-8")
    )

    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    signature = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    encoded_signature = _base64url_encode(signature)
    return f"{encoded_header}.{encoded_payload}.{encoded_signature}"


def _decode_access_token(token: str) -> Dict[str, Any]:
    try:
        encoded_header, encoded_payload, encoded_signature = token.split(".")
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid token format") from exc

    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    expected_signature = hmac.new(
        JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()

    try:
        provided_signature = _base64url_decode(encoded_signature)
        payload_data = json.loads(_base64url_decode(encoded_payload).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid token payload") from exc

    if not hmac.compare_digest(provided_signature, expected_signature):
        raise HTTPException(status_code=401, detail="Invalid token signature")

    exp = payload_data.get("exp")
    if exp is not None and int(exp) < int(datetime.utcnow().timestamp()):
        raise HTTPException(status_code=401, detail="Token has expired")

    return payload_data


def _create_expiring_token(payload: Dict[str, Any], expires_minutes: int) -> str:
    now = int(datetime.utcnow().timestamp())
    expires_in_seconds = max(expires_minutes, 1) * 60
    token_header = {"alg": "HS256", "typ": "JWT"}
    token_payload = {**payload, "iat": now, "exp": now + expires_in_seconds}

    encoded_header = _base64url_encode(
        json.dumps(token_header, separators=(",", ":")).encode("utf-8")
    )
    encoded_payload = _base64url_encode(
        json.dumps(token_payload, separators=(",", ":")).encode("utf-8")
    )

    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    signature = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    encoded_signature = _base64url_encode(signature)
    return f"{encoded_header}.{encoded_payload}.{encoded_signature}"


def _token_sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization:
        raise HTTPException(status_code=401, detail="Authorization header is required")

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(status_code=401, detail="Invalid authorization scheme")

    return token.strip()


def create_access_token(payload: Dict[str, Any]) -> str:
    return _create_access_token(payload)


def decode_access_token(token: str) -> Dict[str, Any]:
    return _decode_access_token(token)


def create_expiring_token(payload: Dict[str, Any], expires_minutes: int) -> str:
    return _create_expiring_token(payload, expires_minutes)


def token_sha256(value: str) -> str:
    return _token_sha256(value)


def extract_bearer_token(authorization: Optional[str]) -> str:
    return _extract_bearer_token(authorization)


__all__ = [
    "_base64url_decode",
    "_base64url_encode",
    "_create_access_token",
    "_create_expiring_token",
    "_decode_access_token",
    "_extract_bearer_token",
    "_token_sha256",
    "create_access_token",
    "create_expiring_token",
    "decode_access_token",
    "extract_bearer_token",
    "token_sha256",
]
