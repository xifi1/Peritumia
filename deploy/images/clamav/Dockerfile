FROM clamav/clamav:1.5.5-debian@sha256:e5e9d956ed5e67841bb82c082f65ffd0057b15d70cbcf3a4524ce2f2ce8fd72e AS upstream
FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS sources
RUN apk add --no-cache curl
COPY fetch-sources.sh /fetch-sources.sh
RUN --network=none echo '5e9d8f034df6522e6a1b403ec2ca32ab246bb0c6a4419afb9e49d6c07e74936b  /fetch-sources.sh' | sha256sum -c -
RUN sh /fetch-sources.sh

# Compile for the target architecture. The official Alpine image lacks ARM64.
FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS builder
RUN apk add --no-cache build-base cmake make linux-headers rust-1.99 pkgconf curl-dev openssl-4.0-dev zlib-dev libxml2-dev pcre2-dev ncurses-dev bzip2-dev json-c-dev libmspack-dev python-3.14 && rustc --version && cargo --version && pkg-config --modversion openssl
WORKDIR /src
COPY --from=sources /src/clamav-1.5.5.tar.gz .
COPY --from=sources /crates /crates
COPY vendor.py /vendor.py
ENV CARGO_NET_OFFLINE=true CARGO_BUILD_JOBS=2
RUN --network=none echo '6af091181a43bf3f59d60942e7640e625e0d1ef138ba1c105f9ea5e239306666  /vendor.py' | sha256sum -c - \
    && tar -xzf clamav-1.5.5.tar.gz --strip-components=1 \
    && python3.14 /vendor.py \
    && cargo metadata --format-version 1 --offline >/dev/null \
    && echo '3153fd3c5c1683587cfca06ee52d9d4dd535d65d34cb43831193c648936f0f12  Cargo.lock' | sha256sum -c -
RUN --network=none cmake -S . -B /build -D CMAKE_BUILD_TYPE=Release \
    -D CMAKE_INSTALL_PREFIX=/usr -D CMAKE_INSTALL_LIBDIR=/usr/lib \
    -D APP_CONFIG_DIRECTORY=/etc/clamav -D DATABASE_DIRECTORY=/var/lib/clamav \
    -D ENABLE_CLAMONACC=OFF -D ENABLE_EXAMPLES=OFF -D ENABLE_MILTER=OFF \
    -D ENABLE_MAN_PAGES=OFF -D ENABLE_STATIC_LIB=OFF -D ENABLE_JSON_SHARED=ON \
    -D ENABLE_EXTERNAL_MSPACK=ON -D ENABLE_TESTS=OFF -D ENABLE_UNRAR=ON \
    && cmake --build /build --parallel 2 && DESTDIR=/m cmake --install /build \
    && echo '3153fd3c5c1683587cfca06ee52d9d4dd535d65d34cb43831193c648936f0f12  Cargo.lock' | sha256sum -c -
RUN --network=none <<'BUNDLE'
set -eu
dest=/bundle/usr/share/peritumia/clamav
mkdir -p "$dest" /bundle/usr/bin /bundle/usr/lib /bundle/etc/clamav
cp -a /m/usr/sbin/clamd /m/usr/bin/clamdscan /m/usr/bin/freshclam \
    /m/usr/bin/clamscan /m/usr/bin/sigtool /bundle/usr/bin/
cp -a /m/usr/lib/libclam*.so* /m/usr/lib/libfreshclam.so* /bundle/usr/lib/
cp -a /m/etc/clamav/certs /bundle/etc/clamav/
for conf in clamd freshclam; do
    sed 's/^Example$/#Example/' "/m/etc/clamav/$conf.conf.sample" >"/bundle/etc/clamav/$conf.conf"
done
cp -a Cargo.lock COPYING.txt COPYING "$dest/"
for license in .cargo/vendor/*/LICENSE* .cargo/vendor/*/COPYING* .cargo/vendor/*/NOTICE*; do
    test -f "$license" || continue
    archive=${license%/*}
    mkdir -p "$dest/licenses/${archive##*/}"
    cp "$license" "$dest/licenses/${archive##*/}/"
done
BUNDLE
FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS system
RUN apk add --no-cache --initdb --root /r --keys-dir /etc/apk/keys --repositories-file /etc/apk/repositories --no-scripts wolfi-baselayout ca-certificates-bundle dash-binsh coreutils libstdc++ json-c libbz2-1 libcurl-minimal libpcre2-8-0 zlib libxml2-16 openssl-4.0-libssl openssl-4.0-libcrypto libmspack
RUN --network=none <<'ROOTFS'
set -eu
export LC_ALL=C
cd /r
mkdir -p usr/share/peritumia etc/clamav var/lib/clamav usr/local/bin

# Preserve package identities, manifests and upstream SPDX documents.
awk '
    /^P:/ {name=substr($0,3)}
    /^V:/ {version=substr($0,3)}
    /^o:/ {origin=substr($0,3)}
    /^L:/ {license=substr($0,3)}
    /^c:/ {
        if (!name || !version || !origin || !license || length($0) != 42) exit 1
        print name "\t" version "\t" origin "\t" substr($0,3) "\t" license
        name=version=origin=license=""
    }' usr/lib/apk/db/installed > /tmp/packages
test "$(grep -c '^P:' usr/lib/apk/db/installed)" -eq "$(wc -l < /tmp/packages)"
sort /tmp/packages > usr/share/peritumia/wolfi.tsv
for library in libcrypto libssl; do
    grep -Fq 'pkg:github/openssl/openssl@f1e717457f34cf7aabbb05dc47683dc45d6c7b77' \
        "var/lib/db/sbom/openssl-4.0-$library-4.0.5_git20261229-r0.spdx.json"
done

# Retain the shell and applets needed by health checks and release verification.
for path in usr/bin/*; do
    case "$path" in
      usr/bin/cat|usr/bin/date|usr/bin/df|usr/bin/sha256sum|usr/bin/dash|usr/bin/sh|usr/bin/coreutils|usr/bin/ld.so) ;;
      *) rm -f "$path" ;;
    esac
done
if grep -Eq '^clamav:|^[^:]*:[^:]*:1000:' etc/passwd etc/group; then
    echo 'Account clamav or numeric ID 1000 already in use' >&2
    exit 1
fi
echo 'clamav:x:1000:1000:Clam Antivirus:/var/lib/clamav:/sbin/nologin' >> etc/passwd
echo 'clamav:x:1000:' >> etc/group
chown 1000:1000 var/lib/clamav
chmod 1777 tmp
ROOTFS
COPY --from=builder /bundle/ /r/
COPY --chmod=0644 check-signatures.sh /r/usr/local/bin/check-signatures.sh

FROM scratch AS runtime
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8
COPY --from=system /r/ /
COPY --from=upstream /usr/share/common-licenses/ /usr/share/common-licenses/
# Keep the signed databases and ownership used by existing installations.
COPY --from=upstream --chown=1000:1000 /var/lib/clamav/ /var/lib/clamav/
USER clamav
RUN --network=none <<'VERIFY'
set -eu
loader=/lib/ld-linux-aarch64.so.1
if test ! -x "$loader"; then loader=/lib64/ld-linux-x86-64.so.2; fi
for lib in /usr/lib/libclamunrar.so /usr/lib/libclamunrar_iface.so; do
    "$loader" --list "$lib"
done
for engine in clamd clamdscan freshclam clamscan sigtool; do
    version=$(LD_BIND_NOW=1 "$engine" --version)
    case "$version" in
      'ClamAV 1.5.5'|'ClamAV 1.5.5/'*) echo "$version" ;;
      *) echo "Unexpected $engine version: $version" >&2; exit 1 ;;
    esac
done
test -w /var/lib/clamav
test -s /var/lib/clamav/main.cvd
test -s /var/lib/clamav/daily.cvd
test -s /etc/clamav/certs/clamav.crt
test -s /etc/ssl/certs/ca-certificates.crt
test -s /usr/share/peritumia/clamav/Cargo.lock
test "$(date -u -d 'Sun Jan  1 08:15:00 2023' +%s)" = 1672560900
sh -n /usr/local/bin/check-signatures.sh
VERIFY
CMD ["clamd", "--config-file=/etc/clamav/clamd.conf"]
