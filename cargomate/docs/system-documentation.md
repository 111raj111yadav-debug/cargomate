# CargoMate System Documentation

## Document Purpose

This document provides a complete, implementation-aligned system overview for CargoMate. It is intended for project reports, academic documentation, architecture review, technical handover, and repository-level reference.

It covers:

- business context and platform purpose
- problem statement and solution model
- system architecture and data flow
- backend and frontend design responsibilities
- libraries and technologies used
- key features, benefits, and future enhancements

## Implementation Alignment Note

The business brief for CargoMate describes a web platform built with React.js, Node.js, and MongoDB. The checked-in repository currently implements:

- a React + Vite frontend
- a Python FastAPI + Socket.IO backend
- MongoDB as the primary datastore
- GridFS for profile and document storage

The backend package metadata still contains legacy Node-era artifacts, but the active runtime entrypoints are Python-based (`uvicorn`, `app.asgi`, and `server.py`). This document therefore reflects the actual repository implementation while preserving the original product goal and business intent.

---

## 1. System Overview

### 1.1 System Profile

| Item | Description |
| --- | --- |
| System type | Web-based logistics and cargo-sharing platform |
| Architecture style | Client-server web application with a modular monolith backend and real-time tracking channel |
| Primary objective | Connect customers needing transport with agencies or drivers that have available truck capacity |
| Core business model | Shared-capacity booking instead of dedicated full-vehicle booking |
| Main user groups | Customers, agencies/drivers, and administrators |
| Deployment model | Browser-based frontend communicating with REST APIs and Socket.IO services |

### 1.2 What the System Is

CargoMate is a web application designed to reduce underutilized cargo capacity in transport vehicles. It allows agencies or truck operators to publish available transport schedules and remaining load space, while customers can search, compare, and book that spare capacity for shipments.

The platform combines marketplace behavior with operational control. It does not stop at listing availability; it also supports:

- role-based onboarding
- document-backed profile verification
- transport listing and capacity management
- booking creation and lifecycle transitions
- live trip tracking for accepted bookings
- administrative oversight and review workflows

### 1.3 Purpose and Core Functionality

The main purpose of CargoMate is to digitize and optimize shared logistics capacity. The system is built to:

- expose unused truck capacity as a bookable inventory
- reduce shipping costs for customers through shared transport utilization
- improve vehicle utilization for transport operators
- provide transparency from booking creation to trip completion
- strengthen trust through profile verification and admin review

### 1.4 Target Users

| User Type | Role in the System | Typical Activities |
| --- | --- | --- |
| Customer | Demand-side user needing cargo transport | complete profile, search vehicles, create bookings, review booking status, track trips |
| Agency / Driver | Supply-side transport operator | submit agency profile, add vehicle schedules, manage capacity, accept requests, generate tracking links, complete bookings |
| Admin | Governance and monitoring user | review users and profiles, inspect vehicles and requests, approve or reject verification submissions, monitor platform activity |

### 1.5 Main Concept

The central concept behind CargoMate is shared cargo capacity.

Instead of requiring a customer to reserve an entire truck, the platform lets agencies publish remaining capacity in kilograms. Customers then book only the amount of space they need, provided the shipment fits the truck's remaining capacity and operating area.

Example:

- A truck traveling from Ahmedabad to Vadodara has `1200 kg` available space.
- A customer books `300 kg`.
- CargoMate reduces the visible remaining capacity to `900 kg`.
- The truck can still be shown to other customers if their shipment fits within the remaining space.

This model improves utilization, reduces logistics waste, and makes transport more accessible to both individuals and businesses.

---

## 2. Problem Statement & Solution

### 2.1 Real-World Problem

Every day, trucks and transport vehicles move between cities with unused cargo space. At the same time, customers often struggle to find transport that is:

- affordable
- reliable
- timely
- transparent

This mismatch creates several operational problems:

- vehicles travel underutilized
- transport costs remain unnecessarily high
- manual coordination slows down booking and pickup
- customers lack visibility once a trip starts
- platform trust is weakened when operators and customers are not verified

### 2.2 Why Existing Approaches Are Often Insufficient

Conventional transport booking processes often focus on point-to-point assignment, not dynamic capacity sharing. In many cases:

- inventory is not exposed as live remaining capacity
- pickup matching is too broad and ignores actual service area or proximity
- status tracking stops at "booked" or "confirmed"
- trip execution depends on calls or manual follow-up
- onboarding and compliance checks are weak or inconsistent

As a result, customers face uncertainty and operators lose monetization opportunities on partially filled trips.

### 2.3 How CargoMate Solves the Problem

| Problem | CargoMate Response | Result |
| --- | --- | --- |
| Unused truck capacity | Capacity-aware listing and booking model | better asset utilization |
| Expensive one-off transport | Shared-capacity booking | lower cost per shipment |
| Poor matching quality | filtering by pickup details, date, weight, and operator verification | more relevant transport options |
| Weak trust | customer and agency profile verification with documents | safer and more credible platform operations |
| No live trip visibility | Socket.IO-based tracking plus tracking snapshot APIs | better execution transparency |
| Pickup uncertainty | stage-driven tracking events such as driver en route, pickup near, and pickup arrived | less coordination friction |

### 2.4 Practical Examples

#### Example 1: Capacity Sharing

- An agency lists a truck with `1000 kg` load capacity and `1000 kg` available space.
- A customer books `200 kg`.
- The system atomically reduces `availableSpace` to `800 kg`.
- If another customer needs `100 kg`, the same truck remains eligible.

#### Example 2: Pickup-Based Matching

- A customer searches using pickup address, pickup city, pickup state, pickup date, and cargo weight.
- CargoMate checks the vehicle's operating cities or states, pickup-date availability window, and remaining capacity.
- If coordinates are provided, the system can also perform radius-based matching using the truck's last known location.
- Only eligible and bookable transports are returned.

#### Example 3: Live Tracking

- An agency accepts a booking and generates a secure tracking link for the assigned driver.
- The driver opens the link and shares location through the browser.
- The system streams location updates to the customer and agency dashboards.
- As the driver moves, the system detects stage changes such as `DRIVER_EN_ROUTE`, `PICKUP_NEAR`, `PICKUP_ARRIVED`, and `IN_TRANSIT`.

---

## 3. System Architecture

### 3.1 High-Level Architecture

CargoMate follows a client-server architecture with a REST API for transactional workflows and Socket.IO for real-time tracking.

```text
Browser Clients
  |-- Customer dashboard
  |-- Agency dashboard
  |-- Admin dashboard
  |-- Driver tracking page
        |
        v
React + Vite Frontend
  |-- routing
  |-- role-aware session handling
  |-- forms and dashboards
  |-- maps and tracking UI
        |
        +-----------------------------+
        |                             |
        v                             v
REST API Calls                  Socket.IO Tracking Channel
        |                             |
        +-------------+---------------+
                      v
FastAPI + ASGI + Socket.IO Backend
  |-- auth
  |-- profiles
  |-- vehicles
  |-- bookings
  |-- tracking
  |-- admin
                      |
                      v
MongoDB + GridFS
  |-- users
  |-- agency_profiles
  |-- customer_profiles
  |-- vehicles
  |-- bookings
  |-- trips
  |-- complaints
  |-- profile_documents bucket
                      |
                      +--> Google Places proxy
                      +--> India Postal Pincode API
                      +--> OpenStreetMap tile service
                      +--> Browser Geolocation API
```

### 3.2 Frontend Layer

The frontend is a browser-based single-page application built with React and Vite. It is organized around role-specific flows and feature modules.

Primary frontend responsibilities:

- render separate experiences for customers, agencies, and admins
- protect routes through role-aware guards
- maintain scoped authentication sessions per role
- communicate with backend APIs through Axios and Fetch
- display maps and live tracking views
- collect address, pincode, and shipment details
- send or receive real-time tracking updates

Notable frontend capabilities:

- `ProtectedRoleRoute` and `ProtectedTrackingRoute` isolate access by role
- role-scoped session storage prevents cross-role token confusion
- Google Places autocomplete improves address entry
- pincode lookup helps populate area, city, and state details
- dashboard data is refreshed through periodic polling, while live trip tracking uses Socket.IO

### 3.3 Backend Layer

The backend is best described as a service-oriented modular monolith with compatibility-first routing.

It uses:

- FastAPI for HTTP endpoints
- ASGI for application hosting
- `python-socketio` for real-time trip communication
- a legacy implementation layer wrapped by modular routers and services

Key backend responsibilities:

- authenticate users and admins
- validate and persist profile submissions
- manage vehicles and capacity
- create and update bookings
- generate secure driver tracking links
- process incoming tracking telemetry
- broadcast trip updates to authorized viewers
- expose review and monitoring endpoints for administrators

### 3.4 Database Layer

MongoDB is the primary operational datastore, and GridFS is used for document and media storage associated with profiles.

Core collections in the current repository include:

| Collection / Store | Purpose |
| --- | --- |
| `users` | account records for customers, agencies, and admins |
| `agency_profiles` | agency verification and business profile data |
| `customer_profiles` | customer verification and business or personal profile data |
| `vehicles` | published transport schedules and capacity inventory |
| `bookings` | booking records, status lifecycle, tracking state, and payment placeholders |
| `trips` | supporting trip data and compatibility records |
| `complaints` | operational complaint and monitoring support data |
| GridFS bucket | uploaded documents and images such as Aadhaar, PAN, company logo, and profile photos |

Important database behaviors:

- user email is indexed uniquely
- profile collections are indexed by user and verification status
- vehicles are indexed for owner-based retrieval and search
- bookings are indexed by customer, agency, status, and tracking state
- vehicle capacity is reconciled against active bookings to prevent drift

### 3.5 External Integrations

| Integration | Role in the System |
| --- | --- |
| Google Places API proxy | address autocomplete and place-details lookup through backend proxy routes |
| India Postal Pincode API | area, city, and state lookup based on Indian pincode |
| OpenStreetMap tiles | base-map rendering in the tracking interface |
| Leaflet / React-Leaflet | interactive mapping and live marker visualization |
| Browser Geolocation API | driver-side location capture in the tracking page |
| Google Maps deep links | optional navigation handoff from tracking views |

### 3.6 Data Flow

#### A. Registration and Verification Flow

1. A customer or agency registers with name, email, mobile number, password, and role.
2. The backend hashes the password and stores the account.
3. The user logs in and receives a JWT.
4. The frontend stores a role-scoped session and enables role-specific routes.
5. The user submits a profile and supporting documents.
6. Documents are stored in GridFS and metadata is stored in the corresponding profile collection.
7. An admin reviews the submission and approves or rejects it.

#### B. Search and Booking Flow

1. A customer opens the search interface and enters pickup date, cargo type, and shipment details.
2. The frontend calls `/api/customer/transports`.
3. The backend filters vehicles by status, date window, capacity, operating area, and operator approval status.
4. The customer selects a truck and submits booking details.
5. The backend validates shipment data and atomically decrements vehicle capacity.
6. A booking record is created with tracking state initialized to `PENDING`.
7. The agency sees the request in its pending request list.

#### C. Acceptance and Tracking Flow

1. The agency accepts a pending booking.
2. The booking status moves to `accepted`, and tracking moves to `DRIVER_EN_ROUTE`.
3. The agency generates a secure, expiring tracking link for the assigned driver.
4. The driver opens the tracking page and receives bootstrap trip data.
5. The frontend uses browser geolocation and emits `tracking:location` events over Socket.IO.
6. The backend stores location updates, calculates pickup proximity, and emits updates to viewers.
7. Customer and agency tracking views update in near real time until completion.

---

## 4. Detailed Architecture Explanation

### 4.1 Backend Structure

CargoMate's backend is organized as a modular monolith that preserves legacy behavior while moving toward clearer service boundaries.

| Module / Path | Responsibility |
| --- | --- |
| `app/asgi.py` | ASGI entrypoint that combines FastAPI and Socket.IO |
| `app/main.py` | application bootstrap and middleware or router registration |
| `app/api/routers` | route groups for auth, bookings, vehicles, profiles, tracking, admin, and utilities |
| `app/api/dependencies` | authentication and role-authorization helpers |
| `app/core` | configuration, JWT utilities, middleware, and exception handling |
| `app/services` | domain-oriented service wrappers used during refactor |
| `app/repositories` | data access wrappers for major collections |
| `app/serializers` | response shaping for vehicles, bookings, tracking, profiles, and users |
| `app/sockets` | Socket.IO server composition and tracking event registration |
| `app/db` | Mongo and collection access wrappers |
| `app/legacy/server_impl.py` | current contract-preserving business implementation |
| `contracts/backend_contract.json` | exported API contract snapshot used for compatibility checks |

Architecturally, this means CargoMate is not a microservices system. It is a single deployable backend with clearly separated modules and a gradual strangler-refactor pattern.

### 4.2 API Design

The system uses a REST-first API design for CRUD and workflow transitions, with Socket.IO used only where continuous real-time communication is required.

API characteristics:

- role-specific endpoints for customer, agency or driver, and admin
- separate resource groups for profiles, vehicles, bookings, tracking, and admin review
- explicit workflow endpoints such as request acceptance and booking completion
- compatibility aliases under both `/api/agency/*` and `/api/driver/*`

Major endpoint groups:

| Endpoint Group | Example Responsibilities |
| --- | --- |
| Authentication | register, login, admin login, admin session validation |
| Customer profile | profile submission, profile-status lookup, profile-photo retrieval |
| Agency profile | profile submission, company-logo retrieval, document streaming, status lookup |
| Vehicle management | list, create, update, status change, delete transport listings |
| Booking management | search transports, create booking, list bookings, delete booking, accept request, complete booking |
| Tracking | driver bootstrap, viewer snapshot, live socket location streaming |
| Admin operations | overview metrics, user review, vehicle review, transport request review, profile approval or rejection |
| Utility services | Google Places autocomplete and place-details proxy |

The exported backend contract in the repository currently records `64` HTTP routes and the primary Socket.IO server event `tracking:location`, with viewer-side broadcasts such as `tracking:snapshot`, `tracking:update`, `tracking:stage`, and `tracking:offline`.

### 4.3 Authentication and Authorization Flow

CargoMate uses JWT-based authentication and role-based authorization.

#### Authentication Flow

1. The user registers an account.
2. The backend hashes the password using `bcrypt`.
3. On login, the backend validates credentials and issues a signed JWT.
4. The token contains role and subject information used for authorization.
5. The frontend stores sessions separately for `customer`, `agency`, and `admin`.

#### Authorization Flow

1. Route guards on the frontend validate token presence, expiry, and role.
2. Axios request interceptors infer the correct role for each API call.
3. The backend validates bearer tokens and enforces role-specific access through dependency helpers.
4. For compatibility, the role `driver` is normalized to `agency`.
5. Admin routes require an admin-scoped token and are isolated from customer and agency sessions.

This design reduces session leakage across roles and supports multiple protected workflows within one frontend application.

### 4.4 Module Interaction and Responsibilities

The main domain modules interact as follows:

| Module | Primary Responsibility | Main Dependencies |
| --- | --- | --- |
| Auth | account creation, login, token issuance | users collection, security helpers |
| Profiles | agency/customer onboarding and verification status | profile collections, GridFS, admin review |
| Vehicles | capacity inventory and schedule management | vehicles collection, profile verification checks |
| Bookings | booking creation, capacity reservation, lifecycle transitions | vehicles, users, profiles, tracking state |
| Tracking | live trip snapshot, telemetry ingestion, stage updates | bookings, sockets, geolocation payloads |
| Admin | monitoring, review, approval or rejection workflows | users, profiles, vehicles, bookings |

Operationally, a booking touches several modules:

1. customer authentication confirms access
2. customer profile verification gates booking eligibility
3. vehicle module confirms capacity and availability
4. booking module reserves capacity and stores shipment details
5. tracking module initializes trip state
6. agency module accepts the request and activates operational tracking

### 4.5 Real-Time Tracking Design

Real-time tracking is one of the strongest architectural components in CargoMate.

#### Driver Link Security

- Agencies generate a booking-specific driver link.
- The link includes an expiring token whose hash is stored against the booking.
- The driver bootstrap endpoint validates token scope, trip association, driver identity, and token rotation state.

#### Socket Flow

1. The driver connects to Socket.IO with `tripId`, token, and role `driver`.
2. The backend validates the connection and joins the socket to a trip room.
3. The driver emits `tracking:location` payloads.
4. The backend stores last location, online state, stage, and timestamps.
5. Viewer clients subscribed to the same trip room receive broadcasts.

#### Tracking Intelligence

The current implementation includes concrete rules for live trip interpretation:

- minimum meaningful movement threshold: `8 meters`
- pickup-near threshold: `500 meters`
- pickup-arrived threshold: `50 meters`
- offline grace threshold: `20 seconds`
- server-side rate limit for tracking updates: approximately `1.8 seconds`

These rules convert raw coordinates into operational milestones that are easier for customers and agencies to understand.

### 4.6 Runtime and Maintainability Considerations

The repository includes several design choices that improve maintainability:

- modular routers can be enabled without breaking legacy route contracts
- service and repository wrappers support gradual refactoring
- contract export and contract-check scripts help preserve API stability
- role aliasing allows old `/driver/*` clients and newer `/agency/*` clients to coexist
- capacity reconciliation protects data integrity when bookings change status

---

## 5. Libraries & Technologies Used

| Technology | Layer | Purpose | Why It Is Used |
| --- | --- | --- | --- |
| React | Frontend | component-based UI development | supports reusable dashboards, forms, and tracking screens |
| Vite | Frontend tooling | dev server and build pipeline | fast startup, efficient bundling, good DX |
| React Router | Frontend | route management and protected navigation | supports role-specific navigation flows |
| Axios | Frontend | API communication | interceptors, timeout handling, auth header injection |
| Socket.IO Client | Frontend | real-time trip updates | reliable reconnection and transport fallback |
| Leaflet + React-Leaflet | Frontend | tracking map rendering | lightweight mapping, marker support, fit-bounds behavior |
| Recharts | Frontend | admin analytics visualization | simple charting for dashboard metrics |
| Lucide React | Frontend | iconography | clean, lightweight icon set for dashboards |
| FastAPI | Backend | HTTP API framework | async performance, clear routing, strong request handling |
| Uvicorn | Backend runtime | ASGI server | lightweight and well-suited for FastAPI |
| python-socketio | Backend | live tracking communication | room-based real-time event streaming |
| Pydantic | Backend | request and payload validation | typed request models and input safety |
| Motor / PyMongo | Backend data access | async MongoDB operations and atomic updates | good fit for high-concurrency document workflows |
| MongoDB | Database | primary application data store | flexible schema for evolving logistics entities |
| GridFS | Document storage | store verification documents and images | keeps binary files near operational profile data |
| bcrypt | Security | password hashing | protects credentials at rest |
| httpx | Backend integration | outbound HTTP calls | used for external proxy requests such as Google Places |
| python-dotenv | Configuration | environment loading | simple config management for local and server deployments |

Additional implementation note:

- Tailwind CSS is available in the frontend toolchain, but the checked-in UI is primarily styled with feature-level and page-level CSS.
- A Firebase dependency exists in the frontend manifest, but there are no active source imports in the current frontend codebase, so it is not treated as a core runtime dependency.

---

## 6. Features of the System

### 6.1 Multi-Role Authentication

CargoMate supports three operational roles:

- customer
- agency
- admin

Each role receives isolated frontend session handling and different route access. This keeps customer booking flows, agency operational flows, and admin governance flows separate and secure.

### 6.2 Customer Profile Management

Customers can create and maintain a verified profile containing:

- personal or business identity
- contact details
- Aadhaar and PAN information
- business information and supporting documents where relevant

The profile status directly controls booking eligibility, which helps ensure that only approved users can create transport requests.

### 6.3 Agency Profile and Document Verification

Agencies can submit an operational profile with:

- identity details
- address details
- experience
- company information
- legal and compliance documents

The system stores uploaded documents and exposes them to admins for review. Approved agencies are then allowed to create transport listings.

### 6.4 Vehicle and Capacity Listing Management

Agencies can create and manage transport schedules with details such as:

- vehicle number
- truck type
- operating cities or states
- available date range
- load capacity
- available space
- driver details
- price

This forms the supply-side inventory of the platform.

### 6.5 Capacity-Aware Search

Customers do not browse static transport entries. The system filters available trucks using actual operational constraints, including:

- pickup date
- cargo weight
- pickup city or state
- operating coverage
- radius match when coordinates exist
- remaining available space
- verified operator status

This ensures search results remain relevant and bookable.

### 6.6 Booking Creation with Shipment Details

The booking flow captures more than a simple source and destination pair. It stores shipment-specific details such as:

- pickup and drop addresses
- city, state, area, and pincode
- contact and receiver information
- weight and cargo type
- fragile or helper-required flags
- price calculation and payment method placeholder

The backend also reduces available truck capacity atomically at booking time.

### 6.7 Booking Lifecycle Management

Bookings move through a structured status lifecycle, including states such as:

- pending
- accepted
- driver_en_route
- pickup_started
- in_transit
- completed

This lifecycle supports operational clarity for both customers and agencies.

### 6.8 Secure Driver Tracking Link Generation

Once a booking is accepted, the agency can generate a time-limited tracking link for the assigned driver. This design ensures that:

- only the assigned driver can publish trip telemetry
- tracking access is scoped to a specific trip
- tracking tokens can expire or be rotated

This is stronger than a public or permanently shareable tracking URL.

### 6.9 Real-Time Trip Tracking

Customers and agencies can observe active trips through:

- an initial tracking snapshot from REST
- live position updates from Socket.IO
- online or offline state indicators
- stage and status changes

This improves transparency and reduces uncertainty during fulfillment.

### 6.10 Smart Pickup Detection

The tracking engine translates location into meaningful milestones:

- `DRIVER_EN_ROUTE`
- `PICKUP_NEAR`
- `PICKUP_ARRIVED`
- `IN_TRANSIT`
- `COMPLETED`

This removes the need for users to interpret coordinates manually.

### 6.11 Admin Dashboard and Review Workflows

The admin interface provides:

- overview metrics and analytics visualizations
- pending verification review
- user listing and inspection
- vehicle and transport request monitoring
- document access for verification decisions

This makes CargoMate an operational platform, not just a user-facing marketplace.

### 6.12 Address, Location, and Mapping Support

The system improves data quality and usability through:

- Google Places autocomplete for addresses
- pincode-based area and city resolution
- map-based visualization using Leaflet and OpenStreetMap
- driver-side geolocation capture
- Google Maps navigation handoff when needed

### 6.13 Capacity Reconciliation and Data Integrity

The backend includes reconciliation logic to align vehicle `availableSpace` with active bookings. This helps prevent stale or incorrect capacity values after booking creation, deletion, or lifecycle changes.

### 6.14 Backward Compatibility for Agency / Driver Routes

The repository supports both agency and driver route aliases, such as:

- `/api/agency/*`
- `/api/driver/*`

Internally, these resolve to the same operational role. This preserves compatibility while the codebase evolves.

---

## 7. Importance of the System

### 7.1 Why the System Is Needed

CargoMate addresses a common logistics inefficiency: vehicles moving with unused cargo space while customers search for affordable transport. A system that can expose spare capacity in a structured and bookable manner has direct value in modern logistics operations.

### 7.2 Industry Relevance

The platform is highly relevant for:

- regional freight movement
- SME logistics coordination
- intercity transport optimization
- marketplace-style transport aggregation
- technology-driven transport operations

As logistics becomes more digital, transparent, and cost-sensitive, systems like CargoMate become increasingly important.

### 7.3 Problems It Directly Addresses

CargoMate is important because it addresses:

- underutilized transport inventory
- lack of booking transparency
- weak operational trust
- pickup coordination inefficiency
- poor visibility during trip execution
- higher-than-necessary shipping costs

### 7.4 Broader Impact

Beyond platform convenience, the system contributes to:

- improved fleet utilization
- reduced unnecessary trips
- better service predictability
- lower operational friction
- more sustainable transport usage

---

## 8. Benefits

### 8.1 Benefits for Customers

- access to partial-capacity transport instead of only full-truck arrangements
- lower shipping cost through shared logistics utilization
- better booking confidence through verified operators
- improved pickup and trip visibility
- simpler shipment creation with assisted address and pincode entry

### 8.2 Benefits for Agencies and Transport Operators

- monetization of spare truck capacity
- structured workflow for listing, booking acceptance, and live execution
- reduced manual coordination during pickup and delivery
- better visibility into active and pending bookings
- improved credibility through formal profile verification

### 8.3 Benefits for Admin and Platform Owners

- centralized governance over users, operators, and bookings
- reviewable document workflows
- visibility into operational health and growth
- ability to intervene in verification and compliance scenarios
- stronger control over marketplace quality

### 8.4 Technical Advantages

- modular monolith design keeps the system simpler than microservices while still maintainable
- MongoDB supports flexible, evolving business entities
- Socket.IO provides resilient live communication
- role-scoped auth reduces token confusion in a multi-role frontend
- contract-oriented refactor support reduces migration risk

---

## 9. Future Enhancements

### 9.1 Product and User Experience Enhancements

Possible product-level improvements include:

- integrated payment gateway and settlement workflows
- notifications by SMS, email, or push for booking and tracking events
- customer ratings and operator performance history
- in-app dispute and support workflows
- dedicated mobile applications for customer and driver use

### 9.2 Operational Intelligence Enhancements

Future intelligence features could include:

- ETA prediction based on trip history and live movement
- route optimization and multi-stop planning
- capacity recommendation based on shipment characteristics
- demand forecasting for popular corridors
- dynamic pricing based on route demand, urgency, and remaining space

### 9.3 Scalability and Platform Upgrades

As traffic grows, the architecture can be strengthened through:

- Redis-backed Socket.IO scaling for multi-instance deployments
- MongoDB replica sets and backup strategies
- background workers for notifications, reconciliation, and document processing
- object storage plus CDN for large document delivery
- observability tooling for logs, metrics, tracing, and alerting

### 9.4 Governance and Enterprise Readiness

For enterprise or regulated deployments, useful additions would include:

- audit logs for admin and verification actions
- stronger role-based access control policies
- API versioning
- automated end-to-end and contract test suites
- anomaly detection for suspicious tracking or booking behavior

---

## 10. Conclusion

CargoMate is a strong example of a modern, shared-capacity logistics platform. It transforms underused transport inventory into a structured digital marketplace and supports the full operational lifecycle from onboarding and verification to booking, live tracking, and completion.

Its strongest qualities are:

- a practical business model centered on spare-capacity utilization
- a role-based workflow that separates customer, agency, and admin responsibilities
- a real-time tracking subsystem that improves execution transparency
- a maintainable architecture that combines modular design with compatibility-preserving evolution

In real-world terms, CargoMate is valuable because it solves a genuine logistics inefficiency. It helps customers transport goods more affordably, helps operators monetize unused capacity, and gives administrators the controls needed to run a trustworthy platform. From both a business and technical perspective, it is a relevant and scalable foundation for a modern logistics marketplace.

---

## Appendix A. Brief of Project/System

### A.1 Project Brief

CargoMate is a web-based cargo-sharing and transport coordination platform that connects customers who need to move goods with agencies or drivers who have available vehicle capacity. The system is designed to reduce underutilized truck space, improve logistics efficiency, lower transportation cost, and provide end-to-end operational visibility from booking to delivery tracking.

### A.2 Project Scope

The current system supports:

- user registration and login
- multi-role access for customer, agency, and admin
- agency and customer profile verification
- vehicle and capacity listing management
- customer transport search and booking
- request acceptance and booking lifecycle management
- live trip tracking through Socket.IO
- admin review and governance workflows

### A.3 Business Objective

The business objective of CargoMate is to convert unused transport capacity into bookable logistics inventory. By doing this, the platform helps:

- customers access transport at a lower cost
- operators improve revenue per vehicle
- administrators maintain trust, quality, and compliance

### A.4 System Summary

| Item | Summary |
| --- | --- |
| System Name | CargoMate |
| Category | Logistics marketplace and transport management web application |
| Delivery Model | Browser-based web app |
| Core Users | Customer, agency or driver, admin |
| Core Value | Shared-capacity transport booking with live tracking and verification workflows |

---

## Appendix B. Work Flow

### B.1 End-to-End Workflow

The operational workflow of CargoMate can be summarized as follows:

1. A customer or agency registers an account and logs into the platform.
2. The user completes a profile and uploads required documents.
3. An admin reviews the profile and either approves or rejects it.
4. An approved agency creates one or more vehicle schedules with capacity and operating-area details.
5. A customer searches for available transport using shipment details such as pickup location, date, and cargo weight.
6. The system returns only matching and capacity-available vehicles.
7. The customer creates a booking request for a selected transport listing.
8. The system reserves the requested capacity and stores a booking record.
9. The assigned agency reviews and accepts the request.
10. The agency generates a secure tracking link for the driver.
11. The driver opens the tracking page and starts location sharing.
12. The customer and agency view live tracking updates until the booking is completed.
13. The agency marks the booking as completed, and the platform closes the operational lifecycle.

### B.2 Role-Based Workflow

#### Customer Workflow

1. Register and log in.
2. Complete profile and wait for approval if required.
3. Search available transport.
4. Select a vehicle and enter shipment details.
5. Create booking.
6. Monitor booking status.
7. Track the trip live after acceptance.

#### Agency Workflow

1. Register and log in.
2. Complete agency profile and upload documents.
3. Wait for admin approval.
4. Create and manage transport listings.
5. View pending requests from customers.
6. Accept a booking request.
7. Generate driver tracking link.
8. Monitor trip progress.
9. Mark booking as completed.

#### Admin Workflow

1. Log in through the admin portal.
2. Review dashboard metrics and recent activity.
3. Review customer and agency profiles.
4. Open supporting documents and approve or reject submissions.
5. Review users, vehicles, and transport requests.
6. Maintain platform governance and service quality.

### B.3 Workflow Table

| Stage | Actor | Action | System Response |
| --- | --- | --- | --- |
| Account creation | Customer / Agency | register and log in | creates account and issues JWT |
| Verification | Customer / Agency | submit profile and documents | stores profile, uploads files, waits for admin review |
| Approval | Admin | approve or reject profile | updates verification status and permissions |
| Inventory creation | Agency | add vehicle and capacity listing | stores schedule and capacity in vehicles collection |
| Search | Customer | search transport | filters vehicles by date, area, capacity, and operator approval |
| Booking | Customer | create booking request | reserves capacity and creates booking record |
| Acceptance | Agency | accept request | changes booking state and enables tracking flow |
| Tracking | Driver / Agency / Customer | share and monitor location | publishes telemetry and pushes real-time updates |
| Completion | Agency | complete booking | marks trip completed and closes tracking lifecycle |

---

## Appendix C. About Tech Stack

### C.1 Tech Stack Overview

CargoMate uses a modern full-stack web architecture. The original brief mentions React, Node.js, and MongoDB. The current repository implementation uses React on the frontend and FastAPI on the backend while continuing to use MongoDB as the database.

### C.2 Stack Breakdown

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | React + Vite | browser UI, routing, forms, dashboards |
| Styling | CSS modules / page CSS, Tailwind available in toolchain | visual presentation |
| API Client | Axios + Fetch | frontend-to-backend communication |
| Realtime | Socket.IO | live tracking updates |
| Maps | Leaflet + React-Leaflet + OpenStreetMap | trip visualization and location display |
| Backend | FastAPI + ASGI + python-socketio | HTTP API and real-time communication |
| Database | MongoDB | operational application data |
| File Storage | GridFS | uploaded documents and images |
| Validation | Pydantic | request schema validation |
| Security | JWT + bcrypt | auth tokens and password hashing |
| External Utilities | Google Places proxy, India Postal Pincode API | address lookup and geographic form assistance |

### C.3 Why This Stack Is Suitable

- React supports reusable UI modules and role-based dashboards.
- Vite speeds up development and frontend builds.
- FastAPI supports async APIs and clear route definitions.
- MongoDB fits flexible logistics entities such as bookings, vehicles, and profiles.
- Socket.IO is appropriate for live tracking and trip-room event broadcasting.
- GridFS keeps uploaded verification documents close to operational data.

### C.4 Runtime Notes

Default runtime values visible in the repository include:

- default API origin: `http://<hostname>:8000`
- default API base URL: `http://<hostname>:8000/api`
- default Socket.IO path: `/socket.io`

The backend also includes legacy compatibility structure so that older route aliases continue to function during refactoring.

---

## Appendix D. All URL

### D.1 Frontend Routes

| Route | Purpose |
| --- | --- |
| `/` | landing page |
| `/login` | shared login page |
| `/register` | user registration page |
| `/driver/track/:tripId` | driver tracking page opened from a secure tracking link |
| `/tracking/trips/:tripId` | live trip tracking page for customer or agency viewers |
| `/admin` | redirect to admin login |
| `/admin/login` | admin login page |
| `/admin/dashboard` | protected admin dashboard |
| `/agency` | protected agency dashboard |
| `/driver` | protected compatibility alias for agency dashboard |
| `/customer` | protected customer dashboard |
| `/agency/agencyprofile` | protected agency profile page |
| `/driver/driverprofile` | protected compatibility alias for agency profile page |
| `/customer/customerprofile` | protected customer profile page |

### D.2 Backend Base URLs

| URL | Description |
| --- | --- |
| `http://<hostname>:8000` | default backend origin from frontend runtime config |
| `http://<hostname>:8000/api` | default REST API base URL |
| `http://<hostname>:8000/socket.io` | default Socket.IO endpoint path |

### D.3 Authentication URLs

| Method | URL |
| --- | --- |
| `POST` | `/api/auth/register` |
| `POST` | `/api/auth/login` |
| `POST` | `/api/admin/login` |
| `GET` | `/api/admin/session` |

### D.4 Customer URLs

| Method | URL |
| --- | --- |
| `GET` | `/api/customer/transports` |
| `GET` | `/api/customer/bookings` |
| `POST` | `/api/customer/bookings` |
| `DELETE` | `/api/customer/bookings/{booking_id}` |
| `GET` | `/api/customer/profile` |
| `POST` | `/api/customer/profile` |
| `GET` | `/api/customer/profile-photo` |
| `GET` | `/api/customer/profile-status` |

### D.5 Agency URLs

| Method | URL |
| --- | --- |
| `GET` | `/api/agency/profile` |
| `POST` | `/api/agency/profile` |
| `GET` | `/api/agency/profile-status` |
| `GET` | `/api/agency/documents/{document_id}` |
| `GET` | `/api/agency/company-logo` |
| `GET` | `/api/agency/vehicles` |
| `POST` | `/api/agency/vehicles` |
| `PUT` | `/api/agency/vehicles/{vehicle_id}` |
| `PATCH` | `/api/agency/vehicles/{vehicle_id}/status` |
| `DELETE` | `/api/agency/vehicles/{vehicle_id}` |
| `GET` | `/api/agency/requests` |
| `POST` | `/api/agency/requests/{booking_id}/accept` |
| `GET` | `/api/agency/bookings` |
| `POST` | `/api/agency/bookings/{booking_id}/driver-link` |
| `PATCH` | `/api/agency/bookings/{booking_id}/complete` |

### D.6 Driver Compatibility URLs

| Method | URL |
| --- | --- |
| `GET` | `/api/driver/profile` |
| `POST` | `/api/driver/profile` |
| `GET` | `/api/driver/profile-status` |
| `GET` | `/api/driver/documents/{document_id}` |
| `GET` | `/api/driver/company-logo` |
| `GET` | `/api/driver/vehicles` |
| `POST` | `/api/driver/vehicles` |
| `PUT` | `/api/driver/vehicles/{vehicle_id}` |
| `PATCH` | `/api/driver/vehicles/{vehicle_id}/status` |
| `DELETE` | `/api/driver/vehicles/{vehicle_id}` |
| `GET` | `/api/driver/requests` |
| `POST` | `/api/driver/requests/{booking_id}/accept` |
| `GET` | `/api/driver/bookings` |
| `POST` | `/api/driver/bookings/{booking_id}/driver-link` |
| `PATCH` | `/api/driver/bookings/{booking_id}/complete` |

### D.7 Tracking URLs

| Method | URL |
| --- | --- |
| `GET` | `/api/tracking/trips/{trip_id}` |
| `GET` | `/api/tracking/trips/{trip_id}/bootstrap` |

Socket events used in the tracking channel:

- `connect`
- `disconnect`
- `tracking:location`
- `tracking:snapshot`
- `tracking:update`
- `tracking:stage`
- `tracking:offline`

### D.8 Admin URLs

| Method | URL |
| --- | --- |
| `GET` | `/api/admin/dashboard/overview` |
| `GET` | `/api/admin/users` |
| `GET` | `/api/admin/users/{user_id}/review` |
| `GET` | `/api/admin/vehicles` |
| `GET` | `/api/admin/transport-requests` |
| `GET` | `/api/admin/transport-requests/{request_id}/review` |
| `GET` | `/api/admin/documents/{document_id}` |
| `GET` | `/api/admin/agency-profiles` |
| `GET` | `/api/admin/agency-profiles/{profile_id}` |
| `PATCH` | `/api/admin/agency-profiles/{profile_id}/status` |
| `GET` | `/api/admin/driver-profiles` |
| `GET` | `/api/admin/driver-profiles/{profile_id}` |
| `PATCH` | `/api/admin/driver-profiles/{profile_id}/status` |
| `GET` | `/api/admin/customer-profiles` |
| `GET` | `/api/admin/customer-profiles/{profile_id}` |
| `PATCH` | `/api/admin/customer-profiles/{profile_id}/status` |

### D.9 Utility and External Service URLs

| Method | URL | Purpose |
| --- | --- | --- |
| `GET` | `/api/utils/google/places/autocomplete` | Google Places autocomplete proxy |
| `GET` | `/api/utils/google/places/details` | Google Places place-details proxy |
| `GET` | `/utils/google/places/autocomplete` | compatibility alias for autocomplete |
| `GET` | `/utils/google/places/details` | compatibility alias for place details |
| `GET` | `https://api.postalpincode.in/pincode/{pincode}` | pincode area, city, and state lookup |
| `GET` | `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png` | OpenStreetMap tile layer |

---

## Appendix E. References

### E.1 Internal Repository References

The following repository files were used as the primary references for this documentation:

- `docs/system-documentation.md`
- `cargomate-frontend/src/app/router/AppRouter.jsx`
- `cargomate-frontend/src/auth/authSession.js`
- `cargomate-frontend/src/shared/config/runtime.js`
- `cargomate-frontend/src/hooks/useGooglePlacesAutocomplete.js`
- `cargomate-frontend/src/hooks/usePincodeLookup.js`
- `cargomate-frontend/src/hooks/useDriverTrackingEngine.js`
- `cargomate-backend/app/main.py`
- `cargomate-backend/app/asgi.py`
- `cargomate-backend/app/core/config.py`
- `cargomate-backend/app/core/security.py`
- `cargomate-backend/app/api/dependencies/auth.py`
- `cargomate-backend/app/api/routers/`
- `cargomate-backend/app/legacy/server_impl.py`
- `cargomate-backend/app/sockets/server.py`
- `cargomate-backend/contracts/backend_contract.json`

### E.2 External Service References Used by the System

- Google Places API, accessed through backend proxy endpoints
- OpenStreetMap tile service for map rendering
- India Postal Pincode API for pincode-based geographic lookup
- Browser Geolocation API for driver location capture

### E.3 Documentation Basis

This document is based on:

- the CargoMate project brief provided by the project owner
- the actual frontend route structure in the current repository
- the actual backend API contract and runtime configuration in the current repository
- the currently implemented authentication, booking, profile, admin, and tracking modules
