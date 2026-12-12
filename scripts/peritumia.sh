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
  if [ -n "${PERITUMIA_MASTER_FILE:-}" ]; then
    case "$PERITUMIA_MASTER_FILE" in /*) ;; *) die "Utilisez un chemin absolu pour la clé externe." ;; esac
    compose --env-file "$ENV_FILE" -f "$config" -f "$ROOT/compose.secret.yaml" "$@"
  else
    compose --env-file "$ENV_FILE" -f "$config" "$@"
  fi
}
value() { sed -n "s/^$1=//p" "$ENV_FILE"; }
# The operator's recovery key lives outside Compose and outside the app volume.
# A privileged maintenance command receives two base64 lines (passphrase, kit)
# followed by the encrypted archive, if any. None of these appear in arguments.
unset PASS repeat
MODE=""
PASS=""
SAVED_STTY=""
KIT=""
maintenance() { dc run --rm --no-deps -T app node scripts/data-maintenance.mjs "$@"; }
require_stopped() {
  [ -z "$(dc ps --status running --services)" ] || die "Arrêtez les services de cette installation avec stop."
}
private_file() {
  [ -f "$1" ] && [ -r "$1" ] && [ ! -L "$1" ] && [ -s "$1" ] ||
    die "Le fichier secret doit être un fichier normal, non vide et lisible."
  # GNU and BSD stat expose the numeric mode and hard-link count.
  permissions=$(stat -c '%a:%h' "$1" 2>/dev/null || stat -f '%Lp:%l' "$1") ||
    die "Permissions du fichier secret inaccessibles."
  case "$permissions" in
    400:1|600:1) ;;
    *) die "Le fichier secret doit être privé (permissions 0600 ou 0400)." ;;
  esac
}
ask_pass() {
  if [ -n "${PERITUMIA_PASSPHRASE_FILE:-}" ]; then
    private_file "$PERITUMIA_PASSPHRASE_FILE"
    [ "$(wc -c < "$PERITUMIA_PASSPHRASE_FILE")" -le 1025 ] || die "Phrase secrète trop longue."
    PASS=$(cat < "$PERITUMIA_PASSPHRASE_FILE")
    [ "$(printf '%s' "$PASS" | wc -l)" -eq 0 ] || die "Indiquez une seule ligne de texte."
  else
    printf '%s' "Phrase secrète de démarrage (20 octets minimum) : " >/dev/tty
    SAVED_STTY=$(stty -g </dev/tty)
    stty -echo </dev/tty
    IFS= read -r PASS </dev/tty
    if [ "${1:-}" = confirm ]; then
      printf '\n%s' "Confirmez la phrase : " >/dev/tty
      IFS= read -r repeat </dev/tty
      [ "$PASS" = "$repeat" ] || die "Les deux saisies diffèrent."
      unset repeat
    fi
    stty "$SAVED_STTY" </dev/tty
    SAVED_STTY=""
    printf '\n' >/dev/tty
  fi
  size=$(printf '%s' "$PASS" | wc -c)
  [ "$size" -ge 20 ] && [ "$size" -le 1024 ] || die "Phrase secrète de 20 à 1024 octets requise."
}
choose_mode() {
  case "$1" in
    --manual) MODE=manual; ask_pass confirm ;;
    ''|--automatic) MODE=automatic ;;
    *) die "Précisez --manual ou --automatic." ;;
  esac
}
fresh_kit() {
  project=$(value COMPOSE_PROJECT_NAME)
  project=${project:-peritumia}
  case "$project" in ''|*[!a-z0-9_-]*) die "Nom de projet invalide." ;; esac
  KIT=${PERITUMIA_RECOVERY_FILE:-"${XDG_CONFIG_HOME:-$HOME/.config}/peritumia/recovery/$project-$(date +%Y%m%d-%H%M%S).recovery.key"}
  mkdir -p "$(dirname "$KIT")"
  # Run without network, mounts, or a Docker log file. Never show the key.
  (set -C; docker run --rm --network none --log-driver none --read-only "${project}-app:local" node scripts/data-maintenance.mjs keygen --output-pipe > "$KIT") ||
    die "Création du kit impossible. Choisissez un nouveau chemin PERITUMIA_RECOVERY_FILE."
  [ -s "$KIT" ] || die "Kit de secours vide."
  printf '%s\n' "Kit créé dans $KIT" "Placez-le dans un coffre hors ligne distinct des sauvegardes." >&2
}
send_input() {
  printf '%s' "$PASS" | base64 | tr -d '\n'
  printf '\n'
  if [ -n "$1" ]; then base64 < "$1" | tr -d '\n'; fi
  printf '\n'
  if [ -n "$2" ]; then cat "$2"; fi
}
transfer() {
  if [ -n "$2" ]; then private_file "$2"; fi
  if [ -n "$3" ]; then [ -s "$3" ] && [ -f "$3" ] || die "Archive chiffrée absente."; fi
  if [ -n "$4" ]; then
    send_input "$2" "$3" | maintenance "$1" --pipe "--$4"
  else
    send_input "$2" "$3" | maintenance "$1" --pipe
  fi
}
unlock(){
  send_input "" "" | dc exec -T app node scripts/data-maintenance.mjs unlock
}
ready() {
  if [ "$MODE" = manual ]; then
    dc up -d app
    unlock
  fi
  dc up -d --wait --wait-timeout 600 app editor
  if server_mode; then dc up -d proxy; fi
}
usage() {
  printf '%s\n' "Usage : ./scripts/peritumia.sh init|init-server|check|up [--manual]|stop|status|logs" \
    "migrate [--manual] : conversion hors ligne d’une base en clair" \
    "backup [dossier] : sauvegarde chiffrée et authentifiée" \
    "restore dossier kit [--manual|--automatic] : restauration sur volume vide" \
    "check-backup dossier kit : contrôle sans publication" \
    "verify | recovery-check kit | recover kit [--manual|--automatic]" \
    "rotate-key | rotate-recovery | change-mode --manual|--automatic"
}
ACTION=${1:-help}
case "$ACTION" in
  up|backup|verify|migrate|recover|rotate-*|restore|change-mode)
    if [ -n "${PERITUMIA_MASTER_FILE:-}" ]; then private_file "$PERITUMIA_MASTER_FILE"; fi ;;
esac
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
    if [ "$MODE" = manual ]; then
      dc start app >&2 && unlock || code=1
    fi
    # The names below are the service names returned by Compose.
    # shellcheck disable=SC2086
    dc start $RESTART >&2 || code=1
  fi
  if [ -n "$SAVED_STTY" ]; then stty "$SAVED_STTY" </dev/tty; fi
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
    MODE=$(maintenance state)
    case "$MODE" in
      legacy) die "Base en clair. Arrêtez les services, sauvegardez les données, puis lancez migrate." ;;
      new)
        choose_mode "${2:-}"
        fresh_kit
        transfer init "$KIT" "" "$MODE"
        ;;
      manual)
        ask_pass
        require_stopped
        transfer verify "" "" "$MODE"
        ;;
      automatic)
        [ "${2:-}" != --manual ] || die "Base existante. Utilisez change-mode --manual après arrêt."
        ;;
      *) die "État de chiffrement inconnu." ;;
    esac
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
    MODE=$(maintenance state)
    case "$MODE" in
      manual) ask_pass; transfer unlock-check "" "" manual ;;
      automatic) ;;
      *) die "Migrez ou initialisez la base avant une sauvegarde chiffrée." ;;
    esac
    RESTART=$(dc ps --status running --services)
    if server_mode; then dc stop -t 15 proxy; fi
    dc stop -t 60 editor
    dc stop -t 30 app
    mkdir -p "$(dirname "$target")"
    mkdir "$target"
    transfer backup "" "" "$MODE" > "$target/data.ptbackup.partial"
    [ -s "$target/data.ptbackup.partial" ] || die "Échec de la sauvegarde."
    mv "$target/data.ptbackup.partial" "$target/data.ptbackup"
    printf '%s\n' "Sauvegarde chiffrée terminée dans $target. Le kit de secours reste indispensable."
    ;;
  restore|check-backup)
    [ -n "${2:-}" ] && [ -n "${3:-}" ] || die "Indiquez le dossier de sauvegarde et le fichier de secours."
    require_stopped
    dc build app
    if [ -n "${4:-}" ]; then choose_mode "$4"; fi
    transfer "$ACTION" "$3" "$2/data.ptbackup" "$MODE"
    ;;
  migrate|rotate-key|rotate-recovery|change-mode|recover|recovery-check|verify)
    require_stopped
    dc build app
    MODE=$(maintenance state)
    case "$ACTION" in
      migrate)
        [ "$MODE" = legacy ] || die "Aucune base en clair à migrer."
        choose_mode "${2:-}"
        fresh_kit ;;
      recover|recovery-check)
        KIT=${2:?Indiquez le kit de secours}
        if [ "$ACTION" = recover ] && [ "$MODE" = manual ] && [ -z "${3:-}" ]; then ask_pass confirm
        else choose_mode "${3:-}"; fi ;;
      change-mode)
        case "${2:-}" in
          --manual) [ "$MODE" = automatic ] || die "Le mode automatique est requis."; choose_mode --manual ;;
          --automatic) [ "$MODE" = manual ] || die "Le mode manuel est requis."; ask_pass; MODE=automatic ;;
          *) die "Indiquez --manual ou --automatic." ;;
        esac ;;
      *)
        if [ "$MODE" = manual ]; then ask_pass; fi
        if [ "$ACTION" = rotate-recovery ]; then fresh_kit; fi ;;
    esac
    transfer "$ACTION" "$KIT" "" "$MODE"
    ;;
  *) usage; exit 1 ;;
esac
