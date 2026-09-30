#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
export PERITUMIA_ENV_FILE="${PERITUMIA_ENV_FILE:-$ROOT/.env.server}"
if [ "${1:-help}" = init ]; then
  shift
  exec "$ROOT/scripts/peritumia.sh" init-server "$@"
fi
exec "$ROOT/scripts/peritumia.sh" "$@"
