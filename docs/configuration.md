[Peritumia](../README.md) / [Documentation](README.md)

# Configurer l’espace et ses connexions

[Comptes](#comptes-et-cabinets) · [Sécurité](#sécurité-et-récupération) · [Euro-Office](#euro-office) · [Entreprises](#entreprises-bodacc-et-inpi) · [Judilibre](#jurisprudence-avec-judilibre) · [Openlegi](#openlegi) · [IA](#fournisseurs-ia) · [Données](#données-et-limites-du-pilote)

Pour installer l’application, choisissez le guide adapté à votre environnement. L’[installation locale](installation.md) réserve l’accès à votre machine. Le [serveur de cabinet](serveur-cabinet.md) permet un accès partagé par HTTPS.

## Comptes et cabinets

- Comptes individuels et cabinets, invitations par lien, rôles administrateur/éditeur/lecteur. Les clés IA, les jetons ChatGPT et les identifiants Openlegi sont chiffrés côté serveur. Le navigateur conserve les préférences de fournisseur, de mode et de modèle.
- À `/app`, créer un compte individuel ou un cabinet. Chaque compte possède aussi un espace personnel privé. Pour reprendre une ancienne base locale sans comptes, son propriétaire saisit le code de reprise à usage unique du répertoire de données. Le premier compte reçoit alors les dossiers dans son espace personnel. Le code de reprise sert à rattacher ces dossiers au premier compte. La migration du stockage et le kit de secours sont traités séparément. [Reprendre les données du pilote](installation.md#reprendre-les-données-du-pilote-local)
- **Paramètres → Compte & équipe** : changer d’espace, créer un cabinet, modifier son mot de passe ou se déconnecter. Enregistrer le document avant de changer d’espace.
- L’administrateur crée une invitation pour une adresse e-mail et un rôle, puis envoie l’invitation par e-mail en mode serveur (copie du lien en mode local sans SMTP). Le destinataire l’ouvre dans un autre profil de navigateur, crée son compte ou se connecte et accepte. Le lien expire après 7 jours et ne s’utilise qu’une fois ; il peut être révoqué.
- L’administrateur gère les membres et les connexions. L’éditeur crée et modifie les travaux accessibles. Le lecteur consulte et exporte les documents autorisés sans les modifier. Le dernier administrateur ne peut pas être retiré ou rétrogradé. Consultez la [matrice des droits](security/access-control.md#matrice-appliquée).
- Un dossier privé reste visible par son créateur. Les membres autorisés du cabinet peuvent consulter les dossiers partagés ainsi que leurs pièces et leurs documents. Seuls les éditeurs et les administrateurs qui ont accès au dossier peuvent consulter ses conversations avec l’assistant IA. Lorsqu’un document privé est partagé, le sélecteur propose de copier une version enregistrée. Déplacer l’original avec ses versions et ses relectures demande un choix explicite. Sans dossier, un travail reste privé à son créateur. Les administrateurs n’accèdent pas automatiquement aux dossiers privés des autres membres.
- Les mots de passe sont hachés avec scrypt et un sel aléatoire. Les sessions utilisent un cookie HttpOnly/SameSite (Secure en mode serveur) et expirent après 30 min sans interaction sur le serveur ou 4 h en local, 12 h depuis la connexion ou au redémarrage. La déconnexion, le changement de mot de passe, la révocation et les changements de rôle invalident les accès concernés, y compris les capacités Euro-Office. Une page ouverte vérifie périodiquement son identité.
- En mode clé API, le serveur utilise la clé de l’espace actif. En mode ChatGPT, il utilise le compte que le membre a relié à cet espace. Les autres membres ne peuvent pas consommer son quota. Openlegi utilise la connexion de l’espace.
- Ne versionnez jamais `.data/`, les fichiers d’environnement, les clés ou les sauvegardes.

Les tests automatisés couvrent plusieurs comptes/rôles, les invitations, les accès par identifiant direct, les exports, la révocation d’Euro-Office, le changement de mot de passe et la persistance chiffrée après redémarrage. Les fournisseurs IA et MCP y sont simulés.

## Sécurité et récupération

Ouvrez le [centre de sécurité](security/centre.md) pour gérer les sessions, restreindre les fournisseurs IA, suivre les alertes et préparer une reprise. La page **Compte & équipe** reste accessible aux membres qui ne gèrent pas le cabinet.

La [bêta 5](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.5) conserve la base et ses sauvegardes en clair. Pour migrer, conservez ensemble la base historique et son fichier `credentials.key` dans un emplacement chiffré. Suivez le [guide de migration et de récupération](security/chiffrement.md) avant de démarrer la **bêta 6**.

Dans la nouvelle version, ouvrez **Paramètres → Sécurité** avec un compte administrateur de l’espace. Vérifiez le moteur de chiffrement, le mode de déverrouillage, la date d’activation et la dernière rotation. Dépliez **Empreinte publique** pour comparer l’identifiant complet du destinataire de secours avec celui du kit.

- **Démarrage automatique.** Une clé protège l’accès à la base SQLCipher. Elle reste hors du répertoire des données, dans le volume `unlock` sous Docker. Protégez ce volume autant que la base.
- **Démarrage manuel.** Une phrase secrète permet de dériver la clé de déverrouillage avec scrypt. Utilisez une phrase longue et unique, indépendante du mot de passe de connexion à Peritumia.
- **Secours.** Conservez le kit privé hors du serveur, à l’écart des archives. **Préparer une récupération** explique comment vérifier le kit, contrôler la provenance et la date d’une sauvegarde et restaurer sur une installation neuve. Exécutez les commandes sur l’hôte. Ne transmettez aucun secret au navigateur.

Les archives chiffrées contiennent la base et son enveloppe de récupération. Sauvegardez séparément la configuration de l’installation et les secrets SMTP dans un emplacement protégé. Testez la restauration avant de retirer une ancienne copie.

## Euro-Office

`npm run office:setup` crée une configuration privée dans `.data/euro-office.json`, génère un secret JWT aléatoire et démarre une [image construite localement](../deploy/images/euro-office/Dockerfile). En RC5, elle associe les binaires officiels d’Euro-Office à Wolfi et initialise [sa propre base PostgreSQL](rc5.md#stockage-de-léditeur). L’éditeur écoute sur **http://127.0.0.1:8085**. Son premier démarrage peut prendre quelques minutes. Vérifiez que `curl http://127.0.0.1:8085/healthcheck` répond `true`.

Avec l’installation Docker Compose complète, ces adresses sont configurées automatiquement. Les indications suivantes concernent uniquement le développement avec Node sur l’hôte. Sur la machine de développement initiale, Docker utilise Colima. L’adresse de rappel est `http://host.lima.internal:3001`. Avec Docker Desktop, adapter `callbackBase` dans la configuration privée à `http://host.docker.internal:3001`. `url` doit être accessible au navigateur ET au serveur Peritumia. Redémarrer l’API après modification. Le secret partagé ne doit jamais être exposé dans le client ou versionné.

La restauration invalide les anciennes sessions Euro-Office, y compris leurs enregistrements en cours, et refuse une restauration si une autre sauvegarde a modifié la dernière version depuis l’ouverture de l’historique.

Le bouton **Enregistrer** de Peritumia attend le document réellement produit par Euro-Office avant d’annoncer le succès. Les exports Word et PDF portent sur la version actuellement ouverte. Le bouton natif d’enregistrement d’Euro-Office conserve également le contenu des documents déjà enregistrés ; le titre et le dossier se sauvegardent avec le bouton Peritumia. Pour un document temporaire, seul le bouton **Enregistrer** de Peritumia crée une entrée persistante.

Les brouillons temporaires restent en mémoire côté Peritumia. Les liens de lecture expirent après quatre heures d’inactivité ou douze heures depuis l’ouverture. Dès qu’Euro-Office confirme la fermeture, la lecture est bloquée. Une sauvegarde déjà demandée peut se terminer pendant les trente secondes suivantes. **Euro-Office conserve son propre cache de travail dans ses volumes Docker**, y compris en mode temporaire. Les clés des fournisseurs IA restent côté Peritumia. Gardez le pilote local en boucle locale. Pour héberger le cabinet, suivez le [guide du profil serveur](serveur-cabinet.md).

Les URL de téléchargement utilisent des jetons aléatoires à durée limitée. Les retours du serveur sont vérifiés par JWT ; les téléchargements acceptent uniquement le cache de l’instance configurée, sans redirection. La suppression d’un document invalide ses sessions Peritumia et supprime son DOCX enregistré ainsi que son historique ; les caches internes Euro-Office suivent leur propre cycle de nettoyage.

Le plugin Peritumia relie l’assistant au document par l’API de plugins d’Euro-Office ; aucun CDN n’est chargé. Les bibliothèques de la suite bureautique conservent leurs mentions de licence (voir `server/vendor/README.md`).

Documentation : [installation officielle Euro-Office](https://euro-office.github.io/documentation/installation/docker/), [code de l’API d’intégration](https://github.com/Euro-Office/web-apps/blob/master/apps/api/documents/api.js).

## Entreprises, BODACC et INPI

Dans **Mes dossiers**, [rattachez une entreprise](entreprises.md) à un client ou à un adversaire par nom, SIREN ou SIRET. Le contrôle des parties recherche aussi les SIREN identiques. La fiche du dossier permet de consulter les dirigeants et les chiffres diffusés, de suivre les annonces du BODACC et de prévisualiser puis importer les actes et comptes publics du RNE.

La recherche d’entreprises et le BODACC fonctionnent sans clé. Pour les documents du registre, un administrateur configure les accès de l’espace dans **Paramètres → INPI**. Les consultations se font sur demande ou selon les [veilles périodiques autorisées](veille-beta4.md). La synthèse juridique et financière est préparée localement à partir des sources retenues. Les mentions d’identité peuvent être reprises dans les modèles et l’éditeur Word.

## Jurisprudence avec Judilibre

Dans **Paramètres → Judilibre**, l’administrateur configure [l’accès PISTE de l’espace](judilibre-connexion.md). Choisissez le bac à sable pour les essais ou la production pour les recherches du cabinet. Les identifiants sont chiffrés sur le serveur. Cette connexion est indépendante d’Openlegi et des fournisseurs IA.

- Dans **Sources juridiques → Judilibre**, [recherchez et consultez une décision](judilibre-recherche.md) de la Cour de cassation ou d’une autre juridiction couverte. Vous pouvez copier la référence ou sélectionner un passage précis.
- Dans le dossier, [contrôlez un pourvoi ou un ECLI et suivez une recherche](judilibre-veille.md). Le contrôle est manuel par défaut. Une programmation quotidienne ou hebdomadaire est possible sur autorisation explicite. Évitez les noms et faits confidentiels dans les critères.
- Pour la prochaine demande à l’assistant, joignez jusqu’à trois décisions de 40 000 caractères chacune. Sélectionnez un extrait si nécessaire. Peritumia vérifie la provenance côté serveur sans rappeler PISTE. Relisez, masquez ou retirez le passage dans l’aperçu. Le fournisseur IA reçoit les passages retenus après confirmation.
- La réponse conserve un lien vers chaque source incluse. Une nouvelle demande nécessite de joindre à nouveau les décisions. Si la session change, si l’accès Judilibre est remplacé ou si la copie temporaire expire, rouvrez la décision.

## Openlegi

Connexion au MCP Openlegi, saisie ou importée en JSON, chiffrée par espace et révocable depuis les paramètres. Streamable HTTP avec repli SSE ; recherche directe et appels d’outils par l’IA. Sources Légifrance consultables, étapes de recherche visibles et limite de six cycles d’outils par demande.

Le dossier [`legi/`](../legi/README.md) contient une base de données de droit français
(corpus LEGI) dont les fichiers XML originaux sont suivis dans Git. Cet export de
référence est distinct de la connexion MCP Openlegi configurée dans l'application.

Un compte individuel fournit **sa propre connexion** ; dans un cabinet, **un administrateur configure la connexion commune** dans **Paramètres → Données & Openlegi** :

1. Saisir l’URL du serveur MCP et, si nécessaire, le token personnel. Le champ token utilise une authentification Bearer ; pour d’autres en-têtes, importer une configuration JSON.
2. Ou importer un fichier JSON contenant `{ "url": "https://votre-serveur.example/mcp", "headers": { "Authorization": "Bearer VOTRE_TOKEN" } }`. Les enveloppes `mcpServers` et `mcp_servers`, ainsi que `http_headers`, sont également acceptées. Le fichier doit identifier une seule connexion Openlegi. Les commandes locales et variables d’environnement ne sont pas exécutées ni résolues.
3. Cliquer sur **Tester et enregistrer**. La connexion n’est adoptée qu’après une initialisation réussie et la découverte d’outils compatibles. Une configuration invalide conserve la connexion précédente.
4. Utiliser **Vérifier la connexion** ou **Supprimer ma connexion** pour gérer cet accès.

L’URL et les en-têtes sont chiffrés en AES-256-GCM, comme les clés IA. Dans la bêta 6, la clé qui les protège est stockée dans la base SQLCipher. Ils ne sont jamais renvoyés par l’API de statut ni ajoutés aux requêtes IA. Les champs sont vidés après validation. La connexion appartient à l’espace actif et reste configurée après déconnexion ou redémarrage. Les membres d’un cabinet utilisent sa connexion ; leurs accès personnels ne servent jamais de repli. Seuls les administrateurs peuvent remplacer ou supprimer les accès du cabinet.

HTTPS est requis, sauf pour un serveur sur la boucle locale. Les redirections HTTP sont refusées et les adresses d’échange SSE doivent rester sur l’origine configurée. Aucun accès Openlegi n’est fourni automatiquement. Les anciennes variables `OPENLEGI_URL` / `OPENLEGI_TOKEN` et le fichier privé `.data/openlegi.json` **ne sont plus lus** ; les éventuels fichiers locaux existants sont laissés intacts. L’ancien script de copie automatique de la configuration Codex est supprimé.

L’absence de connexion dans l’espace actif désactive la recherche directe. Les autres demandes IA restent possibles sans outils Openlegi ; l’assistant reçoit alors une instruction explicite de ne pas présenter les références comme vérifiées via Openlegi.

## Fournisseurs IA

Le [guide des connexions IA](connexions-ia.md) détaille les accès, le choix du modèle et la configuration réseau.

- OpenAI propose la **clé API** facturée à l’usage et, en installation locale, le **compte ChatGPT (OAuth)** qui utilise le forfait ou les crédits du membre connecté. Les deux modes peuvent être configurés simultanément. [Connecter OpenAI](connexions-ia.md#openai)
- Adaptateurs OpenAI Responses (`store: false`), Anthropic Messages, Mistral, Ollama et Open WebUI via Chat Completions. Ollama local peut fonctionner sans clé ; les serveurs personnalisés ont une URL configurable. Erreurs et réponses interrompues signalées.

## Données et limites du pilote

Pour tester l’isolation des espaces, ouvrez plusieurs profils de navigateur sur la même installation. Les accès API vérifient l’hôte, l’origine et un en-tête spécifique. Même avec SQLCipher, protégez le disque de l’hôte, les volumes d’Euro-Office et les exports. Les [limites du chiffrement au repos](privacy.md#chiffrement-et-récupération) s’appliquent aussi aux sauvegardes du système.

Pour un import ordinaire, Peritumia conserve le texte extrait, les métadonnées et une empreinte du fichier. Gardez les originaux de ces pièces séparément ou rattachez-les depuis **Remises et dépôts**. Le rattachement et les remises archivées conservent les fichiers correspondants dans la base de l’installation. Pour un échange classé depuis un courriel .eml ou un ZIP e-Barreau, Peritumia conserve aussi le message et tous ses fichiers originaux. Les documents enregistrés dans Euro-Office sont conservés en DOCX dans la base avec un aperçu HTML. Pour DOCX/TXT/MD, les renvois indiquent un bloc extrait sans pagination originale. L’OCR peut comporter des erreurs. Un PDF mixte peut contenir des images dont le texte échappe à l’extraction. En cas d’alerte ou de doute, [vérifiez les pages avec le PDF original](import-et-commentaires.md#vérifier-un-pdf-mixte). Les caches OCR ne contiennent que les modèles de langue.

L’analyse utilise au maximum 90 000 caractères de pièces par demande. Au-delà, une sélection lexicale de pages est effectuée et **l’analyse partielle est signalée**. Il ne s’agit pas encore d’une recherche sémantique exhaustive sur de grands dossiers. Les originaux et les renvois doivent être vérifiés. Les réponses IA sont des projets, pas des documents juridiquement validés.

Après confirmation dans l’assistant, la demande, l’historique et les extraits dans leur version relue sont transmis au fournisseur IA choisi. Les recherches complémentaires autorisées peuvent adresser des requêtes juridiques à Openlegi. Le mode temporaire concerne la conservation par Peritumia, sans promesse sur la politique de conservation des fournisseurs. Le processus peut encore attendre une réponse distante après une annulation côté navigateur ; aucune nouvelle étape n’est lancée après détection de la déconnexion.

Le domaine, l’hébergement et la localisation sont choisis par l’exploitant. Le mode serveur ajoute HTTPS, la récupération et la vérification d’adresse par e-mail ; la [clé d’accès WebAuthn](security/comptes.md) est obligatoire pour tous les membres du serveur. Le SSO et la collaboration simultanée restent à préparer. En mode local sans SMTP, les invitations sont des liens à transmettre manuellement. En mode serveur, elles sont envoyées par e-mail. La publication open source et l’auto-hébergement sont suivis dans la [feuille de route](../ROADMAP.md).

## Isolation et audit des accès

SQLite ne dispose pas de RLS native dans cette application : les politiques sont appliquées côté serveur. Le [rapport d’audit](security/access-control.md) décrit les droits, les corrections, les tests et les limites. Le serveur de développement refuse désormais l’accès direct aux données privées, y compris via les imports Vite.
