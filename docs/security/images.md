# Vérifier les images Docker

Pour installer [l’image publiée sur Docker Hub](https://hub.docker.com/r/xifi1/peritumia), suivez le [guide Docker Hub](../docker-hub.md). Les commandes de construction ci-dessous s’adressent aux personnes qui préparent ou contrôlent les images. Les archives déjà publiées conservent leur procédure d’origine.

## Préparer une image Docker Hub en local

Le [kit Compose](../docker-hub.md) permet d’essayer l’image de l’application. Les images auxiliaires gardent leur propre cycle de construction. Les commandes suivantes nécessitent le dépôt avec le tag de version, Buildx avec le [stockage multiarchitecture](https://docs.docker.com/build/building/multi-platform/), une machine capable d’exécuter les deux architectures, Node.js et les [outils d’analyse du projet](../../scripts/install-image-tools.sh) dans le `PATH`. Utilisez un contexte Docker de test. Chaque construction remplace son tag local dans ce contexte.

Pour la RC5, travaillez à partir des sources du tag `v0.1.0-rc.5` et de son archive vérifiée. Après les contrôles de la [CI de publication](../../.github/workflows/ci.yml), vérifiez la révision, les attestations et les empreintes des fichiers. Placez les fichiers vérifiés dans `releases/v0.1.0-rc.5/publication/`. La construction utilise uniquement cette archive.

```sh
set -eu
src=releases/v0.1.0-rc.5/publication/peritumia-0.1.0-rc.5-source.tar.gz
sha=$(awk 'NR == 1 {print $1}' "$src.sha256")
out=releases/dockerhub-0.1.0-rc.5
mkdir -p "$out"
grype db update
for arch in arm64 amd64; do
  sh scripts/build-dockerhub.sh "$src" "$sha" "$arch"
  SYFT_PLATFORM="linux/$arch" node scripts/audit-dockerhub.mjs "$arch" "$out/$arch"
done
sh scripts/build-dockerhub.sh "$src" "$sha" multi
tag=xifi1/peritumia:0.1.0-rc.5
docker image save -o "$out/peritumia-0.1.0-rc.5-linux.tar" "$tag"
gzip -n -2 "$out/peritumia-0.1.0-rc.5-linux.tar"
PERITUMIA_APP_IMAGE="$(docker image inspect --format '{{.Id}}' "$tag")" npm run test:docker
```

Les dossiers d’analyse doivent être neufs. Le contrôle local Docker Hub applique le seuil de zéro détection à chaque variante de l’application. La CI exige en plus trois analyses sans détection pour ClamAV, Caddy et Euro-Office. L’export local désactive les attestations Buildx et ne déclenche aucun envoi. Les attestations GitHub de l’archive source ne couvrent pas ces nouveaux binaires.

Avant diffusion, vérifiez que les digests des deux manifestes du dernier build correspondent aux images analysées et que les deux rapports portent sur la même base Grype. En cas de divergence, refaites les contrôles sur les variantes finales. Conservez les sources et notices décrites dans le [guide de distribution](../legal/licensing.md), les inventaires SPDX, le kit d’installation, les empreintes et le résultat des essais. Gardez les rapports Grype des constructions locales en interne. Avant toute diffusion de rapports issus de la CI, contrôlez les chemins et les métadonnées pour éviter la publication de données privées.

Une fois les deux architectures vérifiées, mettez à jour ensemble `x-peritumia-version` et `x-peritumia-release` dans le fichier `compose.docker-hub.yaml` du kit Compose. Utilisez l’empreinte de l’index multiarchitecture. Testez le kit avant d’actualiser le dépôt, le site et le [guide Docker Hub](../docker-hub.md). Conservez le tag Git des sources intact. Dans le tag `v0.1.0-rc.5`, le lanceur avec `--docker-hub` conserve l’empreinte de la [RC4](../docker-hub.md#retrouver-la-rc4).

## Ce qui est contrôlé

| Image locale | Construction | Vérifications |
| --- | --- | --- |
| Peritumia | [Node.js 24 et Wolfi](../../Dockerfile) | Le conteneur final reçoit Node, sa licence et les dépendances d’exécution. Le contrôle vérifie la version chargée de SQLCipher, la présence de Node et l’absence de npm, npx, Yarn et Corepack. |
| Euro-Office | [Éditeur officiel et Wolfi](../../deploy/images/euro-office/Dockerfile) | Les profils local et serveur reprennent les binaires de l’éditeur épinglé. L’inventaire distingue le paquet d’origine `euro-office-documentserver` des paquets Wolfi, de PostgreSQL compilé sur place et de l’archive RabbitMQ. |
| ClamAV | [Image de l’antivirus](../../deploy/images/clamav/Dockerfile) | La compilation utilise les sources vérifiées de ClamAV et les paquets Wolfi. L’image officielle fournit les bases de signatures initiales. Le contrôle rapproche la version de `clamd`, les bibliothèques liées et les dépendances Rust de la recette de construction. |
| Caddy | [Image du proxy et compilateur Go](../../deploy/images/caddy/Dockerfile) | Le conteneur final part de `scratch`. Il embarque le serveur Go statique, les certificats et les ressources nécessaires, sans interpréteur de commandes ni bibliothèque Alpine. Syft recense aussi les fichiers hors paquets. Le contrôle les rapproche de l’export complet. La construction compare la version, la somme du module source et la liste des modules à celles du binaire officiel. Elle vérifie dans le binaire compilé les versions des sept exportateurs OpenTelemetry et l’absence de [go-jose v3](https://github.com/go-jose/go-jose/security/advisories/GHSA-mgcc-cww5-fp2q). |

Les empreintes SHA-256 des images de base sont inscrites dans les Dockerfile. Les paquets système peuvent évoluer entre deux constructions. Conserver les identifiants des images finales et les inventaires de la construction examinée. Les vérifications GitHub s’exécutent sur Linux AMD64. Pour une installation ARM64, contrôler séparément les images construites sur cette architecture.

Chaque analyse doit couvrir quatre images Linux de même architecture. Le contrôle rapproche les informations de Docker de celles de Node, des inventaires SPDX et des manifestes analysés par Grype. Pour Euro-Office, l’identifiant du paquet Ubuntu décrit la provenance et l’architecture des fichiers repris dans l’image Wolfi. La vérification avant publication répète les contrôles sur les fichiers enregistrés. Si une architecture manque ou diffère, reconstruisez les images pour une seule cible et relancez l’analyse dans un nouveau dossier.

Pour la [RC5](../rc5.md), reconstruisez les services auxiliaires sans cache et contrôlez les inventaires de la nouvelle construction. Relancez la [recette du serveur](../recette-rc5.md) avec ces images. Conservez les résultats des versions antérieures séparément.

### Éditeur Euro-Office

L’image finale part de `scratch`. La recette reprend les fichiers de l’éditeur 9.3.10, sa configuration et ses notices. Le répertoire `/usr/share/peritumia` conserve le relevé du paquet amont `9.3.10-0` et les empreintes des archives PostgreSQL et RabbitMQ. Comparez ces éléments aux [sources et licences](../../THIRD_PARTY_NOTICES.md#euro-office-et-environnement-système) et à l’[inventaire de l’éditeur](../../scripts/office-inventory.mjs).

Vérifiez que [PostgreSQL 19.0](../../scripts/pg-files.mjs) est relié au binaire `/opt/pgsql/bin/postgres` et que les empreintes des fichiers correspondent au manifeste de compilation. Pour [RabbitMQ 4.4.2](../../scripts/rabbit-inventory.mjs), contrôlez les 81 applications Erlang et leurs fichiers `.app`. Rejouez le [remplacement de l’éditeur](../recette-rc5.md#vérifier-la-rc5-et-la-reprise) sur une copie isolée.

### Images minimales de l’application et de ClamAV

Les deux images finales partent de `scratch`. La construction installe les paquets dans une arborescence distincte via APK. Elle y conserve la base des paquets, les inventaires SPDX de Wolfi et le fichier `/usr/share/peritumia/wolfi.tsv`. Celui-ci indique, dans l’ordre, le nom binaire, la version, le paquet source, la révision Git de la recette et la licence. Le contrôle compare les trois premières colonnes aux identifiants de paquets relevés par Syft et vérifie l’architecture de chaque paquet.

Les images embarquent le shell et les commandes nécessaires aux contrôles de santé et à la restauration. Le contrôle rapproche les fichiers SPDX de l’export réel du conteneur. Il vérifie les empreintes des bibliothèques, leurs propriétaires, la présence des polices et des données OCR dans l’application et l’absence des outils de montage et de gestion de paquets. La bibliothèque ACL de Wolfi est requise par Coreutils.

#### OpenSSL et bases de données

Le [module SQLCipher](../../scripts/build-sqlcipher.mjs) de l’image applicative intègre la bibliothèque statique de Wolfi. Le [contrôle de compilation](../../deploy/images/runtime/wolfi.sh) vérifie que le module ne résout pas ses symboles OpenSSL auprès de Node. Il conserve l’empreinte de l’archive statique et l’inventaire du paquet de développement. Les deux images contrôlent la [révision d’OpenSSL 4.0](https://github.com/openssl/openssl/commit/f1e717457f34cf7aabbb05dc47683dc45d6c7b77) dans les inventaires du fournisseur.

La sonde vérifie le fournisseur utilisé par le cabinet et rapproche les modules SQLite du cabinet et de LEGI. **Les versions OpenSSL et SQLite intégrées au binaire Node doivent aussi être suivies séparément.** Vérifiez leurs versions dans les résultats de la sonde à chaque mise à jour de Node. La mise à jour de la bibliothèque système ne les remplace pas.

#### Avis glibc et GCC à suivre

- [CVE-2026-146837](https://security-tracker.debian.org/tracker/CVE-2026-146837) et [CVE-2026-146838](https://security-tracker.debian.org/tracker/CVE-2026-146838). Les images fixent la locale à `C.UTF-8`. Le contrôle refuse les chemins de recherche personnalisés, la présence de locales supplémentaires et les tables de caractères concernées. Ces restrictions ne remplacent pas une mise à jour de glibc.
- [CVE-2026-102010](https://security-tracker.debian.org/tracker/CVE-2026-102010). Le compilateur refuse l’en-tête concerné lors de la construction locale des modules natifs. Cette vérification ne couvre pas les composants fournis déjà compilés.
- [CVE-2026-95619](https://security-tracker.debian.org/tracker/CVE-2026-95619). La construction de l’application vérifie que l’allocateur de la bibliothèque C++ passe par `posix_memalign` et compare son empreinte dans l’image finale. Cette preuve concerne uniquement la bibliothèque vérifiée.

### Antivirus et mises à jour des signatures

Le [téléchargement](../../deploy/images/clamav/fetch-sources.sh) vérifie les cinq archives avant usage. La [préparation](../../deploy/images/clamav/vendor.py) met à jour le lecteur OneNote et ses dépendances. La compilation hors réseau contrôle le fichier `Cargo.lock` avant et après compilation. Le contrôle active explicitement le catalogueur Rust de Syft en complément des catalogues par défaut. Il compare les 290 identifiants de paquets attendus et vérifie leur rattachement à ce fichier.

Les services `scanner` et `scanner-updates` partagent les bases de signatures. Vérifiez le chargement des certificats, la validité des signatures, l’analyse par flux, les fichiers de test OneNote et RAR ainsi que la mise à jour FreshClam. À chaque changement de source ou de bibliothèque, réexaminez les versions, les empreintes et les licences avant d’actualiser les contrôles de provenance dans `scripts/image-sources.mjs` et `scripts/image-fixes.mjs`.

## Lire le rapport

La [CI de publication](../../.github/workflows/ci.yml) teste l’installation, la reprise et le serveur HTTPS avant de scanner les images locales. Le [contrôle quotidien](../../.github/workflows/image-audit.yml) reconstruit les quatre images sans cache à 04 h 17 UTC sur la branche par défaut. Il peut aussi être lancé manuellement depuis GitHub Actions. Il ne modifie aucun déploiement.

L’inventaire SPDX doit contenir un seul paquet applicatif `peritumia`. Sa version et son identifiant npm `pkg:npm/peritumia@<version>` doivent correspondre au `package.json` de l’image. L’entrée du conteneur est distincte. Pour une livraison, le contrôle exige aussi la concordance avec la version des sources et celle du manifeste de construction.

La CI relève l’identifiant du conteneur applicatif dès le premier démarrage et conserve son image avec l’étiquette locale `:tested`. Les commandes de maintenance peuvent reconstruire `:local` pendant les essais. L’identifiant analysé doit rester celui de l’installation vérifiée. Avant de conserver les fichiers de livraison, `npm run release:verify -- evidence image-audit` compare l’archive à la révision Git, contrôle les empreintes des inventaires et recalcule les résultats des quatre rapports.

L’artefact `image-audit` de chaque analyse contient les éléments suivants.

- `SUMMARY.md` donne les totaux par gravité et disponibilité du correctif. La colonne « Ignorées » compte séparément les correspondances écartées par le moteur. Une alerte correspond à un couple paquet et avis de sécurité. Un avis peut donc être compté plusieurs fois.
- `images.clamav.sources` dans `audit.json` identifie les sources du moteur, le graphe Rust et les bibliothèques libcurl et libxml2. Les preuves `backports` concernent les anciens inventaires Debian.
- `audit.json` indique l’identifiant de chaque image, les empreintes des fichiers, la date de la base Grype et les avis bloquants avec les versions installées et corrigées.
- Le relevé `components` de l’application, de ClamAV et de Caddy décrit les contrôles d’absence. Les [projets OpenVEX](vex/README.md#projets-de-la-ci) `*.openvex.json` sont générés uniquement pour les correspondances étayées. Leur vérification recalcule les déclarations à partir des relevés et des deux inventaires. Grype ne reçoit aucune exclusion.
- Les quatre fichiers `*.spdx.json` recensent les composants détectés par Syft et les ajouts contrôlés. Les quatre fichiers `*.grype.json` permettent de traiter aussi les avis sans correctif, les états inconnus et les éventuelles correspondances ignorées par le moteur.

Dès la RC5, la préparation des fichiers de publication et leur attestation exigent quatre analyses complètes, avec la même version de Grype et la même base valide datant de moins de 48 heures. **Chaque image doit compter zéro détection.** Une seule correspondance critique, élevée, moyenne, faible, négligeable ou de gravité inconnue bloque la livraison. Cette règle couvre aussi les correspondances sans correctif et celles que Grype a ignorées. Vérifiez le champ `ignoredMatches` du rapport brut et la configuration du scanner avant de relancer le contrôle. Le rapport reste disponible en cas d’échec. Un rapport sans détection vaut pour les inventaires, les versions et la base examinés à cette date. Il ne garantit pas l’absence de vulnérabilités. Les avis sans correctif demandent une analyse d’exposition, une décision documentée et un nouvel examen lors des mises à jour. Le registre [OpenVEX](vex/README.md) fournit des justifications liées à une image et un composant précis. Il ne sert pas de liste d’exclusion.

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

Un code de sortie 2 indique que les quatre analyses ont abouti et que la publication est bloquée. Un autre code non nul indique un échec technique. Examiner le rapport et les journaux avant toute nouvelle tentative.
