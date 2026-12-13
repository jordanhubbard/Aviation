FROM node:24-bookworm-slim
ARG REPO_URL=""
ARG GIT_SHA=""
LABEL org.opencontainers.image.source=$REPO_URL org.opencontainers.image.revision=$GIT_SHA
ENV GIT_SHA=$GIT_SHA RIDES_DATA_FILE=/data/rides.json
WORKDIR /app/pilot-rides
COPY apps/pilot-rides/rides.mjs apps/pilot-rides/server.mjs apps/pilot-rides/openapi.json ./
COPY apps/pilot-rides/public ./public
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8080
CMD ["node", "/app/pilot-rides/server.mjs"]
