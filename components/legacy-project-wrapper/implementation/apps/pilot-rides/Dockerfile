FROM node:24-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable pnpm
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps ./apps
RUN node --test apps/pilot-rides/server.test.mjs
RUN pnpm install --frozen-lockfile --filter @aviation/ai-explainer...
RUN pnpm --filter @aviation/ai-explainer... run build
RUN pnpm --config.node-linker=hoisted --config.allow-unused-patches=true --filter @aviation/ai-explainer deploy --prod /runtime/explanation

FROM node:24-bookworm-slim
ARG REPO_URL=""
ARG GIT_SHA=""
LABEL org.opencontainers.image.source=$REPO_URL org.opencontainers.image.revision=$GIT_SHA
ENV GIT_SHA=$GIT_SHA RIDES_DATA_FILE=/data/rides.json
WORKDIR /app/pilot-rides
COPY --from=build /runtime/explanation /opt/aviation/explanation
COPY apps/pilot-rides/rides.mjs apps/pilot-rides/server.mjs apps/pilot-rides/openapi.json ./
COPY apps/pilot-rides/public ./public
RUN mkdir -p /data
# The deployment bind-mounts a root-owned /data; like the other stateful apps, the process runs as root inside
# the container, which the unit confines with dropped capabilities.
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["node", "/opt/aviation/explanation/dist/run.js", "--app", "pilot-rides", "--"]
CMD ["node", "/app/pilot-rides/server.mjs"]
