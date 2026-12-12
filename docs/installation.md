# Installation avec Docker Compose

Cette distribution installe **l’application complète et Euro-Office sur votre machine**. Le site public Vercel reste une présentation du projet. Les ports Docker sont liés à `127.0.0.1` : cette configuration ne publie pas l’application sur Internet ou le réseau du cabinet.

Pour un domaine de cabinet avec HTTPS, invitations par e-mail et récupération de compte, utilisez [le guide serveur](serveur-cabinet.md).

## Prérequis

- Docker Engine ou Docker Desktop, avec Docker Compose v2 ou supérieur. Le script accepte aussi la commande autonome `docker-compose`.
- macOS, Linux, ou Windows avec Docker Desktop et un terminal **WSL2**. Les scripts s’exécutent dans un shell POSIX, pas directement dans PowerShell.
- Prévoir **6 Go de RAM pour Docker** et **15 Go d’espace libre**, davantage pour les documents et sauvegardes. Euro-Office seul demande au moins 4 Go de RAM ; sa première initialisation peut prendre plusieurs minutes.
- Accès aux sources du dépôt public, à Docker Hub, GHCR et npm pendant la construction. Node.js et npm sont fournis par l’image : aucune installation de Node sur l’hôte n’est nécessaire.
- Images compatibles Linux AMD64 et ARM64. La validation locale est décrite dans le rapport de test, sans prétendre couvrir tous les systèmes.

## Première installation

Le [guide de démarrage](../README.md#lancer) propose une archive légère de la bêta et un clonage de la branche `main` avec Git. Les deux méthodes évitent de télécharger le corpus LEGI.

Si vous utilisez l’archive, téléchargez aussi le fichier `.sha256` dans le même répertoire. Pour la bêta 5, vérifiez l’empreinte avec la commande de votre système.

- **macOS** — `shasum -a 256 -c peritumia-0.1.0-beta.5-source.tar.gz.sha256`
- **Linux ou WSL2** — `sha256sum -c peritumia-0.1.0-beta.5-source.tar.gz.sha256`

Extrayez l’archive uniquement si la commande indique `OK`. Depuis le répertoire extrait ou cloné, lancez les commandes suivantes.

```sh
./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

La première commande crée `.env.docker` (permissions `0600`) avec un secret JWT aléatoire. La seconde construit l’image, démarre les services et attend leurs contrôles de santé. Un second `init` conserve la configuration et le secret existants.

Ouvrez **http://127.0.0.1:8090/app**. Euro-Office est accessible au navigateur sur le port **8091** ; il communique avec l’application via le réseau Compose. Aucune adaptation `host.lima.internal` ou `host.docker.internal` n’est nécessaire.

1. Créez votre compte individuel ou votre cabinet. Aucun compte ni mot de passe n’est préinstallé.
2. L’assistant **Vos premiers pas** s’ouvre : confirmez l’espace individuel ou le cabinet, puis configurez votre IA et choisissez un modèle.
3. Importez ou saisissez votre connexion Openlegi, puis lancez la vérification d’Euro-Office.
4. Créez votre premier document depuis l’assistant, saisissez une phrase, cliquez sur **Enregistrer**, puis exportez en Word et en PDF.

Les connexions peuvent être configurées plus tard. La trame initiale ne nécessite aucun appel IA. **Reprendre plus tard** conserve votre étape ; **Paramètres → Assistant de configuration** permet de rouvrir le parcours. Consultez le [guide des premiers pas](premiers-pas.md) pour les droits des cabinets et les limites des vérifications.

Dans un cabinet, un administrateur configure les accès communs pour ses membres ; dans l’espace individuel, chacun configure les siens. Les secrets ne sont jamais fournis par le dépôt.

## Reprendre les données du pilote local

Lorsqu’aucun compte n’existe et que la base locale contient d’anciens dossiers, l’écran de création demande un **code de reprise du pilote**. Le serveur crée ce code dans le fichier privé `legacy-claim.key` du répertoire de données. Dans une installation Node lancée avec les paramètres par défaut, le propriétaire système peut le lire dans `.data/legacy-claim.key`. Dans une installation Docker utilisant le fichier d’environnement standard, il peut afficher le code dans son terminal privé avec la commande suivante.

```sh
docker compose --env-file .env.docker -f compose.yaml exec -T app cat /data/legacy-claim.key
```

Saisissez le code lors de la création du premier compte. Les dossiers rejoignent son espace personnel. Le serveur consomme le code dans cette opération et supprime le fichier. Si le service redémarre avant la reprise, lisez le nouveau code. Une installation locale vide accepte la création du premier compte sans code de reprise. En mode serveur, le premier compte utilise son code d’installation `SETUP_TOKEN`.

## Configuration et commandes

`.env.docker.example` explique les quatre paramètres. **Ne publiez pas `.env.docker`**, les sauvegardes, ni la sortie de `docker compose config` ou `docker inspect` : ces sorties peuvent révéler le secret partagé.

Pour choisir d’autres ports lors de la création :

```sh
PERITUMIA_APP_PORT=9090 PERITUMIA_OFFICE_PORT=9091 ./scripts/peritumia.sh init
```

Pour une installation distincte, utilisez un autre fichier, un autre nom de projet et des ports libres :

```sh
PERITUMIA_ENV_FILE=.env.autre PERITUMIA_PROJECT=peritumia-autre \
  PERITUMIA_APP_PORT=9090 PERITUMIA_OFFICE_PORT=9091 ./scripts/peritumia.sh init
PERITUMIA_ENV_FILE=.env.autre ./scripts/peritumia.sh up
```

Conservez la même valeur de `PERITUMIA_ENV_FILE` pour toutes les commandes de cette installation. Ne modifiez pas `COMPOSE_PROJECT_NAME` sur une installation existante : ce nom détermine ses volumes.

```sh
./scripts/peritumia.sh status
./scripts/peritumia.sh logs
./scripts/peritumia.sh stop
./scripts/peritumia.sh up
```

Les utilisateurs Docker expérimentés peuvent utiliser `docker compose --env-file .env.docker …`. Le script utilise explicitement `compose.yaml`. L’ancien fichier `compose.euro-office.yaml` reste réservé au développement avec Node sur l’hôte.

## Stockage et sauvegarde

Le volume `<projet>_app-data` contient SQLite et `credentials.key`. La base conserve les comptes, espaces, textes extraits, conversations, documents Word enregistrés, versions et secrets chiffrés. **La base et sa clé doivent toujours être sauvegardées ensemble.** Les données du pilote `.data/` ne sont ni lues ni importées automatiquement par Docker.

Les trois volumes Euro-Office conservent ses données de fonctionnement, ses secrets internes et ses journaux. Ils restent en place lors des mises à jour. Ses caches ne remplacent pas une sauvegarde des documents enregistrés dans Peritumia.

Avant une sauvegarde, faites enregistrer les documents par leurs auteurs et fermer les onglets de l’éditeur. Une saisie non enregistrée et les travaux temporaires ne sont pas garantis dans la sauvegarde.

```sh
./scripts/peritumia.sh backup
# Ou un nouveau dossier de votre choix :
./scripts/peritumia.sh backup /chemin/prive/sauvegarde-2026-10-01
```

Le script arrête d’abord Euro-Office, puis l’application, vérifie l’intégrité SQLite et le déchiffrement des accès, copie les données et redémarre les services qui étaient actifs. Les sessions expirent : reconnectez-vous ensuite. Il ne touche pas aux autres projets Docker.

Le dossier produit contient :

- `data.tar.gz` : la base et sa clé de chiffrement ;
- `compose.env` : la configuration, notamment le secret Euro-Office ;
- `data.sha256` : une empreinte pour détecter une corruption accidentelle ;
- `revision.txt` : la révision Git utilisée (ou `unknown` pour une archive de sources).

**Cette sauvegarde n’est pas chiffrée** : elle contient la clé qui permet de déchiffrer les accès. Conservez-la dans un stockage chiffré, avec accès limité, et copiez-la hors de la machine. L’empreinte seule ne prouve pas l’authenticité d’une sauvegarde. Ne restaurez que vos sauvegardes de confiance. Les modèles OCR, journaux et caches Euro-Office sont recréés, pas archivés. Gardez séparément les originaux des pièces importées individuellement. La sauvegarde SQLite comprend le message et les fichiers originaux des échanges classés depuis un ZIP e-Barreau, les modèles Word publiés ainsi que les relevés, les échéances et le suivi client des dossiers.

## Restaurer dans une installation neuve

Utilisez idéalement la même version des sources que celle indiquée dans `revision.txt`. Créez une configuration distincte pour vérifier la restauration sans remplacer votre installation :

```sh
PERITUMIA_ENV_FILE=.env.restauration PERITUMIA_PROJECT=peritumia-restauration \
  PERITUMIA_APP_PORT=9090 PERITUMIA_OFFICE_PORT=9091 ./scripts/peritumia.sh init
PERITUMIA_ENV_FILE=.env.restauration ./scripts/peritumia.sh restore /chemin/prive/sauvegarde
PERITUMIA_ENV_FILE=.env.restauration ./scripts/peritumia.sh up
```

**Ne lancez pas `up` avant `restore`** : le volume de destination doit être vide. La restauration refuse de remplacer une base existante et refuse les archives contenant autre chose que les deux fichiers attendus. Elle vérifie l’empreinte, SQLite et la clé avant la copie. Elle reprend le secret sauvegardé mais garde les nouveaux ports et le nom du projet.

Connectez-vous avec le compte sauvegardé sur `http://127.0.0.1:9090/app`. Vérifiez vos dossiers et documents, ouvrez un Word dans Euro-Office, exportez-le et vérifiez les connexions IA/Openlegi dans les paramètres. Les anciens cookies et sessions Euro-Office ne sont pas restaurés. Testez régulièrement cette procédure sur des volumes neufs.

## Mettre à jour

Enregistrez et fermez les documents, lisez les notes de version, puis :

```sh
./scripts/peritumia.sh backup
git pull --ff-only
./scripts/peritumia.sh up
```

Le script reconstruit l’application avec les dépendances verrouillées et recrée les conteneurs si nécessaire ; les volumes et `.env.docker` sont conservés. Euro-Office est épinglé par empreinte dans Compose : sa mise à jour se fait lors d’une modification explicite de cette empreinte dans le projet, pas via une image `latest` imprévisible.

Après la mise à jour, vérifiez `status`, la connexion, l’ouverture d’un document et son export. Pour revenir à une version antérieure, utilisez ses sources et restaurez la sauvegarde correspondante **dans un nouveau projet Docker** ; ne démarrez pas une ancienne version sur une base ayant subi une migration plus récente.

N’utilisez pas `docker compose down -v` pour une mise à jour : l’option `-v` supprime définitivement les volumes. `stop` conserve les données. Une réinstallation des conteneurs seule ne constitue pas une réinitialisation des comptes.

## Dépannage et périmètre

- **Port occupé** : changez `APP_PORT` et `OFFICE_PORT` dans votre fichier privé puis relancez `up`. Ouvrez l’adresse exacte annoncée, avec `127.0.0.1`.
- **Euro-Office démarre encore** : consultez `status` et `logs`. Vérifiez la mémoire et l’espace libre de Docker. Le script attend jusqu’à dix minutes ; un échec laisse les volumes disponibles pour diagnostic.
- **Docker Compose introuvable** : activez Docker Desktop ou installez le plugin Compose v2. Le script détecte aussi l’exécutable `docker-compose`.
- **Verrou après interruption brutale** : vérifiez qu’aucune maintenance n’est en cours avant de supprimer le dossier `<fichier-env>.lock` vide.
- **Clé manquante** : restaurez la sauvegarde complète ; générer une nouvelle clé ne récupère pas les anciens accès.
- **Restauration refusée car volume non vide** : choisissez un nouveau projet. Ne supprimez pas vos volumes pour contourner cette protection.

La publication distante avec domaine, HTTPS et récupération de compte utilise le [profil serveur](serveur-cabinet.md), avec une politique de conservation à définir par l’exploitant. Ne remplacez pas les liens de port `127.0.0.1` par `0.0.0.0` pour exposer ce pilote. Vercel Analytics est exclu de la compilation de l’application auto-hébergée ; les requêtes métier ne partent que vers les services configurés par l’utilisateur. Le premier OCR peut télécharger ses modèles de langue.

Références : [ordre de démarrage Compose](https://docs.docker.com/compose/how-tos/startup-order/), [installation et volumes Euro-Office](https://euro-office.github.io/documentation/installation/docker/).

## Reproduire la validation d’installation

Pour les contributeurs disposant de Node.js et des dépendances de développement : `npm ci`, puis `npm run test:docker`. Chrome doit être installé sur macOS ; ailleurs, installer Chromium avec `npx playwright install chromium` ou définir `PLAYWRIGHT_CHROME`.

Ce test crée deux projets Docker avec des volumes neufs et des secrets propres, utilise les ports 18090 à 18093, crée un compte fictif et une clé IA de test (sans appel au fournisseur), édite un document dans le véritable Euro-Office, exporte Word/PDF, sauvegarde, redémarre et restaure dans le second projet. Il vérifie également le refus d’écraser une destination non vide et l’absence d’Analytics dans l’application locale. Aucun fichier `.data/` de votre installation n’est importé.

Le script affiche le répertoire temporaire et les commandes de nettoyage des volumes de test. En cas d’échec, il laisse ces projets disponibles pour diagnostic ; arrêtez-les avec le fichier d’environnement indiqué avant de relancer. Les commandes `down -v` affichées concernent exclusivement les projets de test créés par ce script. Ne les adaptez pas à une installation contenant vos données.
