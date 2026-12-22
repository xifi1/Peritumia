# Installer Peritumia depuis Docker Hub

**Pour tester la RC2**, [construisez l’application depuis ses sources](rc2.md#essayer-la-révision-candidate). Le fichier `compose.docker-hub.yaml` du tag `v0.1.0-rc.2` contient encore l’empreinte RC1. Attendez l’empreinte vérifiée de la RC2 et son kit Compose pour utiliser cette version depuis Docker Hub.

## Image de la RC1

[**xifi1/peritumia**](https://hub.docker.com/r/xifi1/peritumia) propose la RC1 pour Linux AMD64 et ARM64. Utilisez des données fictives. Pour une installation existante, consultez la [procédure de mise à jour](#configuration-et-mises-à-jour) avant tout démarrage.

Dans les [sources du tag GitHub `v0.1.0-rc.1`](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.1), l’option `--docker-hub` sélectionne la bêta 11. L’empreinte de l’image RC1 est calculée après la création du tag. Pour [construire la RC1 depuis ces sources](rc1.md#essayer-la-révision-candidate), omettez cette option.

| [Tags Docker Hub](https://hub.docker.com/r/xifi1/peritumia/tags) | Contenu | Empreinte de l’index multiarchitecture |
| --- | --- | --- |
| `0.1.0-rc.1` | Application, traitement des documents et maintenance | `sha256:a1628044b6e96c5bc4cb517a2ca78b1fcfab8e6e81806e809897c4a14690636f` |
| `0.1.0-rc.1-sources` | Kit Compose, sources, notices et revue des licences | `sha256:38c00bbd13542d7778dcf8c2d23954f1fb0046c8ff161c32c0e911f5b7464e22` |

La RC1 ne reçoit pas de tag `latest`. Un simple `docker pull` télécharge l’image. Le lanceur prépare aussi les secrets, les volumes, la base chiffrée et l’éditeur Euro-Office. Le [profil serveur](serveur-cabinet.md) construit en plus ClamAV et Caddy. Le premier démarrage nécessite donc un accès réseau.

Pour un [essai local](installation.md), prévoyez Docker avec Compose récent (2.24.4 ou plus recommandé), 6 Go de mémoire et 15 Go libres. Utilisez un terminal POSIX, sous WSL2 pour Windows. Choisissez des ports libres avant l’initialisation. Si 8090 ou 8091 est occupé, définissez `PERITUMIA_APP_PORT` ou `PERITUMIA_OFFICE_PORT`.

## Installation depuis le dépôt GitHub

Depuis un [clonage de la révision de distribution RC1](https://github.com/xifi1/Peritumia/tree/a4176d9b85d1fc7819699264a499929455421c94), vérifiez que [compose.docker-hub.yaml](../compose.docker-hub.yaml) indique bien l’empreinte de la RC1 ci-dessus, puis lancez cette commande une seule fois pour une installation locale neuve. Pour choisir une phrase secrète, ajoutez `--manual` à la fin de la commande dès le premier lancement.

```sh
./scripts/peritumia.sh install --docker-hub
```

Le lanceur lit l’empreinte dans [compose.docker-hub.yaml](../compose.docker-hub.yaml) et l’enregistre dans `.env.docker`. Il applique automatiquement cette configuration aux trois services Peritumia. Pour un serveur, commencez par `./scripts/peritumia-server.sh init --docker-hub`, puis suivez le [guide du cabinet](serveur-cabinet.md#configurer-linstallation) pour les domaines, la messagerie et le déverrouillage.

Pour installer l’image RC1 depuis l’archive source GitHub du tag, indiquez explicitement son empreinte avec `PERITUMIA_APP_IMAGE` comme ci-dessous. Le kit Compose de la RC1 intègre cette empreinte.

## Installation sans Git

Dans un dossier vide, extrayez les fichiers du tag de sources sans exécuter le conteneur. Vérifiez les quatre empreintes avant de continuer. Sous Linux, vous pouvez remplacer `shasum -a 256` par `sha256sum`.

```sh
set -eu
ref=docker.io/xifi1/peritumia@sha256:38c00bbd13542d7778dcf8c2d23954f1fb0046c8ff161c32c0e911f5b7464e22
cid=$(docker container create --network none "$ref" /sources)
docker container cp "$cid:/sources/." .
docker container rm "$cid"
shasum -a 256 -c SHA256SUMS
tar xzf peritumia-0.1.0-rc.1-compose.tar.gz
cd peritumia-0.1.0-rc.1-compose
```

Pour un **poste local neuf**, lancez cette commande depuis le kit Compose de la RC1. Ajoutez `--manual` à la fin de la commande pour choisir une phrase secrète.

```sh
./scripts/peritumia.sh install --docker-hub
```

Pour **indiquer vous-même l’empreinte** sur un poste neuf, par exemple depuis les sources du tag GitHub, remplacez la commande précédente par les deux commandes suivantes.

```sh
PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:a1628044b6e96c5bc4cb517a2ca78b1fcfab8e6e81806e809897c4a14690636f ./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

Pour un **serveur neuf**, utilisez uniquement cette initialisation puis [renseignez le fichier privé et vérifiez le serveur](serveur-cabinet.md#configurer-linstallation).

```sh
PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:a1628044b6e96c5bc4cb517a2ca78b1fcfab8e6e81806e809897c4a14690636f ./scripts/peritumia-server.sh init
```

Le dossier d’extraction contient aussi la revue des licences tierces (`REVUE-LICENCES.md`), l’archive source et les sources complémentaires. Conservez ces fichiers et les notices avec l’image.

## Premier démarrage local

Les exemples utilisent le déverrouillage automatique. Si vous avez choisi l’installation en deux étapes avec `init`, vous pouvez définir une phrase secrète en remplaçant le premier `up` par `./scripts/peritumia.sh up --manual`. **Conservez le kit de secours hors ligne, séparé des sauvegardes.** Le terminal indique son emplacement au premier démarrage.

Ouvrez [Peritumia](http://127.0.0.1:8090/app) et créez le premier compte. Pour arrêter les services en conservant les volumes, lancez `./scripts/peritumia.sh stop`. Pour les reprendre, utilisez `./scripts/peritumia.sh up`.

## Configuration et mises à jour

Pour passer de la bêta 11 à la RC1, travaillez sur une copie isolée et mettez à jour l’empreinte enregistrée. Ni `install` ni `init` ne conviennent à une installation existante.

1. Fermez les documents, [sauvegardez avec la version installée et testez le retour arrière](rc1.md#répéter-une-mise-à-niveau-et-un-retour-arrière). Pour la bêta 5, [migrez d’abord une copie](installation.md#migrer-depuis-la-bêta-5).
2. Arrêtez les services avec le lanceur de l’installation. Conservez le nom du projet Compose, le fichier privé, les clés et les volumes. Utilisez le lanceur compatible avec la version cible. Ne relancez pas `init` pour faire une mise à jour.
3. Vérifiez l’empreinte de l’index de la version cible. Modifiez ou ajoutez **une seule** ligne dans `.env.docker` ou `.env.server`, sans espaces ni guillemets. Pour la RC1, la ligne complète est

   ```dotenv
   PERITUMIA_APP_IMAGE=docker.io/xifi1/peritumia@sha256:a1628044b6e96c5bc4cb517a2ca78b1fcfab8e6e81806e809897c4a14690636f
   ```

4. Terminez la [mise à jour locale](installation.md#mettre-à-jour) ou la [mise à jour du serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes). Contrôlez la connexion et l’export d’un document. Une mise à jour du dépôt seule ne remplace jamais l’empreinte enregistrée.

Le lanceur refuse les tags flottants et les références à d’autres dépôts. Sans `PERITUMIA_APP_IMAGE`, il construit Peritumia depuis les sources. Pour les contrôles hors ligne comme `drill`, l’image doit déjà être disponible dans le cache du moteur Docker.

## Installation depuis une archive locale de l’image

Si vous disposez de l’export multiarchitecture de l’application et de son kit Compose, placez les deux archives et leurs fichiers `.sha256` dans un dossier vide. Vérifiez les empreintes avec celles communiquées par le distributeur. Utilisez un moteur Docker disposant du [stockage multiarchitecture containerd](https://docs.docker.com/build/building/multi-platform/). Ce mode utilise un identifiant local complet. Les services auxiliaires requièrent toujours leurs dépendances au premier démarrage.

```sh
set -eu
shasum -a 256 -c peritumia-0.1.0-rc.1-linux.tar.gz.sha256
shasum -a 256 -c peritumia-0.1.0-rc.1-compose.tar.gz.sha256
docker image load -i peritumia-0.1.0-rc.1-linux.tar.gz
tar xzf peritumia-0.1.0-rc.1-compose.tar.gz
cd peritumia-0.1.0-rc.1-compose
image=$(docker image inspect --format '{{.Id}}' xifi1/peritumia:0.1.0-rc.1)
PERITUMIA_APP_IMAGE="$image" PERITUMIA_PROJECT=peritumia-essai-rc1 ./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

## Retrouver la bêta 11

Pour réinstaller cette version, récupérez le [kit Compose de la bêta 11 et ses empreintes](https://github.com/xifi1/Peritumia/blob/8f95b098242fe67819a0784059aeeff247b774e3/docs/docker-hub.md#installation-sans-git). Dans l’[archive source GitHub de la bêta 11](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.11), `--docker-hub` sélectionne la bêta 10.2. Pour compiler la bêta 11 depuis cette archive, utilisez `./scripts/peritumia.sh init` sans option.

En cas de retour arrière, [restaurez la sauvegarde initiale sur des volumes vides](installation.md#restaurer-dans-une-installation-neuve) avant le premier démarrage. Réappliquez ensuite les révocations postérieures à la sauvegarde et vérifiez les refus après redémarrage.
