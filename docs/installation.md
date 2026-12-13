# Installation avec Docker Compose

Cette installation Docker exécute Peritumia et Euro-Office sur votre machine. Les ports restent liés à `127.0.0.1`. Pour un domaine avec HTTPS et invitations par e-mail, suivez le [guide du serveur de cabinet](serveur-cabinet.md).

**Choisissez le parcours correspondant à votre version.**

- **Bêta 5.** L’[archive de la bêta 5](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.5) utilise le [guide de cette version](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.5/docs/installation.md). Les dossiers et sauvegardes y restent en clair.
- **Bêta 6.** Voir le [guide correspondant à l’archive publiée](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.6/docs/installation.md).
- **Bêta 7.** Voir le [guide correspondant à l’archive publiée](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.7/docs/installation.md).
- **Bêta 8.** Retrouvez le [guide de cette version](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.8/docs/installation.md).
- **Bêta 9.** Les commandes de cette page utilisent les nouvelles sources. Pour une base ou une sauvegarde de la bêta 5, commencez par la [migration](#migrer-depuis-la-bêta-5). Pour une archive `data.ptbackup`, passez directement à la [restauration](#restaurer-dans-une-installation-neuve), avant tout premier démarrage.

Exécutez les commandes une à une. En cas d’erreur, gardez les volumes et arrêtez la procédure avant toute tentative de démarrage.

## Prérequis

- Docker Engine ou Docker Desktop, avec Docker Compose v2 ou supérieur. Le script accepte aussi la commande autonome `docker-compose`.
- macOS, Linux, ou Windows avec Docker Desktop et un terminal **WSL2**. Les scripts s’exécutent dans un shell POSIX, pas directement dans PowerShell.
- Prévoir **6 Go de RAM pour Docker** et **15 Go d’espace libre**, davantage pour les documents et sauvegardes. Euro-Office seul demande au moins 4 Go de RAM ; sa première initialisation peut prendre plusieurs minutes.
- Accès aux sources du dépôt, à GitHub pour SQLCipher, aux dépôts Debian et Ubuntu, à Docker Hub, GHCR et npm pendant la construction. Compose construit localement Peritumia et Euro-Office. Node.js est fourni par l’image finale de Peritumia. npm reste dans l’étape de compilation. Consultez le [guide des images](security/images.md) pour appliquer les correctifs sans réutiliser le cache.
- Images compatibles Linux AMD64 et ARM64. Consultez les [essais du nouveau format de stockage](security/chiffrement.md#vérifications-du-12-décembre-2026) et les [résultats historiques](installation-validation.md).
- Un disque chiffré pour les volumes, y compris les caches et journaux Euro-Office, et un coffre séparé pour le kit de secours. Prévoyez de l’espace supplémentaire pour la migration et les essais de restauration.

## Passage à la bêta 9

Lisez la [procédure de mise à jour](beta9.md) avant de démarrer ces sources sur une installation existante. Prévoyez le temps de reconstruire les images de Peritumia et d’Euro-Office. Si vous venez de la bêta 6, préparez aussi le [passage aux clés d’accès sur le serveur](beta7.md#avant-de-changer-de-version).

## Première installation

Depuis la racine des [sources de développement](../README.md#lancer), préparez une **installation neuve**.

```sh
./scripts/peritumia.sh init
```

Cette commande crée `.env.docker` avec des permissions `0600` et un secret aléatoire partagé avec Euro-Office. Un second `init` conserve le fichier. Choisissez ensuite **une seule** des commandes suivantes.

| Démarrage | Commande initiale | À prévoir |
| --- | --- | --- |
| Automatique | `./scripts/peritumia.sh up` | La clé de démarrage réside par défaut dans le volume `unlock`, distinct des données. Protégez les deux volumes. |
| Manuel | `./scripts/peritumia.sh up --manual` | Choisissez dans le terminal une phrase secrète longue et unique de 20 à 1 024 octets. L’exploitant devra la fournir à chaque démarrage. |

Le lanceur construit l’image, initialise la base SQLCipher, démarre les services et attend leurs contrôles de santé. **Relevez le chemin du kit de secours affiché dans le terminal.** Par défaut, le fichier est créé dans `~/.config/peritumia/recovery/` ou sous `XDG_CONFIG_HOME` si cette variable est définie. Pour choisir un autre emplacement, donnez à `PERITUMIA_RECOVERY_FILE` le chemin absolu d’un fichier neuf avant le premier `up`.

Placez le kit dans un coffre hors ligne distinct des sauvegardes. Contrôlez sa copie avec [la procédure de vérification](#vérifier-le-kit-et-récupérer-un-accès), puis retirez la copie de travail de l’hôte. Ne transmettez jamais ce fichier ou la phrase au navigateur. Après connexion, un administrateur peut lire l’empreinte publique et le mode de déverrouillage dans **Paramètres → Sécurité**.

Ouvrez **http://127.0.0.1:8090/app**. Euro-Office est accessible au navigateur sur le port **8091** ; il communique avec l’application via le réseau Compose. Aucune adaptation `host.lima.internal` ou `host.docker.internal` n’est nécessaire.

1. Créez votre compte individuel ou votre cabinet. Aucun compte ni mot de passe n’est préinstallé.
2. L’assistant **Vos premiers pas** s’ouvre : confirmez l’espace individuel ou le cabinet, puis configurez votre IA et choisissez un modèle.
3. Importez ou saisissez votre connexion Openlegi, puis lancez la vérification d’Euro-Office.
4. Créez votre premier document depuis l’assistant, saisissez une phrase, cliquez sur **Enregistrer**, puis exportez en Word et en PDF.

Les connexions peuvent être configurées plus tard. La trame initiale ne nécessite aucun appel IA. **Reprendre plus tard** conserve votre étape ; **Paramètres → Assistant de configuration** permet de rouvrir le parcours. Consultez le [guide des premiers pas](premiers-pas.md) pour les droits des cabinets et les limites des vérifications.

Dans un cabinet, un administrateur configure les accès communs pour ses membres ; dans l’espace individuel, chacun configure les siens. Les secrets ne sont jamais fournis par le dépôt.

## Reprendre les données du pilote local

Si le pilote utilise encore un stockage en clair, terminez d’abord la [migration de la base](#migrer-depuis-la-bêta-5). Le code de reprise sert ensuite à attribuer les dossiers à un compte. Il est distinct du kit de secours et de la phrase de démarrage.

Lorsqu’aucun compte n’existe et que la base locale contient d’anciens dossiers, l’écran de création demande un **code de reprise du pilote**. Le serveur crée ce code dans le fichier privé `legacy-claim.key` du répertoire de données. Dans une installation Node lancée avec les paramètres par défaut, le propriétaire système peut le lire dans `.data/legacy-claim.key`. Dans une installation Docker utilisant le fichier d’environnement standard, il peut afficher le code dans son terminal privé avec la commande suivante.

```sh
docker compose --env-file .env.docker -f compose.yaml exec -T app cat /data/legacy-claim.key
```

Saisissez le code lors de la création du premier compte. Les dossiers rejoignent son espace personnel. Le serveur consomme le code dans cette opération et supprime le fichier. Si le service redémarre avant la reprise, lisez le nouveau code. Une installation locale vide accepte la création du premier compte sans code de reprise. En mode serveur, le premier compte utilise son code d’installation `SETUP_TOKEN`.

## Configuration et commandes

Le fichier `.env.docker.example` décrit les paramètres du projet. Gardez privés `.env.docker`, les sauvegardes et les sorties de `docker compose config` ou `docker inspect`, susceptibles de contenir des secrets.

Pour choisir d’autres ports, utilisez cette variante de `init` lors de la création.

```sh
PERITUMIA_APP_PORT=9090 PERITUMIA_OFFICE_PORT=9091 ./scripts/peritumia.sh init
```

Pour une installation distincte, utilisez un autre fichier, un autre nom de projet et des ports libres.

```sh
PERITUMIA_ENV_FILE=.env.autre PERITUMIA_PROJECT=peritumia-autre \
  PERITUMIA_APP_PORT=9090 PERITUMIA_OFFICE_PORT=9091 ./scripts/peritumia.sh init
PERITUMIA_ENV_FILE=.env.autre ./scripts/peritumia.sh up
```

Conservez la même valeur de `PERITUMIA_ENV_FILE` pour toutes les commandes de cette installation. Le nom `COMPOSE_PROJECT_NAME` détermine les volumes du projet. Ne le modifiez pas sur une installation existante.

Utilisez le lanceur pour consulter l’état des conteneurs et leurs journaux, arrêter les services ou redémarrer l’installation.

```sh
./scripts/peritumia.sh status
./scripts/peritumia.sh logs
./scripts/peritumia.sh stop
./scripts/peritumia.sh up
```

Après initialisation, `up` détecte le mode enregistré. En mode manuel, un redémarrage de Docker laisse la base verrouillée. Arrêtez les conteneurs avec `stop`, puis exécutez `up` dans un terminal privé. Le fichier `compose.euro-office.yaml` sert uniquement au développement avec Node sur l’hôte.

### Clé de démarrage externe

En mode automatique, vous pouvez fournir votre propre clé au lieu de la générer dans `unlock`. Avant la création de la base, sa migration ou sa restauration, exportez **le chemin absolu** dans le terminal qui lance le script.

```sh
export PERITUMIA_MASTER_FILE=/chemin/prive/demarrage.key
```

Utilisez un fichier de 32 octets aléatoires bruts fourni par votre gestionnaire de secrets, distinct du kit de secours. Conservez-le hors des données, du dépôt et des sauvegardes. Le lanceur charge `compose.secret.yaml` et le monte en lecture seule pour le service applicatif. Le fichier doit être lisible par l’utilisateur du conteneur avec les permissions privées `0400` ou `0600`. Conservez ce réglage pour les commandes suivantes de cette installation. Changer simplement de fichier ne permet pas de déverrouiller une base existante.

Les fichiers de secours et de phrase secrète utilisés par le lanceur doivent aussi avoir les permissions `0400` ou `0600`, sans lien symbolique ni lien physique supplémentaire. Privilégiez la saisie interactive de la phrase. Le [guide de chiffrement](security/chiffrement.md) décrit le fonctionnement et les limites de ces modes.

## Migrer depuis la bêta 5

Le nouveau lanceur refuse de démarrer une base en clair. **Travaillez d’abord sur une copie isolée.** Utilisez un disque chiffré, un autre nom de projet et des ports libres. Conservez les sources de la bêta 5 et les nouvelles sources dans deux répertoires distincts. Remplacez les chemins d’exemple et créez le répertoire privé qui accueillera les fichiers de configuration.

### 1. Obtenir une archive historique

Si vous avez déjà la sauvegarde, passez à l’étape 2. Sinon, faites enregistrer les documents et fermer les éditeurs. Depuis l’installation **bêta 5**, utilisez son propre lanceur avant tout changement de version.

```sh
./scripts/peritumia.sh backup /chemin/prive/archive-beta5
```

Conservez le dossier complet, notamment `data.tar.gz`, `compose.env` et `data.sha256`. L’archive contient la base et sa clé `credentials.key`. Le fichier d’environnement peut contenir des secrets SMTP. Protégez ces fichiers et vérifiez leur provenance. L’empreinte historique permet de détecter une corruption accidentelle.

### 2. Restaurer avec la bêta 5 sur un volume vide

Depuis les [sources de la bêta 5](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.5), dans un terminal dédié, créez un projet de reprise. Le chemin absolu du fichier d’environnement permettra aux deux versions des scripts de sélectionner les mêmes volumes de reprise.

```sh
export PERITUMIA_ENV_FILE=/chemin/prive/reprise-beta5.env
PERITUMIA_PROJECT=peritumia-reprise PERITUMIA_APP_PORT=9090 \
  PERITUMIA_OFFICE_PORT=9091 ./scripts/peritumia.sh init
./scripts/peritumia.sh restore /chemin/prive/archive-beta5
```

**Laissez ce projet arrêté.** Ne lancez pas `up`. La commande `restore` de la bêta 6 accepte uniquement le format chiffré. L’archive d’origine reste disponible pour un retour à la bêta 5 dans un autre projet.

### 3. Chiffrer la copie avec les nouvelles sources

Passez à la racine des **nouvelles sources**. Conservez le même fichier d’environnement. Vérifiez le nom du projet de reprise avant de continuer. Utilisez un chemin neuf pour le kit de secours.

```sh
export PERITUMIA_ENV_FILE=/chemin/prive/reprise-beta5.env
PERITUMIA_RECOVERY_FILE=/chemin/prive/reprise.recovery.key \
  ./scripts/peritumia.sh migrate --manual
./scripts/peritumia.sh verify
./scripts/peritumia.sh recovery-check /chemin/prive/reprise.recovery.key
```

Omettez `--manual` pour un démarrage automatique. La migration vérifie la nouvelle base avant de la mettre en service. Elle intègre la clé des identifiants à la base SQLCipher. Les historiques, instantanés et supports utilisés par l’ancienne installation peuvent conserver du texte en clair. Si une copie `before-accounts-*` ou un journal SQLite bloque la migration, suivez le [guide de chiffrement](security/chiffrement.md). Évitez toute suppression manuelle des journaux.

Pour [migrer un serveur de cabinet](serveur-cabinet.md#migrer-un-cabinet-depuis-la-bêta-5), créez directement une [sauvegarde chiffrée](#stockage-et-sauvegarde) depuis ce projet arrêté. Ne démarrez pas la copie locale.

Pour un essai local, mettez le kit à l’abri hors de la machine, puis lancez `./scripts/peritumia.sh up`. Ouvrez **http://127.0.0.1:9090/app** dans un profil de navigateur distinct. Contrôlez les comptes, les dossiers, les pièces, les connexions configurées et les documents Word. Préparez une sauvegarde chiffrée et testez sa restauration. Fermez le terminal dédié ou lancez `unset PERITUMIA_ENV_FILE` avant d’administrer un autre projet.

Pour la bascule définitive, suspendez les saisies sur la source et repartez de sa dernière sauvegarde dans un nouveau projet. Les modifications postérieures à une sauvegarde ne sont pas synchronisées. Gardez l’ancienne installation arrêtée après la bascule.

## Stockage et sauvegarde

Le volume `<projet>_app-data` contient la base SQLCipher et les enveloppes protégeant sa clé. En démarrage automatique, une copie réunissant les volumes `app-data` et `unlock` peut permettre d’ouvrir la base. Docker n’importe pas automatiquement les données de `.data/` de l’hôte. L’index public LEGI reste en clair.

Enregistrez les documents et fermez l’éditeur. Pour une sauvegarde, choisissez un **dossier neuf**. Sans argument, le script choisit un sous-dossier horodaté dans `backups/`.

```sh
./scripts/peritumia.sh backup /chemin/prive/sauvegarde
```

En mode manuel, le lanceur demande la phrase de démarrage. Il arrête Euro-Office et l’application, vérifie la base et tente de redémarrer les services précédemment actifs. Vérifiez `status` et reconnectez-vous. Une interruption peut laisser un fichier `.partial`. Seule une commande réussie produit l’archive finale `data.ptbackup`.

- **L’archive contient** la base SQLCipher et son enveloppe de récupération. Les comptes, versions enregistrées, textes extraits et fichiers rattachés au dossier sont inclus. L’archive utilise AES-256-GCM et un contrôle HMAC-SHA-384.
- **Conservez séparément** la configuration privée, les originaux des pièces dont seul le texte a été importé et les exports nécessaires. Les caches, journaux et volumes Euro-Office, les modèles OCR, les travaux temporaires et les modifications non enregistrées sont hors archive.
- **Dans un coffre hors ligne**, conservez le kit privé correspondant aux archives encore utiles. La clé de démarrage et le kit ne sont jamais ajoutés au fichier de sauvegarde.

Copiez l’archive hors de l’hôte. Consignez sa date, sa provenance, la version des sources et l’empreinte publique du kit dans un registre indépendant. Une ancienne archive valide peut être présentée comme récente. Contrôlez ces informations avant chaque restauration.

## Restaurer dans une installation neuve

Pour une archive **`data.ptbackup`**, utilisez une version compatible des sources, le dossier contenant l’archive et le fichier de secours correspondant. Pour `data.tar.gz`, suivez la [procédure bêta 5](#migrer-depuis-la-bêta-5). Travaillez sur un hôte de confiance, avec un projet et des ports inutilisés. Évitez tout envoi aux services externes pendant un exercice.

**Exécutez `restore` avant le premier `up`**. La destination doit être vide. Cet exemple utilise un terminal dédié et choisit le déverrouillage manuel.

```sh
export PERITUMIA_ENV_FILE=/chemin/prive/restauration.env
PERITUMIA_PROJECT=peritumia-restauration PERITUMIA_APP_PORT=9190 \
  PERITUMIA_OFFICE_PORT=9191 ./scripts/peritumia.sh init
./scripts/peritumia.sh check-backup /chemin/prive/sauvegarde /support/kit.recovery.key
```

`check-backup` contrôle l’authenticité de l’archive, l’accès par le kit et l’intégrité de la base sans installer les données. Comparez la date et l’empreinte annoncées au registre avant de continuer. Pour une archive issue du mode manuel, le choix du mode de destination est obligatoire. Avec `--manual`, choisissez une nouvelle phrase. Utilisez `--automatic` à sa place pour autoriser explicitement le démarrage automatique.

```sh
./scripts/peritumia.sh restore /chemin/prive/sauvegarde /support/kit.recovery.key --manual
./scripts/peritumia.sh verify
```

La destination conserve sa propre configuration et son secret Euro-Office. L’archive ne contient aucun `compose.env`. Après vérification, retirez le kit de l’hôte de restauration et lancez `./scripts/peritumia.sh up`.

Dans un profil de navigateur distinct, connectez-vous avec un compte sauvegardé sur **http://127.0.0.1:9190/app**. Ouvrez un dossier, vérifiez ses pièces et les versions d’un document, testez un export et contrôlez **Paramètres → Sécurité**. Les sessions ne sont pas restaurées. En fin d’exercice, arrêtez la copie avec `./scripts/peritumia.sh stop` avant de fermer le terminal dédié.

## Vérifier le kit et récupérer un accès

Sur une installation existante, la vérification du kit s’effectue à l’arrêt. Fermez les documents avant la maintenance. Utilisez le kit actuel sur un hôte de confiance.

```sh
./scripts/peritumia.sh stop
./scripts/peritumia.sh recovery-check /support/kit.recovery.key
```

- Si le démarrage courant fonctionne, retirez le kit et relancez `./scripts/peritumia.sh up`.
- Si vous avez perdu la phrase ou la clé de démarrage et que la base et son enveloppe sont intactes, consultez la [procédure de secours](security/chiffrement.md) avant `./scripts/peritumia.sh recover /support/kit.recovery.key --manual`. Cette opération modifie l’installation existante. Vérifiez ensuite la base avec `verify`, retirez le kit, redémarrez et créez une nouvelle sauvegarde.
- Si le kit manque mais que vous pouvez toujours ouvrir la base, consultez la procédure `rotate-recovery`. Un nouveau kit ne déverrouille pas les anciennes archives.

Le [guide de chiffrement](security/chiffrement.md) détaille aussi les opérations hors ligne `rotate-key`, `change-mode` et les limites de protection.

## Mettre à jour

Pour une installation déjà chiffrée issue d’un clonage Git, lisez les notes de version et fermez les documents. Conservez votre configuration privée et une sauvegarde vérifiée avant de modifier les sources.

```sh
./scripts/peritumia.sh backup /chemin/prive/avant-mise-a-jour
./scripts/peritumia.sh stop
./scripts/peritumia.sh check-backup /chemin/prive/avant-mise-a-jour /support/kit.recovery.key
```

Après un essai de restauration, retirez le kit puis mettez les sources à jour. Pour reconstruire les images sans cache avec la configuration par défaut, utilisez les commandes suivantes.

```sh
git pull --ff-only
docker compose --env-file .env.docker -f compose.yaml build --pull --no-cache app editor
./scripts/peritumia.sh up
```

Vérifiez `status`, la connexion, l’ouverture d’un document et son export. Les volumes, le nom du projet et `.env.docker` sont conservés. Pour revenir à une version antérieure, utilisez ses sources et restaurez la sauvegarde correspondante dans **un nouveau projet Docker**. Ne lancez pas l’ancienne version sur une base migrée.

N’utilisez pas `docker compose down -v` pour une mise à jour. L’option `-v` supprime définitivement les volumes. `stop` conserve les données.

## Dépannage et périmètre

- **Port occupé** : changez `APP_PORT` et `OFFICE_PORT` dans votre fichier privé puis relancez `up`. Ouvrez l’adresse exacte annoncée, avec `127.0.0.1`.
- **Euro-Office démarre encore** : consultez `status` et `logs`. Vérifiez la mémoire et l’espace libre de Docker. Le script attend jusqu’à dix minutes ; un échec laisse les volumes disponibles pour diagnostic.
- **Docker Compose introuvable** : activez Docker Desktop ou installez le plugin Compose v2. Le script détecte aussi l’exécutable `docker-compose`.
- **Verrou après interruption brutale** : vérifiez qu’aucune maintenance n’est en cours avant de supprimer le dossier `<fichier-env>.lock` vide.
- **Clé manquante.** Vérifiez le volume `unlock` ou le fichier externe prévu pour cette installation. Consultez la [procédure de secours](#vérifier-le-kit-et-récupérer-un-accès) avant toute opération sur la base.
- **Restauration refusée car volume non vide** : choisissez un nouveau projet. Ne supprimez pas vos volumes pour contourner cette protection.

La publication distante avec domaine, HTTPS et récupération de compte utilise le [profil serveur](serveur-cabinet.md), avec une politique de conservation à définir par l’exploitant. Ne remplacez pas les liens de port `127.0.0.1` par `0.0.0.0` pour exposer ce pilote. Vercel Analytics est exclu de la compilation de l’application auto-hébergée ; les requêtes métier ne partent que vers les services configurés par l’utilisateur. Le premier OCR peut télécharger ses modèles de langue.

Références : [ordre de démarrage Compose](https://docs.docker.com/compose/how-tos/startup-order/), [installation et volumes Euro-Office](https://euro-office.github.io/documentation/installation/docker/).

## Reproduire la validation d’installation

Pour les contributeurs, suivez le [guide de développement](developpement.md) pour les prérequis Node.js et natifs. Installez les dépendances avec `npm ci --ignore-scripts`. Sur macOS, installez Chrome. Ailleurs, installez Chromium avec `npx playwright install chromium` ou définissez `PLAYWRIGHT_CHROME`. Lancez ensuite `npm run test:docker`.

Ce test utilise les ports 18090 à 18093 et deux projets Docker avec des volumes neufs. Il crée un compte fictif et une clé IA de test sans appel au fournisseur, ouvre un document dans Euro-Office et exporte en Word et PDF. Il contrôle la sauvegarde, le redémarrage, la validité du kit avant et après rotation de la clé de la base, la vérification de l’archive et sa restauration dans le second projet. Il vérifie aussi le refus d’écraser une destination non vide et l’absence d’Analytics dans l’application locale. Il n’importe aucune donnée de `.data/`.

Le script affiche le répertoire temporaire et les commandes de nettoyage des volumes de test. En cas d’échec, il laisse ces projets disponibles pour diagnostic ; arrêtez-les avec le fichier d’environnement indiqué avant de relancer. Les commandes `down -v` affichées concernent exclusivement les projets de test créés par ce script. Ne les adaptez pas à une installation contenant vos données.
