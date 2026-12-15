#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
export PERITUMIA_ENV_FILE="${PERITUMIA_ENV_FILE:-$ROOT/.env.server}"
if [ "${1:-}" = install ]; then
  printf '%s\n' "install est réservé au mode local. En cabinet, utilisez init puis check et up." >&2
  exit 1
fi
if [ "${1:-help}" = init ]; then
  shift
  exec "$ROOT/scripts/peritumia.sh" init-server "$@"
fi
case "$PERITUMIA_ENV_FILE" in
  /*) ;;
  *) PERITUMIA_ENV_FILE="$ROOT/$PERITUMIA_ENV_FILE" ;;
esac
if [ -f "$PERITUMIA_ENV_FILE" ] && ! grep -qx 'DEPLOYMENT_MODE=server' "$PERITUMIA_ENV_FILE"; then
  printf '%s\n' "Le profil serveur exige DEPLOYMENT_MODE=server dans le fichier de configuration." >&2
  exit 1
fi
exec "$ROOT/scripts/peritumia.sh" "$@"
