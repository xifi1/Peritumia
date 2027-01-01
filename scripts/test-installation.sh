#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
umask 077
unset PERITUMIA_MASTER_FILE PERITUMIA_PASSPHRASE_FILE
TEST_DIR=$(mktemp -d "${TMPDIR:-/tmp}/peritumia-install-test.XXXXXX")
export DOCKER_TEST_ENV="$TEST_DIR/original.env"
export DOCKER_RESTORE_ENV="$TEST_DIR/restored.env"
export PERITUMIA_RECOVERY_FILE="$TEST_DIR/rescue.recovery.key"
export DOCKER_TEST_BACKUP="$TEST_DIR/backup"
export DOCKER_TEST_URL=http://127.0.0.1:18090
export DOCKER_RESTORE_URL=http://127.0.0.1:18092
PROJECT="peritumia-test-$(date +%s)-$$"
# All volumes belong to unique test projects; no existing installation is reused.
PERITUMIA_ENV_FILE="$DOCKER_TEST_ENV" PERITUMIA_PROJECT="$PROJECT" PERITUMIA_APP_PORT=18090 PERITUMIA_OFFICE_PORT=18091 ./scripts/peritumia.sh init "$@"
PERITUMIA_ENV_FILE="$DOCKER_RESTORE_ENV" PERITUMIA_PROJECT="$PROJECT-restored" PERITUMIA_APP_PORT=18092 PERITUMIA_OFFICE_PORT=18093 ./scripts/peritumia.sh init "$@"
printf 'Données de test isolées : %s\n' "$TEST_DIR"
PERITUMIA_ENV_FILE="$DOCKER_TEST_ENV" ./scripts/peritumia.sh up
# Check the running editor database, independently of its build metadata.
# Use peer authentication over its private socket, without reading a secret.
editor=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=editor")
verified=$(docker exec -i --user postgres "$editor" psql -XAtw -h /run/postgresql -d eurooffice -v ON_ERROR_STOP=1 <<'SQL'
SELECT current_setting('server_version_num') = '190000'
   AND current_setting('listen_addresses') = 'localhost'
   AND current_setting('server_encoding') = 'UTF8'
   AND to_regclass('public.task_result') IS NOT NULL
   AND to_regclass('public.doc_changes') IS NOT NULL
   AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
   AND rolpassword LIKE 'SCRAM-SHA-256$%'
FROM pg_authid WHERE rolname = 'eurooffice';
SQL
)
[ "$verified" = t ] || { echo "Configuration PostgreSQL d’Euro-Office inattendue." >&2; exit 1; }
# A published image may correspond to a different revision than this checkout.
if ! grep -q '^PERITUMIA_APP_IMAGE=' "$DOCKER_TEST_ENV"; then
  # Maintenance can rebuild :local. Keep the exact running image available
  # for the subsequent audit, including on Docker's containerd image store.
  if [ "${GITHUB_ACTIONS:-}" = true ] && [ -n "${GITHUB_OUTPUT:-}" ]; then
    app=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=app")
    tested=$(docker inspect --format '{{.Image}}' "$app")
    docker image tag "$tested" "$PROJECT-app:tested"
  fi
  for file in peritumia-sources.zip peritumia-sources.zip.sha256; do
    curl --fail --silent --show-error --max-time 30 "$DOCKER_TEST_URL/$file" --output "$TEST_DIR/$file"
  done
  node scripts/verify-source-archive.mjs "$TEST_DIR"
fi
npx playwright test --config playwright.docker.config.ts --forbid-only --output="$TEST_DIR/results"
PERITUMIA_ENV_FILE="$DOCKER_RESTORE_ENV" ./scripts/peritumia.sh stop
for project in "$PROJECT" "$PROJECT-restored"; do
  editor=$(docker ps -aq --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=editor")
  state=$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$editor")
  case "$state" in
    'exited 0'|'exited 143') ;;
    *) printf "Arrêt anormal d’Euro-Office (%s) : %s\n" "$project" "$state" >&2; exit 1 ;;
  esac
done
PERITUMIA_ENV_FILE="$DOCKER_TEST_ENV" ./scripts/peritumia.sh drill "$DOCKER_TEST_BACKUP" "$PERITUMIA_RECOVERY_FILE"
if [ "${GITHUB_ACTIONS:-}" = true ] && [ -n "${GITHUB_OUTPUT:-}" ]; then
  if grep -q '^PERITUMIA_APP_IMAGE=' "$DOCKER_TEST_ENV"; then
    sed -n 's/^PERITUMIA_APP_IMAGE=/image=/p' "$DOCKER_TEST_ENV" >> "$GITHUB_OUTPUT"
  else
    [ "$(docker image inspect --format '{{.Id}}' "$PROJECT-app:tested")" = "$tested" ]
    printf 'image=%s-app:tested\ndockerId=%s\n' "$PROJECT" "$tested" >> "$GITHUB_OUTPUT"
  fi
fi
printf 'Test réussi. Volumes conservés pour inspection ; nettoyage :\n'
printf 'docker compose --env-file "%s" down -v\n' "$DOCKER_TEST_ENV" "$DOCKER_RESTORE_ENV"
