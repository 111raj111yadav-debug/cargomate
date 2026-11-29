"""Document service compatibility wrappers."""

from __future__ import annotations

from typing import Any, Dict, Optional

from app.legacy import server_impl as legacy

_parse_data_url = legacy._parse_data_url
_validate_document_content_type = legacy._validate_document_content_type
_store_document_in_gridfs = legacy._store_document_in_gridfs
_delete_gridfs_file = legacy._delete_gridfs_file
_gridfs_stream_reader = legacy._gridfs_stream_reader


def parse_data_url(data_url: str) -> Dict[str, Any]:
    return _parse_data_url(data_url)


def validate_document_content_type(document_key: str, content_type: Optional[str]) -> str:
    return _validate_document_content_type(document_key, content_type)


async def store_document_in_gridfs(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await _store_document_in_gridfs(*args, **kwargs)


async def delete_gridfs_file(file_id: Optional[str]) -> None:
    await _delete_gridfs_file(file_id)


async def gridfs_stream_reader(grid_out: Any):
    async for chunk in _gridfs_stream_reader(grid_out):
        yield chunk


async def stream_agency_document(*args: Any, **kwargs: Any):
    return await legacy.stream_agency_document(*args, **kwargs)


async def stream_agency_company_logo(*args: Any, **kwargs: Any):
    return await legacy.stream_agency_company_logo(*args, **kwargs)


async def stream_customer_profile_photo(*args: Any, **kwargs: Any):
    return await legacy.stream_customer_profile_photo(*args, **kwargs)


__all__ = [
    "_delete_gridfs_file",
    "_gridfs_stream_reader",
    "_parse_data_url",
    "_store_document_in_gridfs",
    "_validate_document_content_type",
    "delete_gridfs_file",
    "gridfs_stream_reader",
    "parse_data_url",
    "stream_agency_company_logo",
    "stream_agency_document",
    "stream_customer_profile_photo",
    "store_document_in_gridfs",
    "validate_document_content_type",
]

