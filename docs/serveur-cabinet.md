# Installer Peritumia sur le serveur d’un cabinet

Cette installation utilise **les domaines et la messagerie choisis par chaque exploitant**. Aucun domaine Peritumia, compte SMTP ou accès IA/Openlegi n’est fourni. Le mode serveur utilise `compose.server.yaml` et le script `peritumia-server.sh`. Le profil [local](installation.md) reste réservé à la boucle locale.

Réservez les versions candidates aux essais sur données fictives. Pour [passer de la RC4 à la RC5](rc5.md#passer-de-la-rc4-à-la-rc5) ou [de la RC3 à la RC4](rc4.md#passer-de-la-rc3-à-la-rc4), répétez la mise à niveau et le retour arrière sur une copie isolée. Avant toute [mise à jour](#exploitation-mises-à-jour-et-sauvegardes), sauvegardez et testez la restauration. Conservez les volumes, le nom DNS de l’application et le kit de secours de votre installation chiffrée.

Si vous venez de la bêta 6, préparez avec les membres du cabinet le [passage aux clés d’accès obligatoire depuis la bêta 7](beta7.md#avant-de-changer-de-version). Pour la [bêta 5](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.5/docs/serveur-cabinet.md), les dossiers et les sauvegardes restent en clair. Si vous avez déjà une archive, consultez la [migration](#migrer-un-cabinet-depuis-la-bêta-5) ou la [restauration](#restaurer-une-sauvegarde-chiffrée) avant le premier démarrage.

## Prérequis

- Un serveur Linux AMD64 ou ARM64 avec Docker et Compose v2 récent. Pour l’image Docker Hub, nous recommandons **Compose 2.24.4 ou plus récent**. Pour dimensionner un premier essai avec l’antivirus, nous conseillons 10 Go de RAM et 20 Go libres. Mesurez la charge réelle des imports et de l’éditeur. Prévoyez de l’espace supplémentaire pour les copies de migration et de restauration.
- Pour la **RC5**, prévoyez les [accès nécessaires à la construction locale](installation.md#prérequis). Pour ClamAV et Caddy, ajoutez `www.clamav.net`, `static.crates.io`, les dépôts Alpine, `proxy.golang.org` et `sum.golang.org`. Pour la **RC4**, conservez les [prérequis du tag publié](https://github.com/xifi1/Peritumia/blob/v0.1.0-rc.4/docs/serveur-cabinet.md#prérequis).
- Un stockage Docker chiffré, y compris la [base interne d’Euro-Office](rc5.md#stockage-de-léditeur) et les volumes, un stockage distant pour les sauvegardes et un coffre séparé hors serveur pour le kit de secours. Désignez les personnes habilitées à lancer une récupération.
- Deux noms DNS distincts, par exemple `juridique.votre-cabinet.fr` et `office.votre-cabinet.fr`, avec des enregistrements A et, si utilisé, AAAA pointant vers le serveur. Ne publiez pas d’AAAA vers une machine inaccessible.
- Les ports entrants TCP **80 et 443**, et éventuellement UDP 443 pour HTTP/3. Seul Caddy les publie. Express et Euro-Office restent sur le réseau interne.
- Un service SMTP autorisant l’expéditeur choisi. Configurez les enregistrements SPF/DKIM/DMARC selon sa documentation. Les sorties vers SMTP, les autorités de certificats, les mises à jour ClamAV et les services IA/MCP choisis doivent être autorisées selon la [matrice des flux](security/exploitation.md).
- Ce profil prévoit **un seul proxy Caddy directement exposé**, sans CDN ou proxy intermédiaire. Ne publiez pas le port 3001 : l’application fait confiance à un seul saut proxy, dont Caddy remplace les en-têtes transmis par le client.

Pour un réseau privé sans DNS public ni ports accessibles à l’autorité de certification, utilisez un VPN et une infrastructure TLS adaptée. Le profil automatique fourni ne configure pas les challenges DNS ni votre autorité privée.

## Configurer l’installation

Le démarrage attend que les signatures ClamAV datent de moins de sept jours. Au premier lancement, FreshClam peut devoir actualiser celles de l’image. Si le service reste indisponible, contrôlez l’heure du serveur, l’accès au miroir et les journaux de `scanner-updates`. Conservez le contrôle d’âge du moteur.

En cas d’extraction privée de l’archive, vérifiez que les services peuvent lire les fichiers publics montés directement depuis l’hôte (`deploy/clamd.conf`, `deploy/freshclam.conf` et `deploy/Caddyfile`). Conservez les droits privés des fichiers de configuration contenant des secrets.

Sur un serveur neuf, choisissez le kit ou les sources de la RC5.

- **Kit Compose RC5.** Vérifiez la [version et l’empreinte de l’image](docker-hub.md) puis exécutez `./scripts/peritumia-server.sh init --docker-hub` depuis le kit.
- **Sources du tag RC5.** Vérifiez [l’archive](rc5.md#essayer-la-rc5-depuis-les-sources) puis la version `0.1.0-rc.5` dans `package.json`. Laissez `PERITUMIA_APP_IMAGE` indéfinie et lancez `./scripts/peritumia-server.sh init`. Dans cette archive, `--docker-hub` sélectionne encore la RC4.

Pour rester sur la RC4 avec le [kit Compose RC4](docker-hub.md#retrouver-la-rc4), vérifiez la version et l’empreinte, puis lancez `./scripts/peritumia-server.sh init --docker-hub` sur un serveur neuf.

Pour **construire depuis les sources** sur un serveur neuf, placez-vous à la racine des [sources du tag RC4](rc4.md#essayer-la-rc4-depuis-les-sources). Vérifiez que `PERITUMIA_APP_IMAGE` est absente de votre environnement. Lancez la commande suivante sans l’option `--docker-hub`.

```sh
./scripts/peritumia-server.sh init
```

Dans les sources du tag `v0.1.0-rc.4`, l’option `--docker-hub` sélectionne la [RC3](docker-hub.md#retrouver-la-rc3). Dans les sources du tag `v0.1.0-rc.3`, l’option `--docker-hub` sélectionne la [RC2](docker-hub.md#retrouver-la-rc2). Dans les sources du tag `v0.1.0-rc.2`, l’option `--docker-hub` sélectionne la **RC1**. Pour réinstaller celle-ci, utilisez le [kit Compose RC1](docker-hub.md#retrouver-la-rc1) et son empreinte.

La commande crée `.env.server` avec des permissions `0600`, un secret Euro-Office et un **code d’installation aléatoire** `SETUP_TOKEN`. Pour un autre projet, exportez un chemin absolu distinct dans `PERITUMIA_ENV_FILE` avant `init` et conservez ce réglage pour les commandes du projet. Ouvrez le fichier sur le serveur et remplacez les valeurs d’exemple.

| Paramètre | Valeur à fournir |
| --- | --- |
| `COMPOSE_PROJECT_NAME` | Nom unique de l’installation, à conserver ensuite pour retrouver ses volumes. |
| `PERITUMIA_APP_IMAGE` | Référence complète de l’image enregistrée à l’initialisation en mode Docker Hub. Conservez-la jusqu’à la prochaine mise à jour vérifiée. |
| `APP_DOMAIN` | Nom DNS de l’application, sans `https://`, port, chemin ou slash. |
| `OFFICE_DOMAIN` | Nom DNS distinct de l’éditeur, de préférence sous le même domaine du cabinet. |
| `ACME_EMAIL` | Adresse de l’exploitant pour la gestion des certificats. |
| `EURO_OFFICE_JWT_SECRET` | Secret généré, commun aux deux conteneurs ; ne pas remplacer sur une installation existante sans procédure de maintenance. |
| `SETUP_TOKEN` | Code généré pour autoriser le tout premier compte. Il ne permet pas de créer d’autres comptes ensuite. |
| `SMTP_HOST`, `SMTP_PORT` | Serveur et port de messagerie. |
| `SMTP_TLS` | `starttls` (habituellement port 587) ou `implicit` (habituellement port 465). TLS avec certificat vérifié est obligatoire. |
| `SMTP_FROM` | Adresse d’expédition complète autorisée par votre service. |
| `SMTP_USER`, `SMTP_PASSWORD` | Identifiants SMTP, ou tous deux vides uniquement si votre relais autorise explicitement cette installation sans authentification. |
| `OPENLEGI_ALLOWED_ENDPOINTS` | Origines HTTPS Openlegi et adresses IP de destination autorisées, séparées par des virgules. Une valeur vide bloque les connexions MCP de tous les espaces, y compris les espaces personnels et les configurations existantes. |
| `AI_ALLOWED_ORIGINS` | Origines autorisées pour Ollama et Open WebUI, séparées par des virgules. |
| `PERITUMIA_BACKUP_MAX_HOURS` | Seuil de retard de la sauvegarde, 24 heures par défaut. |
| `PERITUMIA_CSP_MODE` | `enforce` par défaut. Réserver `report` au diagnostic temporaire sur données fictives. |
| `PERITUMIA_SYSLOG_HOST`, `PERITUMIA_SYSLOG_CA`, `PERITUMIA_SYSLOG_CERT`, `PERITUMIA_SYSLOG_KEY` | Collecteur TLS facultatif. Voir [le guide d’exploitation](security/exploitation.md). |

Pour autoriser un connecteur de recherche, demandez à votre prestataire son origine HTTPS et une adresse IP stable. Par exemple, la valeur fictive `https://mcp.cabinet.example=192.0.2.10` associe cette origine à une IP de documentation. Remplacez les deux avant usage. Pour IPv6, inscrivez l’adresse après le signe égal sans crochets. Le serveur contacte directement cette IP et vérifie le certificat TLS pour le nom d’hôte d’origine. Un port personnalisé fait partie de l’origine. Le service MCP doit respecter la négociation HTTP sans compression (`Accept-Encoding: identity`). Le chemin du service et les identifiants sont saisis dans les paramètres de l’espace. Une modification de l’adresse par le prestataire nécessite une mise à jour de la configuration puis un redémarrage de l’application. Limitez également les règles de sortie du conteneur aux adresses et ports des services utilisés.

Sur un poste local, le comportement habituel autorise HTTPS et HTTP en boucle locale. Définir `OPENLEGI_ALLOWED_ENDPOINTS` permet d’y appliquer la même politique de destinations HTTPS épinglées.

Pour une valeur contenant `$`, espaces ou caractères spéciaux, utilisez les règles des fichiers `.env` de Docker Compose, notamment les guillemets simples pour une valeur littérale. Ne publiez ni `.env.server`, ni `docker compose config`, ni `docker inspect` : ces sorties peuvent contenir des secrets. Le mot de passe SMTP n’est jamais envoyé au navigateur.

Vérifiez la configuration avant de démarrer.

```sh
./scripts/peritumia-server.sh check
```

`check` prépare l’application et construit le proxy, valide les origines HTTPS, teste la connexion et l’authentification SMTP/TLS **sans envoyer d’e-mail**, puis valide le Caddyfile. Pour une restauration, passez maintenant à la [procédure sur un volume vide](#restaurer-une-sauvegarde-chiffrée).

## Démarrer une installation neuve

Indiquez un nom de fichier neuf sur un support privé chiffré, amovible et distinct de la destination des sauvegardes. Vérifiez le montage avant d’utiliser ce chemin. Le lanceur contrôle que le dossier existe hors du projet. Il ne peut pas prouver son emplacement physique.

```sh
export PERITUMIA_RECOVERY_FILE=/support-prive/installation.recovery.key
```

Choisissez le mode de déverrouillage **avant le premier démarrage**.

- Pour exiger l’intervention d’un exploitant au démarrage, utilisez `./scripts/peritumia-server.sh up --manual`. Choisissez dans le terminal une phrase secrète de 20 à 1 024 octets, indépendante des mots de passe des comptes.
- Pour permettre un redémarrage sans intervention, exportez `PERITUMIA_MASTER_FILE` avec le chemin absolu de la [clé de démarrage externe](installation.md#clé-de-démarrage-externe) de 32 octets bruts fournie par votre gestionnaire de secrets. Excluez cette clé des copies du serveur. Utilisez `./scripts/peritumia-server.sh up --automatic`. Gardez la variable définie pour toutes les opérations de cette installation.

Le lanceur crée la base SQLCipher et indique le chemin du fichier de secours dans le terminal. Vérifiez le kit à l’arrêt, démontez son support et placez-le dans le coffre hors ligne. Une installation existante peut toujours redémarrer avec `up` sans option. Si elle utilisait la clé de volume locale de la bêta 6, planifiez la transition en mode manuel avant de réunir les volumes dans un instantané. Vérifiez ensuite le kit et la restauration. Le [guide de chiffrement](security/chiffrement.md) explique comment conserver et tester les moyens de récupération sans transmettre de secret au navigateur.

`up` vérifie le SMTP, démarre le scanner et son service de mises à jour, attend le service documentaire, l’application et Euro-Office, puis démarre Caddy. Les certificats sont obtenus et renouvelés automatiquement lorsque le DNS et les ports permettent la validation. Contrôlez `./scripts/peritumia-server.sh status` et les messages effectivement reçus, y compris les indésirables. En mode manuel, après un redémarrage de l’hôte, arrêtez les conteneurs avec `./scripts/peritumia-server.sh stop` puis lancez `./scripts/peritumia-server.sh up` pour saisir la phrase.

Ouvrez **`https://votre-APP_DOMAIN/app`**. Contrôlez la validité du certificat sur les deux domaines. Caddy conserve les certificats dans des volumes dédiés. `status` ne garantit pas à lui seul leur délivrance ; les erreurs ACME apparaissent dans `logs`.

## Premier compte et invitations

1. Sur la page de connexion, choisissez **Créer un compte**. Renseignez votre identité, votre adresse e-mail, un mot de passe d’au moins 15 caractères, le nom du cabinet et le `SETUP_TOKEN` lu dans le fichier privé du serveur.
2. Ouvrez l’e-mail reçu et cliquez sur **Confirmer mon adresse e-mail**. Le lien expire après 24 heures ; la consultation du lien seule ne le consomme pas.
3. Reconnectez-vous dans le même navigateur sous dix minutes et enregistrez une clé d’accès WebAuthn. Tous les comptes du serveur doivent présenter un second facteur. Inscrivez un deuxième authentificateur indépendant et vérifiez-le avant de continuer. Suivez les [consignes de secours des comptes](security/comptes.md). Configurez ensuite les clés IA et Openlegi du cabinet.
4. Dans **Paramètres → Compte & équipe**, saisissez l’adresse et le rôle du membre puis **Envoyer l’invitation par e-mail**. Un lien personnel valable 7 jours est confié au service SMTP ; aucun token n’est retourné à l’administrateur dans ce mode.
5. Le destinataire crée son compte depuis ce lien ou l’accepte avec un compte existant de la même adresse. Une invitation ne peut être utilisée qu’une fois. **Révoquer l’invitation** bloque le lien. Pour renvoyer, créez une nouvelle invitation pour la même adresse : elle remplace la précédente.

Après le premier compte, l’inscription libre est fermée en mode serveur. Les invitations administrateur/éditeur/lecteur et les contrôles de dossiers restent appliqués côté serveur. Après une migration, les comptes issus d’une invitation remise manuellement et les anciennes validations dont la provenance est inconnue doivent confirmer leur adresse par messagerie. Utilisez **Renvoyer le lien de vérification** à la connexion. Les preuves enregistrées par une confirmation, une récupération ou une invitation envoyée par SMTP sont conservées.

## Récupérer un compte

**Mot de passe oublié ?** envoie un lien valable **30 minutes** à l’adresse du compte. La réponse à l’écran reste la même si l’adresse est inconnue. Les demandes sont limitées par adresse et par origine réseau ; ces compteurs sont persistants et expirent après 15 minutes.

Le formulaire demande deux fois le nouveau mot de passe de 15 caractères minimum. Cette procédure ne désactive aucune clé d’accès. La validation consomme le lien, annule les autres liens du compte et ferme toutes ses sessions, y compris les capacités d’accès à un éditeur déjà ouvert. Reconnectez-vous ensuite. Un changement du mot de passe depuis les paramètres annule également les liens précédents.

Les jetons sont aléatoires. Seules leurs empreintes sont conservées dans la base SQLCipher. Les liens envoyés utilisent un fragment d’URL retiré de la barre d’adresse après lecture. Aucun mot de passe n’est envoyé par e-mail. Gardez ces jetons et ces liens privés.

La récupération d’un **compte** par e-mail est indépendante de la récupération de la **base**. Le code d’installation, un mot de passe de compte et les liens SMTP ne déverrouillent aucune sauvegarde.

Si l’adresse de messagerie n’est plus accessible ou si SMTP est en panne, cette procédure ne contourne pas l’accès à la boîte. L’exploitant doit rétablir sa messagerie et sa configuration ou suivre sa procédure de restauration ; aucun compte de secours ou mot de passe universel n’existe.

## Migrer un cabinet depuis la bêta 5

Le lanceur refuse de démarrer une base en clair. Organisez une fenêtre de maintenance, faites enregistrer les documents et suspendez les saisies. Avec le **lanceur de la bêta 5** dans son répertoire d’origine, créez une sauvegarde dans un dossier neuf sur un stockage chiffré, puis arrêtez la source pour la bascule.

```sh
./scripts/peritumia-server.sh backup /chemin/prive/archive-beta5
./scripts/peritumia-server.sh stop
```

Si vous possédez déjà l’archive, vérifiez sa date et sa provenance. Conservez le dossier complet, notamment `data.tar.gz`, `compose.env` et `data.sha256`. Il peut contenir les identifiants SMTP et le code d’installation.

1. Sur un hôte de confiance isolé, suivez la [procédure de migration sur une copie](installation.md#migrer-depuis-la-bêta-5). Restaurez le dossier avec la **bêta 5** sur un volume neuf, sans démarrer le service. Conservez le même projet de reprise pour la conversion avec `migrate` dans les nouvelles sources.
2. Sur cette copie, après `verify` et `recovery-check`, vous pouvez lancer directement `./scripts/peritumia.sh backup /chemin/prive/cabinet-migre` depuis les nouvelles sources, avant tout `up`. La base du cabinet n’a pas à être ouverte dans le profil local. Conservez le kit généré lors de la migration, séparément de cette nouvelle archive.
3. Sur la destination, suivez la procédure ci-dessous avec le **profil serveur**, un fichier d’environnement propre et un nom de projet inédit. Ne réutilisez jamais les volumes de l’installation d’origine pour cet essai.

Vérifiez les adresses et les droits des comptes avant la mise en service, en particulier lors du transfert d’une installation locale vers un serveur. Les comptes sans preuve de contrôle de leur boîte doivent confirmer leur adresse. Ne publiez pas une installation comportant une adresse historique erronée.

## Exploitation, mises à jour et sauvegardes

Avec une base déjà chiffrée, programmez une interruption brève. Faites enregistrer les documents et fermer les éditeurs. Choisissez un dossier neuf.

```sh
./scripts/peritumia-server.sh backup /chemin/prive/sauvegarde
./scripts/peritumia-server.sh status
```

Le script arrête le proxy, Euro-Office et l’application, vérifie la base puis tente de relancer les services précédemment actifs. Le mode manuel nécessite la phrase de démarrage. Contrôlez la disponibilité du service après chaque opération.

- Copiez **`data.ptbackup`** hors du serveur. L’archive chiffrée et authentifiée contient la base SQLCipher et son enveloppe de récupération. Notez la date, la provenance, la révision des sources et l’empreinte publique du kit dans un registre indépendant.
- Conservez séparément et sous protection **`.env.server`**, les réglages DNS, le secret Euro-Office et les identifiants SMTP. Ces éléments, les volumes Caddy et Euro-Office, la clé de démarrage et le kit privé sont exclus de la sauvegarde. Consultez le [périmètre détaillé](installation.md#stockage-et-sauvegarde).
- Conservez les originaux des pièces importées uniquement sous forme de texte. Une empreinte permet de vérifier un fichier retrouvé. Elle ne contient pas les octets du fichier.
- Vérifiez régulièrement la restauration sur une destination isolée. Testez aussi la délivrance d’une invitation fictive vers une boîte que vous contrôlez. Évitez les envois réels et les tâches de veille externes sur une copie de travail.

Pour une mise à jour, vérifiez la sauvegarde et testez sa restauration avant de poursuivre. Suspendez les saisies jusqu’à la fin des contrôles. Avec le lanceur actuel, arrêtez le serveur.

```sh
./scripts/peritumia-server.sh stop
```

Dans un clonage Git, exécutez `git pull --ff-only`. Avec une archive, vérifiez son empreinte avant de l’extraire dans un nouveau dossier et reprenez le fichier privé existant. **Gardez le même projet Compose, ses volumes, ses domaines, son mode de déverrouillage et ses secrets. Ne relancez pas `init`.** Adaptez les commandes au chemin du fichier privé et aux éventuels fichiers Compose supplémentaires pour les secrets et la collecte des journaux.

- **Image Docker Hub.** Pour changer de version ou passer des sources à l’image avec un lanceur compatible, vérifiez la [référence de la version cible](docker-hub.md). Modifiez ou ajoutez une seule ligne `PERITUMIA_APP_IMAGE` dans `.env.server` avec cette référence complète. Le changement de version reste manuel. Pour les RC4 et RC5, [reconstruisez les services auxiliaires](security/images.md#corriger-et-revérifier) avec `docker compose --env-file .env.server -f compose.server.yaml build --pull --no-cache editor scanner-updates proxy` avant de lancer `check`. Le lanceur récupère l’image de `app` si nécessaire.
- **Construction depuis les sources.** Si `PERITUMIA_APP_IMAGE` est absent et que vous souhaitez conserver ce mode, reconstruisez les quatre images sans cache.

```sh
# Uniquement pour la construction depuis les sources
docker compose --env-file .env.server -f compose.server.yaml build --pull --no-cache app editor scanner-updates proxy
```

Dans les deux cas, contrôlez la configuration et redémarrez.

```sh
./scripts/peritumia-server.sh check
./scripts/peritumia-server.sh up
./scripts/peritumia-server.sh status
```

Testez la connexion, la consultation d’un dossier et l’export d’un document. Consultez `./scripts/peritumia-server.sh logs` en cas d’erreur. Un retour à une version antérieure nécessite ses sources et sa propre sauvegarde dans un autre projet.

## Restaurer une sauvegarde chiffrée

Sur la destination, utilisez une version compatible avec la sauvegarde. Depuis un terminal dédié, [créez la configuration d’un nouveau projet](#configurer-linstallation) et renseignez les domaines, les listes de destinations autorisées et le SMTP. Contrôlez que le fichier d’environnement sélectionne des volumes vides et que le serveur d’origine ne peut pas être modifié par ces commandes.

**Ne lancez pas `up` avant la restauration.** Présentez le kit correspondant à l’archive sur cet hôte de confiance. Faites d’abord les contrôles suivants.

```sh
./scripts/peritumia-server.sh check
./scripts/peritumia-server.sh check-backup /chemin/prive/sauvegarde /support/kit.recovery.key
```

Comparez la date et l’empreinte annoncées au registre indépendant. Une archive ancienne peut rester valide. Si les contrôles réussissent, lancez la restauration sur le volume vide.

```sh
./scripts/peritumia-server.sh restore /chemin/prive/sauvegarde /support/kit.recovery.key --manual
./scripts/peritumia-server.sh verify
```

Avec `--manual`, fournissez une nouvelle phrase de démarrage. Pour autoriser le démarrage automatique, fournissez la clé externe et choisissez `--automatic`. Le profil serveur impose ce choix explicite quelle que soit l’origine de l’archive. Une base existante ne sera pas remplacée. La destination conserve sa configuration, y compris son secret Euro-Office. Retirez le kit du serveur après utilisation.

Les clés d’accès sont liées au nom DNS de l’application. Conservez `APP_DOMAIN` pour une reprise de service. Pour tester une restauration complète, utilisez une infrastructure isolée, un DNS de test privé, des certificats adaptés et un relais SMTP fictif. Ne modifiez pas le DNS de production pendant cet exercice. Démarrez avec `./scripts/peritumia-server.sh up` puis contrôlez les certificats, la reconnexion, les rôles, les dossiers, les originaux rattachés, l’éditeur et les exports. Les certificats Caddy peuvent être réémis par ACME selon les limites de l’autorité.

Avant de rouvrir le service, [réappliquez les révocations postérieures au cliché](installation.md#contrôler-les-accès-après-restauration) et contrôlez les refus après redémarrage. Chronométrez la reprise jusqu’à l’utilisation du cabinet. La [fiche de recette RC5](recette-rc5.md) distingue la restauration de la base du rétablissement du service complet.

## Récupérer ou renouveler les clés

Un administrateur de l’espace peut lire l’empreinte du kit actuel dans **Paramètres → Sécurité**. Planifiez l’interruption, fermez les documents et vérifiez le kit sur le serveur de confiance.

```sh
./scripts/peritumia-server.sh stop
./scripts/peritumia-server.sh recovery-check /support/kit.recovery.key
```

Pour un simple contrôle, retirez le kit puis relancez `./scripts/peritumia-server.sh up`. En cas de perte de l’accès de démarrage, consultez la [procédure de secours](security/chiffrement.md) avant `recover`. La rotation de la clé de base avec `rotate-key` conserve le kit. Pour changer le destinataire de secours, indiquez un nouveau chemin `PERITUMIA_RECOVERY_FILE` sur le support privé puis utilisez `rotate-recovery`. Après toute rotation, testez la récupération et créez une nouvelle sauvegarde. Les archives antérieures requièrent leur kit d’origine.

## Limites à intégrer à votre exploitation

Le chiffrement au repos ne protège pas contre un accès complet au serveur actif. En mode automatique, une copie réunissant les volumes des données et du déverrouillage peut permettre d’ouvrir la base. Protégez les disques, les instantanés, les exports et les comptes d’administration. L’index public LEGI reste en clair. Le serveur impose une clé d’accès WebAuthn. Le SSO et un audit externe restent à organiser selon les besoins du cabinet. Vérifiez le chiffrement des volumes sur Linux avec `./scripts/peritumia-server.sh check-storage`. Le [guide d’exploitation](security/exploitation.md) décrit les limites de cette vérification, la collecte TLS, les copies immuables facultatives et les exercices de reprise.

Exploitez une seule instance de l’application. Les sessions restent en mémoire et expirent après 30 minutes sans interaction, après 12 h depuis la connexion ou au redémarrage. Supervisez l’espace disque, les certificats, la disponibilité des services et les retours du relais SMTP. Les e-mails sont expédiés directement, sans file de reprise. Après une panne ou un redémarrage, une nouvelle demande de lien peut être nécessaire.

Caddy n’active pas de journal d’accès dans ce profil. Euro-Office et l’infrastructure peuvent avoir leurs propres journaux/caches, contenant des URL à capacités : protégez-les et définissez leurs durées. Les volumes Docker conservent leurs données au-delà d’un arrêt ; `down -v` les détruit. Consultez [les flux de données et limites de conservation](privacy.md). Aucune Analytics Vercel n’est chargée dans l’application auto-hébergée.

## Tests reproductibles

Installez les [prérequis du développement](developpement.md), Docker et OpenSSL. Utilisez Node.js 24 à partir de la version 24.24.0 ou Node.js 26 à partir de la version 26.7.0.

```sh
npm ci --ignore-scripts
npx playwright install chromium
npm test
npm run test:server
```

Le [test serveur](../scripts/test-server.ts) utilise deux projets Docker temporaires et les ports de boucle locale 18444 et 18445. Il emploie des clés d’accès virtuelles, un relais SMTP TLS fictif et des certificats locaux. Il ne modifie pas la confiance TLS du système et n’envoie aucun courrier réel.

1. Sur le premier projet, le test crée les comptes, vérifie l’adresse, l’invitation, le cookie Secure et la récupération sur mobile. Il ouvre un document dans Euro-Office, conserve le DOCX de référence et révoque une invitation.
2. Après arrêt du premier projet, il sauvegarde la base et la restaure sur des volumes neufs. Il contrôle l’intégrité de la base et le kit avant de démarrer la copie.
3. Le test vérifie le refus des anciennes sessions, la reconnexion de l’administrateur et du lecteur, les rôles, la révocation de l’invitation et la réception d’un nouveau message fictif. Il compare les octets du DOCX privé avant et après restauration, vérifie le refus de lecture par le tiers et rouvre Word.

Le script nettoie ses projets et son répertoire temporaire en fin d’essai. En cas d’interruption, vérifiez les ressources restantes avant de relancer. Consignez séparément les résultats du [profil local](installation.md#reproduire-la-validation-dinstallation) avec `npm run test:docker` et ceux de la [reprise fonctionnelle de la RC5](recette-rc5.md), notamment les révocations postérieures au cliché.

Sources : [HTTPS automatique Caddy](https://caddyserver.com/docs/automatic-https), [Express derrière un proxy](https://expressjs.com/en/guide/behind-proxies.html), [configuration SMTP Nodemailer](https://nodemailer.com/smtp), [récupération de mot de passe OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
