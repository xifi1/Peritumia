#!/bin/sh
# Render the two distribution profiles with fictitious configuration only.
set -eu
cd "$(dirname "$0")/.."
if docker compose version >/dev/null 2>&1; then
  render() { docker compose "$@"; }
else
  render() { docker-compose "$@"; }
fi
export EURO_OFFICE_JWT_SECRET=fictitious SETUP_TOKEN=fictitious
release=$(sed -n 's/^x-peritumia-release: //p' compose.docker-hub.yaml)
printf '%s\n' "$release" | grep -Eq '^docker\.io/xifi1/peritumia@sha256:[0-9a-f]{64}$'
for profile in compose.yaml compose.server.yaml; do
  for image in "$release" "docker.io/xifi1/peritumia@sha256:$(printf '%064d' 1)"; do
    PERITUMIA_APP_IMAGE="$image" render --env-file .env.server.example -f "$profile" -f compose.docker-hub.yaml --profile maintenance config --format json |
      jq -e --arg image "$image" '
        .services as $s |
        all([$s.app,$s.documents,$s.maintenance][];
          .image == $image and .pull_policy == "never" and .build == null) and
        all([$s.documents,$s.maintenance][]; .network_mode == "none") and
        $s.editor.build != null and
        (if $s.proxy then $s.proxy.build != null and $s["scanner-updates"].build != null else true end)' > /dev/null
  done
  render --env-file .env.server.example -f "$profile" --profile maintenance config --format json |
    jq -e '
      .services as $s |
      $s.app.build != null and ($s.app.image | endswith("-app:local")) and
      $s.documents.image == $s.app.image and $s.maintenance.image == $s.app.image and
      ($s.editor.build.context | endswith("/deploy/images/euro-office")) and
      $s.editor.pull_policy == "never" and
      all([$s.documents,$s.maintenance][];
          .network_mode == "none" and .read_only and .cap_drop == ["ALL"] and
          (.security_opt | index("no-new-privileges:true")) and
          (.secrets // [] | length == 0) and (.ports // [] | length == 0)) and
      ($s.documents.environment | keys == ["PERITUMIA_DOCUMENT_SOCKET","PERITUMIA_OCR_DIR"]) and
      ($s.maintenance.environment | del(.DEPLOYMENT_MODE) | keys == ["PERITUMIA_BACKUP_MAX_HOURS","PERITUMIA_KEY_DIR"]) and
      ($s.maintenance.environment.DEPLOYMENT_MODE == (if $s.proxy then "server" else null end)) and
      $s.maintenance.logging.driver == "none" and
      ($s.documents.volumes | map(.source) == ["documents-ipc"]) and
      ($s.maintenance.volumes | map(.source) | sort == ["app-data","unlock"]) and
      ($s.app.volumes | any(.source == "documents-ipc" and .read_only)) and
      ($s.app.volumes | any(.source == "unlock" and .read_only)) and
      $s.app.read_only and
      (if $s.proxy then
         all([.networks.api,.networks.office,.networks.inspection,.networks.word][]; .internal) and
         ($s.editor.networks | keys == ["office","word"]) and
         ($s.scanner.networks | keys == ["inspection"]) and
         ($s["scanner-updates"].networks | keys == ["updates"]) and
         ($s.scanner.depends_on["scanner-updates"].condition == "service_healthy") and
         ($s["scanner-updates"].healthcheck.test == ["CMD","sh","/usr/local/bin/check-signatures.sh","/var/lib/clamav"]) and
         all([$s.scanner,$s["scanner-updates"]][]; (.healthcheck.test | length > 0) and (.healthcheck.disable != true)) and
         ($s.scanner.volumes | any(.source == "scanner-data" and .read_only)) and
         ([$s|to_entries[] | select(.value.ports) | .key] == ["proxy"]) and
         ($s.scanner.image == $s["scanner-updates"].image) and
         ($s["scanner-updates"].build.context | endswith("/deploy/images/clamav")) and
         ($s.proxy.build.context | endswith("/deploy/images/caddy")) and
         all([$s.proxy,$s.scanner,$s["scanner-updates"]][]; .pull_policy == "never")
       else true end)' > /dev/null
done
export PERITUMIA_SYSLOG_HOST=collector.example:6514 PERITUMIA_SYSLOG_CA=/demo/ca.crt PERITUMIA_SYSLOG_CERT=/demo/cert.crt PERITUMIA_SYSLOG_KEY=/demo/key.key PERITUMIA_MASTER_FILE=/demo/master
render -f compose.server.yaml -f compose.secret.yaml -f compose.syslog.yaml --profile maintenance --env-file .env.server.example config --format json |
  jq -e '
    .services.app.logging.driver == "syslog" and
    .services.app.logging.options["syslog-tls-skip-verify"] == "false" and
    .services.app.logging.options["syslog-address"] == "tcp+tls://collector.example:6514" and
    ([.services|to_entries[] | select(.value.secrets) | .key] | sort == ["app","maintenance"])' > /dev/null
printf '%s\n' "Profils Compose locaux et serveur validés avec les sources et Docker Hub. Isolation, secrets et TLS du collecteur vérifiés."
