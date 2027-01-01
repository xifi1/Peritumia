#!/bin/sh
# Shared by the application and scanner. Only /rootfs reaches the final image.
# Keep the real Debian identities, source versions, file lists and licences.
set -eu
export LC_ALL=C
root=/rootfs
db=$root/var/lib/dpkg
mkdir -p "$db/info" "$root/usr/share/peritumia" "$root/usr/bin" "$root/usr/sbin"
mkdir -m 1777 "$root/tmp"

packages="base-files ca-certificates coreutils dash gcc-14-base libc6 libc-bin
  libgcc-s1 libssl3t64 libstdc++6 libzstd1 openssl openssl-provider-legacy tzdata zlib1g"
case "$1" in
  app)
    packages="$packages fonts-dejavu-core fonts-dejavu-mono libatomic1
      tesseract-ocr-eng tesseract-ocr-fra"
    cp -a --parents /data /unlock /run/peritumia-documents /home/node "$root/"
    ;;
  clamav)
    packages="$packages libbrotli1 libbz2-1.0 libcurl4t64 libidn2-0 libjson-c5
      liblzma5 libnghttp2-14 libpcre2-8-0 libpsl5t64 libunistring5 libxml2 publicsuffix"
    # ClamAV is installed from source in the upstream image, outside dpkg.
    cp -a --parents /etc/clamav /var/lib/clamav /usr/sbin/clamd /usr/bin/clamdscan \
      /usr/bin/freshclam /usr/bin/clamscan /usr/bin/sigtool /usr/lib/libclam*.so* \
      /usr/lib/libfreshclam.so* "$root/"
    ;;
  *) exit 1 ;;
esac

for pkg in $packages; do
    binary=$(dpkg-query -W -f='${binary:Package}' "$pkg")
    test "$(dpkg-query -W -f='${db:Status-Status}' "$pkg")" = installed
    dpkg-query -s "$pkg" >> "$db/status"
    echo >> "$db/status"
    dpkg-query -W -f='${binary:Package}\t${Version}\t${source:Package}\t${source:Version}\n' \
        "$pkg" >> "$root/usr/share/peritumia/debian.tsv"
    list="$db/info/$binary.list"
    # A Debian package may also own development tools, helpers and scripts.
    # Only copy regular files and links, never whole parent directories.
    dpkg-query -L "$pkg" > /tmp/paths
    while IFS= read -r path; do
        case "$path" in
          /usr/bin/cat|/usr/bin/date|/usr/bin/df|/usr/bin/sha256sum|/usr/bin/dash|/usr/bin/sh|\
          /etc/os-release|/usr/lib/os-release|/etc/debian_version|/etc/ssl/openssl.cnf|\
          /usr/lib/ssl/openssl.cnf|/usr/lib/ssl/certs|/usr/lib/ssl/cert.pem|\
          /usr/share/doc/*|/usr/share/common-licenses/*|/usr/share/ca-certificates/*|\
          /usr/share/zoneinfo/*|/usr/share/publicsuffix/*|/usr/share/fonts/*|\
          /usr/share/tesseract-ocr/*|/usr/lib/locale/C.utf8/*|/usr/lib/*/gconv/*|\
          /usr/lib/*.so|/usr/lib/*.so.*|/usr/lib64/*.so.*) ;;
          *) continue ;;
        esac
        if test -f "$path" || test -L "$path"; then echo "$path"; fi
    done < /tmp/paths > "$list"
    test -s "$list" || { echo "No runtime files for $pkg" >&2; exit 1; }
    tr '\n' '\0' < "$list" | xargs -0 cp -a --parents -t "$root"
    sums="/var/lib/dpkg/info/$binary.md5sums"
    if test -f "$sums"; then
        awk 'NR==FNR {files[$0]=1; next} ("/" substr($0,35)) in files' \
            "$list" "$sums" > "$db/info/$binary.md5sums"
    fi
done
# Generated files, account entries and merged-/usr links.
cp -a --parents /etc/group /etc/passwd /etc/nsswitch.conf /etc/ssl/certs /etc/localtime "$root/"
for link in bin sbin lib lib64; do
    if test -L "/$link"; then cp -a "/$link" "$root/"; fi
done
if ! test -L "$root/usr/bin/sh"; then ln -s dash "$root/usr/bin/sh"; fi
test -s "$root/etc/ssl/certs/ca-certificates.crt"
test -s "$root/usr/lib/locale/C.utf8/LC_CTYPE"
test -s "$root/usr/lib/os-release"
