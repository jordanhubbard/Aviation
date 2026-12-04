# syntax=docker/dockerfile:1.4

# Build arguments (must precede the first FROM to stay global)
ARG PYTHON_VERSION=3.11
ARG BUILDKIT_INLINE_CACHE=1

# Frontend build. This repo is a pnpm workspace; npm cannot resolve the
# "workspace:" protocol and no per-app npm lockfiles remain.
FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app
RUN corepack enable pnpm
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile --filter foreflight-dashboard-frontend... --filter @aviation/ai-explainer...
RUN pnpm --filter @aviation/ai-explainer... run build
RUN pnpm --config.node-linker=hoisted --config.allow-unused-patches=true --filter @aviation/ai-explainer deploy --prod /runtime/explanation
RUN pnpm --filter foreflight-dashboard-frontend run build

ARG FLASK_DEBUG=1
ARG FLASK_ENV=development

# Base stage with common dependencies
FROM python:${PYTHON_VERSION}-slim AS base
WORKDIR /app

# Install system dependencies including Node.js
# Note: Cache mounts removed for cloud deployment compatibility
RUN apt-get update && apt-get install -y \
    gcc \
    curl \
    bash \
    libstdc++6 libatomic1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=frontend-build /usr/local/bin/node /usr/local/bin/node
COPY --from=frontend-build /runtime/explanation /opt/aviation/explanation
ENV AVIATION_KEYSTORE_BRIDGE=/opt/aviation/explanation/node_modules/@aviation/keystore/dist/bridge.js \
    KEYSTORE_PATH=/data/.keystore

# Set environment variables
ENV PYTHONPATH=/app \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DEFAULT_TIMEOUT=120 \
    PIP_RETRIES=5

# Copy entrypoint script
COPY apps/foreflight-dashboard/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Create necessary directories
RUN mkdir -p uploads logs

# Copy requirements first for better caching
COPY deploy/python-web-constraints.txt /deploy/python-web-constraints.txt
COPY apps/foreflight-dashboard/requirements.txt .
COPY packages/shared-sdk/python /opt/aviation-shared-sdk

# Development stage with testing tools
FROM base AS development

# Pass build arguments to environment
ARG FLASK_DEBUG
ARG FLASK_ENV
ENV FLASK_DEBUG=${FLASK_DEBUG} \
    FLASK_ENV=${FLASK_ENV}

# Install development and testing dependencies
# Note: Cache mounts removed for cloud deployment compatibility
RUN pip install pytest pytest-cov flake8 black isort

# Install application dependencies
RUN pip install /opt/aviation-shared-sdk && pip install -r requirements.txt

# Copy the application code
COPY apps/foreflight-dashboard/ .

# Built assets come from the frontend-build stage above.
COPY --from=frontend-build /app/apps/foreflight-dashboard/src/static/dist /app/src/static/dist

# Set Flask app environment variable
ENV FLASK_APP=src/app.py

# Set default port environment variables (can be overridden at runtime)
# Note: Flask has been eliminated! 🔥 FastAPI now handles everything
ENV FASTAPI_PORT=5051
ENV REACT_DEV_PORT=3005

# Expose ports for FastAPI and React dev server
EXPOSE $FASTAPI_PORT $REACT_DEV_PORT

# Use the entrypoint script
ENTRYPOINT ["node", "/opt/aviation/explanation/dist/run.js", "--app", "foreflight-dashboard", "--", "/docker-entrypoint.sh"]

# Testing stage for running tests
FROM development AS testing
ENTRYPOINT []

# Set testing environment variables
ENV FLASK_DEBUG=0 \
    FLASK_ENV=testing

# Default command for testing
CMD ["pytest", "tests/", "-v"]

# Production stage - optimized for smaller size and security
FROM base AS production

# Pass build arguments to environment
ARG FLASK_ENV=production
ENV FLASK_ENV=${FLASK_ENV}

# Install only production dependencies
# Note: Cache mounts removed for cloud deployment compatibility
RUN pip install /opt/aviation-shared-sdk && pip install -r requirements.txt

# Copy only necessary files for production
COPY apps/foreflight-dashboard/src/ /app/src/
COPY apps/foreflight-dashboard/frontend/ /app/frontend/
COPY apps/foreflight-dashboard/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

COPY --from=frontend-build /app/apps/foreflight-dashboard/src/static/dist /app/src/static/dist

# Set default port environment variables (can be overridden at runtime)
# Note: Flask has been eliminated! 🔥 FastAPI now handles everything
ENV FASTAPI_PORT=5051
ENV REACT_DEV_PORT=3005

# Expose ports for FastAPI
EXPOSE $FASTAPI_PORT

# Use the entrypoint script
ENTRYPOINT ["node", "/opt/aviation/explanation/dist/run.js", "--app", "foreflight-dashboard", "--", "/docker-entrypoint.sh"]
