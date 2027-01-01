# Installer Peritumia depuis Docker Hub

[**xifi1/peritumia**](https://hub.docker.com/r/xifi1/peritumia) propose la RC5 pour Linux AMD64 et ARM64. Utilisez des données fictives. Pour une installation existante, consultez la [procédure de mise à jour](#configuration-et-mises-à-jour) avant tout démarrage.

Dans les [sources du tag GitHub `v0.1.0-rc.5`](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.5), l’option `--docker-hub` sélectionne la RC4. L’empreinte de l’image RC5 a été calculée après la création du tag. Pour [construire la RC5 depuis ces sources](rc5.md#essayer-la-rc5-depuis-les-sources), omettez cette option.

| [Tags Docker Hub](https://hub.docker.com/r/xifi1/peritumia/tags) | Contenu | Empreinte de l’index multiarchitecture |
| --- | --- | --- |
| `0.1.0-rc.5` | Application, traitement des documents et maintenance | `sha256:ceb85117cc2b262c0e7d207afa36b8014f457bf037f88678fb7f07c1f5ab3d1a` |
| `0.1.0-rc.5-sources` | Kit Compose, sources, notices et revue des licences | `sha256:badfa2610093d726dadce10114c66615704b2b95efd91643d8cde1974c1a4754` |

La RC5 ne reçoit pas de tag `latest`. Un simple `docker pull` télécharge l’image. Le lanceur prépare aussi les secrets, les volumes, la base chiffrée et l’éditeur Euro-Office. Le [profil serveur](serveur-cabinet.md) construit en plus ClamAV et Caddy. La construction d’Euro-Office compile PostgreSQL 19.0 sur place. Vérifiez les [accès réseau requis](installation.md#prérequis) avant le premier démarrage.

Pour un [essai local](installation.md#installation-locale-de-la-rc5), prévoyez Docker avec Compose récent (2.24.4 ou plus recommandé), 6 Go de mémoire et 15 Go libres. Utilisez un terminal POSIX, sous WSL2 pour Windows. Choisissez des ports libres avant l’initialisation. Si 8090 ou 8091 est occupé, définissez `PERITUMIA_APP_PORT` ou `PERITUMIA_OFFICE_PORT`.

## Installation avec le kit Compose

Depuis le kit Compose RC5 ou la [branche principale](../README.md#lancer), vérifiez que [compose.docker-hub.yaml](../compose.docker-hub.yaml) indique bien l’empreinte de la RC5 ci-dessus, puis lancez cette commande une seule fois pour une installation locale neuve. Pour choisir une phrase secrète, ajoutez `--manual` à la fin de la commande dès le premier lancement.

```sh
./scripts/peritumia.sh install --docker-hub
```

Le lanceur lit l’empreinte dans [compose.docker-hub.yaml](../compose.docker-hub.yaml) et l’enregistre dans `.env.docker`. Il applique automatiquement cette configuration aux trois services Peritumia. Pour un serveur, commencez par `./scripts/peritumia-server.sh init --docker-hub`, puis suivez le [guide du cabinet](serveur-cabinet.md#configurer-linstallation) pour les domaines, la messagerie et le déverrouillage.

Pour installer l’image RC5 depuis l’archive source GitHub du tag, indiquez explicitement son empreinte avec `PERITUMIA_APP_IMAGE` comme ci-dessous. Le kit Compose de la RC5 intègre cette empreinte.

## Installation sans Git

Dans un dossier vide, extrayez les fichiers du tag de sources sans exécuter le conteneur. Vérifiez les quatre empreintes avant de continuer. Sous Linux, vous pouvez remplacer `shasum -a 256` par `sha256sum`.

```sh
set -eu
ref=docker.io/xifi1/peritumia@sha256:badfa2610093d726dadce10114c66615704b2b95efd91643d8cde1974c1a4754
cid=$(docker container create --network none "$ref" /sources)
docker container cp "$cid:/sources/." .
docker container rm "$cid"
shasum -a 256 -c SHA256SUMS
tar xzf peritumia-0.1.0-rc.5-compose.tar.gz
cd peritumia-0.1.0-rc.5-compose
```

Pour un **poste local neuf**, lancez cette commande depuis le kit Compose de la RC5. Ajoutez `--manual` à la fin de la commande pour choisir une phrase secrète.

```sh
./scripts/peritumia.sh install --docker-hub
```

Pour **indiquer vous-même l’empreinte** sur un poste neuf, par exemple depuis les sources du tag GitHub, remplacez la commande précédente par les deux commandes suivantes.

```sh
PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:ceb85117cc2b262c0e7d207afa36b8014f457bf037f88678fb7f07c1f5ab3d1a ./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

Pour un **serveur neuf**, utilisez uniquement cette initialisation puis [renseignez le fichier privé et vérifiez le serveur](serveur-cabinet.md#configurer-linstallation).

```sh
PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:ceb85117cc2b262c0e7d207afa36b8014f457bf037f88678fb7f07c1f5ab3d1a ./scripts/peritumia-server.sh init
```

Le dossier d’extraction contient aussi la revue des licences tierces (`REVUE-LICENCES.md`), l’archive source et les sources complémentaires. Conservez ces fichiers et les notices avec l’image.

## Premier démarrage local

Les exemples utilisent le déverrouillage automatique. Si vous avez choisi l’installation en deux étapes avec `init`, vous pouvez définir une phrase secrète en remplaçant le premier `up` par `./scripts/peritumia.sh up --manual`. **Conservez le kit de secours hors ligne, séparé des sauvegardes.** Le terminal indique son emplacement au premier démarrage.

Ouvrez [Peritumia](http://127.0.0.1:8090/app) et créez le premier compte. Pour arrêter les services en conservant les volumes, lancez `./scripts/peritumia.sh stop`. Pour les reprendre, utilisez `./scripts/peritumia.sh up`.

## Configuration et mises à jour

Avant la migration, [préparez les comptes et les données de test](recette-rc5.md). Pour passer de la RC4 à la RC5, travaillez sur une copie isolée et mettez à jour l’empreinte enregistrée. Ni `install` ni `init` ne conviennent à une installation existante.

1. Enregistrez les documents dans Peritumia, attendez la confirmation, fermez Word, [sauvegardez avec la version installée et testez le retour arrière](rc5.md#passer-de-la-rc4-à-la-rc5). Pour la bêta 5, [migrez d’abord une copie](installation.md#migrer-depuis-la-bêta-5).
2. Arrêtez les services avec le lanceur de l’installation. Conservez le nom du projet Compose, le fichier privé, les clés et les volumes. Utilisez le lanceur compatible avec la version cible. Ne relancez pas `init` pour faire une mise à jour.
3. Vérifiez l’empreinte de l’index de la version cible. Modifiez ou ajoutez **une seule** ligne dans `.env.docker` ou `.env.server`, sans espaces ni guillemets. Pour la RC5, la ligne complète est

   ```dotenv
   PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:ceb85117cc2b262c0e7d207afa36b8014f457bf037f88678fb7f07c1f5ab3d1a
   ```

4. Terminez la [mise à jour locale](installation.md#mettre-à-jour) ou la [mise à jour du serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes). Contrôlez la connexion et l’export d’un document. Une mise à jour du dépôt seule ne remplace jamais l’empreinte enregistrée.

Le lanceur refuse les tags flottants et les références à d’autres dépôts. Sans `PERITUMIA_APP_IMAGE`, il construit Peritumia depuis les sources. Pour les contrôles hors ligne comme `drill`, l’image doit déjà être disponible dans le cache du moteur Docker.

## Installation depuis une archive locale de l’image

Si vous disposez de l’export multiarchitecture de l’application et de son kit Compose, placez les deux archives et leurs fichiers `.sha256` dans un dossier vide. Vérifiez les empreintes avec celles communiquées par le distributeur. Utilisez un moteur Docker disposant du [stockage multiarchitecture containerd](https://docs.docker.com/build/building/multi-platform/). Ce mode utilise un identifiant local complet. Les services auxiliaires requièrent toujours leurs dépendances au premier démarrage.

```sh
set -eu
shasum -a 256 -c peritumia-0.1.0-rc.5-linux.tar.gz.sha256
shasum -a 256 -c peritumia-0.1.0-rc.5-compose.tar.gz.sha256
docker image load -i peritumia-0.1.0-rc.5-linux.tar.gz
tar xzf peritumia-0.1.0-rc.5-compose.tar.gz
cd peritumia-0.1.0-rc.5-compose
image=$(docker image inspect --format '{{.Id}}' xifi1/peritumia:0.1.0-rc.5)
PERITUMIA_APP_IMAGE="$image" PERITUMIA_PROJECT=peritumia-essai-rc5 ./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

## Retrouver la RC4

Le [guide du kit RC4](https://github.com/xifi1/Peritumia/blob/57c78f3c26cfeb3c36e4f090ef234a60f2131681/docs/docker-hub.md#installation-sans-git) conserve les empreintes et les commandes de cette version. Dans les [sources du tag `v0.1.0-rc.4`](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.4), `--docker-hub` sélectionne la RC3. Pour revenir à la RC4, [restaurez le cliché initial](rc5.md#revenir-à-la-rc4) avec la RC4 sur des volumes vides, puis vérifiez les accès et réappliquez les révocations avant de rouvrir le service.

## Retrouver la RC3

Le [guide du kit RC3](https://github.com/xifi1/Peritumia/blob/e95d799473fca2712b0fc4181b230c708858b507/docs/docker-hub.md#installation-sans-git) conserve les empreintes des index et les instructions de cette version. Dans les [sources du tag v0.1.0-rc.3](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.3), `--docker-hub` sélectionne la RC2. Pour un retour arrière, [restaurez le cliché initial](rc4.md#revenir-à-la-rc3) avec la RC3 sur des volumes vides, puis vérifiez les droits du lecteur et réappliquez les révocations avant de rouvrir les accès.

## Retrouver la RC2

Le [guide du kit RC2](https://github.com/xifi1/Peritumia/blob/7acef9feebcf80f077d193f6aeca07565a8bf1d2/docs/docker-hub.md#installation-sans-git) conserve les empreintes des index et les instructions de cette version. Dans les [sources du tag v0.1.0-rc.2](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.2), `--docker-hub` sélectionne la RC1. Pour un retour arrière, [restaurez le cliché initial](rc3.md#répéter-une-mise-à-niveau-et-un-retour-arrière) avec la RC2 sur des volumes vides, puis vérifiez les droits du lecteur et réappliquez les révocations avant de rouvrir les accès.

## Retrouver la RC1

Le [guide du kit RC1](https://github.com/xifi1/Peritumia/blob/a4176d9b85d1fc7819699264a499929455421c94/docs/docker-hub.md#installation-sans-git) précise les empreintes des deux images et les commandes de cette version. Pour revenir en arrière, restaurez une sauvegarde réalisée avec la RC1 sur des volumes vides. Vérifiez les révocations avant de rouvrir les accès.

## Retrouver la bêta 11

Pour réinstaller cette version, récupérez le [kit Compose de la bêta 11 et ses empreintes](https://github.com/xifi1/Peritumia/blob/8f95b098242fe67819a0784059aeeff247b774e3/docs/docker-hub.md#installation-sans-git). Dans l’[archive source GitHub de la bêta 11](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.11), `--docker-hub` sélectionne la bêta 10.2. Pour compiler la bêta 11 depuis cette archive, utilisez `./scripts/peritumia.sh init` sans option.

En cas de retour arrière, [restaurez la sauvegarde initiale sur des volumes vides](installation.md#restaurer-dans-une-installation-neuve) avant le premier démarrage. Réappliquez ensuite les révocations postérieures à la sauvegarde et vérifiez les refus après redémarrage.
