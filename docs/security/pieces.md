[Peritumia](../../README.md) / [Documentation](../README.md) / Sécurité

# Protéger les pièces reçues par le cabinet

Dans le profil **serveur de cabinet**, Peritumia attend un verdict favorable de ClamAV avant de transmettre les octets à un lecteur de documents. Cette vérification complète les règles de format, les limites de volume et la validation humaine. Elle ne garantit pas l’innocuité d’un fichier. Les pièces peuvent contenir des informations trompeuses, y compris pour un assistant IA.

## Ce que voit le client

1. Le client choisit un justificatif et confirme l’envoi. La demande reste ouverte tant que le contrôle n’a pas abouti.
2. Le service garde le transfert en quarantaine en mémoire. Il transmet à l’antivirus local les octets du fichier, sans ajouter le nom du dossier, le lien du portail ou l’identité de l’expéditeur. Les octets peuvent eux-mêmes contenir des données personnelles.
3. Si le contrôle réussit et que le format est accepté, le dépôt passe en attente de vérification par le cabinet. Le fichier rejoint alors la base chiffrée. L’accès au lien est revérifié avant la mise en attente.
4. Si le service refuse le fichier ou ne répond pas, le cabinet ne reçoit aucune nouvelle pièce. Le client conserve son original. En cas de panne, il peut réessayer le même envoi dès le retour du service, sans demander un nouveau lien si le premier est encore actif. Après un refus de sécurité, contacter le cabinet par le canal habituel.
5. Pour consulter ou accepter le dépôt, le cabinet déclenche un nouveau contrôle. Si ce contrôle échoue, l’original reste en attente. L’acceptation humaine déclenche la création ou le rapprochement de la pièce et le traitement de son texte.

Un verdict inconnu, une connexion interrompue, la saturation d’une file ou la perte du service d’extraction interrompent l’opération concernée. Ne désactivez pas les contrôles pour contourner une panne.

## Services et périmètre

| Composant | Rôle et limites |
| --- | --- |
| `app` | Contrôle les autorisations, les tailles et les délais. Les dépôts sont limités à 20 Mio, les modèles à 10 Mio et les tâches documentaires à 25 Mio en entrée. |
| `scanner` | Reçoit les flux sur le réseau privé d’inspection. Le service traite deux demandes applicatives en parallèle avec quatre places en attente. Le délai applicatif de contrôle est de 45 secondes, attente comprise. Ne publiez jamais son port. |
| `scanner-updates` | Actualise les signatures sur un volume distinct, en lecture seule pour le moteur. Il ne reçoit pas les documents. Surveiller l’âge des signatures, l’état de FreshClam et les éventuelles erreurs de mise à jour. |
| `documents` | Traite les PDF, DOCX, modèles, EML, ZIP e-Barreau et OCR. Le conteneur ne dispose d’aucun accès réseau, volume documentaire, clé de base ou identifiant SMTP. La communication avec l’application passe par un socket Unix privé. Chaque tâche lance un processus distinct, avec un délai de 120 secondes incluant l’attente côté application. |
| `editor` | L’éditeur Word reste un service séparé avec ses propres données temporaires. Vérifier le [stockage d’Euro-Office](office-storage.md) en complément. |

Le contrôle couvre notamment les imports et aperçus, les PDF provenant du registre INPI, les modèles, les contrats signés, les reçus de remise et les fichiers retournés par l’éditeur. Pour les courriels EML et les ZIP e-Barreau, le conteneur est contrôlé avant lecture puis les pièces jointes non vides sont contrôlées individuellement avant mise à disposition. Un refus empêche l’import du lot entier. Les aperçus de courriels n’activent pas le code HTML du message.

La vérification s’applique aussi à la préparation des remises et aux documents proposés en téléchargement dans le portail client. Elle ne parcourt pas automatiquement les données anciennes, les index textuels déjà créés, les sauvegardes ni les archives de remise déjà constituées. Avant migration d’une installation, inventorier ces éléments, contrôler les anciens supports dans un environnement isolé et conserver les originaux probatoires sous accès restreint.

## Vérifier l’installation

Le [profil serveur](../../compose.server.yaml) définit `PERITUMIA_CLAMD_URL=tcp://scanner:3310` et le socket `PERITUMIA_DOCUMENT_SOCKET=/run/peritumia-documents/worker.sock`. Le serveur refuse le traitement si la configuration requise manque. Les seules destinations acceptées par le client de contrôle sont le service Docker `scanner` et la boucle locale IPv4, avec un port explicite. Le protocole [ClamAV INSTREAM](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) utilise des échanges en clair sur ce réseau privé. Le réseau d’inspection doit être réservé aux services prévus.

Les modèles français et anglais sont fournis dans l’image du service documentaire. `PERITUMIA_OCR_DIR` désigne le répertoire contenant `fra.traineddata` et `eng.traineddata`. Les fichiers sont chargés localement, sans téléchargement pendant l’analyse dans le profil Docker.

Le mode de développement local sans Docker garde la possibilité de traiter les fichiers dans un processus enfant sur la machine. En l’absence de modèles préinstallés, Tesseract peut télécharger ses modèles dans ce mode. Sans `PERITUMIA_CLAMD_URL`, le contrôle antivirus est désactivé dans le profil local. Garder ce profil pour les essais avec données fictives.

Dans le centre de sécurité, distinguer la configuration du service du résultat de sa dernière utilisation. L’observation en mémoire est propre à l’espace, disparaît au redémarrage et peut être évincée sur un serveur très sollicité. Les refus et échecs de contrôle sont signalés au journal de sécurité. Le journal applicatif exclut le nom, le chemin, le contenu et le verdict technique brut. Protéger également les journaux de l’hébergeur et le stockage temporaire de l’antivirus.

Une fois l’installation démarrée et les signatures disponibles, vérifier le circuit complet avec une page fictive générée en mémoire. Utiliser les mêmes paramètres Compose que pour le lancement, en adaptant le chemin du fichier d’environnement si nécessaire.

```sh
docker compose --env-file .env.server -f compose.server.yaml exec -T app node --import tsx server/check-documents.ts
```

Cette commande vérifie la réception d’un verdict favorable par l’application puis la reconnaissance du texte par le service isolé. Elle n’ouvre pas la base du cabinet et ne dépend d’aucune pièce existante.

## Exercice sur installation jetable

- Contrôler le démarrage des services, la mise à jour des signatures et les droits du socket. Vérifier avec un PDF fictif scanné que la reconnaissance du texte fonctionne sans sortie réseau du service documentaire.
- Suspendre le service antivirus uniquement sur cette installation d’essai, tenter un dépôt et vérifier qu’aucune pièce ne rejoint le dossier. Rétablir le service et répéter le dépôt. Accepter le document une seule fois.
- Simuler un verdict défavorable dans les tests automatisés. Vérifier le refus du fichier et d’une pièce jointe d’un lot, l’alerte dans le bon espace et l’absence du contenu dans le journal.
- Vérifier les délais, la capacité disponible et la procédure de signalement. Faire conserver les résultats de l’exercice par le référent du cabinet.

Le test suivant utilise une base éphémère, un simulateur de protocole sur la boucle locale et le service documentaire exécuté par Node. Il ne remplace pas l’essai du moteur ClamAV, des signatures, du confinement Docker et de l’OCR sur l’hôte cible.

```sh
npm run db:build
node --import tsx --test tests/document-security.test.ts
```

Le choix des contrôles s’appuie sur les [recommandations OWASP pour le dépôt de fichiers](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
