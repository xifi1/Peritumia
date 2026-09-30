#!/bin/sh
# Docker-only installation and maintenance. macOS, Linux and Windows via WSL2.
set -eu
umask 077
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
ENV_FILE=${PERITUMIA_ENV_FILE:-$ROOT/.env.docker}
case "$ENV_FILE" in /*) ;; *) ENV_FILE="$ROOT/$ENV_FILE" ;; esac
die() { printf '%s\n' "$*" >&2; exit 1; }
if docker compose version >/dev/null 2>&1; then
  compose() { docker compose "$@"; }
elif docker-compose version >/dev/null 2>&1; then
  compose() { docker-compose "$@"; }
else
  die "Installez Docker avec Docker Compose (version 2 ou supérieure)."
fi
docker info >/dev/null 2>&1 || die "Démarrez Docker avant de continuer."
server_mode() { [ -f "$ENV_FILE" ] && [ "$(value DEPLOYMENT_MODE)" = server ]; }
dc() {
  config="$ROOT/compose.yaml"
  if server_mode; then config="$ROOT/compose.server.yaml"; fi
  compose --env-file "$ENV_FILE" -f "$config" "$@"
}
value() { sed -n "s/^$1=//p" "$ENV_FILE"; }
ready() {
  dc up -d --wait --wait-timeout 600 app editor
  if server_mode; then dc up -d proxy; fi
}
usage() {
  printf '%s\n' "Usage : ./scripts/peritumia.sh init|init-server|check|up|stop|status|logs|backup [dossier]|restore dossier" \
    "init : crée la configuration privée sans démarrer les services" \
    "up : construit l’application et attend les deux services" \
    "backup : ferme les services, sauvegarde puis rétablit leur état" \
    "restore : restaure dans un volume neuf, sans écraser de données"
}
ACTION=${1:-help}
case "$ACTION" in help|--help|-h) usage; exit 0 ;; esac
# Inspection must remain available while another command waits for startup.
case "$ACTION" in
  status|logs)
    [ -f "$ENV_FILE" ] || die "Lancez d’abord ./scripts/peritumia.sh init."
    if [ "$ACTION" = status ]; then dc ps; else dc logs --tail 100; fi
    exit 0
    ;;
esac
LOCK="$ENV_FILE.lock"
mkdir "$LOCK" 2>/dev/null || die "Une opération est déjà en cours ($LOCK)."
RESTART=""
finish() {
  code=$?
  trap - EXIT HUP INT TERM
  if [ -n "$RESTART" ]; then
    # Only restart services that were running before the backup.
    # Service names from Compose are intentionally split.
    # shellcheck disable=SC2086
    dc start $RESTART >&2 || code=1
  fi
  rmdir "$LOCK"
  exit "$code"
}
trap finish EXIT
trap 'exit 130' HUP INT TERM
if [ "$ACTION" = init-server ]; then
  if [ -f "$ENV_FILE" ]; then printf '%s\n' "Configuration existante conservée : $ENV_FILE"; exit 0; fi
  secrets=$(docker run --rm node:24-bookworm-slim node -e "const c=require('node:crypto'); process.stdout.write(c.randomBytes(32).toString('hex')+' '+c.randomBytes(32).toString('hex'))")
  office_secret=${secrets%% *}
  setup_secret=${secrets#* }
  sed -e "s/^EURO_OFFICE_JWT_SECRET=.*/EURO_OFFICE_JWT_SECRET=$office_secret/" -e "s/^SETUP_TOKEN=.*/SETUP_TOKEN=$setup_secret/" "$ROOT/.env.server.example" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  printf '%s\n' "Configuration privée créée : $ENV_FILE" "Renseignez vos domaines et SMTP, puis lancez ./scripts/peritumia-server.sh check et up."
  exit 0
fi
if [ "$ACTION" = init ]; then
  if [ -f "$ENV_FILE" ]; then
    printf '%s\n' "Configuration existante conservée : $ENV_FILE"
    exit 0
  fi
  project=${PERITUMIA_PROJECT:-peritumia}
  app_port=${PERITUMIA_APP_PORT:-8090}
  office_port=${PERITUMIA_OFFICE_PORT:-8091}
  case "$project" in ''|*[!a-z0-9_-]*) die "Nom de projet invalide." ;; esac
  for port in "$app_port" "$office_port"; do
    case "$port" in ''|*[!0-9]*) die "Port invalide." ;; esac
    [ "$port" -ge 1024 ] && [ "$port" -le 65535 ] || die "Ports attendus : 1024 à 65535."
  done
  [ "$app_port" != "$office_port" ] || die "Les deux ports doivent être distincts."
  secret=$(docker run --rm node:24-bookworm-slim node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")
  printf 'COMPOSE_PROJECT_NAME=%s\nAPP_PORT=%s\nOFFICE_PORT=%s\nEURO_OFFICE_JWT_SECRET=%s\n' "$project" "$app_port" "$office_port" "$secret" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  printf '%s\n' "Configuration privée créée : $ENV_FILE" "Lancez ./scripts/peritumia.sh up, puis ouvrez http://127.0.0.1:$app_port/app."
  exit 0
fi
[ -f "$ENV_FILE" ] || die "Lancez d’abord ./scripts/peritumia.sh init."
case "$ACTION" in
  check)
    server_mode || die "Cette vérification concerne le mode serveur."
    dc build app
    dc run --rm --no-deps -T app node --import tsx scripts/check-server.ts
    dc run --rm --no-deps -T proxy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
    ;;
  up)
    if server_mode; then
      for name in APP_DOMAIN OFFICE_DOMAIN SMTP_HOST; do
        entry=$(value "$name")
        case "$entry" in ''|*.example|*[!a-zA-Z0-9.-]*) die "Renseignez $name avec votre propre nom DNS (sans protocole ni chemin)." ;; esac
      done
      [ "$(value APP_DOMAIN)" != "$(value OFFICE_DOMAIN)" ] || die "Les domaines doivent être distincts."
    fi
    dc build app
    if server_mode; then dc run --rm --no-deps -T app node --import tsx scripts/check-server.ts; fi
    ready
    if server_mode; then
      printf '\nPeritumia : https://%s/app (vérifiez la délivrance des certificats).\n' "$(value APP_DOMAIN)"
      exit 0
    fi
    printf '\nPeritumia est prêt : http://127.0.0.1:%s/app\n' "$(value APP_PORT)"
    ;;
  stop) if server_mode; then dc stop -t 15 proxy; fi; dc stop -t 60 editor; dc stop -t 30 app ;;
  backup)
    target=${2:-"$ROOT/backups/$(date +%Y%m%d-%H%M%S)"}
    [ ! -e "$target" ] || die "Le dossier de sauvegarde existe déjà."
    RESTART=$(dc ps --status running --services)
    if server_mode; then dc stop -t 15 proxy; fi
    dc stop -t 60 editor
    dc stop -t 30 app
    mkdir -p "$target"
    dc run --rm --no-deps -T app node scripts/data-maintenance.mjs backup > "$target/data.tar.gz.partial"
    mv "$target/data.tar.gz.partial" "$target/data.tar.gz"
    cp "$ENV_FILE" "$target/compose.env"
    dc run --rm --no-deps -T app sha256sum < "$target/data.tar.gz" > "$target/data.sha256"
    git rev-parse HEAD > "$target/revision.txt" 2>/dev/null || printf 'unknown\n' > "$target/revision.txt"
    printf '%s\n' "Sauvegarde terminée : $target" "Ce dossier contient la base et des secrets. Conservez-le dans un stockage chiffré."
    ;;
  restore)
    source=${2:-}
    [ -n "$source" ] && [ -f "$source/data.tar.gz" ] && [ -f "$source/compose.env" ] && [ -f "$source/data.sha256" ] || die "Dossier de sauvegarde incomplet."
    [ -z "$(dc ps --status running --services)" ] || die "Arrêtez cette installation avant de restaurer."
    dc build app
    checksum=$(dc run --rm --no-deps -T app sha256sum < "$source/data.tar.gz")
    [ "$checksum" = "$(cat "$source/data.sha256")" ] || die "L’empreinte de la sauvegarde ne correspond pas."
    secret=$(sed -n 's/^EURO_OFFICE_JWT_SECRET=//p' "$source/compose.env")
    case "$secret" in ''|*[!a-f0-9]*) die "Secret de sauvegarde invalide." ;; esac
    [ "${#secret}" -eq 64 ] || die "Secret de sauvegarde invalide."
    dc run --rm --no-deps -T app node scripts/data-maintenance.mjs restore < "$source/data.tar.gz"
    sed "s/^EURO_OFFICE_JWT_SECRET=.*/EURO_OFFICE_JWT_SECRET=$secret/" "$ENV_FILE" > "$ENV_FILE.tmp"
    mv "$ENV_FILE.tmp" "$ENV_FILE"
    printf '%s\n' "Configuration restaurée, ports et nom de projet conservés. Lancez ./scripts/peritumia.sh up."
    ;;
  *) usage; exit 1 ;;
esac
