FROM node:24-alpine

WORKDIR /app
RUN corepack enable && apk add --no-cache python3
RUN python3 -I -S -c "import sys; assert sys.version_info >= (3, 9)"

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps ./apps

RUN pnpm install --frozen-lockfile --filter @aviation/aviation-chat...
RUN pnpm --filter @aviation/aviation-chat... run build

ENV NODE_ENV=production PORT=31416 APPS_ROOT=/app/apps
EXPOSE 31416
CMD ["node", "apps/aviation-chat/dist/index.js"]
