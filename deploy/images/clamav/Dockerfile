FROM clamav/clamav:1.5.5-debian@sha256:486d0e5f2f54efe773304043ea26b74b1e4d64d7d22c54b32e596ad3634c58fd AS upstream

# Trixie's libxml2.so.2 is still based on 2.9.14. Rebuild the native Debian
# package with Canonical's backport of GNOME 463bbeec (USN-8456-1). Revisit
# the backport on a Debian update rather than downgrading a newer package.
FROM upstream AS build
WORKDIR /build
RUN set -eu; \
    sed -i 's/^Types: deb$/Types: deb deb-src/' /etc/apt/sources.list.d/debian.sources; \
    apt-get -o APT::Update::Error-Mode=any update; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      build-essential debhelper liblzma-dev pkg-config rename zlib1g-dev; \
    apt-get source --only-source libxml2=2.12.7+dfsg+really2.9.14-2.1+deb13u3; \
    echo "4fe913dec8b1ab89d13b489b419a8203176ea39e931eaa0d25b17eafb9c279e9  libxml2_2.12.7+dfsg+really2.9.14.orig.tar.xz" | sha256sum -c -; \
    echo "3b6d265f482d6a8fbe3c056d2006fb3b563b4a838f7258b388ac5f0b29206921  libxml2_2.12.7+dfsg+really2.9.14-2.1+deb13u3.debian.tar.xz" | sha256sum -c -
ADD --checksum=sha256:f0f8de7efd6370a8fe39a5c88e9a2ee9350ee2882ccc8aaf8ae8f30fbde34ff4 \
    https://snapshot.ubuntu.com/ubuntu/20260715T000000Z/pool/main/libx/libxml2/libxml2_2.9.14+dfsg-1.3ubuntu3.8.debian.tar.xz /build/noble.tar.xz
RUN --network=none set -eu; \
    cd libxml2-2.12.7+dfsg+really2.9.14; \
    fix=CVE-2026-6653.patch; \
    tar -xOf ../noble.tar.xz "debian/patches/$fix" > "debian/patches/$fix"; \
    echo "6c2b8a7b6fa470efcb1854e5c73bd7e1ae1663d8b111e27ce9232bbc1fe44f54  debian/patches/$fix" | sha256sum -c -; \
    patch --dry-run --batch --forward --fuzz=0 -p1 < "debian/patches/$fix"; \
    echo "$fix" >> debian/patches/series; \
    dpkg-source --before-build .; \
    grep -Fx "$fix" .pc/applied-patches; \
    printf '%s\n' "libxml2 ($(dpkg-parsechangelog -SVersion)+peritumia1) trixie; urgency=high" "" \
      "  * Apply the CVE-2026-6653 backport from Ubuntu 2.9.14+dfsg-1.3ubuntu3.8." "" \
      " -- Peritumia <build@peritumia.invalid>  Thu, 24 Dec 2026 00:00:00 +0000" "" > ../entry; \
    cat debian/changelog >> ../entry; mv ../entry debian/changelog; \
    dpkg-buildpackage -B -Pnopython -us -uc -j2; \
    mv ../libxml2_*_"$(dpkg --print-architecture)".deb /build/libxml2.deb

FROM upstream AS runtime

# Upgrade glibc, shadow and zstd (DSA-6657-1). Inherit ClamAV's users,
# signatures, entrypoint and ownership of /var/lib/clamav from upstream.
RUN --mount=type=bind,from=build,source=/build/libxml2.deb,target=/tmp/libxml2.deb \
    set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = trixie; \
    apt-get -o APT::Update::Error-Mode=any update; \
    version=2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia1; \
    test "$(dpkg-deb -f /tmp/libxml2.deb Version)" = "$version"; \
    candidate="$(LC_ALL=C apt-cache policy libxml2 | awk '/Candidate:/ {print $2}')"; \
    test "$candidate" = "${version%+peritumia1}" || { echo "Review libxml2 backport for Debian $candidate" >&2; exit 1; }; \
    dpkg --compare-versions "$version" gt "$(dpkg-query -W -f='${Version}' libxml2)"; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      -o Dpkg::Options::=--path-include=/usr/share/doc/libxml2/changelog.Debian.gz \
      --only-upgrade --no-install-recommends --no-remove libc6 libc-bin login.defs passwd libzstd1 /tmp/libxml2.deb; \
    test "$(dpkg-query -W -f='${Version}' libxml2)" = "$version"; \
    test -s /usr/share/doc/libxml2/copyright; \
    zcat /usr/share/doc/libxml2/changelog.Debian.gz | grep -m1 CVE-2026-6653; \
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

# The health check runs as clamav, even when the build context has a strict umask.
COPY --chmod=0644 check-signatures.sh /usr/local/bin/check-signatures.sh
