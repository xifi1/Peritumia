[Peritumia](../../README.md) / [Documentation](../README.md) / Sécurité

# Chiffrer, sauvegarder et récupérer une installation

Ce guide couvre le format de stockage introduit dans la **bêta 6** et les commandes de la **bêta 9**. La [bêta 5](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.5) conserve la base et les archives en clair. Une mise à jour du code ne convertit aucune donnée existante. Utilisez des dossiers fictifs pendant les essais.

**Le kit privé de secours permet de déchiffrer les sauvegardes.** Conservez deux copies contrôlées dans des lieux distincts, hors du serveur, du dépôt et des sauvegardes. Limitez leur accès aux personnes habilitées. Une personne disposant du kit et de l’archive peut lire tous les dossiers, y compris les identifiants de services enregistrés.

## Choisir le mode de démarrage

Les exemples utilisent le [lanceur Docker local](../installation.md). Pour un [serveur de cabinet](../serveur-cabinet.md), suivez le [guide d’exploitation](exploitation.md). Le serveur impose un mode explicite et un emplacement privé hors du projet pour tout nouveau kit. Le démarrage automatique d’un nouveau serveur exige un secret externe. Les exemples locaux avec mode implicite ne s’appliquent qu’au profil local.

| Mode | Sur une installation neuve, après `init` | Conséquence |
| --- | --- | --- |
| Manuel | `./scripts/peritumia.sh up --manual` | Une personne doit fournir une phrase unique et aléatoire après chaque arrêt. À privilégier si la menace inclut le vol de tous les volumes de l’hôte. |
| Automatique | `./scripts/peritumia.sh up` | L’application retrouve une clé aléatoire dans le volume distinct `unlock`. Une copie de ce volume et de `app-data` permet le déchiffrement. |
| Automatique avec secret externe | Exportez `PERITUMIA_MASTER_FILE` dans le terminal avant `up` et chaque commande ultérieure. | L’application lit 32 octets aléatoires bruts dans un fichier fourni par l’exploitant. Le lanceur ajoute [compose.secret.yaml](../../compose.secret.yaml). |

Le secret externe doit se trouver hors du projet, sur un chemin absolu accessible au moteur Docker. Le fichier Compose du secret le monte sur l’application et sur le service de maintenance. Vérifiez que seul le propriétaire peut le lire et que le compte `node` du conteneur y a accès. Un agent de votre gestionnaire de secrets peut déposer le fichier sur un montage en mémoire. Peritumia ne gère ni l’authentification auprès de ce service, ni sa politique de rotation. Remplacer le fichier seul rend la clé précédente inaccessible.

En mode manuel, le lanceur masque la saisie dans le terminal. Utilisez une phrase à forte entropie de 20 à 1 024 octets sur une seule ligne. La phrase transite par l’entrée standard et par un fichier éphémère dans `/dev/shm`, supprimé à la lecture. Après un redémarrage de l’hôte, si le conteneur attend déjà le déverrouillage, lancez `stop` puis `up`. La phrase ne remplace jamais le kit pour restaurer une archive.

Au premier démarrage, le terminal indique le chemin du fichier `*.recovery.key`. Le lanceur utilise par défaut `~/.config/peritumia/recovery/` ou le répertoire de configuration XDG. Pour écrire directement sur un support privé, définissez `PERITUMIA_RECOVERY_FILE` avec un **nouveau nom de fichier** avant la création ou le renouvellement du kit. Les secrets fournis sur disque doivent être des fichiers privés, sans lien, avec des droits `0400` ou `0600`.

## Migrer une base en clair

1. Faites enregistrer les documents et fermez les sessions d’édition. Avec l’ancienne version, créez une sauvegarde sur un support chiffré. Conservez la base et la clé historique `credentials.key` ensemble. Vérifiez la restauration avant de poursuivre.
2. Préférez la [migration d’une copie dans un projet isolé](../installation.md#migrer-depuis-la-bêta-5). Pour une archive `data.tar.gz`, utilisez d’abord le lanceur de la bêta 5 pour restaurer la copie. Arrêtez l’ancienne version. Sélectionnez son fichier de configuration avec `PERITUMIA_ENV_FILE` et contrôlez le nom du projet cible.
3. Prévoyez l’espace pour la base d’origine, la nouvelle base et les fichiers temporaires. Déplacez les copies `before-accounts-*.sqlite` en clair vers un coffre chiffré. En présence d’un journal SQLite, rouvrez la copie avec l’ancienne version et fermez-la proprement. Ne supprimez pas les journaux à la main.
4. Depuis les nouvelles sources, adaptez les chemins et exécutez les commandes suivantes. Omettez `--manual` pour le mode automatique.

```sh
export PERITUMIA_ENV_FILE=/chemin/prive/reprise.env
PERITUMIA_RECOVERY_FILE=/support/prive/reprise.recovery.key ./scripts/peritumia.sh migrate --manual
./scripts/peritumia.sh verify
./scripts/peritumia.sh recovery-check /support/prive/reprise.recovery.key
./scripts/peritumia.sh up
```

La conversion compare le schéma et les lignes, vérifie l’intégrité, relit les identifiants et contrôle les deux moyens de déverrouillage. Elle prépare la nouvelle base sur le même système de fichiers puis la publie par renommage. La clé historique rejoint la base chiffrée et le fichier `credentials.key` est retiré après la bascule. L’opération n’efface pas de manière sûre les anciens blocs sur disque, les instantanés ou les précédentes sauvegardes.

Contrôlez un compte, un dossier, ses pièces, les versions Word et un export PDF avant d’adopter la copie. Pour revenir en arrière, utilisez la sauvegarde d’origine dans l’environnement de l’ancienne version. Ne lancez jamais l’ancien logiciel sur une base convertie.

## Sauvegarder et tester une restauration

Dans **Paramètres → Sécurité**, l’administrateur peut consulter le mode actif, la dernière rotation et l’empreinte publique du kit. Comparez l’empreinte complète avec celle relevée lors de la création. L’assistant de récupération explique les opérations. Aucune clé privée ne passe par le navigateur.

Sur l’installation source, attendez la fin des enregistrements Word. La sauvegarde interrompt temporairement les services actifs et tente de les redémarrer à la fin.

```sh
./scripts/peritumia.sh backup /archives/cabinet-001
```

Le dossier neuf contient uniquement `data.ptbackup`. Conservez séparément les paramètres de déploiement, les originaux externes et les secrets de configuration. Notez la date, la provenance, la version de Peritumia et l’empreinte du kit dans un registre indépendant. Une archive ancienne authentique peut toujours être présentée comme une sauvegarde récente.

Sur un hôte de confiance, préparez un [projet vierge](../installation.md#restaurer-dans-une-installation-neuve) avec son propre fichier de configuration et un nom distinct. Effectuez la restauration avant le premier `up`.

```sh
./scripts/peritumia.sh init
./scripts/peritumia.sh check-backup /archives/cabinet-001 /support/prive/reprise.recovery.key
./scripts/peritumia.sh restore /archives/cabinet-001 /support/prive/reprise.recovery.key --manual
./scripts/peritumia.sh verify
./scripts/peritumia.sh up
```

`check-backup` vérifie le kit, l’authenticité et le contenu sans installer la base. `restore` refuse un volume occupé, génère une nouvelle clé de base et conserve le kit associé à l’archive. Spécifiez `--manual` pour définir une nouvelle phrase ou `--automatic` pour permettre un redémarrage autonome. Ce choix est obligatoire pour une archive issue du mode manuel. Prévoyez de l’espace pour deux copies temporaires de la base sur la destination. Remettez le kit hors ligne après vérification.

Gardez la copie isolée jusqu’au contrôle des [fichiers originaux](../installation.md#stockage-et-sauvegarde) et des [retraits d’accès intervenus depuis la sauvegarde](../installation.md#contrôler-les-accès-après-restauration). Le renouvellement de la clé de la base ne retire pas les droits enregistrés dans le cliché.

## Récupérer l’accès et renouveler les clés

Arrêtez l’application avant ces opérations. Vérifiez une sauvegarde récente si vous disposez toujours d’un accès. Le tableau donne les commandes du lanceur Docker local.

| Situation | Commande après `./scripts/peritumia.sh stop` |
| --- | --- |
| Vérifier le kit associé à la base actuelle | `./scripts/peritumia.sh recovery-check /support/kit.recovery.key` |
| Phrase perdue ou clé de démarrage indisponible, base et enveloppe intactes | `./scripts/peritumia.sh recover /support/kit.recovery.key --manual` |
| Renouveler la clé des pages sans changer le kit | `./scripts/peritumia.sh rotate-key` |
| Remplacer le kit perdu ou compromis si la base s’ouvre encore | `PERITUMIA_RECOVERY_FILE=/support/nouveau.recovery.key ./scripts/peritumia.sh rotate-recovery` |
| Exiger une phrase après chaque arrêt | `./scripts/peritumia.sh change-mode --manual` |
| Autoriser le démarrage automatique en fournissant la phrase actuelle | `./scripts/peritumia.sh change-mode --automatic` |

Pour renouveler une phrase, utilisez `recover` avec le kit et `--manual`. Pour passer à un nouveau secret externe, configurez le nouveau fichier puis utilisez `recover` avec `--automatic`. Une rotation de la clé de base conserve le secret externe fourni par l’exploitant. Ces opérations réécrivent une copie chiffrée, ce qui requiert de l’espace et du temps proportionnels à la taille de la base.

Après chaque changement, lancez `verify`, puis `recovery-check` avec le bon kit. Redémarrez avec `up` et créez une nouvelle sauvegarde. Testez sa restauration sur une installation isolée. Les archives antérieures à `rotate-recovery` restent accessibles avec leur ancien kit. En cas de compromission, réévaluez les anciennes copies et renouvelez également les identifiants des services concernés.

Si le kit et l’accès local sont tous deux perdus, Peritumia ne dispose d’aucune clé universelle. Si le fichier `keyring-*.json` associé à la base manque, restaurez une archive complète. En cas d’interruption, préservez les fichiers en place et comparez les empreintes des kits avant de reprendre une opération. Un fichier de secours créé juste avant une erreur ne prouve pas que la bascule a eu lieu.

## Utilisation directe avec Node.js

Suivez les [prérequis de compilation](../developpement.md#développement-avec-node-sur-lhôte). Arrêtez le processus de l’API avant la maintenance. Utilisez `npm run db --` suivi du nom de la commande et de ses arguments. Le dossier par défaut est `.data`, modifiable avec `DATA_DIR`. Le déverrouillage automatique utilise `~/.config/peritumia/unlock/`, `PERITUMIA_KEY_DIR` ou le fichier externe `PERITUMIA_MASTER_FILE`. Gardez les chemins de secrets hors du dossier de données et hors du projet.

```sh
export PERITUMIA_PASSPHRASE_FILE=/support/prive/phrase.key
export PERITUMIA_RECOVERY_FILE=/support/prive/kit.recovery.key
npm run db -- state
npm run db -- migrate --manual
npm run db -- verify
npm run db -- recovery-check /support/prive/kit.recovery.key
npm run db -- backup /archives/cabinet-002
npm run db -- check-backup /archives/cabinet-002 /support/prive/kit.recovery.key
```

Avant l’exemple en mode manuel, fournissez `PERITUMIA_PASSPHRASE_FILE` dans le terminal avec le chemin d’un fichier temporaire privé contenant la phrase. Pour une base neuve, remplacez `migrate` par `init`. Le fichier doit être disponible lors du démarrage du serveur Node et pour les opérations qui demandent la phrase. Sa présence peut aussi sélectionner le mode manuel lors d’une création. Retirez-le après usage. Ne placez aucune valeur secrète dans les arguments ou dans Git.

## Ce que couvre le chiffrement

- **Base.** [SQLCipher Community 4.21.0](https://www.zetetic.net/sqlcipher/design/) chiffre les pages avec AES-256-CBC et les authentifie avec HMAC-SHA-512. Le pilote compile les fichiers temporaires SQLite en mémoire. La clé de 32 octets est aléatoire. La base contient aussi les clés d’authentification des archives et de protection des accès aux services.
- **Déverrouillage local.** Une enveloppe AES-256-GCM protège la clé de base. En mode manuel, scrypt dérive la clé à partir de la phrase et d’un sel de 16 octets propre à la base, avec `N=131072`, `r=8` et `p=1`. Une phrase faible reste exposée aux essais hors ligne.
- **Secours hybride.** Une seconde enveloppe permet la récupération hors ligne. La suite HPKE associe ML-KEM-1024 et P-384 avec HKDF-SHA-384 et AES-256-GCM. L’empreinte publique utilise SHA-384. [Le NIST a normalisé ML-KEM dans FIPS 203](https://csrc.nist.gov/pubs/fips/203/final). La [spécification hybride HPKE de l’IETF](https://datatracker.ietf.org/doc/draft-ietf-hpke-pq/) reste un projet et les interfaces cryptographiques correspondantes de Node sont expérimentales. Les formats sont versionnés et une suite inconnue est refusée. Conservez une version compatible et vérifiez les restaurations avant toute mise à niveau.
- **Archive.** Le format `PTBACK01` chiffre la base SQLCipher et son enveloppe de secours avec une clé aléatoire indépendante protégée par HPKE. Il emploie AES-256-GCM et un HMAC-SHA-384 distinct. La limite par archive est de 64 Gio moins 32 octets de contenu interne, manifeste inclus. Le format révèle la taille, la date et l’empreinte du destinataire. Une personne qui possède la clé d’authentification peut produire une archive valide.
- **Limites.** Le serveur a accès aux données pendant l’utilisation. La protection au repos ne couvre ni un hôte compromis, ni les fichiers exportés, ni le trafic réseau, ni les données envoyées aux fournisseurs. Le corpus LEGI public utilise SQLite ordinaire. Chiffrez le disque, le swap, les instantanés et les [volumes d’Euro-Office](office-storage.md). Ce mécanisme n’a fait l’objet d’aucun audit cryptographique indépendant ni d’une certification.

## Vérifications du 12 décembre 2026

Les essais sur données fictives ont utilisé macOS ARM64, Node 24 et 26, puis Docker sous Linux ARM64. L’exercice de migration est parti du serveur du tag `v0.1.0-beta.5` avec un compte, un brouillon et une clé de fournisseur fictive. La reconnexion, le contenu enregistré et l’accès simulé ont été vérifiés après conversion, puis après rotation et restauration.

| Contrôle reproductible | Résultat attendu |
| --- | --- |
| `npm test` | Ouverture avec la bonne clé, refus des archives modifiées et des migrations incompatibles, récupération après perte de la clé locale. |
| `npm run test:docker` | Réouverture et export du document modifié dans Euro-Office après restauration dans un deuxième projet. L’empreinte publique reste identique et la clé de base est renouvelée. |
| `npm run test:server` | Parcours HTTPS, vérification des comptes, invitation SMTP sur un serveur de test, modification Word et récupération mobile. |

Un essai distinct du lanceur Docker a vérifié le redémarrage manuel, le montage d’un secret externe, la rotation et le retour au mode manuel. Les essais ne couvrent pas les supports de production, la limite de taille d’une archive ni un disque LUKS réel. Le contrôle Linux des volumes a été vérifié sur des configurations simulées.
