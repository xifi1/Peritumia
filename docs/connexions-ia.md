# Connecter Ollama ou Open WebUI

Les cinq choix IA sont disponibles dans **Paramètres → Connexions IA** et dans l’assistant de première utilisation : OpenAI, Anthropic, Mistral, Ollama et Open WebUI. Un compte individuel configure sa connexion ; dans un cabinet, seul l’administrateur configure les accès partagés. Les clés sont chiffrées dans la base du serveur et ne sont jamais renvoyées au navigateur.

## Ollama

1. Installez Ollama séparément et téléchargez un modèle de texte adapté à votre machine.
2. Choisissez **Ollama** et renseignez l’adresse accessible depuis le serveur Peritumia : par exemple `http://localhost:11434/v1` si les deux programmes tournent directement sur la même machine. La clé est facultative pour un serveur local sans authentification.
3. Pour Ollama Cloud, utilisez `https://ollama.com/v1` et votre clé Ollama. Les traitements sont alors distants.
4. Enregistrez la connexion, cliquez sur **Tester et lister les modèles**, puis sélectionnez l’identifiant exact du modèle dans **Modèle de texte**.

Peritumia utilise l’[API compatible OpenAI d’Ollama](https://docs.ollama.com/api/openai-compatibility), avec `/v1/models` et `/v1/chat/completions`. Le modèle doit prendre en charge les appels d’outils pour interroger Openlegi depuis l’assistant. La liste des modèles ne garantit ni cette capacité ni la qualité juridique des réponses.

## Open WebUI

1. Dans Open WebUI, l’administrateur doit activer les clés API et accorder leur utilisation aux comptes concernés. Créez votre clé dans **Settings → Account**.
2. Choisissez **Open WebUI**, renseignez l’URL de base de son API, par exemple `https://ia.cabinet.example/api`, et la clé. Un préfixe de reverse proxy est accepté, par exemple `https://cabinet.example/ia/api`.
3. Si l’administrateur restreint les endpoints des clés, autorisez `/api/models` et `/api/chat/completions` (avec le préfixe éventuel).
4. Enregistrez, listez les modèles, puis choisissez un modèle de texte accessible à cette clé.

Peritumia demande des réponses JSON sans streaming. Désactivez un éventuel réglage **Stream Chat Response** imposé sur le modèle Open WebUI : ce réglage peut prendre le dessus sur la requête. Les appels d’outils Openlegi sont exécutés par Peritumia ; ils nécessitent un modèle compatible. Aucun outil Open WebUI côté serveur n’est activé par cette intégration.

Références : [endpoints Open WebUI](https://docs.openwebui.com/reference/api-endpoints/) et [activation des clés API](https://docs.openwebui.com/features/authentication-access/api-keys/).

## Réseau, Docker et serveur de cabinet

L’adresse est contactée par le **serveur Peritumia**, pas par le navigateur. Dans un conteneur, `localhost` désigne ce conteneur, pas votre ordinateur.

- Docker Desktop : une installation Ollama sur l’hôte peut être jointe par `http://host.docker.internal:11434/v1`, si Ollama écoute sur une interface accessible au conteneur.
- Docker Linux : utilisez une adresse du réseau privé ou ajoutez explicitement `host.docker.internal:host-gateway` aux `extra_hosts` du service `app` dans un fichier Compose complémentaire.
- Sur un réseau privé, configurez l’écoute et le pare-feu du serveur IA pour autoriser uniquement les machines nécessaires. Ne publiez pas un serveur Ollama sans authentification sur Internet.

L’exploitant configure `AI_ALLOWED_ORIGINS` dans `.env` (développement), `.env.docker` (Compose local) ou `.env.server` (cabinet). Ce sont des **origines**, sans chemin API, séparées par des virgules :

```dotenv
AI_ALLOWED_ORIGINS=http://host.docker.internal:11434,https://ia.cabinet.example,https://ollama.com
```

En mode serveur, toutes les origines Ollama/Open WebUI doivent être explicitement autorisées, y compris HTTPS. En mode local, HTTPS et la boucle locale sont acceptés ; HTTP sur le réseau privé nécessite aussi cette autorisation. Utilisez la procédure de redémarrage de votre installation après modification. Les redirections HTTP sont refusées afin de ne pas transférer une clé vers une autre adresse.

L’URL racine est acceptée : Peritumia ajoute `/v1` pour Ollama et `/api` pour Open WebUI. Ne saisissez pas un endpoint complet `/models` ou `/chat/completions`. Pour changer l’adresse d’une connexion authentifiée, saisissez à nouveau la clé ; une clé existante n’est pas transférée automatiquement vers une nouvelle adresse. Pour retirer l’authentification Ollama, retirez la connexion puis recréez-la sans clé.

## Données et vérification

Les questions, extraits de documents et résultats Openlegi sont transmis à l’adresse configurée. Open WebUI peut lui-même appeler des fournisseurs distants et conserver ses propres journaux. Le mode temporaire de Peritumia ne désactive pas la conservation des services en aval. Vérifiez leur configuration avant d’envoyer des dossiers confidentiels.

Le bouton de test liste les modèles, sans génération payante. Les tests automatisés de cette intégration utilisent des serveurs fictifs ; ils ne remplacent pas la validation du modèle et du serveur réellement installés. Ollama et Open WebUI sont des services installés séparément, non inclus dans l’image Peritumia.
