#!/bin/sh
# Install only in a fresh, runner-local directory. Pin the archives, not just
# the GitHub Action that would otherwise download the latest binaries.
set -eu
dest=${1:?Indiquez un nouveau dossier pour les outils}
mkdir -m 700 "$dest"
cd "$dest"
install_scanner() {
  tool=$1 version=$2 digest=$3
  file=${tool}_${version}_${platform}.tar.gz
  curl -fsSL --proto '=https' --retry 3 --max-time 240 -o "$file" \
    "https://github.com/anchore/$tool/releases/download/v$version/$file"
  printf '%s  %s\n' "$digest" "$file" | shasum -a 256 -c -
  tar xzf "$file" "$tool"
  "./$tool" version
}
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    platform=linux_amd64
    syft_sha=ad92bd3ec1b94a3df01d4d0aec199afa9c42b72e86da436ff5f837914d32706b
    grype_sha=f1ba7e2917ee1395618de20a98da0aa7c0fb1788927797651047c50502a37538 ;;
  Darwin-arm64)
    platform=darwin_arm64
    syft_sha=38afbcc03a9d9afac2d7572432fd2c435e051e03930582ea90f4710ffb515224
    grype_sha=8bbb3c01695d1e954875cf9f7403c5d3cdb652caf763867955fad520e3cd6c00 ;;
  *) echo "Plateforme non prise en charge par cet installateur." >&2; exit 1 ;;
esac
export GRYPE_CHECK_FOR_APP_UPDATE=false SYFT_CHECK_FOR_APP_UPDATE=false
install_scanner syft 1.57.2 "$syft_sha"
install_scanner grype 0.122.1 "$grype_sha"
./grype db update
./grype db status
