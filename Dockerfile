FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production DATA_DIR=/data PORT=3001 BIND_HOST=0.0.0.0
WORKDIR /app
# Fonts used by PDF extraction/OCR; no host tools or Node installation needed.
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir /data && chown node:node /data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md ./
COPY third-party ./third-party
COPY server ./server
COPY shared ./shared
COPY scripts/data-maintenance.mjs scripts/check-server.ts ./scripts/
USER node
EXPOSE 3001
CMD ["node", "--import", "tsx", "server/index.ts"]
