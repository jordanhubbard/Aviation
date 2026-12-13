# Flight track analyzer: install, build, run (GNU Make 3.81 compatible).
PYTHON ?= python3
PNPM   ?= pnpm
NODE   ?= node
VENV   ?= $(abspath ../../_build/venv/flight-track-analyzer)
PY     := $(VENV)/bin/python
INSTALL_STAMP := $(VENV)/.aviation-installed
PORT   ?= 8000
DEPLOY_HOST ?= do-host1
HOST   ?= 127.0.0.1

.PHONY: help install build test test-static test-request-store run deploy clean build-explanation test-navigation

help:
	@echo "make install   create venv and install app/requirements.txt"
	@echo "make build     byte-compile Python, syntax-check JS, run tests"
	@echo "make run       serve on http://$(HOST):$(PORT)  (override HOST=, PORT=)"
	@echo "make deploy     ship the committed tree to $(DEPLOY_HOST) (override DEPLOY_HOST=)"
	@echo "make clean     remove the venv and caches"

$(PY):
	$(PYTHON) -m venv $(VENV)

$(INSTALL_STAMP): ../../deploy/python-web-constraints.txt app/requirements.txt ../../packages/shared-sdk/python/setup.py ../../packages/flight-dynamics/setup.py | $(PY)
	$(PY) -m pip install -q --upgrade pip
	$(PY) -m pip install -q -c ../../deploy/python-web-constraints.txt -r app/requirements.txt
	$(PY) -m pip install -q -c ../../deploy/python-web-constraints.txt -e ../../packages/shared-sdk/python
	$(PY) -m pip install -q -c ../../deploy/python-web-constraints.txt -e ../../packages/flight-dynamics
	@touch $(INSTALL_STAMP)

install: $(INSTALL_STAMP)

build-explanation:
	cd ../.. && $(PNPM) install --frozen-lockfile --filter @aviation/ai-explainer... --filter @aviation/meta-app...
	cd ../.. && $(PNPM) --filter @aviation/ai-explainer... run build
	mkdir -p app/static/dist
	install -m 644 ../../packages/shared-sdk/dist-esm/aviation/navigation/distance.js app/static/dist/navigation-distance.js

build: install build-explanation
	$(MAKE) test-navigation
	$(MAKE) test-request-store
	$(PY) -m compileall -q app/flightlab app/run.py
	$(MAKE) test-static
	cd app && PYTHONPATH=$(abspath ../../packages/shared-sdk/python) $(PY) -m pytest -q

test-static:
	$(PYTHON) -I -S -B ../../scripts/qualify_node_syntax.py --node "$(NODE)" --grammar module app/static/*.js

test-request-store:
	AVIATION_ANALYZER_PYTHON="$(PY)" $(PNPM) exec node app/tests/request-store-transport.mjs

test-navigation:
	$(PNPM) exec node --experimental-vm-modules --test app/tests/navigation.test.cjs app/tests/browser-scale-bars.test.cjs

test: build

run: install build-explanation
	cd app && node ../../../packages/ai-explainer/dist/run.js --app flight-track-analyzer -- $(PY) run.py --host $(HOST) --port $(PORT)

# Deploys exactly what is committed (git archive HEAD); refuses if app/ or deploy/ has uncommitted changes.
deploy: build
	deploy/deploy.sh $(DEPLOY_HOST)
	@echo "waiting for service..."; \
	for i in 1 2 3 4 5 6 7 8 9 10 11 12; do \
	  if curl -fsS -m 10 https://kmlab.jordanhubbard.net/api/health >/dev/null 2>&1; then echo "deployed: https://kmlab.jordanhubbard.net"; exit 0; fi; sleep 3; \
	done; echo "service did not become healthy" >&2; exit 1

clean:
	rm -f app/static/dist/navigation-distance.js
	rm -rf $(VENV)
	find app -name __pycache__ -type d -prune -exec rm -rf {} +
