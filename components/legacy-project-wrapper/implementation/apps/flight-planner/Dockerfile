FROM node:24-bookworm-slim AS frontend-build

WORKDIR /app

# The frontend depends on workspace packages via the "workspace:" protocol,
# which npm cannot resolve (EUNSUPPORTEDPROTOCOL). Use the pinned pnpm.
RUN corepack enable pnpm

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches ./patches
# The lockfile describes every workspace member, so they must all be present
# for --frozen-lockfile to succeed.
COPY packages ./packages
COPY apps ./apps

RUN pnpm install --frozen-lockfile --filter flight-planner-frontend... --filter @aviation/ai-explainer...
RUN pnpm --filter flight-planner-frontend... --filter @aviation/ai-explainer... run build
RUN pnpm --config.node-linker=hoisted --config.allow-unused-patches=true --filter @aviation/ai-explainer deploy --prod /runtime/explanation


FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1


FROM base AS builder

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential \
        gcc \
        g++ \
        gdal-bin \
        libgdal-dev \
        proj-bin \
        libproj-dev \
        libgeos-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY deploy/python-web-constraints.txt /deploy/python-web-constraints.txt
COPY apps/flight-planner/requirements.txt ./requirements.txt
COPY packages/shared-sdk/python /packages/shared-sdk/python
COPY packages/flight-dynamics /packages/flight-dynamics
COPY packages/g1000-avionics-sdk/python /packages/g1000-avionics-sdk/python

RUN python -m venv /opt/venv \
    && /opt/venv/bin/pip install --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir -r requirements.txt


FROM base AS runtime

ARG REPO_URL=""
ARG GIT_SHA=""
ARG BUILD_TIME_UTC=""

LABEL org.opencontainers.image.source=$REPO_URL \
      org.opencontainers.image.revision=$GIT_SHA

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        gdal-bin \
        libgdal-dev \
        proj-bin \
        libproj-dev \
        libgeos-dev \
        libstdc++6 \
        libatomic1 \
        tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

ENV PATH="/opt/venv/bin:$PATH"
COPY --from=frontend-build /usr/local/bin/node /usr/local/bin/node
COPY --from=frontend-build /runtime/explanation /opt/aviation/explanation
ENV AVIATION_KEYSTORE_BRIDGE=/opt/aviation/explanation/node_modules/@aviation/keystore/dist/bridge.js \
    KEYSTORE_PATH=/app/data/.keystore

ENV REPO_URL=$REPO_URL \
    GIT_SHA=$GIT_SHA \
    BUILD_TIME_UTC=$BUILD_TIME_UTC

COPY --from=builder /opt/venv /opt/venv
COPY packages/shared-sdk/python /packages/shared-sdk/python
COPY packages/shared-sdk/data /packages/shared-sdk/data
COPY packages/flight-dynamics /packages/flight-dynamics
COPY packages/g1000-avionics-sdk/python /packages/g1000-avionics-sdk/python
COPY packages/keystore/python /packages/keystore/python

WORKDIR /app
WORKDIR /app/backend
COPY apps/flight-planner/backend/ ./
COPY --from=frontend-build /app/apps/flight-planner/frontend/dist/ /app/backend/static/

EXPOSE 8000

# Bind to IPv4 by default for Railway compatibility; can be overridden (e.g. UVICORN_HOST=::).
ENV UVICORN_HOST=0.0.0.0

# Railway routes to the service's configured port (derived from EXPOSE). Avoid relying on Railway's
# PORT env var here to prevent mismatches.
ENV UVICORN_PORT=8000

ENTRYPOINT ["node", "/opt/aviation/explanation/dist/run.js", "--app", "flight-planner", "--"]
CMD ["sh", "-c", "exec uvicorn main:app --host ${UVICORN_HOST:-0.0.0.0} --port ${PORT:-${UVICORN_PORT:-8000}} --workers ${UVICORN_WORKERS:-1}"]
