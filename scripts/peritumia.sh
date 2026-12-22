#!/bin/sh
# Docker-only installation and maintenance. macOS, Linux and Windows via WSL2.
set -eu
umask 077
ROOT=$(CDPATH='' cd -P -- "$(dirname -- "$0")/.." && pwd -P)
cd "$ROOT"
ENV_FILE=${PERITUMIA_ENV_FILE:-$ROOT/.env.docker}
case "$ENV_FILE" in /*) ;; *) ENV_FILE="$ROOT/$ENV_FILE" ;; esac
die() { printf '%s\n' "$*" >&2; exit 1; }
require_docker() {
  if docker compose version >/dev/null 2>&1; then
    compose() { docker compose "$@"; }
  elif docker-compose version >/dev/null 2>&1; then
    compose() { docker-compose "$@"; }
  else
    die "Installez Docker avec Docker Compose (version 2 ou supérieure)."
  fi
  docker info >/dev/null 2>&1 || die "Démarrez Docker avant de continuer et vérifiez le contexte actif."
}
server_mode() { [ -f "$ENV_FILE" ] && [ "$(value DEPLOYMENT_MODE)" = server ]; }
APP_IMAGE=""
APP_ID=""
HUB_PROFILE="$ROOT/compose.docker-hub.yaml"
hub_image() { case "$APP_IMAGE" in docker.io/xifi1/peritumia@sha256:*) return 0 ;; *) return 1 ;; esac; }
valid_id() {
  case "$1" in sha256:*) ;; *) return 1 ;; esac
  case "${1#sha256:}" in *[!0123456789abcdef]*) return 1 ;; esac
  [ "${#1}" -eq 71 ]
}
select_image() {
  if [ -f "$ENV_FILE" ]; then
    assignments=$(grep -Ec '^[[:space:]]*(export[[:space:]]+)?PERITUMIA_APP_IMAGE([[:space:]]|=|$)' "$ENV_FILE" || [ "$?" -eq 1 ])
    if [ "$assignments" = 0 ]; then
      [ "${PERITUMIA_APP_IMAGE+x}" != x ] ||
        die "Configuration existante. Ajoutez la ligne PERITUMIA_APP_IMAGE=… dans $ENV_FILE pour conserver ce choix lors des prochaines opérations."
      return 0
    fi
    [ "$assignments" = 1 ] || die "Indiquez PERITUMIA_APP_IMAGE une seule fois dans $ENV_FILE."
    APP_IMAGE=$(value PERITUMIA_APP_IMAGE)
    [ "${PERITUMIA_APP_IMAGE-$APP_IMAGE}" = "$APP_IMAGE" ] ||
      die "Image différente de celle enregistrée. Vérifiez PERITUMIA_APP_IMAGE dans $ENV_FILE."
  elif [ "${PERITUMIA_APP_IMAGE+x}" = x ]; then
    APP_IMAGE=$PERITUMIA_APP_IMAGE
  else
    return 0
  fi
  valid_id "${APP_IMAGE#docker.io/xifi1/peritumia@}" ||
    die "PERITUMIA_APP_IMAGE attend docker.io/xifi1/peritumia@sha256:… ou un identifiant local sha256:… (64 chiffres hexadécimaux minuscules)."
}
resolve_image() {
  if ! APP_ID=$(docker image inspect --format '{{.Id}}' "$APP_IMAGE" 2>/dev/null); then
    case "$APP_IMAGE" in sha256:*) die "Image locale absente. Chargez-la avec docker load." ;; esac
    case "$ACTION" in
      init|init-server|up|check|restore|migrate) docker image pull "$APP_IMAGE" >&2 ;;
      *) die "Image épinglée absente. Chargez-la avant cette opération hors ligne." ;;
    esac
    APP_ID=$(docker image inspect --format '{{.Id}}' "$APP_IMAGE")
  fi
  valid_id "$APP_ID" || die "Identifiant d’image Docker invalide."
  case "$APP_IMAGE" in sha256:*) [ "$APP_ID" = "$APP_IMAGE" ] || die "Image locale inattendue." ;; esac
}
run_image() {
  if [ -n "$APP_ID" ]; then set -- --pull=never "$@"; fi
  docker run "$@"
}
base_image() {
  if [ -n "$APP_ID" ]; then printf '%s' "$APP_ID"; return; fi
  image=$(sed -n 's/^FROM \(node:[^ ]*@sha256:[a-f0-9]\{64\}\) AS base$/\1/p' "$ROOT/Dockerfile")
  [ -n "$image" ] || die "Image Node épinglée introuvable."
  printf '%s' "$image"
}
dc() {
  if [ -n "$APP_ID" ]; then
    # Only imported archives need a mutable project alias. Remote images
    # are used by digest, including after a long build or a manual unlock.
    case "$1" in
      up) check_app_alias; shift; set -- up --no-build --pull never "$@" ;;
      run) check_app_alias; shift; set -- run --pull never "$@" ;;
    esac
  fi
  config="$ROOT/compose.yaml"
  if server_mode; then config="$ROOT/compose.server.yaml"; fi
  if [ -n "${PERITUMIA_MASTER_FILE:-}" ]; then
    case "$PERITUMIA_MASTER_FILE" in /*) ;; *) die "Utilisez un chemin absolu pour la clé externe." ;; esac
    set -- -f "$ROOT/compose.secret.yaml" "$@"
  fi
  if server_mode && [ -n "${PERITUMIA_SYSLOG_HOST:-$(value PERITUMIA_SYSLOG_HOST)}" ]; then
    set -- -f "$ROOT/compose.syslog.yaml" "$@"
  fi
  if hub_image; then
    # Keep the validated value even if the private file changes during startup.
    set -- -f "$HUB_PROFILE" "$@"
    PERITUMIA_APP_IMAGE="$APP_IMAGE" compose --env-file "$ENV_FILE" -f "$config" "$@"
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
maintenance() {
  if server_mode; then
    dc run --rm --no-deps -T -e DEPLOYMENT_MODE=server maintenance "$@"
  else
    dc run --rm --no-deps -T maintenance "$@"
  fi
}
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
outside_project() {
  parent=$(CDPATH='' cd -P -- "$(dirname -- "$1")" && pwd -P) || die "Support privé absent."
  case "$parent/" in "$ROOT/"*) die "Le fichier secret doit rester hors du projet." ;; esac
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
  if server_mode; then
    [ -n "$1" ] || die "Mode cabinet. Choisissez --manual ou --automatic avec une clé externe."
    if [ "$1" = --automatic ]; then
      [ -n "${PERITUMIA_MASTER_FILE:-}" ] || die "En mode cabinet, --automatic nécessite PERITUMIA_MASTER_FILE hors du projet."
    fi
  fi
  case "$1" in
    --manual) MODE=manual; ask_pass confirm ;;
    ''|--automatic) MODE=automatic ;;
    *) die "Précisez --manual ou --automatic." ;;
  esac
}
installation_image() {
  project=$(value COMPOSE_PROJECT_NAME)
  if [ -n "$APP_IMAGE" ]; then
    case "$project" in ''|[!a-z0-9]*) die "Précisez COMPOSE_PROJECT_NAME dans $ENV_FILE." ;; esac
    [ "${COMPOSE_PROJECT_NAME-$project}" = "$project" ] ||
      die "COMPOSE_PROJECT_NAME ne correspond pas à la configuration de cette installation."
  fi
  project=${project:-peritumia}
  case "$project" in ''|*[!a-z0-9_-]*) die "Nom de projet invalide." ;; esac
}
check_app_alias() {
  if hub_image; then return; fi
  [ "$(docker image inspect --format '{{.Id}}' "${project}-app:local" </dev/null)" = "$APP_ID" ] ||
    die "L’image du projet ne correspond pas à la référence épinglée."
}
prepare_app() {
  if [ -z "$APP_IMAGE" ]; then dc build app "$@"; return; fi
  installation_image
  resolve_image
  if ! hub_image; then
    docker image tag "$APP_ID" "${project}-app:local"
    check_app_alias
  fi
  if [ "$#" -gt 0 ]; then dc build "$@"; fi
}
fresh_kit() {
  installation_image
  if server_mode; then
    case "${PERITUMIA_RECOVERY_FILE:-}" in
      /*) ;;
      *) die "Branchez un support de secours distinct et indiquez un nouveau chemin absolu PERITUMIA_RECOVERY_FILE." ;;
    esac
    outside_project "$PERITUMIA_RECOVERY_FILE"
    [ ! -e "$PERITUMIA_RECOVERY_FILE" ] && [ ! -L "$PERITUMIA_RECOVERY_FILE" ] || die "Le nom du kit existe déjà."
  fi
  KIT=${PERITUMIA_RECOVERY_FILE:-"${XDG_CONFIG_HOME:-$HOME/.config}/peritumia/recovery/$project-$(date +%Y%m%d-%H%M%S).recovery.key"}
  mkdir -p "$(dirname "$KIT")"
  # Run without network, mounts, or a Docker log file. Never show the key.
  (set -C; run_image --rm --network none --log-driver none --read-only "${APP_ID:-${project}-app:local}" node scripts/data-maintenance.mjs keygen --output-pipe > "$KIT") ||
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
  if server_mode; then dc up -d --wait --wait-timeout 600 scanner; fi
  if [ "$MODE" = manual ]; then
    dc up -d app
    unlock
  fi
  dc up -d --wait --wait-timeout 600 app editor
  if server_mode; then dc up -d proxy; fi
}
# The CLI can run on a different filesystem from its daemon (Colima, WSL,
# Desktop). Report the two independently and never pull an image to diagnose.
report_space() {
  case "$2" in
    ''|*[!0-9]*) printf '%s\n' "$1 : espace inconnu. Vérifiez le disque avant installation." ;;
    *)
      printf '%s : %s Mo libres.\n' "$1" "$(($2 / 1024))"
      if [ "$2" -lt 14648438 ]; then
        printf '%s\n' "Attention, prévoyez 15 Go libres pour une installation neuve."
      fi
      ;;
  esac
}
check_port() {
  case "$1" in ''|*[!0-9]*) die "Port invalide." ;; esac
  [ "$1" -ge 1024 ] && [ "$1" -le 65535 ] || die "Ports attendus : 1024 à 65535."
  # Existing healthy services legitimately own these ports.
  if [ -f "$ENV_FILE" ] && [ -n "$(dc ps -q "$2" 2>/dev/null)" ]; then return; fi
  if command -v lsof >/dev/null 2>&1; then
    if ! lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; then return; fi
  elif command -v ss >/dev/null 2>&1; then
    if [ -z "$(ss -H -ltn "sport = :$1" 2>/dev/null)" ]; then return; fi
  elif command -v nc >/dev/null 2>&1; then
    if ! nc -z 127.0.0.1 "$1" >/dev/null 2>&1; then return; fi
  else
    printf '%s\n' "Port $1 non vérifié. Contrôlez sa disponibilité."
    return
  fi
  die "Port $1 déjà occupé. Choisissez des ports libres avec PERITUMIA_APP_PORT et PERITUMIA_OFFICE_PORT avant init."
}
docker_space() {
  probe=$APP_IMAGE
  if [ -z "$probe" ]; then probe=$(sed -n 's/^x-peritumia-release: //p' "$HUB_PROFILE" 2>/dev/null || :); fi
  if ! valid_id "${probe#docker.io/xifi1/peritumia@}" || ! docker image inspect --format '{{.Id}}' "$probe" >/dev/null 2>&1; then
    probe=$(base_image 2>/dev/null || :)
  fi
  available=""
  if [ -n "$probe" ]; then
    available=$(docker run --rm --pull=never --network none --read-only --cap-drop ALL --security-opt no-new-privileges --entrypoint /bin/df "$probe" -Pk / 2>/dev/null | awk 'END {print $4}')
  fi
  report_space "Disque du moteur Docker" "$available"
}
diagnose() {
  printf '%s\n' "Diagnostic technique de disponibilité. Vérifiez séparément les accès, la sécurité, les sauvegardes et les obligations du cabinet."
  context=$(docker context show 2>/dev/null || :)
  printf 'Contexte Docker actif : %s\n' "${context:-à vérifier}"
  if [ -n "${DOCKER_HOST:-}" ]; then printf '%s\n' "DOCKER_HOST est défini. Vérifiez la destination réelle avant de poursuivre."; fi
  version=$(compose version --short 2>/dev/null || :)
  printf 'Docker Compose : %s\n' "${version:-version inconnue}"
  case "${version#v}" in
    0.*|1.*) die "Installez Docker Compose 2 ou supérieur." ;;
    2.*)
      if printf '%s\n' "${version#v}" | awk -F. '{exit !(($2+0)<24 || (($2+0)==24 && ($3+0)<4))}'; then
        printf '%s\n' "Compose 2.24.4 ou plus récent recommandé pour Docker Hub."
      fi ;;
  esac
  platform=$(docker info --format '{{.OSType}}/{{.Architecture}}')
  case "$platform" in
    linux/amd64|linux/x86_64|linux/aarch64|linux/arm64) printf 'Moteur Docker : %s\n' "$platform" ;;
    *) die "Plateforme Docker non prise en charge. Activez les conteneurs Linux AMD64 ou ARM64." ;;
  esac
  ram=$(docker info --format '{{.MemTotal}}')
  case "$ram" in
    ''|*[!0-9]*) printf '%s\n' "Vérifiez la mémoire attribuée à Docker." ;;
    *) printf 'Mémoire Docker : %s Mo.\n' "$((ram / 1048576))"
       if [ "$ram" -lt 6000000000 ]; then printf '%s\n' "Attention, prévoyez 6 Go de mémoire pour Docker."; fi ;;
  esac
  report_space "Disque local" "$(df -Pk "$ROOT" | awk 'END {print $4}')"
  docker_space
  if [ -f "$ENV_FILE" ]; then
    dc config --quiet >/dev/null 2>&1 || die "Configuration Compose invalide. Vérifiez les paramètres de l’installation."
    printf '%s\n' "Configuration Compose valide."
    unhealthy=0
    services="documents app editor"
    if server_mode; then services="$services scanner proxy"; fi
    for service in $services; do
      container=$(dc ps -a -q "$service")
      if [ -z "$container" ]; then
        printf '%s : non démarré\n' "$service"
      else
        state=$(docker inspect --format '{{.State.Status}}{{if .State.Health}} / {{.State.Health.Status}}{{end}}' "$container")
        printf '%s : %s\n' "$service" "$state"
        case "$state" in *unhealthy*|*restarting*|*dead*) unhealthy=1 ;; esac
      fi
    done
    [ "$unhealthy" = 0 ] || die "Service en échec. Consultez les journaux avec la commande logs."
    if server_mode; then return; fi
    app_port=$(value APP_PORT)
    office_port=$(value OFFICE_PORT)
  else
    printf '%s\n' "Installation neuve. Les services seront contrôlés au démarrage."
    app_port=${PERITUMIA_APP_PORT:-8090}
    office_port=${PERITUMIA_OFFICE_PORT:-8091}
  fi
  [ "$app_port" != "$office_port" ] || die "Les deux ports doivent être distincts."
  check_port "$app_port" app
  check_port "$office_port" editor
  printf 'Accès local prévu sur les ports %s et %s.\n' "$app_port" "$office_port"
}
usage() {
  printf '%s\n' "Usage : ./scripts/peritumia.sh init|init-server|check|up [--manual|--automatic]|stop|status|logs" \
    "doctor : contrôler le moteur, le disque, les ports et les services" \
    "install [--docker-hub] [--manual] : première installation locale avec diagnostic" \
    "migrate [--manual|--automatic] : conversion hors ligne d’une base en clair" \
    "backup [dossier] : sauvegarde chiffrée et authentifiée" \
    "restore dossier kit [--manual|--automatic] : restauration sur volume vide" \
    "check-backup dossier kit : contrôle sans publication" \
    "drill dossier kit : exercice de reprise sur volume temporaire sans réseau" \
    "check-storage : contrôle Linux des volumes et du swap" \
    "verify | recovery-check kit | recover kit [--manual|--automatic]" \
    "rotate-key | rotate-recovery | change-mode --manual|--automatic" \
    "init --docker-hub : installer l’image publiée. init seul : construire depuis les sources." \
    "Pour choisir une autre empreinte, consultez docs/docker-hub.md (PERITUMIA_APP_IMAGE)." \
    "En cabinet, utilisez ./scripts/peritumia-server.sh et choisissez --manual ou --automatic au premier démarrage, à la migration et à la restauration." \
    "En cabinet, --automatic exige PERITUMIA_MASTER_FILE. Tout nouveau kit exige PERITUMIA_RECOVERY_FILE. Utilisez des chemins absolus hors du projet."
}
ACTION=${1:-help}
case "$ACTION" in
  help|--help|-h) usage; exit 0 ;;
  doctor)
    require_docker
    select_image
    diagnose
    exit 0 ;;
  install)
    [ ! -e "$ENV_FILE" ] && [ ! -L "$ENV_FILE" ] || die "Installation existante. Utilisez doctor puis suivez le guide de mise à jour."
    shift
    hub=""
    if [ "${1:-}" = --docker-hub ]; then hub="--docker-hub"; shift; fi
    if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != --manual ]; }; then
      die "Usage : install [--docker-hub] [--manual]"
    fi
    require_docker
    project=${PERITUMIA_PROJECT:-peritumia}
    case "$project" in ''|[!a-z0-9]*|*[!a-z0-9_-]*) die "Nom de projet invalide." ;; esac
    [ "${COMPOSE_PROJECT_NAME-$project}" = "$project" ] || die "Choisissez un nom de projet unique."
    existing=$(docker volume ls -q --filter "label=com.docker.compose.project=$project")
    containers=$(docker ps -aq --filter "label=com.docker.compose.project=$project")
    [ -z "$containers" ] || die "Nom de projet déjà utilisé. Choisissez un autre PERITUMIA_PROJECT."
    [ -z "$existing" ] || die "Des volumes existent déjà. Choisissez un autre PERITUMIA_PROJECT pour une installation neuve."
    [ "${APP_PORT-${PERITUMIA_APP_PORT:-8090}}" = "${PERITUMIA_APP_PORT:-8090}" ] &&
      [ "${OFFICE_PORT-${PERITUMIA_OFFICE_PORT:-8091}}" = "${PERITUMIA_OFFICE_PORT:-8091}" ] ||
      die "Vérifiez les variables APP_PORT et OFFICE_PORT du terminal."
    select_image
    diagnose
    if [ -n "$hub" ]; then "$ROOT/scripts/peritumia.sh" init --docker-hub
    else "$ROOT/scripts/peritumia.sh" init; fi
    # On a new machine the first local image is only available after init.
    if [ -z "$available" ]; then select_image; docker_space; fi
    exec "$ROOT/scripts/peritumia.sh" up "$@" ;;
esac
require_docker
case "$ACTION" in
  init|init-server)
    if [ "$#" -gt 1 ]; then
      [ "$#" -eq 2 ] && [ "$2" = --docker-hub ] || die "Usage : init [--docker-hub]"
      [ "${PERITUMIA_APP_IMAGE+x}" != x ] || die "Choisissez --docker-hub ou PERITUMIA_APP_IMAGE."
      PERITUMIA_APP_IMAGE=$(sed -n 's/^x-peritumia-release: //p' "$HUB_PROFILE")
      case "$PERITUMIA_APP_IMAGE" in
        docker.io/xifi1/peritumia@sha256:*) ;;
        *) die "Référence Docker Hub absente ou invalide dans $HUB_PROFILE." ;;
      esac
      hub_version=$(sed -n 's/^x-peritumia-version: \([0-9][0-9A-Za-z.-]*\)$/\1/p' "$HUB_PROFILE")
      source_version=$(sed -n 's/^  "version": "\([0-9][0-9A-Za-z.-]*\)",$/\1/p' "$ROOT/package.json")
      if [ -n "$hub_version" ] && [ -n "$source_version" ] && [ "$hub_version" != "$source_version" ]; then
        printf '%s\n' "Attention, --docker-hub sélectionne l’image $hub_version. Pour construire la version $source_version depuis les sources, omettez --docker-hub lors d’une installation neuve."
      fi
    fi ;;
esac
STARTED=$(date +%s)
case "$ACTION" in
  check|up|backup|verify|migrate|recover|rotate-*|restore|change-mode|recovery-check|check-backup)
    # Validate the host path before any Docker build can send its context.
    # The maintenance container only sees /run/secrets/peritumia-master.
    if [ -n "${PERITUMIA_MASTER_FILE:-}" ]; then
      case "$PERITUMIA_MASTER_FILE" in /*) ;; *) die "Utilisez un chemin absolu pour la clé externe." ;; esac
      outside_project "$PERITUMIA_MASTER_FILE"
      private_file "$PERITUMIA_MASTER_FILE"
      [ "$(wc -c < "$PERITUMIA_MASTER_FILE")" -eq 32 ] || die "La clé externe doit contenir 32 octets bruts."
    fi
    if server_mode; then
      case "$ACTION" in
        recover|recovery-check) input_kit=${2:-} ;;
        restore|check-backup) input_kit=${3:-} ;;
        *) input_kit="" ;;
      esac
      for secret_file in "${PERITUMIA_PASSPHRASE_FILE:-}" "${PERITUMIA_RECOVERY_FILE:-}" "$input_kit"; do
        if [ -e "$secret_file" ]; then
          outside_project "$secret_file"
          private_file "$secret_file"
        fi
      done
    fi ;;
esac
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
  case "$ACTION" in
    init|init-server|up|stop|verify|rotate-key|rotate-recovery|change-mode|backup|check-backup|restore|recover|recovery-check|migrate|drill|check-storage)
      outcome=failure
      if [ "$code" -eq 0 ]; then outcome=success; fi
      event=$(printf '{"at":"%s","service":"maintenance","operation":"%s","outcome":"%s","seconds":%s}' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$ACTION" "$outcome" "$(($(date +%s)-STARTED))")
      printf '%s\n' "$event" >&2
      if server_mode; then
        logger -t peritumia-maintenance "$event" || printf '%s\n' "Journal système indisponible. Contrôlez la collecte." >&2
      fi ;;
  esac
  exit "$code"
}
trap finish EXIT
trap 'exit 130' HUP INT TERM
case "$ACTION" in
  stop|check-storage) ;;
  *) select_image ;;
esac
if [ "$ACTION" = init-server ]; then
  if [ -f "$ENV_FILE" ]; then printf '%s\n' "Configuration existante conservée : $ENV_FILE"; exit 0; fi
  if [ -n "$APP_IMAGE" ]; then resolve_image; fi
  secrets=$(run_image --rm --network none --log-driver none --read-only "$(base_image)" node -e "const c=require('node:crypto'); process.stdout.write(c.randomBytes(32).toString('hex')+' '+c.randomBytes(32).toString('hex'))")
  office_secret=${secrets%% *}
  setup_secret=${secrets#* }
  sed -e "s/^EURO_OFFICE_JWT_SECRET=.*/EURO_OFFICE_JWT_SECRET=$office_secret/" -e "s/^SETUP_TOKEN=.*/SETUP_TOKEN=$setup_secret/" "$ROOT/.env.server.example" > "$ENV_FILE"
  if [ -n "$APP_IMAGE" ]; then printf 'PERITUMIA_APP_IMAGE=%s\n' "$APP_IMAGE" >> "$ENV_FILE"; fi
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
  if [ -n "$APP_IMAGE" ]; then resolve_image; fi
  secret=$(run_image --rm --network none --log-driver none --read-only "$(base_image)" node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")
  printf 'COMPOSE_PROJECT_NAME=%s\nAPP_PORT=%s\nOFFICE_PORT=%s\nEURO_OFFICE_JWT_SECRET=%s\n' "$project" "$app_port" "$office_port" "$secret" > "$ENV_FILE"
  if [ -n "$APP_IMAGE" ]; then printf 'PERITUMIA_APP_IMAGE=%s\n' "$APP_IMAGE" >> "$ENV_FILE"; fi
  chmod 600 "$ENV_FILE"
  printf '%s\n' "Configuration privée créée : $ENV_FILE" "Lancez ./scripts/peritumia.sh up, puis ouvrez http://127.0.0.1:$app_port/app."
  exit 0
fi
[ -f "$ENV_FILE" ] || die "Lancez d’abord ./scripts/peritumia.sh init."
case "$ACTION" in
  check)
    server_mode || die "Cette vérification concerne le mode serveur."
    prepare_app proxy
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
    if server_mode; then
      prepare_app editor scanner-updates proxy
    else
      prepare_app editor
    fi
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
  stop)
    if server_mode; then dc stop -t 15 proxy; fi
    dc stop -t 60 editor
    dc stop -t 30 app
    dc stop -t 30 documents
    if server_mode; then dc stop -t 30 scanner scanner-updates; fi ;;
  check-storage)
    app_id=$(dc ps -q app)
    [ -n "$app_id" ] || die "Application indisponible."
    path=$(docker container inspect --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$app_id")
    [ -n "$path" ] || die "Montage des données introuvable."
    "$ROOT/scripts/check-office-storage.sh" "$(dc ps -q editor)" "$path" ;;
  backup)
    target=${2:-"$ROOT/backups/$(date +%Y%m%d-%H%M%S)"}
    [ ! -e "$target" ] || die "Le dossier de sauvegarde existe déjà."
    if [ -n "$APP_IMAGE" ]; then prepare_app; fi
    MODE=$(maintenance state)
    case "$MODE" in
      manual) ask_pass; transfer unlock-check "" "" manual ;;
      automatic) ;;
      *) die "Migrez ou initialisez la base avant une sauvegarde chiffrée." ;;
    esac
    RESTART=$(dc ps --status running --services | sed -n '/^app$/p;/^proxy$/p;/^editor$/p')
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
  drill)
    [ -s "${2:-}/data.ptbackup" ] && [ -n "${3:-}" ] || die "Indiquez le dossier de sauvegarde et le kit."
    private_file "$3"
    installation_image
    if [ -n "$APP_IMAGE" ]; then resolve_image; fi
    # Anonymous encrypted data volume removed by --rm. Throwaway key in RAM only.
    send_input "$3" "$2/data.ptbackup" | run_image --rm -i --network none --log-driver none \
      --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 \
      -v /data --tmpfs /unlock:rw,noexec,nosuid,nodev,size=1m,uid=1000,mode=700 \
      -e PERITUMIA_KEY_DIR=/unlock -e "PERITUMIA_BACKUP_MAX_HOURS=$(value PERITUMIA_BACKUP_MAX_HOURS)" \
      "${APP_ID:-${project}-app:local}" sh -ec 'node scripts/data-maintenance.mjs restore --pipe --automatic && node scripts/data-maintenance.mjs verify'
    ;;
  restore|check-backup)
    [ -n "${2:-}" ] && [ -n "${3:-}" ] || die "Indiquez le dossier de sauvegarde et le fichier de secours."
    require_stopped
    prepare_app
    if [ "$ACTION" = restore ] && { server_mode || [ -n "${4:-}" ]; }; then
      choose_mode "${4:-}"
    fi
    transfer "$ACTION" "$3" "$2/data.ptbackup" "$MODE"
    ;;
  migrate|rotate-key|rotate-recovery|change-mode|recover|recovery-check|verify)
    require_stopped
    prepare_app
    MODE=$(maintenance state)
    case "$ACTION" in
      migrate)
        [ "$MODE" = legacy ] || die "Aucune base en clair à migrer."
        choose_mode "${2:-}"
        fresh_kit ;;
      recovery-check) KIT=${2:?Indiquez le kit de secours} ;;
      recover)
        KIT=${2:?Indiquez le kit de secours}
        if [ "$ACTION" = recover ] && [ "$MODE" = manual ] && [ -z "${3:-}" ]; then ask_pass confirm
        else choose_mode "${3:-}"; fi ;;
      change-mode)
        case "${2:-}" in
          --manual) [ "$MODE" = automatic ] || die "Le mode automatique est requis."; choose_mode --manual ;;
          --automatic) [ "$MODE" = manual ] || die "Le mode manuel est requis."; ask_pass; choose_mode --automatic ;;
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
