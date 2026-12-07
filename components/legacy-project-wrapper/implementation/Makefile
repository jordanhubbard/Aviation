# Aviation Monorepo Makefile
# Provides unified build, clean, test, and run targets for all applications and packages

PYTHON_AUDIT := $(shell command -v python3.12 || command -v python3)
# Resolve pnpm: prefer one on PATH, otherwise let corepack provision the
# version pinned in package.json. Without this the build dies with
# "pnpm: No such file or directory" on any machine that lacks a global pnpm.
PNPM := $(shell command -v pnpm >/dev/null 2>&1 && echo pnpm || (command -v corepack >/dev/null 2>&1 && echo 'corepack pnpm'))
.PHONY: help all build clean test test-docker release
.PHONY: build-node build-python build-clojure
.PHONY: clean-node clean-python clean-clojure
.PHONY: test-node test-go test-sdk-python test-sdk-clojure test-configuration-python test-flight-dynamics test-avionics test-g1000-python test-python test-clojure test-flight-track-analyzer
.PHONY: test-docker-node test-docker-python test-docker-clojure
.PHONY: run-aviation-missions run-flight-planner run-flight-school
.PHONY: run-foreflight-dashboard run-flight-tracker run-weather-briefing
.PHONY: run-g1000-simulator
.PHONY: run-flight-track-analyzer
.PHONY: deploy-check deploy-build deploy-dns deploy-app deploy-verify
.PHONY: stop-all

APP ?= all

# Default goal builds the complete graph; help remains explicit.
.DEFAULT_GOAL := build
help:
	@echo "Aviation Monorepo - Available targets:"
	@echo ""
	@echo "Build & Test:"
	@echo "  make build         - Build all applications and packages"
	@echo "  make clean         - Clean all build artifacts and dependencies"
	@echo "  make test          - Run Node, Go, shared Python SDK, and Flight Track Analyzer suites"
	@echo "  make test-python   - Run other Python suites when their environments are available"
	@echo "  make test-clojure  - Run the Clojure suite when Leiningen is available"
	@echo "  make test-docker   - Run all tests in Docker containers (recommended)"
	@echo ""
	@echo "Run Applications (build + start):"
	@echo "  make run-aviation-missions    - Run Aviation Missions App (port 8080)"
	@echo "  make run-flight-planner       - Run Flight Planner (ports 8000+5173)"
	@echo "  make run-flight-school        - Run Flight School demo (port 5001)"
	@echo "  make run-foreflight-dashboard - Run ForeFlight Dashboard (port 5051)"
	@echo "  make run-flight-tracker       - Run Flight Tracker (port 3001)"
	@echo "  make run-weather-briefing     - Run Weather Briefing (port 3002)"
	@echo "  make run-aviation-accident-tracker - Run Aviation Accident Tracker (port 3003)"
	@echo "  make run-g1000-simulator      - Run G1000 Simulator (backend + frontend)"
	@echo "  make run-flight-track-analyzer - Run Flight Track Analyzer (port 8010)"
	@echo "  make stop-all                 - Stop all running applications"
	@echo "  make deploy-check             - Validate all twelve deployment definitions"
	@echo "  make deploy-build APP=name    - Build a committed app image for do-host1"
	@echo "  make deploy-dns APP=name      - Register its DNS name (DIGITALOCEAN_TOKEN_FILE required)"
	@echo "  make deploy-app APP=name      - Build and install its systemd/Caddy service"
	@echo "  make deploy-verify APP=name   - Check the running revision, public UI, and isolated E2E"
	@echo ""
	@echo "Component targets:"
	@echo "  make build-node          - Build Node.js/TypeScript applications"
	@echo "  make build-python        - Build Python applications"
	@echo "  make build-clojure       - Build Clojure applications"
	@echo "  make clean-node          - Clean Node.js artifacts"
	@echo "  make clean-python        - Clean Python artifacts"
	@echo "  make clean-clojure       - Clean Clojure artifacts"
	@echo "  make test-node           - Test Node.js applications locally"
	@echo "  make test-python         - Test Python applications locally"
	@echo "  make test-clojure        - Test Clojure applications locally"
	@echo "  make test-docker-node    - Test Node.js apps in Docker"
	@echo "  make test-docker-python  - Test Python apps in Docker"
	@echo "  make test-docker-clojure - Test Clojure apps in Docker"
	@echo "  make audit               - Run security audits (Node.js + Python)"
	@echo "  make release             - Run release workflow (tests, changelog, tag, push, GitHub release)"
	@echo ""

#
# BUILD TARGETS
#

all: build

build:
	python3 -I -B deploy/strict_build.py

.PHONY: build-dev
build-dev: build-node build-python build-clojure build-go
	@echo "Developer build targets completed; see each target for skipped prerequisites"

build-go:
	@echo "📦 Building Go applications..."
	@if command -v go >/dev/null 2>&1; then \
		go build -v ./...; \
	else \
		echo "   ⚠️  go not installed — skipping Go build"; \
	fi
	@echo "✅ Go applications build complete"

build-node:
	@echo "📦 Building Node.js/TypeScript applications and packages..."
	@if [ -z "$(PNPM)" ]; then echo "   ❌ neither pnpm nor corepack found; install Node 16.9+ or pnpm" >&2; exit 1; fi
	$(PNPM) install
	$(PNPM) --recursive --if-present run build
	@echo "✅ Node.js/TypeScript build complete"

build-python:
	@echo "🐍 Building Python applications..."
	@echo "   Note: Python apps require virtual environments to be set up manually"
	@echo "   See individual app READMEs for setup instructions"
	$(MAKE) -C apps/flight-track-analyzer build
	@echo "✅ Python applications ready (install dependencies per app)"

build-clojure:
	@echo "☕ Building Clojure applications..."
	@if [ -f apps/aviation-missions-app/Makefile ]; then \
		if docker info >/dev/null 2>&1; then \
			cd apps/aviation-missions-app && $(MAKE) build; \
		else \
			echo "   ⚠️  Docker not running — skipping Clojure container build"; \
		fi \
	fi
	@echo "✅ Clojure build complete"

#
# CLEAN TARGETS
#

clean: clean-node clean-python clean-clojure
	@echo ""
	@echo "✅ Clean complete for all applications!"

clean-node:
	@echo "🧹 Cleaning Node.js/TypeScript artifacts..."
	# Clean workspace build artifacts
	$(PNPM) --recursive --if-present run clean
	# Remove node_modules
	rm -rf node_modules
	rm -rf apps/*/node_modules
	rm -rf packages/*/node_modules
	# Remove build outputs
	rm -rf apps/*/dist
	rm -rf apps/*/build
	rm -rf packages/*/dist
	rm -rf packages/*/build
	# Remove TypeScript cache
	find . -name "*.tsbuildinfo" -type f -delete
	@echo "✅ Node.js/TypeScript artifacts cleaned"

clean-python:
	@echo "🧹 Cleaning Python artifacts..."
	# Remove Python caches
	find . -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete
	find . -type f -name "*.pyo" -delete
	find . -type d -name "*.egg-info" -exec rm -rf {} + 2>/dev/null || true
	# Remove pytest cache
	find . -type d -name ".pytest_cache" -exec rm -rf {} + 2>/dev/null || true
	# Remove coverage reports
	find . -type f -name ".coverage" -delete
	find . -type d -name "htmlcov" -exec rm -rf {} + 2>/dev/null || true
	# Clean individual Python apps
	@if [ -f apps/flight-planner/Makefile ]; then cd apps/flight-planner && $(MAKE) clean; fi
	@if [ -f apps/flightschool/Makefile ]; then cd apps/flightschool && $(MAKE) clean; fi
	@if [ -f apps/foreflight-dashboard/Makefile ]; then cd apps/foreflight-dashboard && $(MAKE) clean; fi
	@echo "✅ Python artifacts cleaned"

clean-clojure:
	@echo "🧹 Cleaning Clojure artifacts..."
	@if [ -f apps/aviation-missions-app/Makefile ]; then \
		cd apps/aviation-missions-app && $(MAKE) clean; \
	fi
	@echo "✅ Clojure artifacts cleaned"

#
# TEST TARGETS
#

test: test-missions-bootstrap test-node test-go test-sdk-python test-sdk-clojure test-configuration-python test-flight-dynamics test-avionics test-g1000-python test-flight-track-analyzer
	@echo ""
	@echo "✅ Core application tests complete!"

.PHONY: test-missions-bootstrap
test-missions-bootstrap:
	python3 -I -B -m unittest discover -s deploy -p test_missions_backend_runner.py

test-flight-track-analyzer:
	$(MAKE) -C apps/flight-track-analyzer test


.PHONY: test-function-audit test-function-audit-fixtures test-function-audit-packet
test-function-audit: test-function-audit-fixtures test-function-audit-packet

test-function-audit-fixtures:
	"$${AVIATION_AUDIT_PYTHON:?Select the exact audit Python}" -I -S -B scripts/test_application_reader_transport.py
	$(PNPM) exec node --test --test-concurrency=1 scripts/test_application_function_audit.cjs scripts/test_application_mixed_audit.cjs scripts/test_application_python_audit.cjs scripts/test_application_roots_audit.cjs scripts/test_application_clojure_audit.cjs scripts/test_application_paged_audit.cjs scripts/test_application_template_audit.cjs
	"$${AVIATION_AUDIT_PYTHON:?Select the exact audit Python}" -I -S -B scripts/test_prepare_application_clojure_reader.py
	"$${AVIATION_AUDIT_PYTHON:?Select the exact audit Python}" -I -S -B scripts/test_application_template_ast.py
	"$${AVIATION_AUDIT_PYTHON:?Select the exact audit Python}" -I -S -B scripts/test_prepare_application_template_reader.py

test-function-audit-packet:
	$(PNPM) exec node scripts/check_application_function_audit.cjs


.PHONY: test-flightschool-calendar
test-flightschool-calendar:
	"$${AVIATION_AUDIT_PYTHON:?Select the exact audit Python}" -I -S -B apps/flightschool/tests/booking_calendar_source.py
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/booking_calendar_source.test.cjs


.PHONY: test-flightschool-audit
test-flightschool-audit:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/audit_log_source.py --with-client-fixture "$${AVIATION_AUDIT_LOG_FIXTURE:?Select a fresh absolute fixture output path}"
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/audit_log_source.test.cjs

.PHONY: test-flightschool-checkout test-flightschool-availability test-flightschool-recurring
test-flightschool-checkout:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/checkout_grounding_source.py

test-flightschool-availability:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/booking_availability_source.py

test-flightschool-recurring:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/recurring_source.py

.PHONY: test-flightschool-bounded-forms
test-flightschool-bounded-forms:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/form_admission_source.py
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/bounded_forms_source.py

.PHONY: test-flightschool-dashboard
test-flightschool-dashboard:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/dashboard_source.py

.PHONY: test-flightschool-aircraft
test-flightschool-aircraft:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/aircraft_admin_source.py
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/aircraft_admin_wire.test.mjs

.PHONY: test-flightschool-aircraft-browser
test-flightschool-aircraft-browser:
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/aircraft_admin_browser.test.mjs

.PHONY: test-flightschool-admin-accounts-browser
test-flightschool-admin-accounts-browser:
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/admin_accounts_browser.test.mjs

.PHONY: test-flightschool-admin-accounts
test-flightschool-admin-accounts:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/admin_accounts_source.py
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/admin_accounts_wire.test.mjs

.PHONY: test-flightschool-cancellation
test-flightschool-cancellation:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/cancellation_source.py
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/cancellation_wire.test.mjs

.PHONY: test-flightschool-flight-logs
test-flightschool-flight-logs:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/admin_flight_logs_source.py
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/owner_flight_logs_source.py
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/owner_flight_log_exports_source.py
.PHONY: test-preflight
test-preflight:
	$(PNPM) exec node --test apps/preflight-check/calculations.test.mjs apps/preflight-check/state.test.mjs apps/preflight-check/state-ui.test.mjs

.PHONY: test-node-syntax
test-node-syntax:
	python3 -I -S -B scripts/test_qualify_node_syntax.py

test-node:
	@echo "🧪 Running Node.js/TypeScript tests..."
	$(PNPM) install --frozen-lockfile
	$(MAKE) test-function-audit
	$(MAKE) test-node-syntax
	$(MAKE) test-flightschool-calendar
	$(MAKE) test-flightschool-audit
	$(MAKE) test-flightschool-checkout
	$(MAKE) test-flightschool-availability
	$(MAKE) test-flightschool-recurring
	$(MAKE) test-flightschool-bounded-forms
	$(MAKE) test-flightschool-dashboard
	$(MAKE) test-flightschool-flight-logs
	$(MAKE) test-flightschool-cancellation
	$(MAKE) test-flightschool-admin-accounts
	$(MAKE) test-flightschool-aircraft
	$(MAKE) test-flightschool-maintenance
	$(MAKE) test-flightschool-admin-bookings
	$(PNPM) --filter @aviation/shared-sdk run build
	$(PNPM) exec node packages/shared-sdk/scripts/test-weight-balance-path.mjs packages/shared-sdk/dist/aviation/weight-balance-path.js
	$(PNPM) exec node packages/shared-sdk/scripts/test-weight-balance-path.mjs packages/shared-sdk/dist-esm/aviation/weight-balance-path.js
	$(MAKE) test-preflight
	$(PNPM) exec node --test deploy/isolated-outcome.test.mjs
	$(PNPM) --filter @aviation/nav-data run build
	$(PNPM) --filter @aviation/keystore run build
	$(PNPM) --filter @aviation/ai-explainer run build
	@# Ask pnpm to resolve each package's test binary from the workspace. This
	@# keeps the root test command portable across fresh and retained checkouts.
	@ran=0; skipped=0; \
	for pkg in packages/shared-sdk packages/nav-data packages/ai-explainer packages/ui-framework packages/keystore packages/aviation-config \
	           apps/aviation-accident-tracker/backend apps/aviation-accident-tracker/frontend \
	           apps/flight-planner/frontend apps/foreflight-dashboard/frontend apps/aviation-chat apps/flight-tracker apps/g1000-simulator; do \
		if $(PNPM) --filter "./$$pkg" exec vitest --version >/dev/null 2>&1; then \
			echo "  Testing $$pkg..."; \
			if [ "$$pkg" = "packages/keystore" ]; then test_path=src; else test_path=; fi; \
			if [ "$$pkg" = "apps/aviation-chat" ] || [ "$$pkg" = "apps/flight-tracker" ] || [ "$$pkg" = "apps/g1000-simulator" ]; then no_tests_flag=; else no_tests_flag=--passWithNoTests; fi; \
			$(PNPM) --filter "./$$pkg" exec vitest run $$no_tests_flag $$test_path || exit 1; \
			ran=$$((ran + 1)); \
		elif [ "$$pkg" = "apps/aviation-chat" ]; then \
			echo "Aviation Chat memory tests require the declared Vitest runner" >&2; exit 1; \
		elif [ -f "$$pkg/package.json" ]; then \
			echo "  Skipping $$pkg (vitest unavailable)"; \
			skipped=$$((skipped + 1)); \
		fi \
	done; \
	echo "  Testing apps/meta-app..."; \
	$(PNPM) --filter @aviation/meta-app run test || exit 1; \
	ran=$$((ran + 1)); \
	if [ $$ran -eq 0 ]; then \
		echo "⚠️  Node.js/TypeScript tests SKIPPED ($$skipped suites unavailable)"; \
	else \
		echo "✅ Node.js/TypeScript tests PASSED ($$ran run, $$skipped skipped)"; \
	fi

test-go:
	@echo "🧪 Running Go tests..."
	@if command -v go >/dev/null 2>&1; then \
		go test ./... || exit 1; \
		echo "✅ Go tests PASSED"; \
	else \
		echo "   ⚠️  SKIPPED (go not installed)"; \
	fi

test-sdk-python:
	@echo "🧪 Running Python shared SDK tests..."
	$(PNPM) install --frozen-lockfile --filter @aviation/ai-explainer...
	$(PNPM) --filter @aviation/shared-sdk run build
	$(PNPM) exec node packages/shared-sdk/scripts/test-weight-balance-path.mjs packages/shared-sdk/dist/aviation/weight-balance-path.js
	$(PNPM) exec node packages/shared-sdk/scripts/test-weight-balance-path.mjs packages/shared-sdk/dist-esm/aviation/weight-balance-path.js
	$(PNPM) --filter @aviation/keystore run build
	$(PNPM) --filter @aviation/ai-explainer run build
	@set -e; \
	python_env="$(abspath _build/python-envs/shared-sdk)"; \
	python3 -m venv "$$python_env"; \
	"$$python_env/bin/python" -m pip install -q -c deploy/python-web-constraints.txt -e packages/shared-sdk/python pytest httpx fastapi flask; \
	"$$python_env/bin/python" -m pytest packages/keystore/python/tests packages/shared-sdk/python/tests -q
	@echo "✅ Python shared SDK tests PASSED"

test-sdk-clojure:
	@if command -v lein >/dev/null 2>&1; then \
		set -e; \
		$(PNPM) install --frozen-lockfile --filter @aviation/ai-explainer...; \
		$(PNPM) --filter @aviation/ai-explainer... run build; \
		cd packages/shared-sdk/clojure; \
		AVIATION_EXPLANATION_NODE_ENTRY="$(abspath packages/ai-explainer/dist/run.js)" lein test; \
	else echo "⚠️  JVM shared SDK tests SKIPPED (Leiningen not installed; required in Common Aviation SDK CI)"; fi

test-configuration-python:
	@echo "🧪 Running Python configuration Component and runtime adapter tests..."
	$(PNPM) install --frozen-lockfile --filter @aviation/keystore...
	$(PNPM) --filter @aviation/shared-sdk run build
	$(PNPM) --filter @aviation/keystore run build
	@set -e; \
	python_env="$(abspath _build/python-envs/configuration)"; \
	python3 -m venv "$$python_env"; \
	"$$python_env/bin/python" -m pip install -q -c deploy/python-web-constraints.txt -e packages/shared-sdk/python pytest httpx fastapi; \
	PYTHONPATH=packages/aviation-config/python "$$python_env/bin/python" -m pytest packages/aviation-config/python/tests -q
	@echo "✅ Python configuration Component tests PASSED"

test-flight-dynamics:
	@echo "🧪 Running flight-dynamics Component tests..."
	@python_env="$(abspath _build/python-envs/flight-dynamics)"; \
	python3 -m venv "$$python_env"; \
	"$$python_env/bin/python" -m pip install -q -c deploy/python-web-constraints.txt -e packages/shared-sdk/python -e packages/flight-dynamics pytest httpx; \
	"$$python_env/bin/python" -m pytest packages/flight-dynamics/tests packages/flight-dynamics/test_api.py -q
	@echo "✅ Flight-dynamics Component tests PASSED"

test-avionics:
	@echo "🧪 Running avionics Component tests..."
	$(PNPM) install --frozen-lockfile
	$(PNPM) --filter @aviation/shared-sdk run build
	$(PNPM) --filter @aviation/keystore run build
	$(PNPM) --filter @aviation/aviation-config run build
	$(PNPM) --filter @aviation/g1000-protocols run build
	$(PNPM) --filter @aviation/g1000-protocols run test
	$(PNPM) --filter @aviation/g1000-avionics-sdk run build
	$(PNPM) --filter @aviation/g1000-avionics-sdk run test
	$(PNPM) --filter @aviation/g1000-rendering run build
	$(PNPM) --filter @aviation/g1000-rendering run test
	@python_env="$(abspath _build/python-envs/avionics)"; \
	python3 -m venv "$$python_env"; \
	"$$python_env/bin/python" -m pip install -q -e packages/g1000-avionics-sdk/python pytest; \
	"$$python_env/bin/python" -m pytest packages/g1000-avionics-sdk/python/tests -q
	$(PNPM) --filter g1000-simulator-frontend run build
	@echo "✅ Avionics Component tests PASSED"

test-g1000-python:
	@echo "🧪 Running G1000 Python compatibility tests..."
	$(PNPM) install --frozen-lockfile --filter @aviation/keystore...
	$(PNPM) --filter @aviation/shared-sdk run build
	$(PNPM) --filter @aviation/keystore run build
	@set -e; \
	python_env="$(abspath _build/python-envs/g1000)"; \
	python3 -m venv "$$python_env"; \
	(cd apps/g1000-simulator/backend && "$$python_env/bin/python" -m pip install -q -r requirements.txt pytest pytest-asyncio httpx); \
	settings_test_dir=$$(mktemp -d); \
	trap 'rm -rf "$$settings_test_dir"' EXIT; \
	KEYSTORE_PATH="$$settings_test_dir/unconfigured.keystore" \
	KEYSTORE_ENCRYPTION_KEY=synthetic-g1000-test-master-key-32-characters \
	AVIATION_KEYSTORE_BRIDGE="$(abspath packages/keystore/dist/bridge.js)" \
	PYTHONPATH=apps/g1000-simulator/backend "$$python_env/bin/python" -m pytest --import-mode=importlib apps/g1000-simulator/backend/tests apps/g1000-simulator/tests/backend -q
	@echo "✅ G1000 Python compatibility tests PASSED"

test-python:
	@echo "🧪 Running Python tests..."
	@ran=0; skipped=0; \
	echo "   Flight Planner:"; \
	if [ -d apps/flight-planner/.venv ] || [ -d apps/flight-planner/venv ] || python3 -c 'import pytest, fastapi, pandas' >/dev/null 2>&1; then \
		(cd apps/flight-planner && $(MAKE) backend-test) || exit 1; ran=$$((ran + 1)); \
	else \
		echo "   ⚠️  SKIPPED (local Python dependencies unavailable; run make test-docker separately)"; skipped=$$((skipped + 1)); \
	fi; \
	echo ""; \
	echo "   Flight School:"; \
	if [ -d apps/flightschool/venv ]; then \
		(cd apps/flightschool && $(MAKE) test) || exit 1; ran=$$((ran + 1)); \
	else \
		echo "   ⚠️  SKIPPED (local Python dependencies unavailable; run make test-docker separately)"; skipped=$$((skipped + 1)); \
	fi; \
	echo ""; \
	echo "   ForeFlight Dashboard:"; \
	echo "   ⚠️  SKIPPED (container suite is available through make test-docker)"; skipped=$$((skipped + 1)); \
	echo ""; \
	echo "   G1000 Simulator:"; \
	if [ -d apps/g1000-simulator/.venv ] || [ -d apps/g1000-simulator/venv ] || python3 -c 'import pytest, fastapi' >/dev/null 2>&1; then \
		(cd apps/g1000-simulator && $(MAKE) backend-test) || exit 1; ran=$$((ran + 1)); \
	else \
		echo "   ⚠️  SKIPPED (local Python dependencies unavailable; run make test-docker separately)"; skipped=$$((skipped + 1)); \
	fi; \
	echo ""; \
	echo "   Flight Track Analyzer:"; \
	(cd apps/flight-track-analyzer && $(MAKE) test) || exit 1; ran=$$((ran + 1)); \
	if [ $$ran -eq 0 ]; then \
		echo "⚠️  Python tests SKIPPED (0 run, $$skipped unavailable) - this is NOT a pass"; \
	else \
		echo "✅ Python tests PASSED ($$ran run, $$skipped skipped)"; \
	fi

test-clojure:
	@echo "🧪 Running Clojure tests..."
	@if [ -f apps/aviation-missions-app/Makefile ]; then \
		if command -v lein >/dev/null 2>&1; then \
			cd apps/aviation-missions-app && lein test; \
		else \
			echo "   ⚠️  SKIPPED (lein unavailable; run make test-docker separately)"; \
		fi \
	fi
	@echo "   (Clojure suite runs locally when lein is available)"

#
# DOCKER TEST TARGETS (Containerized Testing)
#

test-docker: test-docker-node test-docker-python test-docker-clojure
	@echo ""
	@echo "✅ All containerized tests complete!"

test-docker-node:
	@echo "🐳 Running Node.js/TypeScript tests in Docker..."
	@echo "   Aviation Accident Tracker:"
	@if [ -f apps/aviation-accident-tracker/Makefile ]; then \
		cd apps/aviation-accident-tracker && $(MAKE) docker-test || echo "   ⚠️  Tests failed"; \
	fi
	@echo ""
	@echo "   Flight Tracker:"
	@if [ -f apps/flight-tracker/Makefile ]; then \
		cd apps/flight-tracker && $(MAKE) docker-test || echo "   ⚠️  Tests failed"; \
	fi
	@echo ""
	@echo "   Weather Briefing:"
	@if [ -f apps/weather-briefing/Makefile ]; then \
		cd apps/weather-briefing && $(MAKE) docker-test || echo "   ⚠️  Tests failed"; \
	fi
	@echo "✅ Node.js/TypeScript Docker tests complete"

test-docker-python:
	@echo "🐳 Running Python tests in Docker..."
	@echo "   Flight Planner:"
	@if [ -f apps/flight-planner/Makefile ]; then \
		cd apps/flight-planner && $(MAKE) test-docker || echo "   ⚠️  Tests failed or not configured"; \
	fi
	@echo ""
	@echo "   Flight School:"
	@if [ -f apps/flightschool/Makefile ]; then \
		cd apps/flightschool && $(MAKE) docker-test || echo "   ⚠️  Tests failed or not configured"; \
	fi
	@echo ""
	@echo "   ForeFlight Dashboard:"
	@if [ -f apps/foreflight-dashboard/Makefile ]; then \
		cd apps/foreflight-dashboard && $(MAKE) test-docker || echo "   ⚠️  Tests failed or not configured"; \
	fi
	@echo "✅ Python Docker tests complete"

test-docker-clojure:
	@echo "🐳 Running Clojure tests in Docker..."
	@echo "   Aviation Missions App:"
	@if [ -f apps/aviation-missions-app/Makefile ]; then \
		cd apps/aviation-missions-app && $(MAKE) test-docker || echo "   ⚠️  Tests failed or not configured"; \
	fi
	@echo "✅ Clojure Docker tests complete"

#
# UTILITY TARGETS
#

.PHONY: validate lint format audit audit-node audit-python

validate:
	@echo "Validating GitHub issue tracking..."
	python3 scripts/check_issue_tracking.py


lint:
	@echo "🔍 Running linters..."
	$(PNPM) --recursive --if-present run lint
	@echo "✅ Linting complete"

format:
	@echo "✨ Formatting code..."
	$(PNPM) --recursive --if-present run format
	@echo "✅ Code formatting complete"

audit: audit-node audit-python
	@echo ""
	@echo "✅ Security audit complete!"

audit-node:
	@echo "🔐 Running Node.js security audit..."
	@# pnpm audit covers the whole workspace; there is no --recursive flag.
	$(PNPM) audit || true
	@echo "✅ Node.js audit complete"

audit-python:
	@echo "🔐 Running Python security audit..."
	@# Pick an interpreter that can actually build a venv. A python3.12 whose
	@# ensurepip is broken still imports ensurepip, so probe by creating one.
	@rm -rf .venv-audit
	@for py in $(PYTHON_AUDIT) python3.12 python3; do \
		command -v $$py >/dev/null 2>&1 || continue; \
		if $$py -m venv .venv-audit >/dev/null 2>&1; then \
			echo "   using $$py"; break; \
		fi; \
		rm -rf .venv-audit; \
	done
	@if [ ! -x ./.venv-audit/bin/pip ]; then \
		echo "   ⚠️  SKIPPED (no interpreter here can create a venv)"; exit 0; \
	fi
	@./.venv-audit/bin/pip install -q --upgrade pip pip-audit
	@grep -v "^-e " apps/flight-planner/requirements.txt > /tmp/flight-planner-requirements.txt
	@./.venv-audit/bin/pip-audit -r apps/foreflight-dashboard/requirements.txt || \
		echo "⚠️  pip-audit failed for foreflight-dashboard"
	@./.venv-audit/bin/pip-audit -r apps/flightschool/requirements.txt || \
		echo "⚠️  pip-audit failed for flightschool"
	@./.venv-audit/bin/pip-audit -r /tmp/flight-planner-requirements.txt || \
		echo "⚠️  pip-audit failed for flight-planner"
	@echo "✅ Python audit complete"

#
# RELEASE TARGET
#

release:
	@./scripts/release.sh


#
# RUN TARGETS - Start individual applications
#

run-aviation-missions:
	@echo "🚀 Starting Aviation Missions App..."
	@echo "This will build and start the Clojure backend + JavaScript frontend"
	@echo ""
	cd apps/aviation-missions-app && $(MAKE) start

run-flight-planner:
	@echo "🚀 Starting Flight Planner..."
	@echo "This will start the Python backend + React frontend via Docker"
	@echo ""
	cd apps/flight-planner && $(MAKE) dev-up

run-flight-school:
	@echo "🚀 Starting Flight School (demo mode with test data)..."
	@echo "This will create virtual environment, install dependencies, and start the Flask server"
	@echo ""
	cd apps/flightschool && $(MAKE) demo

run-foreflight-dashboard:
	@echo "🚀 Starting ForeFlight Dashboard..."
	@echo "This will build and start the FastAPI backend + React frontend via Docker"
	@echo ""
	cd apps/foreflight-dashboard && $(MAKE) start

run-flight-tracker:
	@echo "🚀 Starting Flight Tracker..."
	@echo "This will install dependencies, build, and start the TypeScript service"
	@echo ""
	cd apps/flight-tracker && $(MAKE) start

run-weather-briefing:
	@echo "🚀 Starting Weather Briefing..."
	@echo "This will install dependencies, build, and start the TypeScript service"
	@echo ""
	cd apps/weather-briefing && $(MAKE) start

run-g1000-simulator:
	@echo "🚀 Starting G1000 Simulator..."
	@echo "This will show how to start backend and frontend locally"
	@echo ""
	cd apps/g1000-simulator && $(MAKE) start

run-flight-track-analyzer:
	@echo "🚀 Starting Flight Track Analyzer..."
	$(MAKE) -C apps/flight-track-analyzer run PORT=8010

deploy-check:
	python3 deploy/deploy.py check

deploy-build:
	python3 deploy/deploy.py build --app $(APP)

deploy-dns:
	python3 deploy/deploy.py dns --app $(APP)

deploy-app:
	python3 deploy/deploy.py deploy --app $(APP)

deploy-verify:
	python3 deploy/deploy.py verify --app $(APP)

run-aviation-accident-tracker:
	@echo "🚀 Starting Aviation Accident Tracker (backend placeholder)..."
	@echo ""
	cd apps/aviation-accident-tracker && $(MAKE) start

stop-all:
	@echo "🛑 Stopping all applications..."
	@echo ""
	@echo "Stopping Aviation Missions App..."
	@cd apps/aviation-missions-app && $(MAKE) stop 2>/dev/null || true
	@echo ""
	@echo "Stopping Flight Planner..."
	@cd apps/flight-planner && $(MAKE) dev-down 2>/dev/null || true
	@echo ""
	@echo "Stopping Flight School..."
	@pkill -f "flask.*flightschool" 2>/dev/null || true
	@echo ""
	@echo "Stopping ForeFlight Dashboard..."
	@cd apps/foreflight-dashboard && $(MAKE) stop 2>/dev/null || true
	@echo ""
	@echo "Stopping Flight Tracker..."
	@cd apps/flight-tracker && $(MAKE) stop 2>/dev/null || true
	@echo ""
	@echo "Stopping Weather Briefing..."
	@cd apps/weather-briefing && $(MAKE) stop 2>/dev/null || true
	@echo ""
	@echo "Stopping G1000 Simulator..."
	@cd apps/g1000-simulator && $(MAKE) stop 2>/dev/null || true
	@echo ""
	@echo "✅ All applications stopped!"

.PHONY: test-flightschool-maintenance
test-flightschool-maintenance:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/maintenance_records_source.py
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/maintenance_records_wire.test.mjs

.PHONY: test-flightschool-maintenance-browser
test-flightschool-maintenance-browser:
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/maintenance_records_browser.test.mjs

.PHONY: test-flightschool-admin-bookings test-flightschool-admin-bookings-browser
test-flightschool-admin-bookings:
	"$${AVIATION_FLIGHTSCHOOL_TEST_PYTHON:?Select the disposable FlightSchool test Python}" -I -B apps/flightschool/tests/admin_bookings_source.py
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/admin_bookings_wire.test.mjs

test-flightschool-admin-bookings-browser:
	TZ=UTC $(PNPM) exec node --test apps/flightschool/tests/admin_bookings_browser.test.mjs

.PHONY: test-flightschool-stream-completion
test-flightschool-stream-completion:
	TZ=UTC $(PNPM) exec node apps/flightschool/tests/stream_completion_control.mjs

.PHONY: test-weight-balance-catalog
test-weight-balance-catalog:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_catalog.py

test-python: test-weight-balance-catalog

.PHONY: test-weight-balance-domain
test-weight-balance-domain:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_models.py

test-python: test-weight-balance-domain

.PHONY: test-weight-balance-path
test-weight-balance-path:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B packages/shared-sdk/python/tests/test_weight_balance_path.py

test-python: test-weight-balance-path

.PHONY: test-weight-balance-cohorts
test-weight-balance-cohorts:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_cohorts.py

test-python: test-weight-balance-cohorts

.PHONY: test-weight-balance-api
test-weight-balance-api:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_api.py

test-python: test-weight-balance-api

.PHONY: test-weight-balance-gateway
test-weight-balance-gateway:
	@test -n "$$AVIATION_WEIGHT_BALANCE_TEST_PYTHON" -a -n "$$AVIATION_WEIGHT_BALANCE_RESULT_DIR"
	$(PNPM) exec node --test apps/meta-app/weight-balance-gateway.mjs

test-python: test-weight-balance-gateway

.PHONY: test-weight-balance-browser
test-weight-balance-browser:
	@test -n "$$AVIATION_WEIGHT_BALANCE_TEST_PYTHON" -a -n "$$AVIATION_WEIGHT_BALANCE_RESULT_DIR" -a -n "$$PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"
	$(PNPM) exec node apps/flight-planner/frontend/e2e/wb-catalog-acceptance.mjs

.PHONY: test-weight-balance-sources
test-weight-balance-sources:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_sources.py

test-python: test-weight-balance-sources

.PHONY: test-weight-balance-loading
test-weight-balance-loading:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_loading.py

test-python: test-weight-balance-loading

.PHONY: test-weight-balance-seating
test-weight-balance-seating:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_seating.py

test-python: test-weight-balance-seating

.PHONY: test-weight-balance-seat-kernel
test-weight-balance-seat-kernel:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B packages/shared-sdk/python/tests/test_weight_balance_seating.py

test-python: test-weight-balance-seat-kernel

.PHONY: test-weight-balance-payload test-weight-balance-baggage
test-weight-balance-payload:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B packages/shared-sdk/python/tests/test_weight_balance_payload.py

test-weight-balance-baggage:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_baggage.py

test-python: test-weight-balance-payload test-weight-balance-baggage

.PHONY: test-weight-balance-search
test-weight-balance-search:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_search.py

test-python: test-weight-balance-search

.PHONY: test-weight-balance-fuel-paths test-weight-balance-fuel-search
test-weight-balance-fuel-paths:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B packages/shared-sdk/python/tests/test_weight_balance_fuel_paths.py

test-weight-balance-fuel-search:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_fuel_search.py

test-python: test-weight-balance-fuel-paths test-weight-balance-fuel-search

.PHONY: test-weight-balance-basis
test-weight-balance-basis:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_basis.py

test-python: test-weight-balance-basis

.PHONY: test-weight-balance-context
test-weight-balance-context:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_context.py

test-python: test-weight-balance-context

.PHONY: test-weight-balance-calculator-api
test-weight-balance-calculator-api:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_calculator_api.py

test-python: test-weight-balance-calculator-api

.PHONY: test-weight-balance-reverse test-weight-balance-reverse-api
test-weight-balance-reverse:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_reverse.py

test-weight-balance-reverse-api:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_reverse_api.py

test-python: test-weight-balance-reverse test-weight-balance-reverse-api

.PHONY: test-weight-balance-discovery
test-weight-balance-discovery:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_discovery.py

test-python: test-weight-balance-discovery

.PHONY: test-weight-balance-discovery-api
test-weight-balance-discovery-api:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_discovery_api.py

test-python: test-weight-balance-discovery-api

.PHONY: test-weight-balance-candidates
test-weight-balance-candidates:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_candidates.py

test-python: test-weight-balance-candidates

.PHONY: test-weight-balance-candidate-api
test-weight-balance-candidate-api:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_candidate_api.py

test-python: test-weight-balance-candidate-api

.PHONY: test-weight-balance-reference-pack-browser
test-weight-balance-reference-pack-browser:
	@test -n "$$AVIATION_WEIGHT_BALANCE_TEST_PYTHON" -a -n "$$AVIATION_WEIGHT_BALANCE_RESULT_DIR" -a -n "$$PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"
	$(PNPM) exec node apps/flight-planner/frontend/e2e/wb-reference-pack-acceptance.mjs

.PHONY: sync-weight-balance-reference-pack check-weight-balance-reference-pack
sync-weight-balance-reference-pack:
	$(PYTHON_AUDIT) -c "from pathlib import Path; import shutil; target=Path('apps/flight-planner/reference/wb-candidates.json'); target.parent.mkdir(exist_ok=True); shutil.copyfile('../specs/data/wb-reference-candidates.json', target)"

check-weight-balance-reference-pack:
	$(PYTHON_AUDIT) -c "from pathlib import Path; raise SystemExit(0 if Path('../specs/data/wb-reference-candidates.json').read_bytes() == Path('apps/flight-planner/reference/wb-candidates.json').read_bytes() else 1)"


.PHONY: test-weight-balance-tail-sources
test-weight-balance-tail-sources:
	"$${AVIATION_WEIGHT_BALANCE_TEST_PYTHON:-python3}" -I -B apps/flight-planner/tests/test_weight_balance_tail_sources.py

test-python: test-weight-balance-tail-sources
