FROM node:24-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable pnpm
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile --filter flight-planner-frontend... --filter @aviation/meta-app...
RUN pnpm --filter 'flight-planner-frontend^...' --filter @aviation/ai-explainer... run build
RUN pnpm --filter flight-planner-frontend exec vite build --config vite.weight-balance.config.ts
RUN pnpm --config.node-linker=hoisted --config.allow-unused-patches=true --filter @aviation/meta-app deploy --prod /runtime/gateway
RUN pnpm --config.node-linker=hoisted --config.allow-unused-patches=true --filter @aviation/ai-explainer deploy --prod /runtime/explanation

FROM node:24-bookworm-slim
ARG REPO_URL=""
ARG GIT_SHA=""
ARG BUILD_TIME_UTC=""
LABEL org.opencontainers.image.source=$REPO_URL org.opencontainers.image.revision=$GIT_SHA
WORKDIR /app/weight-balance
COPY --from=build /runtime/gateway /app/meta-app
COPY --from=build /runtime/explanation /opt/aviation/explanation
COPY --from=build /workspace/apps/flight-planner/frontend/dist-weight-balance /app/weight-balance/public
RUN mv public/weight-balance.html public/index.html
COPY apps/weight-balance/server.mjs ./server.mjs
COPY apps/weight-balance/explanation-openapi.json ./explanation-openapi.json
RUN printf '%s\n' "$GIT_SHA" > revision.txt
USER node
EXPOSE 8080
ENTRYPOINT ["node", "/opt/aviation/explanation/dist/run.js", "--app", "weight-balance", "--"]
CMD ["node", "/app/weight-balance/server.mjs"]
