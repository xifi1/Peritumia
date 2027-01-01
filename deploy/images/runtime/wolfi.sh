#!/bin/sh
# Build-only checks. No apk, compiler, archive or downloader in the final image.
set -eu
export LC_ALL=C
ssl_version=4.0.5_git20261229-r0
# OpenSSL 4.0 snapshot. f1e7174 (CVE-2026-72896) includes a1e718c
# (CVE-2026-120664). Review both before changing the pinned package.
ssl_source=f1e717457f34cf7aabbb05dc47683dc45d6c7b77

binding() {
    set -- node_modules/better-sqlite3/build/Release/*.node
    test "$#" -eq 1 && test -s "$1" || exit 1
    readelf -d "$1" > /tmp/linked
    nm -D "$1" > /tmp/symbols
    if grep -E 'NEEDED.*lib(crypto|ssl)\.so' /tmp/linked ||
       grep -E ' (OPENSSL_|EVP_|CRYPTO_|OpenSSL_)' /tmp/symbols; then
        echo 'Unexpected OpenSSL symbol or shared library in SQLCipher' >&2
        exit 1
    fi
    # Retain the source reference and hash for the static code too. The
    # dynamic library is a separate dependency of the system coreutils.
    mkdir /binding
    sha256sum /usr/lib/libcrypto.a > /binding/libcrypto.a.sha256
    cp "/var/lib/db/sbom/openssl-4.0-dev-$ssl_version.spdx.json" /binding/openssl-4.0-dev.spdx.json
    grep -Fq "pkg:github/openssl/openssl@$ssl_source" /binding/openssl-4.0-dev.spdx.json
}

notices() {
    cd /notices
    # Common licences come from the digest-pinned Node stage. Include the
    # projects' own notices where attribution or additional terms apply.
    while read -r sha name url; do
        mkdir -p "doc/$name"
        path="doc/$name/copyright"
        curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 --max-time 60 "$url" -o "$path"
        echo "$sha  $path" | sha256sum -c -
    done <<'NOTICES'
7a083b136e64d064794c3419751e5c7dd10d2f64c108fe5ba161eae5e5958a93 ttf-dejavu https://raw.githubusercontent.com/dejavu-fonts/dejavu-fonts/version_2_37/LICENSE
3d180008e36922a4e8daec11c34c7af264fed5962d07924aea928c38e8663c94 brotli https://raw.githubusercontent.com/google/brotli/v1.2.1/LICENSE
7d5450cb2d142651b8afa315b5f238efc805dad827d91ba367d8516bc9d49e7a openssl-4.0 https://raw.githubusercontent.com/openssl/openssl/f1e717457f34cf7aabbb05dc47683dc45d6c7b77/LICENSE.txt
197d8a73ffee0d6b09adba2f9c677b5f5aede24edf89258a68e48248d010d811 pcre2 https://raw.githubusercontent.com/PCRE2Project/pcre2/0553d50c83f3862d5100518110f83ff7f7fe3e49/LICENCE.md
86657b4c0fe868d7cbd977cb04c63b6c667e08fa51595a7bc846ad4bed8fc364 libselinux https://raw.githubusercontent.com/SELinuxProject/selinux/3894302f28eb5f199ad7c0322c4df470f228f9fb/libselinux/LICENSE
cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30 tesseract https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/LICENSE
b22a69aa3f80a5201818c66cb0df0f25f9fa13cf5861b0093a058dbd12d50dce glibc-2.44 https://gitlab.com/gnutools/glibc/-/raw/f30fb2c1e9d4c5f469ea1d3fd84b30544dc6c434/LICENSES
9d6b43ce4d8de0c878bf16b54d8e7a10d9bd42b75178153e3af6a815bdc90f74 gcc https://raw.githubusercontent.com/gcc-mirror/gcc/78d4ac73dd391005b895a6148cd9831e28e1208b/COPYING.RUNTIME
254a7894923ff62e69184a991dcbccae97edee58a1105e8efbe78caf10595d72 dash https://raw.githubusercontent.com/herbertx/dash/0a896bfccbefdd5e79ae8ef6061f7e17e20c03f4/COPYING
NOTICES
}

runtime() {
    cd /rootfs
    # Preserve the signed package inventory, per-package SPDX documents,
    # files and source references. P/V/o/c/L are fields of the APK database.
    mkdir -p usr/share/peritumia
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
    grep -Fq "pkg:github/openssl/openssl@$ssl_source" "var/lib/db/sbom/openssl-4.0-libcrypto-$ssl_version.spdx.json"

    # Coreutils ships a single executable with applet links. Retain the
    # links used by backups, maintenance, monitoring and release verification.
    for path in usr/bin/*; do
        case "$path" in
            usr/bin/cat|usr/bin/date|usr/bin/df|usr/bin/sha256sum|usr/bin/dash|usr/bin/sh|usr/bin/coreutils|usr/bin/ld.so) ;;
            *) rm -f "$path" ;;
        esac
    done
    # Keep both the package paths and the paths used by existing deployments.
    mkdir -p usr/share/tesseract-ocr/5 usr/share/fonts/truetype
    ln -s ../../tessdata usr/share/tesseract-ocr/5/tessdata
    ln -s ../ttf-dejavu usr/share/fonts/truetype/dejavu
    for path in etc/ssl/certs/ca-certificates.crt etc/os-release usr/lib/locale/C.utf8/LC_CTYPE \
        usr/share/tesseract-ocr/5/tessdata/eng.traineddata usr/share/tesseract-ocr/5/tessdata/fra.traineddata \
        usr/share/fonts/truetype/dejavu/DejaVuSans.ttf usr/share/zoneinfo/Europe/Paris; do
        test -s "$path"
    done
    if grep -Eq '(^node:|^[^:]*:[^:]*:1000:)' etc/passwd etc/group; then
        echo 'Account node or numeric ID 1000 already in use' >&2
        exit 1
    fi
    echo 'node:x:1000:1000:node:/home/node:/usr/sbin/nologin' >> etc/passwd
    echo 'node:x:1000:' >> etc/group
    mkdir -p data unlock run/peritumia-documents home/node
    chown 1000:1000 data unlock run/peritumia-documents home/node
    chmod 700 data unlock
}

case "${1:-}" in
    binding) binding ;;
    notices) notices ;;
    runtime) runtime ;;
    *) exit 1 ;;
esac
