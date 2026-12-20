#!/bin/sh
# FreshClam can keep the downloaded .cvd or a locally updated .cld. Copying
# either into a new volume changes its mtime, so use the signature build date.
set -eu
export LC_ALL=C TZ=UTC
cd "${1:?Missing signature directory}"
test -w .
test -s main.cvd || test -s main.cld
test -s daily.cvd || test -s daily.cld
info=$(freshclam --version)
case "$info" in
  "ClamAV "*/*/?*) stamp=${info#*/*/} ;;
  *) exit 1 ;;
esac
built=$(date -d "$stamp" +%s)
now=$(date +%s)
# Match FailIfCvdOlderThan in deploy/clamd.conf.
test "$built" -le "$now"
test "$((now - built))" -lt "$((7 * 86400))"
