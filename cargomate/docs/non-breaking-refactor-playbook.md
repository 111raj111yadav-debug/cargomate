# CargoMate Non-Breaking Refactor Playbook

This playbook converts `cargomate-backend/server.py` from monolith to modular architecture without changing API routes, payload contracts, or Socket.IO behavior used by the current frontend.

## 1) Safety Rules (Do Not Skip)

1. Keep legacy runtime path active until all contract checks pass on modular runtime.
2. Keep all current route paths and HTTP methods unchanged.
3. Keep Socket.IO path and event names unchanged:
   - Socket path: `rt/socket.io`
   - Events: `connect`, `disconnect`, `tracking:location`
4. Move code in small batches and run contract checks after each batch.
5. Always keep a one-command rollback path to legacy entrypoint.

## 2) Phase-0 Baseline (Already Added)

Backend changes now in place:
- Compatibility package:
  - `cargomate-backend/app/main.py` re-exports from `server.py`
  - `cargomate-backend/app/asgi.py` exposes `application`
- Package skeleton for modular refactor:
  - `app/api`, `app/core`, `app/db`, `app/schemas`, `app/repositories`, `app/services`, `app/serializers`, `app/sockets`
- Contract tooling:
  - `scripts/export_backend_contract.py`
  - `scripts/check_backend_contract.py`
  - `contracts/backend_contract.json` (baseline snapshot)
- New backend scripts:
  - `npm run dev:new`
  - `npm run start:new`
  - `npm run contract:export`
  - `npm run contract:check`

Current default runtime remains unchanged (`npm run dev` and `npm run start` still use `server.py`).

## 3) Target Backend Structure

```text
cargomate-backend/
  app/
    main.py
    asgi.py
    core/
      config.py
      security.py
      constants.py
    db/
      mongo.py
      indexes.py
    schemas/
      auth.py
      profile.py
      vehicle.py
      booking.py
      admin.py
      tracking.py
      common.py
    repositories/
      users_repo.py
      profiles_repo.py
      vehicles_repo.py
      bookings_repo.py
      trips_repo.py
      documents_repo.py
    services/
      auth_service.py
      maps_service.py
      profile_service.py
      vehicle_service.py
      booking_service.py
      admin_service.py
      tracking_service.py
      document_service.py
    serializers/
      profile_serializers.py
      vehicle_serializers.py
      booking_serializers.py
      admin_serializers.py
    api/
      dependencies/
        auth.py
      routers/
        auth.py
        admin.py
        agency_profile.py
        customer_profile.py
        agency_vehicle.py
        customer_booking.py
        agency_request.py
        tracking.py
        maps_proxy.py
    sockets/
      events_tracking.py
      auth.py
      broadcaster.py
    legacy/
      server_adapter.py
  contracts/
    backend_contract.json
  scripts/
    export_backend_contract.py
    check_backend_contract.py
  server.py   # temporary compatibility shim in later phases
```

## 4) Function Migration Map (From `server.py`)

Move these groups first, preserving function signatures and behavior:

1. `app/core/security.py`
   - `_base64url_encode`, `_base64url_decode`
   - `_create_access_token`, `_decode_access_token`, `_create_expiring_token`, `_token_sha256`
   - `_extract_bearer_token`, `_require_admin_payload`, `_require_authenticated_payload`, `_require_agency_payload`, `_require_customer_payload`

2. `app/core/constants.py`
   - Static constants and options (`TRUCK_TYPE_OPTIONS`, status aliases, tracking stage constants, etc.)

3. `app/db/mongo.py` and `app/db/indexes.py`
   - Mongo connection state and startup/shutdown operations
   - `ensure_indexes`, `close_mongo_connection`

4. `app/services/maps_service.py`
   - `_google_maps_geocode`, `_geocode_india_address`, `_geocode_india_with_fallback_hints`
   - `_build_google_maps_directions_url`, places proxy helpers

5. `app/services/document_service.py`
   - `_parse_data_url`, `_validate_document_content_type`, `_max_size_for_document`
   - `_store_document_in_gridfs`, `_delete_gridfs_file`, `_gridfs_stream_reader`

6. `app/services/profile_service.py`
   - Agency/customer profile validators and context loaders:
     - `_validate_agency_profile_form`, `_validate_agency_documents`
     - `_validate_customer_profile_form`, `_validate_customer_documents`
     - `_resolve_agency_profile_context`, `_resolve_customer_profile_context`
     - `_ensure_agency_is_verified`, `_ensure_customer_is_verified`

7. `app/services/vehicle_service.py`
   - Vehicle normalization and capacity/status logic:
     - `_normalize_vehicle_payload`, `_vehicle_has_bookable_capacity`
     - `_reconcile_vehicle_capacity_status`, `_reconcile_all_vehicle_capacity_status`

8. `app/services/booking_service.py`
   - Booking status/stage/matching logic:
     - `_booking_status_query`, `_booking_status_message`
     - `matchTruckForPickup`, `_build_pickup_match_context`
     - `_extract_tracking_locations`, `_get_tracking_stage`, `_build_tracking_snapshot`

9. `app/services/tracking_service.py`
   - Runtime tracking state and emit/rate-limit logic:
     - `_get_tracking_state`, `_resolve_pickup_stage_events`
     - `_tracking_emit_snapshot_to_sid`, `_tracking_can_emit`, `_tracking_offline_monitor`

10. `app/serializers/*`
    - `_serialize_agency_profile`, `_serialize_customer_profile`
    - `_serialize_vehicle`, `_serialize_transport_for_customer`
    - `_serialize_booking_for_customer`, `_serialize_booking_for_agency`, `_serialize_booking_for_admin`
    - `_serialize_user_for_admin`

11. `app/api/routers/*`
    - Move route handlers as-is:
      - Auth routes to `routers/auth.py`
      - Admin routes to `routers/admin.py`
      - Profile routes to `routers/agency_profile.py` and `routers/customer_profile.py`
      - Vehicle routes to `routers/agency_vehicle.py`
      - Booking/request routes to `routers/customer_booking.py` and `routers/agency_request.py`
      - Tracking routes to `routers/tracking.py`
      - Maps proxy routes to `routers/maps_proxy.py`

12. `app/sockets/events_tracking.py`
    - `connect`, `disconnect`, `handle_driver_tracking_location`

## 5) Step-by-Step Backend Execution Plan (Zero Break)

1. Prepare checks
   - Run: `npm run contract:check`
   - Expected: pass with same route/event counts.

2. Extract pure utility functions
   - Move only deterministic helpers (string/date/number normalization) to `app/core` and `app/services`.
   - Keep imports in `server.py` and call through wrappers.
   - Validate with `npm run contract:check`.

3. Extract security and auth dependencies
   - Move token creation/validation and auth guards.
   - Keep response error messages unchanged.
   - Validate login/session flows manually and run contract check.

4. Extract Mongo lifecycle and repository layer
   - Move collection access patterns into repositories.
   - Keep startup/shutdown hooks functionally identical.
   - Validate startup and key admin/profile endpoints.

5. Extract serializer layer
   - Move response-shaping functions to `app/serializers`.
   - Critical: preserve field names and optional keys exactly.
   - Validate with frontend smoke flow + contract check.

6. Extract domain services (profile/vehicle/booking/tracking/maps/documents)
   - Move internal business logic in small slices.
   - Do not change route handlers yet except import path.
   - Validate each slice with focused manual API checks.

7. Split API routers
   - Introduce `APIRouter` files with identical route decorators and aliases.
   - Register routers in `app/main.py`.
   - Keep `server.py` as compatibility shim importing new app object.
   - Validate with `npm run contract:check`.

8. Split Socket.IO handlers
   - Move handlers into `app/sockets`.
   - Keep same `SOCKET_IO_PATH`, auth payload keys, and event names.
   - Validate driver tracking page end-to-end.

9. Cutover entrypoint (no behavior change expected)
   - Switch runtime to `npm run dev:new` or `npm run start:new`.
   - Keep legacy scripts for immediate rollback.

10. Stabilization window
   - Monitor errors and latency.
   - If mismatch appears, rollback to `npm run dev`/`npm run start` and patch.

## 6) Frontend Refactor Structure (Reduce Page Size Safely)

Target structure:

```text
cargomate-frontend/src/
  app/
    router.jsx
    providers.jsx
  shared/
    api/
      client.js
      authHeaders.js
    components/
      loaders/
      tracking/
      form/
    hooks/
      usePolling.js
      useToast.js
    utils/
      formatters.js
      validators.js
  features/
    auth/
      pages/
        LoginPage.jsx
        RegisterPage.jsx
        AdminLoginPage.jsx
      api/
        authApi.js
      hooks/
        useAuthSession.js
    customer-dashboard/
      pages/
        CustomerDashboardPage.jsx
      components/
        BookingForm.jsx
        TransportList.jsx
        BookingHistory.jsx
        DashboardStats.jsx
      hooks/
        useCustomerDashboardData.js
      api/
        customerApi.js
    driver-dashboard/
      pages/
        DriverDashboardPage.jsx
      components/
        RequestQueue.jsx
        ActiveTrips.jsx
        VehiclePanel.jsx
      hooks/
        useDriverDashboardData.js
      api/
        driverApi.js
    profile/
      pages/
        DriverProfilePage.jsx
        CustomerProfilePage.jsx
      components/
        ProfileForm.jsx
        DocumentUploader.jsx
      api/
        profileApi.js
    tracking/
      pages/
        DriverTrackPage.jsx
        TripTrackingPage.jsx
      components/
        TrackingMapPanel.jsx
        LiveDriverMarker.jsx
        TrackingStatusBadge.jsx
        FloatingTrackingIndicator.jsx
      hooks/
        useTrackingSocket.js
        useTripTrackingStream.js
      api/
        trackingApi.js
```

Frontend migration steps without break:

1. Keep current route paths unchanged in `App.jsx`.
2. Extract API calls from each large page into feature `api/*` files.
3. Extract data loading/polling into feature hooks (`useCustomerDashboardData`, `useDriverDashboardData`).
4. Extract UI sections into components while pages stay as composition shells.
5. Keep response object assumptions unchanged until backend modularization completes.
6. Move one page at a time and verify route-level behavior before next page.

## 7) Rollback Strategy

If any step breaks behavior:

1. Backend rollback command: `npm run dev` or `npm run start` (legacy server entrypoint).
2. Re-run `npm run contract:check` to locate route/socket mismatch.
3. Revert only the last migrated module batch; do not continue with additional moves until contract is green.

## 8) Minimum Validation Checklist Per Step

1. `npm run contract:check` passes.
2. Login flows pass for admin, agency/driver, customer.
3. Driver tracking link creation works.
4. Driver location emit (`tracking:location`) updates tracker page.
5. Booking create/list/delete flows work.
6. Agency vehicle CRUD works.
