#!/bin/sh
# Read-only, local Linux Docker Engine only. No container environment or file
# contents are printed. Unknown storage layouts must not pass as encrypted.
set -eu
fail() { printf '%s\n' "$*" >&2; exit 1; }
[ "$(uname -s)" = Linux ] || fail "Ce contrôle nécessite l’hôte Linux du moteur Docker."
editor=${1:-}
case "$editor" in
  ''|*[!0-9a-f]*) fail "Utilisez check-office-storage.sh ID_CONTENEUR_EDITOR [chemin supplémentaire…]" ;;
esac
shift
for tool in docker findmnt lsblk; do
  command -v "$tool" >/dev/null || fail "Commande requise introuvable ($tool)."
done
endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
case "${DOCKER_HOST:-$endpoint}" in
  unix://*) ;;
  *) fail "Relancez la vérification directement sur l’hôte du moteur Docker." ;;
esac
[ "$(docker container inspect --format '{{.State.Running}}' "$editor")" = true ] ||
  fail "Démarrez l’éditeur pour vérifier ses montages actifs."

# Follow every underlying block device (e.g. LVM or a mirrored volume).
# One encrypted member is not enough to attest to the entire filesystem.
behind_luks() (
  case "$1" in ''|*[!0-9:]*) exit 1 ;; esac
  device=/sys/dev/block/$1
  [ -d "$device" ] || exit 1
  if [ -r "$device/dm/uuid" ]; then
    case "$(cat "$device/dm/uuid")" in
      CRYPT-LUKS1-*|CRYPT-LUKS2-*) exit 0 ;;
    esac
  fi
  found=0
  for backing in "$device"/slaves/*/dev; do
    [ -r "$backing" ] || exit 1
    behind_luks "$(cat "$backing")" || exit 1
    found=1
  done
  [ "$found" -eq 1 ]
)

result=0
check_path() {
  if [ -b "$2" ]; then
    dev=$(lsblk -dnro MAJ:MIN -- "$2") || dev=
  elif [ -e "$2" ]; then
    dev=$(findmnt -rn -o MAJ:MIN --target "$2") || dev=
  else
    dev=
  fi
  if behind_luks "$dev"; then
    printf 'LUKS détecté pour %s.\n' "$1"
  else
    printf 'Protection LUKS non confirmée pour %s.\n' "$1" >&2
    result=1
  fi
}

check_path "les données du moteur Docker" "$(docker info --format '{{.DockerRootDir}}')"
if [ -d /var/lib/containerd ]; then check_path "containerd" /var/lib/containerd; fi
for destination in /var/lib/euro-office/documentserver /var/www/euro-office/Data /var/log/euro-office/documentserver; do
  path=$(docker container inspect --format "{{range .Mounts}}{{if eq .Destination \"$destination\"}}{{.Source}}{{end}}{{end}}" "$editor")
  check_path "$destination" "$path"
done
for extra in "$@"; do check_path "$extra" "$extra"; done

# tmpfs can still be paged out to unencrypted swap.
[ -r /proc/swaps ] || fail "Impossible de vérifier le swap de l’hôte."
{
  read -r _ || fail "Liste des espaces d’échange indisponible."
  while read -r path _; do check_path "le swap actif ($path)" "$path"; done
} < /proc/swaps
exit "$result"
