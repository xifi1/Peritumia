#!/bin/sh
# Local builds only. Use the published source asset, never the working tree.
set -eu
umask 077
cd "$(dirname "$0")/.."
die() { printf '%s\n' "$*" >&2; exit 1; }
[ "$#" -eq 3 ] || die "Usage : sh scripts/build-dockerhub.sh ARCHIVE SHA256 arm64|amd64|multi"
archive=$1
expected=$2
case "$3" in
  arm64|amd64) platforms="linux/$3"; suffix="-$3" ;;
  multi) platforms=linux/arm64,linux/amd64; suffix="" ;;
  *) die "Plateforme inconnue." ;;
esac
version=$(sed -n 's/^  "version": "\([0-9][0-9A-Za-z.-]*\)",$/\1/p' package.json)
[ -n "$version" ] || die "Version manquante."
revision=$(git rev-parse --verify "v$version^{commit}")
tag="xifi1/peritumia:$version$suffix"
if command -v shasum >/dev/null 2>&1; then
  actual=$(shasum -a 256 < "$archive")
else
  actual=$(sha256sum < "$archive")
fi
[ "${actual%% *}" = "$expected" ] || die "Empreinte de l’archive incorrecte."
mkdir -p test-results
work=$(mktemp -d "$PWD/test-results/dockerhub-build.XXXXXX")
trap 'rm -rf "$work"' EXIT
# Keep the original read and execute bits for the unprivileged runtime.
(umask 022; tar -xzf "$archive" -C "$work")
src="$work/peritumia-$version"
cmp "$src/package.json" package.json >/dev/null || die "Version des sources inattendue."
cmp "$src/Dockerfile" Dockerfile >/dev/null || die "Dockerfile différent de celui de la version."
docker buildx build --platform "$platforms" --load --provenance=false \
  --label org.opencontainers.image.title=Peritumia \
  --label "org.opencontainers.image.version=$version" \
  --label "org.opencontainers.image.revision=$revision" \
  --label org.opencontainers.image.source=https://github.com/xifi1/Peritumia \
  --label "org.opencontainers.image.url=https://github.com/xifi1/Peritumia/releases/tag/v$version" \
  --label org.opencontainers.image.licenses=AGPL-3.0-only \
  --tag "$tag" "$src"
docker image inspect --format '{{.Id}}' "$tag"
