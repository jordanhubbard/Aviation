# Tailwheel Addicts Aviation Flight School Management System

> Part of the [Aviation Monorepo](../../README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A Flask-based web application for managing a flight school's operations, including student registration, aircraft and instructor management, booking system, and administrative functions.

**Note**: This application is now part of the Aviation monorepo. For monorepo-wide documentation, see the [root README](../../README.md).

## Quick start

1. **Navigate to the application directory**:
   ```bash
   # From the monorepo root
   cd apps/flightschool
   ```

2. **Run the demo**:
   ```bash
   make demo
   ```

3. **Log in as a student**:
   - Username: student@example.com
   - Password: student123
   - This username and password comes from tests/test_data.json - see this file for admin user credentials as well as pre-loaded aircraft types and other data

## Features

- User Management
  - Student registration and authentication
  - Instructor management with certification tracking
  - Role-based access control (Admin, Instructor, Student)
- Booking System
  - Aircraft and instructor scheduling
  - Interactive calendar with real-time availability
  - Current time display on booking page
  - Color-coded blocks for aircraft and instructor conflicts
  - Conflict prevention for bookings
- Aircraft Management
  - Aircraft registration and status tracking
  - Maintenance status updates
- Administrative Dashboard
  - Resource management interface
  - User status monitoring
  - Booking oversight
- Modern UI/UX
  - Responsive Bootstrap-based design
  - Interactive calendar interface
  - Status indicators and notifications
  - Real-time feedback for booking conflicts
  - Dynamic updates based on selected aircraft/instructor

## Project Structure

```
flightschool/
├── app/
│   ├── __init__.py          # Application factory and extensions
│   ├── models/              # Database models
│   ├── routes/              # Route handlers
│   │   ├── admin.py        # Admin dashboard routes
│   │   ├── auth.py         # Authentication routes
│   │   ├── booking.py      # Booking system routes
│   │   └── main.py         # Main application routes
│   ├── templates/          # Jinja2 templates
│   │   ├── admin/         # Admin interface templates
│   │   ├── auth/          # Authentication templates
│   │   ├── booking/       # Booking system templates
│   │   └── base.html      # Base template
│   └── static/            # Static assets
├── tests/                  # Test suite
│   ├── test_admin.py      # Admin functionality tests
│   ├── test_auth.py       # Authentication tests
│   ├── test_booking.py    # Booking system tests
│   └── test_frontend.py   # UI/Frontend tests
├── migrations/             # Database migrations
├── scripts/               # Utility scripts
├── Makefile              # Build and management commands
├── config.py             # Configuration settings
├── requirements.txt      # Python dependencies
└── run.py               # Application entry point
```

## Setup Instructions

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd flightschool
   ```

2. Set up the environment and install dependencies:
   ```bash
   make init
   ```
   This will:
   - Create a virtual environment
   - Install required packages
   - Initialize the database
   - Create necessary tables

3. Create a `.env` file with the following variables:
   ```
   FLASK_APP=run.py
   FLASK_DEBUG=1
   SECRET_KEY=your-secret-key
   DATABASE_URL=sqlite:///flightschool.db
   ```

## Available Make Commands

- `make init` - Initialize the project (create venv, install deps, setup db)
- `make run` - Start the development server
- `make test` - Run the full test suite
- `make clean` - Remove temporary files and virtual environment
- `make db-init` - Initialize a new database
- `make db-migrate` - Generate database migrations
- `make db-upgrade` - Apply database migrations

## Running the Application

1. Start the development server:
   ```bash
   make run
   ```
   The application will be available at `http://localhost:5000`
   - Or at `http://localhost:5001` if configured for alternate port

2. Default admin credentials:
   - Email: admin@example.com
   - Password: admin123
   - You can log in as a student or instructor using the test data accounts in `tests/test_data.json`.

## Testing

Run the complete test suite:
```bash
make test
```

Run specific test categories:
```bash
# Run frontend tests only
make test-frontend

# Run admin functionality tests
make test-admin

# Run booking system tests
make test-booking
```

## Frontend Smoke Testing

To verify that all major endpoints are up and responding (and that there are no server-side errors or backtraces), use the frontend smoke test workflow:

1. **Start the application in demo mode:**
   ```bash
   make demo
   ```
   This will initialize the database with test data and run the app.

2. **In a separate terminal, run the frontend smoke tests:**
   ```bash
   make frontend-test
   ```
   This will send HTTP requests to all major endpoints and verify:
   - The endpoint responds with a 2xx or 3xx status code
   - The response does not contain a Python traceback or Flask error page

You can add or adjust endpoints in `tests/frontend_smoke_test.py` as your app evolves.

## Development Guidelines

1. Code Style
   - Follow PEP 8 style guide
   - Use meaningful variable and function names
   - Include docstrings for functions and classes
   - Keep functions focused and single-purpose

2. Testing
   - Write tests for new features
   - Ensure all tests pass before committing
   - Include both unit and integration tests
   - Test edge cases and error conditions

3. Git Workflow
   - Create feature branches for new development
   - Write clear, descriptive commit messages
   - Keep commits focused and atomic
   - Test before merging to main branch

4. Adding New Features
   - Update database models in `app/models/`
   - Add new routes in appropriate route module
   - Create/update templates in `app/templates/`
   - Add corresponding tests in `tests/`
   - Update documentation as needed

## Application Behavior Notes

- The booking calendar visually displays all aircraft and instructor conflicts for the selected week.
- Aircraft conflicts are shown in red, instructor conflicts in blue.
- The current UTC time is always displayed above the calendar widget.
- All bookings are validated to prevent double-booking of aircraft or instructors.
- The test data loader (`scripts/load_test_data.py`) automatically converts date fields and ensures consistency with the models.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add/update tests
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details. 

The seven-day booking calendar scrolls horizontally on narrow screens to keep day and time labels readable. Drag with a mouse, or tap a start and then an end on touch screens; panning does not select a range. Week navigation and resource changes preserve the draft and calendar scroll position. Booked resource colors remain visible inside selected-cell outlines.

The booking calendar uses typed resource IDs and repaints when either resource selection changes. Inline booking data uses Jinja HTML-safe JSON. `make test-flightschool-calendar` at the implementation root qualifies the route statements, selected serializer expression and calendar/DOM fixture with the explicit audit Python and locked template-reader artifacts. These checks do not load Flask, access a database, create a booking or replace actual-browser/runtime acceptance.


## Authorized audit reads

Admin audit summaries use bounded record-ID pagination at `/admin/audit-logs`;
each deliberate View Changes action reads one bounded JSON value. Existing login
and admin-role checks remain required. Empty, unavailable, missing and too-large
states are distinct; the viewer displays literal text and never truncates stored
changes or writes audit records.

The single authored `audit-openapi.json` is served at
`/admin/audit-openapi.json` and through the existing gateway at
`/api/v1/school/admin/audit-openapi.json`. Discover it with
`aviation://v1/school/openapi` or `v1.school.describe`; call operations with
`v1.school.request` and their native `/admin/...` paths. HTTP gateway sessions use
the existing `aviation_school_` cookie namespace. MCP requires an explicit
downstream service Cookie header; transport credentials do not grant a user role.
Do not expose session values in examples, logs or URLs. Legacy school routes keep
their existing v1 transport. No per-operation rate limiter or polling is added.

`make test-flightschool-audit` uses selected route/model/template source and a new
in-memory database; it never imports the application or its normal configuration.
Prepare a disposable Python environment from `tests/audit_requirements.txt` using
`pip --require-hashes --only-binary=:all:`. Select its absolute Python executable
with `AVIATION_FLIGHTSCHOOL_TEST_PYTHON` and a fresh absolute output path with
`AVIATION_AUDIT_LOG_FIXTURE`; producer and consumer bind all four current inputs.
These controlled source tests do not establish full browser, deployment or
generated/template/domain acceptance. Those remain separate qualification gates.


## Versioned admin account forms (#770)

Active native School user/instructor forms submit to the existing v2 form service:
POST `/api/v2/forms/admin/users`, `/admin/users/{account_id}/edit` and
`/admin/users/{account_id}/delete` relative to that provider prefix. Account
creation requires an explicit password; role and visible field ownership are
validated, edits retain role/privileges, and deletion requires confirmation and
refuses administrator/self/referenced accounts. Current active administrator,
signed session and CSRF authority remain required. Email syntax uses the same
WTForms validator as the existing login form, without a DNS/mailbox lookup.
Unexpected commit outcomes remain unconfirmed and are never retried automatically.
The browser keeps non-secret entries on failure, clears attempted passwords and
locks uncertain mutation submissions pending a fresh user-list review. Without
JavaScript the same POST returns bounded JSON; read its outcome and navigate back
manually instead of repeating an unconfirmed submission.

Discover all account fields, limits, methods and errors in the existing
`form-openapi-v2.json`, `/api/v2/forms/openapi.json`, gateway
`/api/v2/school-forms/openapi.json`, `aviation://v2/school-forms/openapi` or
`v2.school-forms.describe`. Call service-relative `/admin/users...` with
`v2.school-forms.request` or gateway `/api/v2/school-forms/admin/users...`.
The first-party UI is served by the native School host. Gateway cookies retain
`aviation_school-forms-v2_` and their own scope; MCP requires explicit downstream
service Cookie/CSRF independently of transport authentication. Native `next` GET
pages belong to the existing School page namespace and never transfer cookies
implicitly. MCP's4MiB envelope/response limits and lack of stream/WebSocket relay
remain separate from the65536-byte form limit. No new account rate limiter,
provider/calendar operation, account migration or normal credential provisioning
is introduced.

`make test-flightschool-admin-accounts` selects actual source/model/session/CSRF,
the existing login validator/handler, owned in-memory SQLite and direct/gateway/
real-MCP qualification with explicit `AVIATION_FLIGHTSCHOOL_TEST_PYTHON` built from
the hashed audit requirements. The wire child uses127.0.0.1 port0 and stdin-only
fault/observation controls. A controlled secure WSGI scheme is not TLS; synthetic
upstream429 is not a real app limiter. Maintained source templates use a minimal
base and do not establish full browser/normal factory/native/deployed acceptance.

The retained alternatives `admin/student_list.html`, `admin/instructor_form.html`
and `admin/user_create.html` have no literal render caller in the inspected route
modules. They remain retained, unresolved source rather than accepted active
controls; dynamic/external use and the broader #652 template review are unproven.
The alternative aircraft template is separately tracked by #771.

Legacy public v1 account POST/DELETE behavior is unchanged, including its known
fallback-password/deletion debt. Switching first-party forms to v2 does not retire
or repair v1. #770 remains open until explicit legacy retirement/cutover, independent
review, current authority/receipt/CI, protected delivery and affected readback are
admitted. Existing LWW edits and legacy session-revocation gaps remain explicit;
no focused fixture completes #652/#442 or the broader roadmap.

Account editing preserves stored fields owned by another role. Pending approval
and unavailable are existing stored states, with sign-in limited to active. An
unrecognized historical status is shown literally and requires an explicit known
status selection; the browser never silently defaults it to active. Administrator
profile management and unrecognized legacy identities remain explicit parity/
retirement requirements before #770 can close; this v2 slice does not remove the
existing v1 APIs or the signed-in account-settings route.

The changed admin users/instructors/create/edit HTML pages are also registered
in the existing v1 School schema (`audit-openapi.json`1.8.0), retaining legacy
page login/admin redirects, unpaginated queries and GET/HEAD/public OPTIONS. Their
HTML discovery does not imply legacy mutation retirement. Namespace consumers
retain explicit service cookies and the independent MCP4MiB response boundary.


`make test-flightschool-admin-accounts-browser` separately selects the real base,
static assets and actual account/auth handlers via the private wire child's
`AVIATION_ACCOUNT_FULL_BASE=1` renderer. It seeds only synthetic historical and
long-text rows, uses local hosted-asset fixtures, refuses unexpected requests and
retains desktop/narrow screenshots, accessibility structure and runtime diagnostics.
Provide `AVIATION_FLIGHTSCHOOL_TEST_PYTHON`, a qualified
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` and an optional existing
`AVIATION_BROWSER_ARTIFACT_ROOT`. The default source/wire fixtures still use their
minimal base. This browser check does not prove normal factory/native/deployed
acceptance. Qualification must preserve source/browser custody and normal owned
process cleanup. Account tables expose a labeled keyboard-focusable horizontal
scroll region so narrow layouts keep details and actions reachable.


### Maintenance record forms

The active maintenance list/add/edit screens use administrator/session/CSRF-protected
v2 metadata mutations: POST `/api/v2/forms/admin/maintenance-records`,
`/.../{record_id}/edit` and `/.../{record_id}/delete`. Discover the complete contract
in `form-openapi-v2.json` (2.2.0), the existing gateway/MCP service description and
the owning `flightschool-maintenance-records.md` specification. Native HTML reads
are also described in School `audit-openapi.json` (1.11.0). The existing generic
request adapter and `v2.school-forms.request` carry these operations; no additional
SDK domain API or namespace is required.

Record date, status and Hobbs hours are stored metadata, not a physical inspection
or dispatch determination. Saving or deleting a row leaves fleet clocks, inspection
fields, equipment, squawks and booking availability unchanged. Optional zero,
empty/clear and omitted/preserve values remain distinct; admitted unchanged imported
values are not silently migrated. Equipment ownership and incoming references are
checked, and permanent deletion needs its own explicit confirmation. Unexpected
transaction outcomes are fixed unconfirmed responses and must not be replayed
automatically. Native forms explain JSON outcomes and manual list review.

The list is honestly unpaginated, with a named keyboard-scrollable table instead
of unsupported filter/page controls. The retained `admin/maintenance_view.html`
has no literal tracked-Python render caller in the selected census and keeps its
unresolved alternative-field/endpoint assumptions; it is not an active detail API.
Legacy v1 maintenance POST behavior remains unchanged and requires separate
retirement acceptance. These changes and their synthetic qualifiers do not
complete normal/native/deployed persistence, independent review or #652/#442.


### Administrator booking records (#774)

The active administrator list/create/edit and UTC30-day schedule use the owning
`flightschool-admin-bookings.md` contract. First-party mutations are POST
`/api/v2/forms/admin/bookings`, `/{booking_id}/edit` and `/{booking_id}/delete`
(relative edit/delete paths follow `/admin/bookings`). The existing registered
school-forms-v2 service, OpenAPI2.2.0 and bounded shared browser client own those
native forms; School page OpenAPI1.11.0 describes GET/HEAD/OPTIONS discovery.
Session/active-administrator/CSRF and64KiB/16-pair text admission remain required.

Edit keeps exact stored identities/status/timestamps/notes by default. Replacement
intervals are explicit UTC calendar minutes,30–480 minutes in15-minute steps;
replacement notes are at most16KiB UTF8. Existing historical outliers remain
preservable without re-submitting them. New reservations recheck current active
roles, actual aircraft availability and half-open aircraft/person overlap. There
is no force override or concurrency guarantee. Linked history and recorded
in-progress/completed status permit notes-only edits; deletion requires explicit
confirmation and refuses incoming references. Saving creates no flight history,
clock/inspection change or calendar/provider effect.

`make test-flightschool-admin-bookings` runs selected actual source and four-
transport fixtures; `make test-flightschool-admin-bookings-browser` uses the
owned browser and full-base synthetic renderer. Normal testing-factory tests are
separate. Raw v1 POST compatibility/retirement, independent/native qualification,
protected delivery and release remain distinct acceptance gates.
