# Vérifier les images Docker

Pour installer [l’image publiée sur Docker Hub](https://hub.docker.com/r/xifi1/peritumia), suivez le [guide Docker Hub](../docker-hub.md). Les commandes de construction ci-dessous s’adressent aux personnes qui préparent ou contrôlent les images. Les archives déjà publiées conservent leur procédure d’origine.

## Préparer une image Docker Hub en local

Le [kit Compose](../docker-hub.md) permet d’essayer l’image de l’application. Les images auxiliaires gardent leur propre cycle de construction. Les commandes suivantes nécessitent le dépôt avec le tag de version, Buildx avec le [stockage multiarchitecture](https://docs.docker.com/build/building/multi-platform/), une machine capable d’exécuter les deux architectures, Node.js et les [outils d’analyse du projet](../../scripts/install-image-tools.sh) dans le `PATH`. Utilisez un contexte Docker de test. Chaque construction remplace son tag local dans ce contexte.

Pour la RC4, travaillez à partir des sources du tag `v0.1.0-rc.4` et de son archive vérifiée. Après les contrôles de la [CI de publication](../../.github/workflows/ci.yml), vérifiez la révision, les attestations et les empreintes des fichiers. Placez les fichiers vérifiés dans `releases/v0.1.0-rc.4/publication/`. La construction utilise uniquement cette archive.

```sh
set -eu
src=releases/v0.1.0-rc.4/publication/peritumia-0.1.0-rc.4-source.tar.gz
sha=$(awk 'NR == 1 {print $1}' "$src.sha256")
out=releases/dockerhub-0.1.0-rc.4
mkdir -p "$out"
grype db update
for arch in arm64 amd64; do
  sh scripts/build-dockerhub.sh "$src" "$sha" "$arch"
  SYFT_PLATFORM="linux/$arch" node scripts/audit-dockerhub.mjs "$arch" "$out/$arch"
done
sh scripts/build-dockerhub.sh "$src" "$sha" multi
tag=xifi1/peritumia:0.1.0-rc.4
docker image save -o "$out/peritumia-0.1.0-rc.4-linux.tar" "$tag"
gzip -n -2 "$out/peritumia-0.1.0-rc.4-linux.tar"
PERITUMIA_APP_IMAGE="$(docker image inspect --format '{{.Id}}' "$tag")" npm run test:docker
```

Les dossiers d’analyse doivent être neufs. Le contrôle réutilise le seuil de vulnérabilités corrigibles de la CI pour l’application seule. L’export local désactive les attestations Buildx et ne déclenche aucun envoi. Les attestations GitHub de l’archive source ne couvrent pas ces nouveaux binaires.

Avant diffusion, vérifiez que les digests des deux manifestes du dernier build correspondent aux images analysées et que les deux rapports portent sur la même base Grype. En cas de divergence, refaites les contrôles sur les variantes finales. Conservez les sources et notices décrites dans le [guide de distribution](../legal/licensing.md), les inventaires SPDX, le kit d’installation, les empreintes et le résultat des essais. Gardez les rapports Grype bruts en interne car ils peuvent contenir des chemins locaux.

Une fois les deux architectures vérifiées, mettez à jour ensemble `x-peritumia-version` et `x-peritumia-release` dans le fichier `compose.docker-hub.yaml` du kit Compose. Utilisez l’empreinte de l’index multiarchitecture. Testez le kit avant d’actualiser le dépôt, le site et le [guide Docker Hub](../docker-hub.md). Conservez le tag Git des sources intact. Dans le tag `v0.1.0-rc.4`, le lanceur avec `--docker-hub` conserve l’empreinte de la [RC3](../docker-hub.md#retrouver-la-rc3).

## Ce qui est contrôlé

| Image locale | Construction | Vérifications |
| --- | --- | --- |
| Peritumia | [Node.js 24 et Debian 13](../../Dockerfile) | Le conteneur final reçoit Node, sa licence et les dépendances d’exécution. Le contrôle vérifie la version chargée de SQLCipher, la présence de Node et l’absence de npm, npx, Yarn et Corepack. |
| Euro-Office | [Image de l’éditeur](../../deploy/images/euro-office/Dockerfile) | Mise à niveau des paquets Ubuntu déjà installés, sans ajout ni retrait. La construction conserve la version de l’éditeur et vérifie les versions minimales des paquets issus de curl, D-Bus, glibc, nginx, shadow et sudo. Au scan puis avant attestation, la référence et son empreinte doivent correspondre au Dockerfile de la révision contrôlée. L’inventaire doit contenir exactement un paquet `euro-office-documentserver` à la version épinglée, avec la révision Debian `-0` vérifiée pour cet éditeur. Les profils local et serveur utilisent la même recette. |
| ClamAV | [Image de l’antivirus](../../deploy/images/clamav/Dockerfile) | La construction vérifie les versions minimales de glibc, de shadow et de [libzstd1](https://security-tracker.debian.org/tracker/CVE-2026-124851). Le moteur et FreshClam utilisent la même image et chargent le paquet libxml2 reconstruit. FreshClam utilise la version rétroportée de libcurl. Le contrôle des signatures reste lisible par l’utilisateur `clamav`. La commande `clamd --version` complète l’inventaire des paquets Debian. |
| Caddy | [Image du proxy et compilateur Go](../../deploy/images/caddy/Dockerfile) | Le conteneur final part de `scratch`. Il embarque le serveur Go statique, les certificats et les ressources nécessaires, sans interpréteur de commandes ni bibliothèque Alpine. Syft recense aussi les fichiers hors paquets. Le contrôle les rapproche de l’export complet. La construction compare la version, la somme du module source et la liste des modules à celles du binaire officiel. Elle vérifie dans le binaire compilé les versions des sept exportateurs OpenTelemetry et l’absence de [go-jose v3](https://github.com/go-jose/go-jose/security/advisories/GHSA-mgcc-cww5-fp2q). |

Les empreintes SHA-256 des images de base sont inscrites dans les Dockerfile. Les paquets système peuvent évoluer entre deux constructions. Conserver les identifiants des images finales et les inventaires de la construction examinée. Les vérifications GitHub s’exécutent sur Linux AMD64. Pour une installation ARM64, contrôler séparément les images construites sur cette architecture.

Chaque analyse doit couvrir quatre images Linux de même architecture. Le contrôle rapproche les informations de Docker de celles de Node, des inventaires SPDX et des manifestes analysés par Grype. Pour Euro-Office, il vérifie aussi l’architecture indiquée dans l’identifiant du paquet Ubuntu. La vérification avant publication répète les contrôles sur les fichiers enregistrés. Si une architecture manque ou diffère, reconstruisez les images pour une seule cible et relancez l’analyse dans un nouveau dossier.

Pour la [RC5](../rc5.md), reconstruisez les services auxiliaires sans cache et contrôlez les inventaires de la nouvelle construction. Relancez la [recette du serveur](../recette-rc5.md) avec ces images. Conservez les résultats des versions antérieures séparément.

### Images minimales de l’application et de ClamAV

Les deux images finales partent de `scratch`. Le [script commun](../../deploy/images/clamav/minimal-rootfs.sh) copie les fichiers nécessaires, les notices et les métadonnées des paquets Debian retenus. Les outils de montage, Perl, les utilitaires de terminal, les bibliothèques ACL et le SQLite de Debian ne sont plus livrés. Le shell et quelques commandes restent nécessaires aux contrôles de santé et à la restauration. Le fichier `/usr/share/peritumia/debian.tsv` donne les versions binaires et source. La reconstruction est nécessaire pour mettre à jour le système.

Le contrôle compare les fichiers SPDX et l’export de chaque conteneur. Il vérifie les empreintes des bibliothèques, les versions des paquets et l’absence des composants retirés. Les contrôles de l’application distinguent toujours les moteurs SQLite du cabinet, de LEGI et de Node. Retirer le paquet Debian ne met pas à jour la version interne de Node.

#### OpenSSL

Le [script de compilation](../../deploy/images/clamav/build-openssl.sh) applique les deux correctifs officiels de la branche 3.5 publiés le [22 décembre](https://openssl-library.org/news/secadv/20261222.txt) et le [29 décembre 2026](https://openssl-library.org/news/secadv/20261229.txt). Les sources et les correctifs sont épinglés par SHA-256. La compilation et les tests Debian se déroulent sans réseau. L’[installation](../../deploy/images/clamav/install-openssl.sh) exige le candidat Debian examiné et compare les bibliothèques installées aux paquets reconstruits. Retirer le rétroportage dès que le paquet officiel couvre les deux avis, après un contrôle des deux architectures. **OpenSSL intégré dans Node.js reste à vérifier séparément.**

#### Avis glibc et GCC à suivre

- [CVE-2026-146837](https://security-tracker.debian.org/tracker/CVE-2026-146837) et [CVE-2026-146838](https://security-tracker.debian.org/tracker/CVE-2026-146838). Les images fixent la locale à `C.UTF-8`. Le contrôle refuse les chemins de recherche personnalisés, la présence de locales supplémentaires et les tables de caractères concernées. Ces restrictions ne remplacent pas une mise à jour de glibc.
- [CVE-2026-102010](https://security-tracker.debian.org/tracker/CVE-2026-102010). Le compilateur refuse l’en-tête concerné lors de la construction locale des modules natifs. Cette vérification ne couvre pas les composants fournis déjà compilés.
- [CVE-2026-95619](https://security-tracker.debian.org/tracker/CVE-2026-95619). La construction de l’application vérifie que l’allocateur de la bibliothèque C++ passe par `posix_memalign` et compare son empreinte dans l’image finale. Cette preuve concerne uniquement la bibliothèque vérifiée.

### Mises à jour des signatures de l’antivirus

La RC5 reconstruit [libcurl 8.24.0](https://curl.se/docs/security.html) sur Debian 13 à partir des [sources Debian](https://tracker.debian.org/pkg/curl). Les empreintes SHA-256 des quatre fichiers sont vérifiées, y compris sur le miroir de secours. Seuls les paquets de construction de Debian stable sont utilisés. Le paquet local garde HTTP/2 et HTTPS. HTTP/3 est désactivé car il demanderait des dépendances plus récentes.

Ce paquet est destiné aux téléchargements de signatures par FreshClam. La compilation désactive aussi LDAP, SSH et GSSAPI. Avant de retirer les bibliothèques devenues inutiles, la construction vérifie que chaque paquet figure dans la liste prévue. Elle contrôle ensuite le chargement immédiat des symboles des exécutables ClamAV et l’absence de ces dépendances dans FreshClam. Si un proxy de sortie exige une authentification Kerberos, validez son fonctionnement en recette avant le déploiement.

La construction compare la bibliothèque chargée par FreshClam au fichier extrait de `libcurl4t64 8.24.0-1~deb13+peritumia1`. Les contrôles de livraison vérifient que cette version apparaît une seule fois. Toute nouvelle version candidate du paquet officiel impose une révision du rétroportage. Conservez les résultats bruts, y compris les alertes que la distribution rattache encore au paquet source. Vérifiez au démarrage la lecture des signatures et la disponibilité de la mise à jour avant de basculer une installation.

### Correctifs XML de l’antivirus

L’image de ClamAV utilise la branche 2.9.14 de libxml2 fournie par Debian 13. Elle reprend huit correctifs de Canonical pour CVE-2026-6653, 86140, 74860, 76781, 86138, 86142, 86143 et 86144. Consultez les avis [USN-8456-1](https://ubuntu.com/security/notices/USN-8456-1), [USN-8787-1](https://ubuntu.com/security/notices/USN-8787-1) et [USN-8910-1](https://ubuntu.com/security/notices/USN-8910-1). Cette liste se limite aux correctifs repris de l’archive Noble `2.9.14+dfsg-1.3ubuntu3.10`.

La [construction](../../deploy/images/clamav/Dockerfile) vérifie les empreintes des archives, l’ordre et les empreintes des huit correctifs. Pour CVE-2026-76781, Debian a déjà supprimé une ligne de contexte dans `catalog.c`. La recette lui substitue la ligne suivante et vérifie aussi l’empreinte du correctif adapté. Elle exige une correspondance sans relâcher le contexte et reconstruit le paquet hors réseau. Seul le paquet d’exécution rejoint l’image finale. Les bibliothèques chargées par `clamd` et `freshclam` sont comparées au paquet reconstruit.

L’audit et la vérification des livrables exigent une seule entrée `libxml2` de version `2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia2` dans l’inventaire SPDX du scanner. Grype peut encore signaler la version Debian d’origine. Conservez les résultats bruts et les traces de compilation.

Si Debian remplace le paquet source ou change la version candidate, la construction s’arrête. Vérifiez le suivi Debian. Quand le correctif est intégré au paquet officiel, retirez le rétroportage et adaptez ensemble le contrôle de version, l’inventaire attendu et ses tests. Si la mise à jour reste vulnérable, réexaminez la compatibilité du correctif avant de mettre à jour les empreintes. Dans les deux cas, revalidez le moteur et FreshClam sur AMD64 et ARM64.

## Lire le rapport

La [CI de publication](../../.github/workflows/ci.yml) teste l’installation, la reprise et le serveur HTTPS avant de scanner les images locales. Le [contrôle quotidien](../../.github/workflows/image-audit.yml) reconstruit les quatre images sans cache à 04 h 17 UTC sur la branche par défaut. Il peut aussi être lancé manuellement depuis GitHub Actions. Il ne modifie aucun déploiement.

L’inventaire SPDX doit contenir un seul paquet applicatif `peritumia`. Sa version et son identifiant npm `pkg:npm/peritumia@<version>` doivent correspondre au `package.json` de l’image. L’entrée du conteneur est distincte. Pour une livraison, le contrôle exige aussi la concordance avec la version des sources et celle du manifeste de construction.

La CI relève l’identifiant du conteneur applicatif dès le premier démarrage et conserve son image avec l’étiquette locale `:tested`. Les commandes de maintenance peuvent reconstruire `:local` pendant les essais. L’identifiant analysé doit rester celui de l’installation vérifiée. Avant de conserver les fichiers de livraison, `npm run release:verify -- evidence image-audit` compare l’archive à la révision Git, contrôle les empreintes des inventaires et recalcule les résultats des quatre rapports.

L’artefact `image-audit` de chaque analyse contient les éléments suivants.

- `SUMMARY.md` donne les totaux par gravité et disponibilité du correctif. La colonne « Ignorées » compte séparément les correspondances écartées par le moteur. Une alerte correspond à un couple paquet et avis de sécurité. Un avis peut donc être compté plusieurs fois.
- `images.clamav.backports` dans `audit.json` relie les avis curl et libxml2 aux versions, aux correctifs et aux empreintes des bibliothèques. Un même avis peut aussi apparaître dans un projet OpenVEX. Compter une seule fois son identifiant.
- `audit.json` indique l’identifiant de chaque image, les empreintes des fichiers, la date de la base Grype et les avis bloquants avec les versions installées et corrigées.
- Le relevé `components` de l’application, de ClamAV et de Caddy décrit les contrôles d’absence. Les [projets OpenVEX](vex/README.md#projets-de-la-ci) `*.openvex.json` sont générés uniquement pour les correspondances étayées. Leur vérification recalcule les déclarations à partir des relevés et des deux inventaires. Grype ne reçoit aucune exclusion.
- Les quatre fichiers `*.spdx.json` recensent les composants détectés par Syft et les ajouts contrôlés. Les quatre fichiers `*.grype.json` permettent de traiter aussi les avis sans correctif, les états inconnus et les éventuelles correspondances ignorées par le moteur.

La préparation des fichiers de publication et leur attestation exigent quatre analyses réussies avec la même base Grype valide datant de moins de 48 heures. **Toute alerte élevée ou critique pour laquelle Grype connaît un correctif interrompt le contrôle.** Une correspondance ignorée par Grype bloque également la livraison, quelle que soit sa gravité. Vérifiez le champ `ignoredMatches` du rapport brut et la configuration du scanner avant de relancer le contrôle. Le rapport reste disponible si le seuil est franchi. Les avis sans correctif demandent une analyse d’exposition, une décision documentée et un nouvel examen lors des mises à jour. Le registre [OpenVEX](vex/README.md) fournit des justifications liées à une image et un composant précis. Il ne sert pas de liste d’exclusion.

Cette règle s’applique à la chaîne de livraison du dépôt. Les permissions de création manuelle de tags ou de publications GitHub restent inchangées.

## Corriger et revérifier

1. Examiner les propositions [Dependabot](../../.github/dependabot.yml) sur les quatre Dockerfile. Les vérifications ont lieu les jours ouvrés et les sauts de version majeure restent à examiner séparément. Relire les modifications de version, d’empreinte et de compatibilité des deux architectures. Suivre la [procédure de mise à jour des notices](../legal/licensing.md) pour l’éditeur et le proxy.
2. Si une alerte concerne un paquet système, reconstruire sans cache. Si elle persiste, vérifier le dépôt de la distribution ou la dépendance compilée concernée. Exécuter les essais après toute correction.
3. Enregistrer les inventaires, vérifier les écarts et conserver le rapport avec les preuves de publication. Ni Dependabot ni le contrôle quotidien ne remplacent les conteneurs en service.

Sauvegarder et éprouver la restauration avant la mise à jour. Conserver le même projet Compose et les mêmes fichiers de configuration. Pour un serveur, inclure les éventuels profils de secrets et de collecte des journaux utilisés sur le site.

**Image Docker Hub.** Après arrêt, [vérifier et changer l’empreinte](../docker-hub.md#configuration-et-mises-à-jour) de l’application dans le fichier privé. Pour reconstruire aussi les services auxiliaires sans cache, utiliser les commandes ci-dessous en retirant `app` de la liste des services à construire. Suivre la procédure [locale](../installation.md#mettre-à-jour) ou [serveur](../serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes).

**Construction depuis les sources.** Depuis le répertoire des nouvelles sources, après arrêt selon le guide d’installation, reconstruire sans cache.

```sh
# Profil local
docker compose --env-file .env.docker -f compose.yaml build --pull --no-cache app editor
./scripts/peritumia.sh up

# Profil serveur
docker compose --env-file .env.server -f compose.server.yaml build --pull --no-cache app editor scanner-updates proxy
./scripts/peritumia-server.sh check
./scripts/peritumia-server.sh up
```

## Reproduire le contrôle quotidien hors production

Depuis la racine du dépôt, utiliser Docker, Node.js 24, curl et shasum. Le script d’installation des outils accepte Linux AMD64 et macOS ARM64. Les noms ci-dessous sont réservés au test. Les commandes construisent uniquement des images et ne démarrent pas le cabinet.

```sh
set -eu
work="$(mktemp -d)"
export GRYPE_DB_CACHE_DIR="$work/db"
export SYFT_CHECK_FOR_APP_UPDATE=false GRYPE_CHECK_FOR_APP_UPDATE=false
sh scripts/install-image-tools.sh "$work/tools"
export PATH="$work/tools:$PATH"
node scripts/image-sources.mjs
node scripts/validate-vex.mjs
docker build --pull --no-cache -t pt-daily-app:local .
for name in clamav caddy euro-office; do
  docker build --pull --no-cache -t "pt-daily-$name:local" "deploy/images/$name"
done
echo "$work/rapport"
node scripts/audit-images.mjs pt-daily-app:local pt-daily "$work/rapport"
```

Un code de sortie 2 indique un seuil de gravité franchi. Un autre code non nul indique un échec technique. Examiner le rapport et les journaux avant toute nouvelle tentative.
