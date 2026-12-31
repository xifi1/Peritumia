FROM clamav/clamav:1.5.5-debian@sha256:486d0e5f2f54efe773304043ea26b74b1e4d64d7d22c54b32e596ad3634c58fd AS upstream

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

FROM upstream AS runtime

# Upgrade glibc, shadow and zstd (DSA-6657-1). Inherit ClamAV's users,
# signatures, entrypoint and ownership of /var/lib/clamav from upstream.
RUN --mount=type=bind,from=build,source=/build/libxml2.deb,target=/tmp/libxml2.deb \
    set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = trixie; \
    apt-get -o APT::Update::Error-Mode=any update; \
    version=2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia2; \
    test "$(dpkg-deb -f /tmp/libxml2.deb Version)" = "$version"; \
    candidate="$(LC_ALL=C apt-cache policy libxml2 | awk '/Candidate:/ {print $2}')"; \
    test "$candidate" = "${version%+peritumia2}" || { echo "Review libxml2 backports for Debian $candidate" >&2; exit 1; }; \
    dpkg --compare-versions "$version" gt "$(dpkg-query -W -f='${Version}' libxml2)"; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      -o Dpkg::Options::=--path-include=/usr/share/doc/libxml2/changelog.Debian.gz \
      --only-upgrade --no-install-recommends --no-remove libc6 libc-bin login.defs passwd libzstd1 /tmp/libxml2.deb; \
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

# The health check runs as clamav, even when the build context has a strict umask.
COPY --chmod=0644 check-signatures.sh /usr/local/bin/check-signatures.sh
