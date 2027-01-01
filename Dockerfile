FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS base
FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN apt-get -o APT::Update::Error-Mode=any update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --with-new-pkgs --no-install-recommends \
    && apt-get install -y --no-install-recommends build-essential libssl-dev tcl curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN npm ci --ignore-scripts
# Block use of the affected GCC 14 policy-based heap in local native builds
# (CVE-2026-102010). This guard cannot cover precompiled third-party code.
RUN --network=none set -eu; \
    header=/usr/include/c++/14/ext/pb_ds/detail/binary_heap_/erase_fn_imps.hpp; \
    test -f "$header"; \
    echo '#error Unreviewed PBDS binary heap (CVE-2026-102010)' > "$header"; \
    grep -Ex '#define _GLIBCXX_HAVE_POSIX_MEMALIGN 1' /usr/include/*/c++/14/bits/c++config.h; \
    cd /; \
    objdump -d --disassemble=_ZnwmSt11align_val_t usr/lib/*-linux-gnu/libstdc++.so.6 \
      | grep -F '<posix_memalign@plt>'; \
    sha256sum usr/lib/*-linux-gnu/libstdc++.so.6 > /tmp/checked-libstdcxx
COPY scripts/build-sqlcipher.mjs ./scripts/
COPY third-party/patches/sqlite-fts5.patch ./third-party/patches/
RUN npm run db:build
COPY . .
RUN npm run build \
    && chmod -R u=rwX,go=rX package.json LICENSE NOTICE THIRD_PARTY_NOTICES.md \
        third-party server shared scripts dist
# Only the verified SQLCipher build is used. Neither the upstream SQLite
# amalgamation nor the precompiled addons are required in production.
RUN npm prune --omit=dev --ignore-scripts \
    && rm -rf node_modules/better-sqlite3/prebuilds node_modules/better-sqlite3/deps/sqlite3 \
    && npm run db:build

# Start from the same Debian release as the builder. Copying just Node keeps
# npm, npx, Corepack and Yarn out of every layer of the distributed image.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS ssl
COPY deploy/images/clamav/build-openssl.sh /build-openssl.sh
RUN sh /build-openssl.sh prepare
RUN --network=none sh /build-openssl.sh build

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS system
RUN apt-get -o APT::Update::Error-Mode=any update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --with-new-pkgs --no-install-recommends \
    && apt-get install -y --no-install-recommends libstdc++6 libatomic1 libssl3t64 ca-certificates \
        fonts-dejavu-core tesseract-ocr-fra tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 node \
    && useradd --uid 1000 --gid node --create-home --shell /usr/sbin/nologin node \
    && mkdir /data /unlock /run/peritumia-documents \
    && chown node:node /data /unlock /run/peritumia-documents && chmod 700 /data /unlock
RUN --mount=type=bind,from=ssl,source=/build,target=/ssl \
    --mount=type=bind,source=deploy/images/clamav/install-openssl.sh,target=/install-openssl.sh \
    sh /install-openssl.sh
RUN --network=none --mount=type=bind,source=deploy/images/clamav/minimal-rootfs.sh,target=/minimal-rootfs.sh \
    sh /minimal-rootfs.sh app
# CVE-2026-95619 concerns the fallback allocator. Require the exact library
# checked above in the application, even if an APT mirror changed mid-build.
RUN --network=none --mount=type=bind,from=build,source=/tmp/checked-libstdcxx,target=/checked-libstdcxx \
    cd /rootfs && sha256sum -c /checked-libstdcxx

FROM scratch AS runtime
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8
COPY --from=system /rootfs/ /
ENV NODE_ENV=production DATA_DIR=/data PORT=3001 BIND_HOST=0.0.0.0
WORKDIR /app
COPY --from=base /usr/local/bin/node /usr/local/bin/node
COPY --from=base /usr/local/LICENSE /usr/local/share/doc/node/LICENSE
# Apply source permissions before the final COPY. No chmod binary in production.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json /app/LICENSE /app/NOTICE /app/THIRD_PARTY_NOTICES.md ./
COPY --from=build /app/third-party ./third-party
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared
COPY --from=build /app/scripts/data-maintenance.mjs /app/scripts/start-encrypted.mjs /app/scripts/check-server.ts ./scripts/
USER node
RUN --network=none test -r server/vendor/office-plugins.js && test ! -w server/vendor/office-plugins.js \
    && node --version && df -Pk / && sha256sum /usr/local/bin/node
EXPOSE 3001
CMD ["node", "--import", "tsx", "scripts/start-encrypted.mjs"]
