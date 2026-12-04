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
