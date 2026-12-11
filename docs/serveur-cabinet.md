# Installer Peritumia sur le serveur d’un cabinet

Cette installation utilise **les domaines et la messagerie choisis par chaque exploitant**. Aucun domaine Peritumia, compte SMTP ou accès IA/Openlegi n’est fourni. Le mode local de `compose.yaml` reste disponible ; le mode serveur utilise `compose.server.yaml` et le script `peritumia-server.sh`.

## Prérequis

- Un serveur Linux AMD64 ou ARM64 avec Docker et Compose v2, au moins 6 Go de RAM et 15 Go libres (davantage selon les dossiers).
- Deux noms DNS distincts, par exemple `juridique.votre-cabinet.fr` et `office.votre-cabinet.fr`, avec des enregistrements A et, si utilisé, AAAA pointant vers le serveur. Ne publiez pas d’AAAA vers une machine inaccessible.
- Les ports entrants TCP **80 et 443**, et éventuellement UDP 443 pour HTTP/3. Seul Caddy les publie ; les ports d’Express, SQLite et Euro-Office ne sont pas publiés sur l’hôte.
- Un service SMTP autorisant l’expéditeur choisi. Configurez les enregistrements SPF/DKIM/DMARC selon sa documentation. L’accès sortant à SMTP, aux autorités de certificats et aux services IA/MCP configurés doit être possible.
- Ce profil prévoit **un seul proxy Caddy directement exposé**, sans CDN ou proxy intermédiaire. Ne publiez pas le port 3001 : l’application fait confiance à un seul saut proxy, dont Caddy remplace les en-têtes transmis par le client.

Pour un réseau privé sans DNS public ni ports accessibles à l’autorité de certification, utilisez un VPN et une infrastructure TLS adaptée ; le profil automatique fourni ne configure pas les challenges DNS ni votre autorité privée.

## Configurer l’installation

```sh
./scripts/peritumia-server.sh init
```

Cette commande crée `.env.server` avec des permissions `0600`, un secret Euro-Office et un **code d’installation aléatoire** `SETUP_TOKEN`. Si ce fichier existe, il est conservé. Ouvrez-le dans un éditeur sur votre serveur et remplacez les domaines et paramètres d’exemple :

| Paramètre | Valeur à fournir |
| --- | --- |
| `COMPOSE_PROJECT_NAME` | Nom unique de l’installation, à conserver ensuite pour retrouver ses volumes. |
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

Pour autoriser un connecteur de recherche, demandez à votre prestataire son origine HTTPS et une adresse IP stable. Par exemple, la valeur fictive `https://mcp.cabinet.example=192.0.2.10` associe cette origine à une IP de documentation. Remplacez les deux avant usage. Pour IPv6, inscrivez l’adresse après le signe égal sans crochets. Le serveur contacte directement cette IP et vérifie le certificat TLS pour le nom d’hôte d’origine. Un port personnalisé fait partie de l’origine. Le service MCP doit respecter la négociation HTTP sans compression (`Accept-Encoding: identity`). Le chemin du service et les identifiants sont saisis dans les paramètres de l’espace. Une modification de l’adresse par le prestataire nécessite une mise à jour de la configuration puis un redémarrage de l’application. Limitez également les règles de sortie du conteneur aux adresses et ports des services utilisés.

Sur un poste local, le comportement habituel autorise HTTPS et HTTP en boucle locale. Définir `OPENLEGI_ALLOWED_ENDPOINTS` permet d’y appliquer la même politique de destinations HTTPS épinglées.

Pour une valeur contenant `$`, espaces ou caractères spéciaux, utilisez les règles des fichiers `.env` de Docker Compose, notamment les guillemets simples pour une valeur littérale. Ne publiez ni `.env.server`, ni `docker compose config`, ni `docker inspect` : ces sorties peuvent contenir des secrets. Le mot de passe SMTP n’est jamais envoyé au navigateur.

```sh
./scripts/peritumia-server.sh check
./scripts/peritumia-server.sh up
./scripts/peritumia-server.sh status
```

`check` compile l’application, valide les origines HTTPS, teste la connexion et l’authentification SMTP/TLS **sans envoyer d’e-mail**, puis valide le Caddyfile. `up` refait la vérification SMTP avant le démarrage ; il attend l’application et Euro-Office, puis démarre Caddy. Les certificats sont obtenus et renouvelés automatiquement lorsque le DNS et les ports permettent la validation. Un SMTP joignable ne garantit pas la délivrabilité : vérifiez ensuite les messages réellement reçus et les indésirables.

Ouvrez **`https://votre-APP_DOMAIN/app`**. Contrôlez la validité du certificat sur les deux domaines. Caddy conserve les certificats dans des volumes dédiés. `status` ne garantit pas à lui seul leur délivrance ; les erreurs ACME apparaissent dans `logs`.

## Premier compte et invitations

1. Sur la page de connexion, choisissez **Créer un compte**. Renseignez votre identité, votre adresse e-mail, un mot de passe d’au moins 12 caractères, le nom du cabinet et le `SETUP_TOKEN` lu dans le fichier privé du serveur.
2. Ouvrez l’e-mail reçu et cliquez sur **Confirmer mon adresse e-mail**. Le lien expire après 24 heures ; la consultation du lien seule ne le consomme pas.
3. Connectez-vous et suivez les premiers pas. Configurez les clés IA et Openlegi du cabinet ; aucune clé personnelle ne sert de repli pour ses membres.
4. Dans **Paramètres → Compte & équipe**, saisissez l’adresse et le rôle du membre puis **Envoyer l’invitation par e-mail**. Un lien personnel valable 7 jours est confié au service SMTP ; aucun token n’est retourné à l’administrateur dans ce mode.
5. Le destinataire crée son compte depuis ce lien ou l’accepte avec un compte existant de la même adresse. Une invitation ne peut être utilisée qu’une fois. **Révoquer l’invitation** bloque le lien. Pour renvoyer, créez une nouvelle invitation pour la même adresse : elle remplace la précédente.

Après le premier compte, l’inscription libre est fermée en mode serveur. Les invitations administrateur/éditeur/lecteur et les contrôles de dossiers restent appliqués côté serveur. Après une migration, les comptes issus d’une invitation remise manuellement et les anciennes validations dont la provenance est inconnue doivent confirmer leur adresse par messagerie. Utilisez **Renvoyer le lien de vérification** à la connexion. Les preuves enregistrées par une confirmation, une récupération ou une invitation envoyée par SMTP sont conservées.

## Récupérer un compte

**Mot de passe oublié ?** envoie un lien valable **30 minutes** à l’adresse du compte. La réponse à l’écran reste la même si l’adresse est inconnue. Les demandes sont limitées par adresse et par origine réseau ; ces compteurs sont persistants et expirent après 15 minutes.

Le formulaire demande deux fois le nouveau mot de passe. La validation consomme le lien, annule les autres liens du compte et ferme toutes ses sessions, y compris les capacités d’accès à un éditeur déjà ouvert. Reconnectez-vous ensuite. Un changement du mot de passe depuis les paramètres annule également les liens précédents.

Les tokens sont aléatoires ; seules leurs empreintes sont conservées dans SQLite. Les liens envoyés utilisent un fragment d’URL retiré de la barre d’adresse après lecture. Aucun mot de passe n’est envoyé par e-mail. Les jetons et les liens ne doivent pas être partagés.

Si l’adresse de messagerie n’est plus accessible ou si SMTP est en panne, cette procédure ne contourne pas l’accès à la boîte. L’exploitant doit rétablir sa messagerie et sa configuration ou suivre sa procédure de restauration ; aucun compte de secours ou mot de passe universel n’existe.

## Exploitation, mises à jour et sauvegardes

```sh
./scripts/peritumia-server.sh logs
./scripts/peritumia-server.sh backup /chemin/prive/sauvegarde
# Après lecture des notes de version :
git pull --ff-only
./scripts/peritumia-server.sh up
./scripts/peritumia-server.sh stop
```

Les mêmes protections de sauvegarde/restauration que dans [le guide local](installation.md#stockage-et-sauvegarde) s’appliquent. Le script arrête aussi le proxy pendant la sauvegarde puis redémarre les services précédemment actifs. La sauvegarde contient la base, la clé de chiffrement et le fichier d’environnement **avec les identifiants SMTP et le code d’installation**. Chiffrez-la, limitez les accès et conservez une copie hors du serveur.

Pour restaurer : créez une installation neuve avec `init`, configurez les nouveaux domaines et SMTP, puis utilisez `restore /chemin/sauvegarde` **avant** `up`. Le script refuse une base de destination non vide. Il reprend le secret Euro-Office de la sauvegarde et conserve le domaine, SMTP, le nom de projet et le code d’installation de la configuration de destination. Ne changez le DNS qu’après validation de la restauration. Les volumes Caddy ne sont pas inclus dans l’archive : les certificats sont renouvelables par ACME ; des réinstallations répétées peuvent atteindre les limites de l’autorité.

Pour migrer une installation locale existante, sauvegardez-la, restaurez-la dans le nouveau projet serveur et faites vérifier l’adresse de chaque ancien compte. Vérifiez auparavant que les adresses renseignées sont correctes et que leurs boîtes sont contrôlées par les bonnes personnes. En cas d’adresse historique incorrecte, ne publiez pas cette copie sans résolution par l’exploitant. Les migrations de base sont additives ; un retour à une version antérieure nécessite sa sauvegarde, pas uniquement une ancienne image.

L’application fonctionne avec une seule instance Express/SQLite. Les sessions sont en mémoire et expirent après 4 h sans interaction, après 12 h depuis la connexion ou au redémarrage. Ne répliquez pas horizontalement le conteneur. Supervisez l’espace disque, les certificats, la santé des services et les retours/bounces de votre SMTP. Testez périodiquement la restauration et l’envoi d’une invitation fictive vers une boîte de test que vous contrôlez.

## Limites à intégrer à votre exploitation

Les données et sauvegardes ne sont pas chiffrées au repos par Peritumia ; la clé de chiffrement des accès IA/MCP réside sur l’hôte. La protection du disque, des sauvegardes et des comptes d’administration relève de l’exploitant. Le MFA, le SSO et un audit externe de sécurité ne sont pas inclus dans ce lot. Les e-mails sont expédiés directement : ils ne sont pas conservés dans une file de reprise automatique. En cas d’échec ou de redémarrage pendant l’envoi, redemandez un lien ; un succès SMTP signifie « accepté par le relais », pas « livré dans la boîte ».

Caddy n’active pas de journal d’accès dans ce profil. Euro-Office et l’infrastructure peuvent avoir leurs propres journaux/caches, contenant des URL à capacités : protégez-les et définissez leurs durées. Les volumes Docker conservent leurs données au-delà d’un arrêt ; `down -v` les détruit. Consultez [les flux de données et limites de conservation](privacy.md). Aucune Analytics Vercel n’est chargée dans l’application auto-hébergée.

## Tests reproductibles

Avec Node.js 24+, Docker, OpenSSL et les dépendances de développement :

```sh
npm ci
npx playwright install chromium
npm test
npm run test:server
```

`test:server` crée un projet et des volumes propres, un SMTP TLS fictif et un Caddy à certificats locaux, sur les ports de boucle locale 18444/18445. Il n’utilise aucun domaine public, aucune autorité ACME distante et n’envoie aucun vrai e-mail. Il vérifie le premier compte, la vérification d’adresse, l’invitation, le cookie Secure, la récupération sur mobile et Euro-Office derrière HTTPS. Il détruit exclusivement les conteneurs et volumes de son projet ; les diagnostics privés éventuels sont conservés sous `.data/server-validation-*`. Les certificats de test ne sont acceptés que par le navigateur de test ; aucune confiance TLS globale n’est modifiée. Le test s’exécute aussi dans le job Docker hebdomadaire/manuellement déclenché de la CI.

Sources : [HTTPS automatique Caddy](https://caddyserver.com/docs/automatic-https), [Express derrière un proxy](https://expressjs.com/en/guide/behind-proxies.html), [configuration SMTP Nodemailer](https://nodemailer.com/smtp), [récupération de mot de passe OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
