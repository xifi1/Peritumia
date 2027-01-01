#!/bin/sh
# Shared by the application and ClamAV builders. Use the vendor's 3.5
# commits listed in the CVE records, pending Debian's next trixie update.
# https://openssl-library.org/news/secadv/20261222.txt
# https://openssl-library.org/news/secadv/20261229.txt
set -eu
export LC_ALL=C DEBIAN_FRONTEND=noninteractive
debian=3.5.10-1~deb13u1
version=$debian+peritumia1

prepare() {
    apt-get -o APT::Update::Error-Mode=any update
    candidate=$(apt-cache policy libssl3t64 | awk '/Candidate:/ {print $2}')
    test "$candidate" = "$debian" || {
        echo "Review OpenSSL backports for Debian $candidate" >&2
        exit 1
    }
    apt-get install -y --no-install-recommends build-essential debhelper \
        curl ca-certificates libzstd-dev zlib1g-dev

    while read -r sha file; do
        curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 --max-time 180 \
            "https://deb.debian.org/debian-security/pool/updates/main/o/openssl/$file" -o "$file"
        echo "$sha  $file" | sha256sum -c -
    done <<'SOURCES'
6f27da43277909bd1552ee6b8e3b004d42d49f3482366fb5a87338f354771b8f openssl_3.5.10-1~deb13u1.dsc
809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03 openssl_3.5.10.orig.tar.gz
4e5d2a47208b18db1859b1c612bdb09b57a53c2941b643ace215081a0582798d openssl_3.5.10.orig.tar.gz.asc
f7070b93df6b523fedf2c54e1e4e9d7081e01d9bc1d34f8a305ba82390648d50 openssl_3.5.10-1~deb13u1.debian.tar.xz
SOURCES
    while read -r sha commit file; do
        curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 --max-time 60 \
            "https://github.com/openssl/openssl/commit/$commit.patch" -o "$file"
        echo "$sha  $file" | sha256sum -c -
        grep -q "^From $commit " "$file"
    done <<'PATCHES'
2c2a48ed62307c0bddde95ee08f51b8becbd80cf54f42a602cc11a90a202bc7c 7b8b76968ed09e0d9b9e4a920f269c4b639953f9 CVE-2026-120664.patch
a5a735bae0b31036c0913b0375b7724695c62a234bd9ab762d8a6bac9e372e28 9174ab1d126ac2b10b38c9ca825fa7330f4250f1 CVE-2026-72896.patch
PATCHES
}

build() {
    dpkg-source -x "openssl_$debian.dsc"
    cd openssl-3.5.10
    test "$(dpkg-parsechangelog -SVersion)" = "$debian"
    printf '%s\n' CVE-2026-120664.patch CVE-2026-72896.patch > ../series
    while read -r file; do
        patch --dry-run --batch --forward --fuzz=0 -p1 < "../$file"
        cp "../$file" debian/patches/
    done < ../series
    cat ../series >> debian/patches/series
    dpkg-source --before-build .
    tail -n 2 .pc/applied-patches | cmp - ../series
    {
        echo "openssl ($version) trixie; urgency=high"
        echo
        echo '  * Apply upstream 3.5 fixes for CVE-2026-120664 and CVE-2026-72896.'
        echo
        echo ' -- Peritumia <build@peritumia.invalid>  Fri, 01 Jan 2027 00:00:00 +0000'
        echo
        cat debian/changelog
    } > ../changelog
    mv ../changelog debian/changelog

    # Keep Debian's build options and tests. Terse output permits concurrent
    # tests with the upstream TAP harness inside the network-isolated stage.
    DEB_BUILD_OPTIONS=terse HARNESS_JOBS=3 dpkg-buildpackage -B -us -uc -j3
    arch=$(dpkg --print-architecture)
    for package in libssl3t64 openssl openssl-provider-legacy; do
        file="../${package}_${version}_${arch}.deb"
        test "$(dpkg-deb -f "$file" Version)" = "$version"
        mv "$file" "/build/$package.deb"
    done
}

mkdir -p /build
cd /build
case "${1:-}" in
    prepare) prepare ;;
    build) build ;;
    *) echo "Usage: $0 prepare|build" >&2; exit 2 ;;
esac
