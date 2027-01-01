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
    syft_sha=8bf6b1b9f1cd0b9eaca595f8f4b45f5d2815850a5b0f78d31fac0023772d24e8
    grype_sha=eac3d7bfde660dcf286c32da3e470e1dd957fe5fe31bf4b32967587b35fb28fe ;;
  Darwin-arm64)
    platform=darwin_arm64
    syft_sha=24818be31c9473ad791e80802412e0942da8a2747facb53432b0c3053a699053
    grype_sha=0b7a3ebc5060c8b5d45c3f888c8d51c7d07b722326618c4bd3b1cfcffc5ed2e8 ;;
  *) echo "Plateforme non prise en charge par cet installateur." >&2; exit 1 ;;
esac
export GRYPE_CHECK_FOR_APP_UPDATE=false SYFT_CHECK_FOR_APP_UPDATE=false
install_scanner syft 1.58.0 "$syft_sha"
install_scanner grype 0.124.0 "$grype_sha"
./grype db update
./grype db status
