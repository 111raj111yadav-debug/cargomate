"""Document repository wrappers."""

from __future__ import annotations

from typing import Optional

from app.legacy import server_impl as legacy


def get_bucket():
    return legacy.profile_documents_bucket


async def find_latest_agency_document_file_id(driver_user_id: str, document_key: str) -> Optional[str]:
    return await legacy._find_latest_agency_document_file_id(driver_user_id, document_key)


async def find_latest_customer_document_file_id(customer_user_id: str, document_key: str) -> Optional[str]:
    return await legacy._find_latest_customer_document_file_id(customer_user_id, document_key)


__all__ = [
    "find_latest_agency_document_file_id",
    "find_latest_customer_document_file_id",
    "get_bucket",
]

