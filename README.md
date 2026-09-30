# Peritumia

Première version de test locale d’un espace de travail IA pour les professionnels du droit français.

## Lancer

Node.js 24 ou supérieur (SQLite natif requis), Docker et Docker Compose. Euro-Office fonctionne dans un conteneur local. Prévoir 4 Go de RAM pour Docker et au moins 10 Go d’espace libre avant l’installation.

```sh
npm install
npm run office:setup
npm run dev
```

Ouvrir **http://127.0.0.1:5173**. L’API écoute exclusivement sur `127.0.0.1:3001`.

Pour exécuter la version compilée : `npm run build`, puis `npm start` et ouvrir `http://127.0.0.1:3001`.

## Essayer

1. Dans **Sources juridiques**, faire une recherche Openlegi. Aucune clé IA n’est nécessaire.
2. Dans **Paramètres → Connexions IA**, choisir OpenAI, Anthropic ou Mistral ; ajouter une clé personnelle ou de l’espace local ; utiliser **Tester et lister les modèles**, puis sélectionner un modèle de texte compatible avec les appels d’outils.
3. Ouvrir **Modèles juridiques**, choisir un modèle, renseigner la fiche et sélectionner les pièces. Les six outils libres restent disponibles.
4. Choisir un premier projet direct ou un plan à valider, puis **Préparer avec l’IA** et envoyer la demande depuis l’assistant. En mode guidé, utiliser le bouton de validation après la proposition du plan. **Créer une trame Word** ouvre une structure à compléter sans consommer d’API IA.
5. Ouvrir une réponse dans l’éditeur Euro-Office, modifier, **Enregistrer**, exporter en `.docx` ou en PDF.

## Fonctionnel dans cette version

- Six parcours : recherche, analyse/comparaison contractuelle, rédaction de contrats, actes de procédure, réponse aux conclusions, synthèse de dossier.
- Neuf modèles : assignation, conclusions en défense, réponse aux conclusions, mise en demeure, prestation de services, analyse des risques, comparaison de contrats, note juridique et synthèse chronologique. Fiches, sélection des pièces et étape du plan reprises avec les conversations conservées ; préparation temporaire en mémoire.
- Comparaison avec versions A (référence) et B explicitement choisies. Consignes de matrices de risques et tableaux d’écarts, conservés comme tableaux Word lors de l’ouverture dans Euro-Office. La comparaison IA ne constitue pas un diff exhaustif.
- Dossiers, pièces extraites, conversations conservées et documents dans une base SQLite locale. Les travaux du dossier se recherchent par titre/type et se filtrent entre documents et analyses/recherches.
- Citations de pièces au format `[nom du fichier, p. 2]` cliquables vers la page ou le bloc extrait. Les réponses nouvelles conservent les identifiants des pièces ; les références inconnues, ambiguës ou supprimées sont signalées. Les liens localisent le texte, sans certifier l’interprétation du modèle.
- Historique des documents accessible dans la barre de l’éditeur : aperçu du texte, téléchargement Word d’une version et restauration avec confirmation. Une restauration crée une nouvelle version, conserve les précédentes et garde le dossier actuel. Les versions Word enregistrées préservent le DOCX natif. Les documents antérieurs à cette fonctionnalité commencent leur historique au prochain enregistrement, avec archivage de l’état précédent. Les modifications non enregistrées ne sont pas des versions.
- Connexion réelle au MCP Openlegi par Streamable HTTP, avec repli SSE ; recherche directe et appels d’outils par l’IA. Sources Légifrance consultables, étapes de recherche visibles et limite de six cycles d’outils par demande.
- Adaptateurs OpenAI Responses (`store: false`), Anthropic Messages, Mistral Chat Completions. Erreurs et réponses interrompues signalées.
- Clés IA personnelles en mémoire serveur, session par cookie HttpOnly/SameSite ; expiration après quatre heures d’inactivité. Clés de l’espace local en mémoire jusqu’à l’arrêt du serveur. Aucun secret n’est stocké dans localStorage. Le fournisseur et le nom du modèle peuvent y être conservés.
- Sessions temporaires : pas de sauvegarde de la conversation ni des nouveaux imports. L’éditeur peut explicitement enregistrer un document issu d’une session temporaire.
- Import PDF, DOCX, TXT, Markdown. Extraction des PDF page par page ; OCR local français/anglais des pages sans texte. 20 Mo et 150 pages maximum par fichier, import séquentiel.
- Éditeur Euro-Office intégré en français : mise en page Word, tableaux, commentaires, suivi des modifications, export DOCX/PDF. Assistant sur une sélection ou le document, avec insertion explicite à la fin. Les anciens brouillons HTML sont convertis à l’ouverture ; les fichiers DOCX sont ensuite conservés dans leur format natif.
- Interface adaptée aux ordinateurs et mobiles, polices hébergées localement.

## Euro-Office

`npm run office:setup` crée une configuration privée dans `.data/euro-office.json`, génère un secret JWT aléatoire et démarre l’image officielle, épinglée par empreinte dans `compose.euro-office.yaml`. L’éditeur écoute sur **http://127.0.0.1:8085**. Son premier démarrage peut prendre quelques minutes : `curl http://127.0.0.1:8085/healthcheck` doit répondre `true`.

Sur cette machine, Docker utilise Colima. L’adresse de rappel est `http://host.lima.internal:3001`. Avec Docker Desktop, adapter `callbackBase` dans la configuration privée à `http://host.docker.internal:3001`. `url` doit être accessible au navigateur ET au serveur Peritumia. Redémarrer l’API après modification. Le secret partagé ne doit jamais être exposé dans le client ou versionné.

La restauration invalide les anciennes sessions Euro-Office, y compris leurs enregistrements en cours, et refuse une restauration si une autre sauvegarde a modifié la dernière version depuis l’ouverture de l’historique.

Le bouton **Enregistrer** de Peritumia attend le document réellement produit par Euro-Office avant d’annoncer le succès. Les exports Word et PDF portent sur la version actuellement ouverte. Le bouton natif d’enregistrement d’Euro-Office conserve également le contenu des documents déjà enregistrés ; le titre et le dossier se sauvegardent avec le bouton Peritumia. Pour un document temporaire, seul le bouton **Enregistrer** de Peritumia crée une entrée persistante.

Les brouillons temporaires et les instantanés de fermeture restent en mémoire côté Peritumia pendant au plus quatre heures d’inactivité. **Euro-Office dispose aussi de son propre cache de travail dans ses volumes Docker** : le mode temporaire ne garantit pas une absence de traces dans ce serveur de documents. Les clés des fournisseurs IA ne lui sont jamais transmises. Le serveur doit rester local dans ce pilote.

Les URL de téléchargement utilisent des jetons aléatoires à durée limitée. Les retours du serveur sont vérifiés par JWT ; les téléchargements acceptent uniquement le cache de l’instance configurée, sans redirection. La suppression d’un document invalide ses sessions Peritumia et supprime son DOCX enregistré ainsi que son historique ; les caches internes Euro-Office suivent leur propre cycle de nettoyage.

Le plugin Peritumia relie l’assistant au document par l’API de plugins d’Euro-Office ; aucun CDN n’est chargé. Les bibliothèques de la suite bureautique conservent leurs mentions de licence (voir `server/vendor/README.md`).

Documentation : [installation officielle Euro-Office](https://euro-office.github.io/documentation/installation/docker/), [code de l’API d’intégration](https://github.com/Euro-Office/web-apps/blob/master/apps/api/documents/api.js).

## Openlegi

Copier `.env.example` vers `.env`, puis définir `OPENLEGI_URL` et éventuellement `OPENLEGI_TOKEN`. Ces fichiers sont ignorés par Git.

Si la connexion est déjà configurée dans Codex sur cette machine, `node scripts/setup-openlegi.mjs` copie uniquement la configuration Openlegi dans `.data/openlegi.json`, sans afficher les identifiants. Ce fichier privé est ignoré par Git ; il peut contenir un secret MCP, distinct des clés IA temporaires.

## Données et limites du pilote

Ce pilote est **mono-utilisateur, sans authentification**, limité à la boucle locale et ne doit pas être exposé sur Internet. Les accès API vérifient l’hôte, l’origine et un en-tête spécifique. Les données SQLite ne sont pas chiffrées au repos ; leur dossier utilise des permissions locales restrictives. Le chiffrement disque relève de la machine hôte.

Les pièces importées sont traitées en mémoire puis abandonnées : seul le texte extrait et ses métadonnées sont conservés. Les documents rédigés et explicitement enregistrés dans Euro-Office sont, eux, conservés en DOCX dans SQLite avec un aperçu HTML. Garder les originaux ailleurs. Pour DOCX/TXT/MD, le bloc « page 1 » ne correspond pas à une pagination originale. L’OCR peut comporter des erreurs ; les PDF contenant à la fois du texte et des images ne bénéficient pas d’une reconnaissance complète des images. Les caches OCR ne contiennent que les modèles de langue.

L’analyse utilise au maximum 90 000 caractères de pièces par demande. Au-delà, une sélection lexicale de pages est effectuée et **l’analyse partielle est signalée**. Il ne s’agit pas encore d’une recherche sémantique exhaustive sur de grands dossiers. Les originaux et les renvois doivent être vérifiés. Les réponses IA sont des projets, pas des documents juridiquement validés.

Les demandes, l’historique de conversation et les extraits sélectionnés sont transmis au fournisseur IA choisi ; les requêtes juridiques sont transmises à Openlegi. Le mode temporaire concerne la conservation par Peritumia, sans promesse sur la politique de conservation des fournisseurs. Le processus peut encore attendre une réponse distante après une annulation côté navigateur ; aucune nouvelle étape n’est lancée après détection de la déconnexion.

L’hébergement français, l’authentification, l’isolation entre organisations, les invitations et permissions administrateur/éditeur/lecteur, le coffre de clés d’équipe, la collaboration simultanée et la facturation Stripe **ne sont pas activés**. Les écrans Équipe et Abonnement présentent explicitement cette limite. Les tarifs n’ont pas été inventés et aucun paiement n’est possible dans le pilote.

## Vérification

```sh
npm run build
npm test
# Avec npm run dev déjà lancé :
npm run test:e2e
```

Les tests des parcours métier couvrent les fiches invalides, le choix et l’ordre des pièces A/B, la validation du plan, la conservation des fiches, les trames sans IA et les tableaux Word. Les tests navigateur couvrent aussi les formulaires sur mobile et le parcours de comparaison temporaire avec réponses IA simulées.

Les tests unitaires incluent un vrai PDF numérique et un vrai PDF scanné traité par OCR, la sélection partielle de contexte et les formats d’appels d’outils des trois fournisseurs (réponses simulées, sans consommation API).

Un test d’intégration démarre une API isolée et vérifie le cycle complet de conversation, la conservation normale, l’absence de conservation temporaire et l’absence de clé sur disque. Le fournisseur y est explicitement simulé. Les tests navigateur vérifient les dossiers, imports, la saisie dans le véritable serveur Euro-Office, l’assistance sur le document et une sélection, l’insertion d’une réponse simulée, les téléchargements DOCX/PDF, la persistance après rechargement, la reprise après navigation, le mobile et les protections d’origine. Euro-Office doit être démarré pour ces tests. Ils créent et suppriment leurs propres données.

La recherche Openlegi a été testée en direct sur cette machine. La génération IA réelle reste à tester avec les clés de l’utilisateur. Playwright utilise Chrome sur macOS ; définir `PLAYWRIGHT_CHROME` ou installer Chromium et adapter la configuration sur un autre système.

## Structure

- `src/` : interface React, éditeur et client API.
- `shared/workflows.ts` : catalogue de modèles, champs et structure des livrables partagés entre interface et serveur.
- `ROADMAP.md` : avancement et prochaines étapes.
- `server/` : Express, SQLite, extraction/OCR, MCP, adaptateurs IA.
- `tests/` : vérifications fonctionnelles et tests navigateur.
- `.data/` : données privées locales, jamais à versionner.

Documentation utilisée : [OpenAI Responses et outils](https://developers.openai.com/api/docs/guides/function-calling), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), [Mistral Chat](https://docs.mistral.ai/api/endpoint/chat), [client MCP TypeScript](https://ts.sdk.modelcontextprotocol.io/client).
