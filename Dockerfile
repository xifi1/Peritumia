FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS base
FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN apt-get -o APT::Update::Error-Mode=any update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --with-new-pkgs --no-install-recommends \
    && apt-get install -y --no-install-recommends build-essential libssl-dev tcl curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN npm ci --ignore-scripts
COPY scripts/build-sqlcipher.mjs ./scripts/
COPY third-party/patches/sqlite-fts5.patch ./third-party/patches/
RUN npm run db:build
COPY . .
RUN npm run build
# Only the verified SQLCipher build is used, never the bundled SQLite addons.
RUN npm prune --omit=dev --ignore-scripts \
    && rm -rf node_modules/better-sqlite3/prebuilds \
    && npm run db:build

# Start from the same Debian release as the builder. Copying just Node keeps
# npm, npx, Corepack and Yarn out of every layer of the distributed image.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS runtime
ENV NODE_ENV=production DATA_DIR=/data PORT=3001 BIND_HOST=0.0.0.0
WORKDIR /app
RUN apt-get -o APT::Update::Error-Mode=any update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --with-new-pkgs --no-install-recommends \
    && apt-get install -y --no-install-recommends libstdc++6 libatomic1 libssl3t64 ca-certificates \
        fonts-dejavu-core tesseract-ocr-fra tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 node \
    && useradd --uid 1000 --gid node --create-home --shell /usr/sbin/nologin node \
    && mkdir /data /unlock /run/peritumia-documents \
    && chown node:node /data /unlock /run/peritumia-documents && chmod 700 /data /unlock
COPY --from=base /usr/local/bin/node /usr/local/bin/node
COPY --from=base /usr/local/LICENSE /usr/local/share/doc/node/LICENSE
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md ./
COPY third-party ./third-party
COPY server ./server
COPY shared ./shared
COPY scripts/data-maintenance.mjs scripts/start-encrypted.mjs scripts/check-server.ts ./scripts/
# A private checkout can have 0700 directories and 0600 files. Keep the
# published application root-owned and readable by the unprivileged runtime.
RUN chmod -R u=rwX,go=rX package.json LICENSE NOTICE THIRD_PARTY_NOTICES.md \
    third-party server shared scripts dist
USER node
RUN test -r server/vendor/office-plugins.js && test ! -w server/vendor/office-plugins.js
EXPOSE 3001
CMD ["node", "--import", "tsx", "scripts/start-encrypted.mjs"]
