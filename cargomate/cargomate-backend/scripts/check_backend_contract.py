import json
from pathlib import Path
import sys
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import app.main as modular
from app.legacy import server_impl as legacy
from fastapi.routing import APIRoute


def _collect_routes(source_app) -> List[Dict[str, str]]:
    routes: List[Dict[str, str]] = []
    for route in source_app.routes:
        if not isinstance(route, APIRoute):
            continue
        methods = sorted((route.methods or set()) - {"HEAD", "OPTIONS"})
        for method in methods:
            routes.append(
                {
                    "method": method,
                    "path": route.path,
                    "endpoint": route.endpoint.__name__,
                }
            )
    routes.sort(key=lambda item: (item["path"], item["method"], item["endpoint"]))
    return routes


def _collect_socket_events(source_sio) -> List[Dict[str, str]]:
    events: List[Dict[str, str]] = []
    for namespace, handlers in (source_sio.handlers or {}).items():
        for event in handlers.keys():
            events.append({"namespace": namespace, "event": event})
    events.sort(key=lambda item: (item["namespace"], item["event"]))
    return events


def _build_contract(source_app, source_sio, socket_path: str) -> Dict[str, Any]:
    routes = _collect_routes(source_app)
    return {
        "http": {
            "route_count": len(routes),
            "routes": routes,
        },
        "socket": {
            "path": socket_path,
            "events": _collect_socket_events(source_sio),
        },
    }


def _report_diff(label: str, expected: Dict[str, Any], actual: Dict[str, Any]) -> List[str]:
    errors: List[str] = []

    expected_routes = {
        (r["method"], r["path"], r["endpoint"]) for r in expected["http"]["routes"]
    }
    actual_routes = {
        (r["method"], r["path"], r["endpoint"]) for r in actual["http"]["routes"]
    }

    missing_routes = sorted(expected_routes - actual_routes)
    extra_routes = sorted(actual_routes - expected_routes)

    if expected["socket"]["path"] != actual["socket"]["path"]:
        errors.append(
            f"[{label}] Socket path mismatch: expected={expected['socket']['path']} actual={actual['socket']['path']}"
        )

    expected_events = {
        (e["namespace"], e["event"]) for e in expected["socket"]["events"]
    }
    actual_events = {
        (e["namespace"], e["event"]) for e in actual["socket"]["events"]
    }
    missing_events = sorted(expected_events - actual_events)
    extra_events = sorted(actual_events - expected_events)

    if missing_routes:
        errors.append(f"[{label}] Missing routes: {missing_routes}")
    if extra_routes:
        errors.append(f"[{label}] Extra routes: {extra_routes}")
    if missing_events:
        errors.append(f"[{label}] Missing socket events: {missing_events}")
    if extra_events:
        errors.append(f"[{label}] Extra socket events: {extra_events}")

    if expected["http"]["route_count"] != actual["http"]["route_count"]:
        errors.append(
            f"[{label}] Route count mismatch: expected={expected['http']['route_count']} actual={actual['http']['route_count']}"
        )

    return errors


def main() -> int:
    contract_file = ROOT / "contracts" / "backend_contract.json"

    if not contract_file.exists():
        print(f"Missing contract file: {contract_file}")
        print("Run scripts/export_backend_contract.py first.")
        return 1

    expected = json.loads(contract_file.read_text(encoding="utf-8"))

    expected_contract = {
        "http": expected["http"],
        "socket": expected["socket"],
    }

    legacy_contract = _build_contract(legacy.app, legacy.sio, legacy.SOCKET_IO_PATH)
    modular_contract = _build_contract(modular.app, modular.sio, modular.SOCKET_IO_PATH)

    errors: List[str] = []
    errors.extend(_report_diff("legacy", expected_contract, legacy_contract))
    errors.extend(_report_diff("modular", expected_contract, modular_contract))
    errors.extend(_report_diff("legacy-vs-modular", legacy_contract, modular_contract))

    if errors:
        print("Backend contract check FAILED:")
        for entry in errors:
            print(f" - {entry}")
        return 1

    print("Backend contract check passed.")
    print(f"Routes: {modular_contract['http']['route_count']}")
    print(f"Socket path: {modular_contract['socket']['path']}")
    print(f"Socket events: {len(modular_contract['socket']['events'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

