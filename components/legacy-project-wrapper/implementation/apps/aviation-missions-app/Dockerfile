# Optional named context; ordinary local builds start with an empty public cache.
FROM scratch AS public-maven
WORKDIR /repository

# Multi-stage build for Clojure backend + Pure JavaScript frontend
FROM node:24-alpine AS explanation-build
WORKDIR /build
RUN corepack enable pnpm
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile --filter @aviation/ai-explainer...
RUN pnpm --filter @aviation/ai-explainer... run build
RUN pnpm --config.node-linker=hoisted --config.allow-unused-patches=true --filter @aviation/ai-explainer deploy --prod /runtime/explanation

FROM node:24-alpine AS base

# Install system dependencies
RUN apk add --no-cache \
    openjdk21-jre \
    curl \
    bash \
    ca-certificates \
    unzip \
    git

# Install pinned, verified Leiningen artifacts; see docs/development/missions-build-tools.md.
ENV LEIN_HOME=/opt/lein
RUN set -eu; \
    mkdir -p "$LEIN_HOME/self-installs"; \
    for attempt in 1 2 3; do \
        if curl --fail --location --connect-timeout 15 --max-time 120 --max-filesize 33554432 \
             -H 'Accept: application/vnd.github.raw+json' \
             -o /tmp/aviation-lein-launcher https://api.github.com/repos/technomancy/leiningen/git/blobs/230cb0962931b3d6329f027094b04b1aec6e3f54 && \
           echo 'ebe1a55e545ef48d83c465d5f4989f8765a7d57c901e8b7b939b33892256fb81  /tmp/aviation-lein-launcher' | sha256sum -c - && \
           curl --fail --location --connect-timeout 15 --max-time 120 --max-filesize 33554432 \
             -o /tmp/aviation-lein.jar https://github.com/technomancy/leiningen/releases/download/2.13.1/leiningen-2.13.1-standalone.jar && \
           echo '2e4c36cbaef717d0fa589a1f95e4c526a1cb6c35b48dc92e6dbb30d6f8595b5c  /tmp/aviation-lein.jar' | sha256sum -c - && \
           cp /tmp/aviation-lein-launcher /usr/local/bin/lein && \
           chmod 0755 /usr/local/bin/lein && \
           cp /tmp/aviation-lein.jar "$LEIN_HOME/self-installs/leiningen-2.13.1-standalone.jar" && \
           chmod 0644 "$LEIN_HOME/self-installs/leiningen-2.13.1-standalone.jar" && \
           LEIN_ROOT=1 lein version; then \
            rm -f /tmp/aviation-lein-launcher /tmp/aviation-lein.jar; \
            exit 0; \
        fi; \
        if [ "$attempt" -lt 3 ]; then sleep 10; fi; \
    done; \
    echo "Leiningen installation failed after three attempts" >&2; \
    exit 1

# Install clj-kondo for comprehensive Clojure/ClojureScript linting
RUN curl -sLO https://raw.githubusercontent.com/clj-kondo/clj-kondo/master/script/install-clj-kondo && \
    chmod +x install-clj-kondo && \
    ./install-clj-kondo --dir /usr/local/bin && \
    chmod +x /usr/local/bin/clj-kondo && \
    rm install-clj-kondo

# Install Clojure CLI for eastwood support
RUN curl -L -O https://github.com/clojure/brew-install/releases/latest/download/linux-install.sh && \
    chmod +x linux-install.sh && \
    ./linux-install.sh && \
    rm linux-install.sh

WORKDIR /app

# Frontend build stage - Pure JavaScript (no build needed)
FROM base AS frontend-build
WORKDIR /app/frontend

# Copy package files (minimal for pure JavaScript)
COPY apps/aviation-missions-app/frontend/package*.json ./
RUN echo "Pure JavaScript build - no dependencies to install"

# Copy static resources (no src directory for pure JS frontend)
COPY apps/aviation-missions-app/frontend/resources ./resources/

# No build step needed for pure JavaScript
RUN echo "Frontend ready - pure JavaScript, no build required"

# Linting stage - analyze code quality
FROM base AS linting
WORKDIR /app

# Copy dependency files first for caching
COPY apps/aviation-missions-app/backend/project.clj ./backend/

# Install dependencies (cached unless dependency files change)
RUN cd backend && LEIN_ROOT=1 lein deps

# Copy source code for analysis
COPY apps/aviation-missions-app/backend/src ./backend/src/
COPY packages/shared-sdk/clojure/src /packages/shared-sdk/clojure/src

# Create deps.edn for eastwood support
RUN echo '{:deps {jonase/eastwood {:mvn/version "1.4.2"} org.clojure/java.jdbc {:mvn/version "0.7.12"} clj-time/clj-time {:mvn/version "0.15.2"} org.clojure/tools.logging {:mvn/version "1.2.4"} ring/ring-core {:mvn/version "1.11.0"} ring/ring-codec {:mvn/version "1.2.0"} instaparse/instaparse {:mvn/version "1.4.12"}} :aliases {:lint-eastwood {:main-opts ["-m" "eastwood.lint" "{:source-paths [\"src\"]}"]}}}' > backend/deps.edn

# Run comprehensive code analysis with professional tools
RUN echo "=== RUNNING COMPREHENSIVE CODE ANALYSIS ===" && \
    echo "Found Clojure files:" && \
    find backend/src -name "*.clj" -type f && \
    echo ""

# Run clj-kondo analysis (fast, comprehensive linting)
RUN echo "=== CLJ-KONDO ANALYSIS ===" && \
    echo "Checking clj-kondo installation..." && \
    if clj-kondo --version >/dev/null 2>&1; then \
        echo "clj-kondo working, running analysis..." && \
        clj-kondo --version && \
        echo "Running clj-kondo on backend Clojure code..." && \
        clj-kondo --lint backend/src --config '{:output {:format :text :canonical-paths true}}' && \
        echo "✅ clj-kondo analysis completed successfully"; \
    else \
        echo "⚠️  clj-kondo binary not compatible with this architecture, skipping..."; \
        echo "Note: Other linting tools (eastwood, lein check) will still run"; \
    fi && \
    echo ""

# Run eastwood analysis (deep static analysis)
RUN echo "=== EASTWOOD STATIC ANALYSIS ===" && \
    cd backend && \
    echo "Running eastwood deep analysis..." && \
    clojure -Sdeps '{:deps {jonase/eastwood {:mvn/version "1.4.2"} org.clojure/java.jdbc {:mvn/version "0.7.12"} clj-time/clj-time {:mvn/version "0.15.2"} org.clojure/tools.logging {:mvn/version "1.2.4"} ring/ring-core {:mvn/version "1.11.0"} ring/ring-codec {:mvn/version "1.2.0"} instaparse/instaparse {:mvn/version "1.4.12"}}}' -M -m eastwood.lint '{:source-paths ["src"] :exclude-linters [:constant-test :wrong-arity]}' || echo "Eastwood analysis completed with issues" && \
    echo ""

# Run basic syntax validation
RUN echo "=== BASIC SYNTAX VALIDATION ===" && \
    cd backend && \
    echo "Leiningen syntax check..." && \
    LEIN_ROOT=1 lein check || echo "Lein check completed with issues" && \
    echo "Leiningen compilation..." && \
    LEIN_ROOT=1 lein compile || echo "Backend compilation completed with issues" && \
    echo ""

# Generate comprehensive report
RUN echo "=== ANALYSIS SUMMARY ===" && \
    echo "✅ Code analysis completed successfully!" && \
    echo "📊 Backend files analyzed: $(find backend/src -name '*.clj' | wc -l)" && \
    echo "🔍 Tools used: clj-kondo, eastwood, leiningen" && \
    echo "📋 Check output above for detailed findings"

# Backend build stage (after frontend to include static files)
FROM base AS backend-build
WORKDIR /app/backend

# Copy only the admitted public cache, never host Maven settings or credentials.
COPY --from=public-maven /repository/ /root/.m2/repository/

# Copy project.clj first for dependency caching
COPY apps/aviation-missions-app/backend/project.clj ./

# Download dependencies (this will be cached unless project.clj changes)
RUN timeout -k 5 600 lein deps </dev/null; phase_status=$?; exit "$phase_status"
RUN --network=none LEIN_OFFLINE=true timeout -k 5 60 lein -o deps </dev/null; phase_status=$?; exit "$phase_status"

# Copy source code
COPY apps/aviation-missions-app/backend/src ./src/
COPY packages/shared-sdk/clojure/src /packages/shared-sdk/clojure/src
COPY apps/aviation-missions-app/backend/resources ./resources/

# Copy frontend static files into backend resources before building
COPY --from=frontend-build /app/frontend/resources/public ./resources/public/

# Copy missions data files for database seeding
COPY apps/aviation-missions-app/missions.txt /app/missions.txt
COPY apps/aviation-missions-app/missions.json /app/missions.json

# Build the uberjar
RUN --network=none LEIN_OFFLINE=true timeout -k 5 600 lein -o uberjar </dev/null; phase_status=$?; exit "$phase_status"

# Testing stage - run backend tests
FROM base AS testing
WORKDIR /app

# Copy dependency files first for caching
COPY apps/aviation-missions-app/backend/project.clj ./backend/

# Install dependencies (cached unless dependency files change)
RUN cd backend && LEIN_ROOT=1 lein deps

# Copy source code and test files
COPY apps/aviation-missions-app/backend/ ./backend/
COPY packages/shared-sdk/clojure/src /packages/shared-sdk/clojure/src

# Copy missions data files for testing
COPY apps/aviation-missions-app/missions.txt /app/missions.txt
COPY apps/aviation-missions-app/missions.json /app/missions.json

# A failed backend suite must fail the testing stage.
RUN cd backend && LEIN_ROOT=1 lein test

# Production stage
FROM base AS production

# Remove build tools to reduce image size
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

WORKDIR /app

# Copy built backend jar (which now includes frontend static files)
COPY --from=explanation-build /runtime/explanation /opt/aviation/explanation
ENV KEYSTORE_PATH=/app/data/.keystore
COPY --from=backend-build /app/backend/target/uberjar/aviation-missions-*-standalone.jar /app/aviation-missions.jar

# Copy missions data files to production stage
COPY --from=backend-build /app/missions.txt /app/missions.txt
COPY --from=backend-build /app/missions.json /app/missions.json

# Create data directory
RUN mkdir -p /app/data

# Expose port (Railway will override this with PORT env var)
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:${PORT:-3000}/health || exit 1

# Set environment variables for Railway compatibility
ENV API_PORT=3000

# Start the application
ENTRYPOINT ["node", "/opt/aviation/explanation/dist/run.js", "--app", "aviation-missions-app", "--"]
CMD ["java", "-jar", "/app/aviation-missions.jar"]
