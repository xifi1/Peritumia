FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS base
FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS wolfi

# Use the same signed Wolfi distribution for all native dependencies. The
# pinned Node stage supplies Node 24, its headers and the build-only npm CLI.
FROM wolfi AS toolchain
RUN apk add --no-cache build-base openssl-4.0-dev=4.0.5_git20261229-r0 \
        tcl curl patch binutils coreutils gzip
COPY --from=base /usr/local/ /usr/local/

FROM toolchain AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN node --version && npm ci --ignore-scripts
# Prevent use of the PBDS heap (CVE-2026-102010) during our own compilation.
# Check the actual aligned allocator (CVE-2026-95619) on each architecture.
# The files below must match byte for byte in the runtime root.
RUN --network=none set -eu; \
    header=$(find /usr/include/c++ -name erase_fn_imps.hpp | grep '/pb_ds/detail/binary_heap_/erase_fn_imps.hpp$'); \
    test -f "$header"; \
    echo '#error Unreviewed PBDS binary heap (CVE-2026-102010)' > "$header"; \
    grep -Ex '#define _GLIBCXX_HAVE_POSIX_MEMALIGN 1' /usr/include/c++/*/*/bits/c++config.h; \
    objdump -d --disassemble=_ZnwmSt11align_val_t /usr/lib/libstdc++.so.6 | grep -F '<posix_memalign@plt>'; \
    cd /; sha256sum usr/lib/libstdc++.so.6 usr/lib/libcrypto.so.4 > /tmp/checked-libs
COPY scripts/build-sqlcipher.mjs ./scripts/
COPY third-party/patches/sqlite-fts5.patch ./third-party/patches/
# Keep Node's own OpenSSL symbols out of SQLCipher's provider.
ENV PERITUMIA_WOLFI=1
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
RUN --network=none --mount=type=bind,source=deploy/images/runtime/wolfi.sh,target=/wolfi.sh \
    sh /wolfi.sh binding

FROM toolchain AS notices
COPY --from=base /usr/share/common-licenses/ /notices/common-licenses/
RUN --mount=type=bind,source=deploy/images/runtime/wolfi.sh,target=/wolfi.sh \
    sh /wolfi.sh notices

FROM wolfi AS system
# The glibc APK post-commit hook uses /bin/sh to run ldconfig. Supply the
# shell link before the transaction since no BusyBox trigger will create it.
RUN mkdir -p /rootfs/etc/apk /rootfs/usr/bin \
    && ln -s dash /rootfs/usr/bin/sh \
    && cp -a /etc/apk/keys /etc/apk/repositories /rootfs/etc/apk/ \
    && apk --root /rootfs --initdb add --no-cache glibc-2.44 libstdc++ libgcc libatomic dash coreutils \
        ca-certificates-bundle tzdata ttf-dejavu tesseract-fra tesseract-eng \
        openssl-4.0-libcrypto=4.0.5_git20261229-r0 \
    && test -s /rootfs/etc/ld.so.cache
RUN --network=none --mount=type=bind,source=deploy/images/runtime/wolfi.sh,target=/wolfi.sh \
    sh /wolfi.sh runtime
RUN --network=none --mount=type=bind,from=build,source=/tmp/checked-libs,target=/checked-libs \
    cd /rootfs && sha256sum -c /checked-libs

FROM scratch AS runtime
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8
COPY --from=system /rootfs/ /
COPY --from=notices /notices/ /usr/share/
COPY --from=build /binding/ /usr/share/peritumia/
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
