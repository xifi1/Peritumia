# Installer Peritumia depuis Docker Hub

[**xifi1/peritumia**](https://hub.docker.com/r/xifi1/peritumia) propose la bêta 11 pour Linux AMD64 et ARM64. Utilisez des données fictives. Pour une installation existante, consultez la [procédure de mise à jour](#configuration-et-mises-à-jour) avant tout démarrage.

Pour essayer **la RC1** depuis les sources du tag GitHub `v0.1.0-rc.1`, suivez le [guide de la version candidate](rc1.md#essayer-la-révision-candidate). L’empreinte de son image est calculée après la création du tag. L’option `--docker-hub` de cette archive sélectionne donc la bêta 11.

| [Tags Docker Hub](https://hub.docker.com/r/xifi1/peritumia/tags) | Contenu | Empreinte de l’index multiarchitecture |
| --- | --- | --- |
| `0.1.0-beta.11` | Application, traitement des documents et maintenance | `sha256:6181224025447c99d72a525eeb5a3c5fa99686d3c41ce81bf07e955523455e6a` |
| `0.1.0-beta.11-sources` | Kit Compose, sources, notices et revue des licences | `sha256:640c3ff6a62ec926818adbd7f0c0fb49da41c67c3cc1047913b6cbd912f123bc` |

La bêta ne reçoit pas de tag `latest`. Un simple `docker pull` télécharge l’image. Le lanceur prépare aussi les secrets, les volumes, la base chiffrée et l’éditeur Euro-Office. Le [profil serveur](serveur-cabinet.md) construit en plus ClamAV et Caddy. Le premier démarrage nécessite donc un accès réseau.

Pour un [essai local](installation.md), prévoyez Docker avec Compose récent (2.24.4 ou plus recommandé), 6 Go de mémoire et 15 Go libres. Utilisez un terminal POSIX, sous WSL2 pour Windows. Choisissez des ports libres avant l’initialisation. Si 8090 ou 8091 est occupé, définissez `PERITUMIA_APP_PORT` ou `PERITUMIA_OFFICE_PORT`.

## Installation depuis le dépôt GitHub

Pour une installation locale neuve de la bêta 11, vérifiez que [compose.docker-hub.yaml](../compose.docker-hub.yaml) indique bien l’empreinte de la bêta 11 ci-dessus, puis lancez cette commande une seule fois. Pour choisir une phrase secrète, ajoutez `--manual` à la fin de la commande dès le premier lancement.

```sh
./scripts/peritumia.sh install --docker-hub
```

Le lanceur lit l’empreinte dans [compose.docker-hub.yaml](../compose.docker-hub.yaml) et l’enregistre dans `.env.docker`. Il applique automatiquement cette configuration aux trois services Peritumia. Pour un serveur, commencez par `./scripts/peritumia-server.sh init --docker-hub`, puis suivez le [guide du cabinet](serveur-cabinet.md#configurer-linstallation) pour les domaines, la messagerie et le déverrouillage.

Pour compiler la révision du dépôt, omettez `--docker-hub` à l’initialisation. Dans l’archive source GitHub de la bêta 11, cette option reste fixée à la bêta 10.2. Suivez la [procédure de la bêta 11](#retrouver-la-bêta-11).

## Installation sans Git

Dans un dossier vide, extrayez les fichiers du tag de sources sans exécuter le conteneur. Vérifiez les quatre empreintes avant de continuer. Sous Linux, vous pouvez remplacer `shasum -a 256` par `sha256sum`.

```sh
set -eu
ref=docker.io/xifi1/peritumia@sha256:640c3ff6a62ec926818adbd7f0c0fb49da41c67c3cc1047913b6cbd912f123bc
cid=$(docker container create --network none "$ref" /sources)
docker container cp "$cid:/sources/." .
docker container rm "$cid"
shasum -a 256 -c SHA256SUMS
tar xzf peritumia-0.1.0-beta.11-compose.tar.gz
cd peritumia-0.1.0-beta.11-compose
```

Pour un **poste local neuf**, lancez cette commande depuis le kit Compose de la bêta 11. Ajoutez `--manual` à la fin de la commande pour choisir une phrase secrète.

```sh
./scripts/peritumia.sh install --docker-hub
```

Pour **indiquer vous-même l’empreinte** sur un poste neuf, par exemple depuis les sources du tag GitHub, remplacez la commande précédente par les deux commandes suivantes.

```sh
PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:6181224025447c99d72a525eeb5a3c5fa99686d3c41ce81bf07e955523455e6a ./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

Pour un **serveur neuf**, utilisez uniquement cette initialisation puis [renseignez le fichier privé et vérifiez le serveur](serveur-cabinet.md#configurer-linstallation).

```sh
PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:6181224025447c99d72a525eeb5a3c5fa99686d3c41ce81bf07e955523455e6a ./scripts/peritumia-server.sh init
```

Le dossier d’extraction contient aussi `REVUE-LICENCES.md`, l’archive source et les sources complémentaires. Conservez ces fichiers et les notices avec l’image. Consultez la [revue des licences tierces](legal/docker-hub-beta11.md) pour le détail des composants.

## Premier démarrage local

Les exemples utilisent le déverrouillage automatique. Si vous avez choisi l’installation en deux étapes avec `init`, vous pouvez définir une phrase secrète en remplaçant le premier `up` par `./scripts/peritumia.sh up --manual`. **Conservez le kit de secours hors ligne, séparé des sauvegardes.** Le terminal indique son emplacement au premier démarrage.

Ouvrez [Peritumia](http://127.0.0.1:8090/app) et créez le premier compte. Pour arrêter les services en conservant les volumes, lancez `./scripts/peritumia.sh stop`. Pour les reprendre, utilisez `./scripts/peritumia.sh up`.

## Configuration et mises à jour

Pour passer de la bêta 10.2 à la bêta 11, conservez vos volumes et mettez à jour l’empreinte enregistrée. Ni `install` ni `init` ne conviennent à une installation existante.

1. Fermez les documents, [sauvegardez avec la version installée et testez la restauration](beta11.md#avant-de-changer-de-version). Pour la bêta 5, [migrez d’abord une copie](installation.md#migrer-depuis-la-bêta-5).
2. Arrêtez les services avec le lanceur de l’installation. Conservez le nom du projet Compose, le fichier privé, les clés et les volumes. Utilisez le lanceur compatible avec la version cible. Ne relancez pas `init` pour faire une mise à jour.
3. Vérifiez l’empreinte de l’index de la version cible. Modifiez ou ajoutez **une seule** ligne dans `.env.docker` ou `.env.server`, sans espaces ni guillemets. Pour la bêta 11, la ligne complète est

   ```dotenv
   PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:6181224025447c99d72a525eeb5a3c5fa99686d3c41ce81bf07e955523455e6a
   ```

4. Terminez la [mise à jour locale](installation.md#mettre-à-jour) ou la [mise à jour du serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes). Contrôlez la connexion et l’export d’un document. Une mise à jour du dépôt seule ne remplace jamais l’empreinte enregistrée.

Le lanceur refuse les tags flottants et les références à d’autres dépôts. Sans `PERITUMIA_APP_IMAGE`, il construit Peritumia depuis les sources. Pour les contrôles hors ligne comme `drill`, l’image doit déjà être disponible dans le cache du moteur Docker.

## Installation depuis une archive locale de l’image

Si vous disposez de l’export multiarchitecture de l’application et de son kit Compose, placez les deux archives et leurs fichiers `.sha256` dans un dossier vide. Vérifiez les empreintes avec celles communiquées par le distributeur. Utilisez un moteur Docker disposant du [stockage multiarchitecture containerd](https://docs.docker.com/build/building/multi-platform/). Ce mode utilise un identifiant local complet. Les services auxiliaires requièrent toujours leurs dépendances au premier démarrage.

```sh
set -eu
shasum -a 256 -c peritumia-0.1.0-beta.11-linux.tar.gz.sha256
shasum -a 256 -c peritumia-0.1.0-beta.11-compose.tar.gz.sha256
docker image load -i peritumia-0.1.0-beta.11-linux.tar.gz
tar xzf peritumia-0.1.0-beta.11-compose.tar.gz
cd peritumia-0.1.0-beta.11-compose
image=$(docker image inspect --format '{{.Id}}' xifi1/peritumia:0.1.0-beta.11)
PERITUMIA_APP_IMAGE="$image" PERITUMIA_PROJECT=peritumia-essai-11 ./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

## Retrouver la bêta 11

Pour réinstaller cette version, récupérez le [kit Compose de la bêta 11 et ses empreintes](https://github.com/xifi1/Peritumia/blob/8f95b098242fe67819a0784059aeeff247b774e3/docs/docker-hub.md#installation-sans-git). Dans l’[archive source GitHub de la bêta 11](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.11), `--docker-hub` sélectionne la bêta 10.2. Pour compiler la bêta 11 depuis cette archive, utilisez `./scripts/peritumia.sh init` sans option.

En cas de retour arrière, [restaurez la sauvegarde initiale sur des volumes vides](installation.md#restaurer-dans-une-installation-neuve) avant le premier démarrage. Réappliquez ensuite les révocations postérieures à la sauvegarde et vérifiez les refus après redémarrage.
