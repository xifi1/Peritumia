#!/bin/sh
# Install only on the exact Debian series used at build time. Fail on any
# distribution update until its fixes have been compared to the backports.
set -eu
export LC_ALL=C DEBIAN_FRONTEND=noninteractive
version=3.5.10-1~deb13u1+peritumia1
apt-get -o APT::Update::Error-Mode=any update
for pkg in libssl3t64 openssl openssl-provider-legacy; do
    candidate=$(apt-cache policy "$pkg" | awk '/Candidate:/ {print $2}')
    test "$candidate" = "${version%+peritumia1}" || {
        echo "Review $pkg backports for Debian $candidate" >&2
        exit 1
    }
    test "$(dpkg-deb -f "/ssl/$pkg.deb" Version)" = "$version"
    dpkg-deb -x "/ssl/$pkg.deb" /tmp/ssl-files
done
apt-get install -y --no-install-recommends --no-remove \
    /ssl/libssl3t64.deb /ssl/openssl.deb /ssl/openssl-provider-legacy.deb
for pkg in libssl3t64 openssl openssl-provider-legacy; do
    test "$(dpkg-query -W -f='${Version}' "$pkg")" = "$version"
done
for lib in /usr/lib/*-linux-gnu/libcrypto.so.3 /usr/lib/*-linux-gnu/libssl.so.3; do
    cmp "$lib" "/tmp/ssl-files$lib"
done
rm -rf /tmp/ssl-files /var/lib/apt/lists/*
