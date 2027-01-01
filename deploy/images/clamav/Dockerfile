FROM clamav/clamav:1.5.5-debian@sha256:e5e9d956ed5e67841bb82c082f65ffd0057b15d70cbcf3a4524ce2f2ce8fd72e AS upstream

# Trixie's libxml2.so.2 is still based on 2.9.14. Rebuild the native Debian
# package with Canonical's backports (USN-8456-1, USN-8787-1, USN-8910-1).
# Revisit the backports on a Debian update instead of downgrading a newer package.
FROM upstream AS build
WORKDIR /build
RUN set -eu; \
    sed -i 's/^Types: deb$/Types: deb deb-src/' /etc/apt/sources.list.d/debian.sources; \
    apt-get -o APT::Update::Error-Mode=any update; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      build-essential ca-certificates curl debhelper liblzma-dev pkg-config rename zlib1g-dev; \
    apt-get source --only-source libxml2=2.12.7+dfsg+really2.9.14-2.1+deb13u3; \
    echo "4fe913dec8b1ab89d13b489b419a8203176ea39e931eaa0d25b17eafb9c279e9  libxml2_2.12.7+dfsg+really2.9.14.orig.tar.xz" | sha256sum -c -; \
    echo "3b6d265f482d6a8fbe3c056d2006fb3b563b4a838f7258b388ac5f0b29206921  libxml2_2.12.7+dfsg+really2.9.14-2.1+deb13u3.debian.tar.xz" | sha256sum -c -
# Build the Debian curl source on trixie. Never enable a testing/unstable
# binary repository. Keep the Debian SONAME and symbol versioning that
# FreshClam links to. The pool can discard a superseded source release.
RUN <<'CURL_SOURCE'
set -eu
while read -r file sha snapshot; do
    verified=0
    for url in "https://deb.debian.org/debian/pool/main/c/curl/$file" \
               "https://snapshot.debian.org/file/$snapshot"; do
        if curl -fsSL --proto '=https' --retry 2 --max-time 120 -o "$file.part" "$url" &&
           echo "$sha  $file.part" | sha256sum -c -; then
            mv "$file.part" "$file"
            verified=1
            break
        fi
    done
    test "$verified" = 1
done <<'SOURCES'
curl_8.24.0-1.dsc 385d98a3d2bf5acc2412f6f3dfb47b6b0580891cf9df7b862cbeab52faa3f654 93f18d20c626bb1bed2d050856a9910273afae0c
curl_8.24.0.orig.tar.gz 879678355aba249bff88332d297dae28c606dbd435720faa52d166c2abf15ef4 d2761afde3874cb4b756d5692eff5120630f3b62
curl_8.24.0.orig.tar.gz.asc 4ea7ca97fb13b041ba29feaa635584d4b44827075bb8849dd0bb91cd87f3fac1 b286c65c7216175678e23dafb573cb19e7d9b3ac
curl_8.24.0-1.debian.tar.xz f9f9c94af8e10821081b32dc2940243ecd0c25ec37d34bb62e34a2d01569ea20 89fbcd2f6cd4df52e3f3482afc24e1a372cab1ae
SOURCES
dpkg-source -x curl_8.24.0-1.dsc
cd curl-8.24.0
# HTTP/3 needs newer ngtcp2 and nghttp3 than stable provides. Keep HTTP/2
# and HTTPS, and let dpkg-shlibdeps compute dependencies on the actual ABI.
grep -q -- '--with-ngtcp2 --with-nghttp3' debian/rules
sed -i 's/--with-ngtcp2 --with-nghttp3/--without-ngtcp2 --without-nghttp3/' debian/rules
sed -i -e '/^ *libngtcp2-/d' -e '/^ *libnghttp3-dev/d' \
       -e 's/^Depends: libnghttp3-9 .*,$/Depends:/' debian/control
DEBIAN_FRONTEND=noninteractive apt-get -y --no-install-recommends build-dep -Pnocheck .
CURL_SOURCE
RUN --network=none <<'CURL_BUILD'
set -eu
cd curl-8.24.0
test "$(dpkg-parsechangelog -SVersion)" = 8.24.0-1
# FreshClam fetches its databases using HTTP(S). No directory service,
# delegated credentials or SSH transfers are needed by this image.
sed -i -e 's/--with-gssapi=\/usr/--without-gssapi/' \
       -e 's/--with-lber-lib=lber/--disable-ldap --disable-ldaps/' \
       -e 's/--with-libssh2/--without-libssh2/' debian/rules
{
    echo "curl (8.24.0-1~deb13+peritumia1) trixie; urgency=high"
    echo
    echo "  * Backport for FreshClam without HTTP/3, LDAP, GSSAPI or SSH."
    echo
    echo " -- Peritumia <build@peritumia.invalid>  Fri, 01 Jan 2027 00:00:00 +0000"
    echo
    cat debian/changelog
} > ../curl-changelog
mv ../curl-changelog debian/changelog
DEB_BUILD_OPTIONS=nocheck dpkg-buildpackage -B -Pnocheck -us -uc -j3
mv ../libcurl4t64_*_"$(dpkg --print-architecture)".deb /build/libcurl.deb
CURL_BUILD
# Mirrors may drop superseded releases. Keep the dated snapshot as a fallback.
RUN <<'NOBLE'
set -eu
sha=d2d821830eb60edbcfcbe30e2827420e9e439e98c85c812352969cdda764d60b
file=pool/main/libx/libxml2/libxml2_2.9.14+dfsg-1.3ubuntu3.10.debian.tar.xz
for mirror in https://archive.ubuntu.com/ubuntu https://security.ubuntu.com/ubuntu https://snapshot.ubuntu.com/ubuntu/20261015T000000Z; do
    if curl -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 45 \
        --max-filesize 1048576 "$mirror/$file" > noble.tar.xz.part &&
        echo "$sha  noble.tar.xz.part" | sha256sum -c -; then
        mv noble.tar.xz.part noble.tar.xz
        exit 0
    fi
    echo "Missing or invalid libxml2 source at $mirror" >&2
done
exit 1
NOBLE
RUN --network=none <<'BUILD'
set -eu
cd libxml2-2.12.7+dfsg+really2.9.14
cat > ../noble.sha256 <<'PATCHES'
6c2b8a7b6fa470efcb1854e5c73bd7e1ae1663d8b111e27ce9232bbc1fe44f54  CVE-2026-6653.patch
6f3e6bd911a1b0d58ebad1ff752e2302f9e8b92ec32c7461774aa998c1a2b3c0  CVE-2026-86140.patch
546cc59a213567f925437c46ba85e60cb5fc92fd6337c83ccd074e91cc64cc1e  CVE-2026-74860.patch
357054f68e35d299fc7d7380d3493e4b587c04971fb79f58039ab4cbd8064962  CVE-2026-76781.patch
05e5da494f3e7b5ea9500ffe6c0ef0ebac762aae956c9b8808826dc24871f003  CVE-2026-86138.patch
ee0b790809fb0fa3b0af19ef8dd61c10707c9e2f9bbfae52b63d735a15bfafd8  CVE-2026-86142.patch
e809e00ceeb0c4b12997bf46cc411970f4a269ef7e3548acba9973bb5535cea8  CVE-2026-86143.patch
85809cce7c841d76de73d133fc681614850123dcf27f93b179e2e9ac5426c8f7  CVE-2026-86144.patch
PATCHES
awk '{print $2}' ../noble.sha256 > ../noble.series
tar -xOf ../noble.tar.xz debian/patches/series | sed -n '/^CVE-2026-6653\.patch$/,$p' | cmp - ../noble.series
while read -r fix; do
    file="debian/patches/$fix"
    test ! -e "$file"
    tar -xOf ../noble.tar.xz "$file" > "$file"
done < ../noble.series
(cd debian/patches && sha256sum -c ../../../noble.sha256)

# Debian's second CVE-2026-0992 patch already removed the final context
# line from catalog.c. Use the next Debian context line to preserve three
# matching lines on each side with GNU patch --fuzz=0.
catalog=debian/patches/CVE-2026-76781.patch
sed '$d' "$catalog" > ../catalog.patch
grep -F 'prev->prefer == entry->prefer' debian/patches/CVE-2026-0992/02-096402c94.patch >> ../catalog.patch
echo "b80167999d06623c0bbc5a2382d35395dffe1e43f7f308c339ab75c240346e7b  ../catalog.patch" | sha256sum -c -
mv ../catalog.patch "$catalog"

while read -r fix; do
    patch --dry-run --batch --forward --fuzz=0 -p1 < "debian/patches/$fix"
done < ../noble.series
cat ../noble.series >> debian/patches/series
dpkg-source --before-build .
tail -n 8 .pc/applied-patches | cmp - ../noble.series
{
    echo "libxml2 ($(dpkg-parsechangelog -SVersion)+peritumia2) trixie; urgency=high"
    echo
    echo "  * Apply backports from Ubuntu 2.9.14+dfsg-1.3ubuntu3.10."
    sed 's/^/    - /; s/\.patch$//' ../noble.series
    echo
    echo " -- Peritumia <build@peritumia.invalid>  Thu, 31 Dec 2026 00:00:00 +0000"
    echo
    cat debian/changelog
} > ../entry
mv ../entry debian/changelog
dpkg-buildpackage -B -Pnopython -us -uc -j2
mv ../libxml2_*_"$(dpkg --print-architecture)".deb /build/libxml2.deb
BUILD

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS ssl
COPY build-openssl.sh /build-openssl.sh
RUN sh /build-openssl.sh prepare
RUN --network=none sh /build-openssl.sh build

FROM upstream AS system

# Upgrade glibc, shadow and zstd (DSA-6657-1). Inherit ClamAV's users,
# signatures and ownership of /var/lib/clamav from upstream.
RUN --mount=type=bind,from=build,source=/build/libxml2.deb,target=/tmp/libxml2.deb \
    --mount=type=bind,from=build,source=/build/libcurl.deb,target=/tmp/libcurl.deb \
    set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = trixie; \
    apt-get -o APT::Update::Error-Mode=any update; \
    version=2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia2; \
    test "$(dpkg-deb -f /tmp/libxml2.deb Version)" = "$version"; \
    candidate="$(LC_ALL=C apt-cache policy libxml2 | awk '/Candidate:/ {print $2}')"; \
    test "$candidate" = "${version%+peritumia2}" || { echo "Review libxml2 backports for Debian $candidate" >&2; exit 1; }; \
    dpkg --compare-versions "$version" gt "$(dpkg-query -W -f='${Version}' libxml2)"; \
    curl_version=8.24.0-1~deb13+peritumia1; \
    test "$(dpkg-deb -f /tmp/libcurl.deb Version)" = "$curl_version"; \
    candidate="$(LC_ALL=C apt-cache policy libcurl4t64 | awk '/Candidate:/ {print $2}')"; \
    test "$candidate" = 8.14.1-2+deb13u7 || { echo "Review libcurl backport for Debian $candidate" >&2; exit 1; }; \
    DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --with-new-pkgs --no-install-recommends --no-remove; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      -o Dpkg::Options::=--path-include=/usr/share/doc/libxml2/changelog.Debian.gz \
      --only-upgrade --no-install-recommends --no-remove /tmp/libcurl.deb /tmp/libxml2.deb; \
    test "$(dpkg-query -W -f='${Version}' libcurl4t64)" = "$curl_version"; \
    # Limit removal to unneeded dependencies of the old curl package.
    unused="$(LC_ALL=C apt-get -s autoremove | awk '$1=="Remv" {print $2}')"; \
    for pkg in $unused; do \
      case "$pkg" in \
        krb5-locales|libgssapi-krb5-2|libkrb5-3|libcom-err2|librtmp1|libgnutls30t64|libp11-kit0|libffi8|libk5crypto3|libkeyutils1|libkrb5support0|libldap-common|libldap2|libnghttp3-9|libsasl2-2|libsasl2-modules|libsasl2-modules-db|libssh2-1t64|libtasn1-6|libsqlite3-0) ;; \
        *) echo "Review unused dependency: $pkg" >&2; exit 1 ;; \
      esac; \
    done; \
    DEBIAN_FRONTEND=noninteractive apt-get -y autoremove; \
    dpkg-deb -x /tmp/libcurl.deb /tmp/rebuilt; \
    curl_lib="$(ldd "$(command -v freshclam)" | awk '$1 == "libcurl.so.4" {print $3}')"; \
    test -f "$curl_lib"; \
    cmp "$curl_lib" "/tmp/rebuilt$(readlink -f "$curl_lib")"; \
    for engine in freshclam clamd clamscan clamdscan sigtool; do \
      LD_BIND_NOW=1 "$engine" --version; \
    done; \
    if ldd "$(command -v freshclam)" | grep -Eq 'lib(ldap|gssapi|krb5|sasl|ssh)|not found'; then exit 1; fi; \
    test "$(dpkg-query -W -f='${Version}' libxml2)" = "$version"; \
    test -s /usr/share/doc/libxml2/copyright; \
    test "$(zcat /usr/share/doc/libxml2/changelog.Debian.gz | sed '/^ -- /q' | grep -c '^    - CVE-2026-')" = 8; \
    dpkg-deb -x /tmp/libxml2.deb /tmp/rebuilt; \
    for engine in clamd freshclam; do \
      lib="$(ldd "$(command -v "$engine")" | awk '$1 == "libxml2.so.2" {print $3}')"; \
      test -f "$lib"; \
      cmp "$lib" "/tmp/rebuilt$(readlink -f "$lib")"; \
    done; \
    rm -rf /tmp/rebuilt; \
    dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libzstd1)" ge '1.5.7+dfsg-1+deb13u1'; \
    for package in libc6 libc-bin; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge 2.41-12+deb13u6; \
    done; \
    for package in login.defs passwd; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge 1:4.17.5-0+deb13u1; \
    done; \
    rm -rf /var/lib/apt/lists/*

RUN --mount=type=bind,from=ssl,source=/build,target=/ssl \
    --mount=type=bind,source=install-openssl.sh,target=/install-openssl.sh \
    sh /install-openssl.sh
# COPY --chmod=0644 can also make newly created parent directories 0644.
# Create traversable parents, then verify access as the service account.
RUN --network=none --mount=type=bind,source=minimal-rootfs.sh,target=/minimal-rootfs.sh \
    --mount=type=bind,source=check-signatures.sh,target=/check-signatures.sh \
    sh /minimal-rootfs.sh clamav \
    && install -D -m 0644 /check-signatures.sh /rootfs/usr/local/bin/check-signatures.sh

FROM scratch AS runtime
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8
COPY --from=system /rootfs/ /
USER clamav
# The RAR plug-ins are loaded on demand, outside clamd's startup dependency tree.
RUN --network=none set -eu; \
    loader=/lib/ld-linux-aarch64.so.1; \
    if test ! -x "$loader"; then loader=/lib64/ld-linux-x86-64.so.2; fi; \
    for lib in /usr/lib/libclamunrar.so /usr/lib/libclamunrar_iface.so; do \
        "$loader" --list "$lib"; \
    done
RUN --network=none LD_BIND_NOW=1 clamd --version && clamdscan --version \
    && freshclam --version && date -u && test -w /var/lib/clamav \
    && sh -n /usr/local/bin/check-signatures.sh
CMD ["clamd", "--config-file=/etc/clamav/clamd.conf"]
