# Comptes, clés d’accès et sessions

## Préparer la mise à jour

En mode serveur, **tous les membres** utilisent leur mot de passe puis une clé d’accès WebAuthn, y compris les lecteurs et les administrateurs. Conservez un nom de domaine HTTPS stable. Une clé inscrite pour un domaine ne fonctionne pas sur un autre. Le démarrage serveur refuse une adresse IP comme origine de l’application.

Avant la bascule, vérifiez l’envoi et la réception des courriels sur des comptes de test. Vérifiez aussi que chaque utilisateur dispose d’un navigateur et d’un appareil compatibles, avec vérification par code PIN, déverrouillage local ou biométrie. Organisez une seconde clé sur un autre support et prévoyez au moins deux administrateurs nominatifs dans le cabinet. Une clé physique compatible FIDO2 avec vérification de l’utilisateur convient.

Les mots de passe existants restent utilisables. Le serveur migre les empreintes historiques à la connexion avec le bon mot de passe. La version précédente de l’application ne lit pas le nouveau format. Testez la restauration d’une sauvegarde antérieure dans un projet distinct avant la mise à jour. Une restauration d’archive peut rétablir d’anciens moyens de connexion. Réexaminez les révocations avant de rouvrir le service.

## Première connexion sur le serveur

1. Pour le premier compte, créez le cabinet avec le code d’installation, puis ouvrez le courriel de vérification. Pour un compte existant sans clé, saisissez vos identifiants. Le serveur demande une vérification récente de la boîte de réception.
2. Choisissez **Confirmer mon adresse e-mail**, puis reconnectez-vous **dans le même navigateur sous dix minutes**. Si vous venez d’accepter une invitation délivrée par le serveur SMTP en créant votre compte, vous accédez directement à l’inscription de votre première clé.
3. Choisissez **Inscrire ma clé**, suivez les indications du navigateur puis choisissez **Utiliser ma clé**. La session s’ouvre uniquement après cette seconde validation. En cas d’annulation, reprenez la connexion avec la clé que vous venez d’inscrire.
4. Si vous êtes administrateur, ouvrez **Paramètres → Sécurité → Accès et appareils**. Les autres membres retrouvent les mêmes commandes pour leur compte dans **Paramètres → Compte & équipe**. Choisissez **Ajouter une clé d’accès**, nommez-la, confirmez votre identité avec une clé existante puis enregistrez une clé de secours indépendante.
5. Ouvrez un autre navigateur et connectez-vous avec la clé de secours. Vérifiez les deux sessions dans **Mes sessions**, puis fermez la session de contrôle à distance. Le navigateur révoqué doit demander une nouvelle connexion.

Le mode local conserve l’accès par mot de passe tant que le compte n’a aucune clé. Pour activer WebAuthn en local, ouvrez l’application avec l’hôte `localhost` et conservez cet hôte aux connexions suivantes. Utiliser l’adresse numérique de boucle locale empêche l’usage de la clé. Cette restriction concerne uniquement les comptes ayant activé WebAuthn.

## Compte ou appareil perdu

- **Mot de passe oublié**. Le lien reçu par e-mail expire après 30 minutes. Après usage, toutes les sessions se ferment et les clés déjà inscrites restent exigées.
- **Appareil perdu**. Prévenez le responsable, utilisez la seconde clé sur un appareil fiable et fermez la session perdue. Retirez la clé concernée puis rétablissez une clé de secours. Ajouter ou retirer une clé ferme toutes les autres sessions. Le retrait de la dernière clé est refusé.
- **Toutes les clés perdues**. Il n’existe pas de réinitialisation des clés par messagerie ni de code de contournement. Activez le plan de continuité du cabinet. Un second administrateur peut gérer les accès du cabinet et inviter un nouveau compte après vérification d’identité. Cette démarche ne transfère ni l’espace individuel ni les dossiers restreints de l’ancien membre. Préparez leur continuité avant toute perte.
- **Perte de la clé de base**. Utilisez la [procédure de secours du stockage](chiffrement.md). Le kit de stockage et les clés d’accès des personnes ont des usages distincts.

## Contrôles techniques

| Contrôle | Fonctionnement |
|---|---|
| Mot de passe | À la création et au renouvellement, au moins 15 caractères Unicode et au plus 128 unités UTF-16. Les gestionnaires et le collage restent autorisés. Le contrôle utilise localement le dictionnaire de mots de passe courants de zxcvbn-ts et des motifs prévisibles. Cette liste partielle n’interroge aucun fournisseur. |
| Empreintes | scrypt versionné avec N = 32 768, r = 8, p = 3 et sel aléatoire individuel de 16 octets. Deux calculs simultanés et seize attentes au maximum par processus. La phrase du stockage possède son propre paramétrage. |
| WebAuthn | SimpleWebAuthn vérifie l’origine configurée, le domaine, la présence, la vérification de l’utilisateur et la signature à la connexion. Les défis à usage unique durent deux minutes et sont liés à l’opération et au compte. Pour une modification, la session et l’espace sont aussi contrôlés. Les compteurs sont mis à jour sous condition. |
| Sessions | En mémoire, avec limite absolue de 12 h. Après 30 minutes d’inactivité en mode serveur ou 4 h en mode local, une reconnexion est nécessaire. Le navigateur prévient environ deux minutes avant l’expiration. Enregistrez le travail ouvert. Une lecture automatique de l’état ne prolonge pas l’accès. |
| Confirmation | Une confirmation de moins de cinq minutes est nécessaire pour les rôles, les invitations, les paramètres sensibles, la politique ou la suppression d’un dossier et les opérations du centre de sécurité. L’ajout et le retrait d’une clé demandent une nouvelle preuve, y compris juste après l’ouverture de session. |
| Journal | Connexions, récupérations, changements de mot de passe, de clés et de droits, confirmations et révocations sont consignés sans secret ni adresse e-mail. Les noms d’appareils sont indicatifs. |

## Vérifier sur des données fictives

- `node --import tsx --test tests/accounts.test.ts tests/server-accounts.test.ts` vérifie les anciennes empreintes, la récupération, les clés virtuelles, la révocation et les délais sur bases jetables. Le module SQLCipher doit être compilé au préalable avec `npm run db:build`.
- `npm run test:server` vérifie le parcours navigateur avec Chromium, HTTPS, un serveur SMTP de test et des authentificateurs virtuels. Prévoyez Docker et les images du profil serveur.
- Avant déploiement, essayez les authentificateurs physiques et synchronisés retenus par le cabinet et chronométrez la reprise sur un appareil de secours. Aucun test automatisé ne peut attester la garde effective des clés.

La politique s’appuie sur les recommandations du [NIST sur les authentificateurs](https://pages.nist.gov/800-63-4/sp800-63b.html), le [profil scrypt de l’OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) et la [documentation SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server). Les délais et la politique d’inscription sont des choix de Peritumia.

## Organiser un départ

Dans **Compte & équipe**, un administrateur choisit **Retirer**. Avant confirmation, le bilan indique les invitations en cours émises par le membre ou adressées à celui-ci, ses liens clients actifs identifiables, son abonnement à l’agenda et le nombre de ses pièces et brouillons dans les dossiers partagés visibles pour l’administrateur. Il ne contient aucun titre de dossier, contenu privé ou jeton. L’annulation conserve tous les accès.

Après confirmation, le serveur réévalue les accès à retirer dans ce cabinet. Les sessions concernées perdent leur accès et les liens, invitations et agendas attribuables sont révoqués. Les pièces et les travaux partagés sont conservés. Les autres cabinets de la personne restent distincts. Un cabinet doit toujours garder au moins un administrateur.

Les anciens liens de dépôt simples sans émetteur identifiable sont révoqués à la mise à niveau. Les invitations sans administrateur émetteur valide sont supprimées. Si l’émetteur perd son rôle d’administration, ses invitations en attente deviennent inutilisables, même après réattribution de ce rôle. Vérifiez toute nouvelle émission avec le destinataire. Les questionnaires du premier contact sont aussi fermés au départ du titulaire ou à son passage en lecture seule. Avant le départ, organisez la passation et traitez séparément les délégations externes, les postes et les copies déjà téléchargées.
