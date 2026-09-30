# Feuille de route Peritumia

Cette feuille de route reprend les besoins exprimés et l’état vérifié du dépôt au 30 septembre 2026. Priorité confirmée par l’utilisateur : fonctions métier, modèles, rédaction et analyse juridique. Orientation confirmée : diffusion open source et auto-hébergement, sans abonnement à Peritumia. Les lots suivants restent à planifier.

## 1. Pilote local — réalisé

- [x] Interface en français, inspirée de la direction graphique Harvey.
- [x] Six parcours de travail juridique et dossiers clients.
- [x] Openlegi MCP : connexion par espace individuel ou cabinet, saisie/import JSON, recherche, suppression et stockage chiffré.
- [x] Connexions OpenAI, Anthropic et Mistral avec les clés de l’utilisateur.
- [x] Import de pièces, extraction et OCR local.
- [x] Conversations conservées ou temporaires.
- [x] Euro-Office : édition Word, assistance sur une sélection, exports DOCX/PDF.
- [x] Tests automatisés du pilote, dont un parcours dans le véritable serveur Euro-Office.
- [ ] Validation de la génération réelle avec les clés et cas de test de l’utilisateur. Les tests des fournisseurs utilisent des réponses simulées.

## 2. Fonctions métier — lot prioritaire livré, validation à poursuivre

- [x] Neuf modèles de travail avec formulaires, filtres et pièces sélectionnées.
- [x] Champs requis, validation explicite du plan, fiches reprises avec les conversations et trames Word sans IA.
- [x] Parcours d’analyse des risques et de comparaison A/B : consignes structurées de tableaux, version de référence explicite et limites des extraits. Les résultats réels restent à évaluer avec un fournisseur IA.
- [x] Citations vers les pages/blocs extraits, références indisponibles signalées, analyses partielles signalées.
- [x] Historique, aperçu, téléchargement Word et restauration ; protection contre les sauvegardes obsolètes.
- [x] Travaux du dossier regroupés, recherchables et filtrables.
- [x] Quatre dossiers fictifs et sept pièces pour qualifier recherche, analyse, comparaison et acte ; contrôles techniques sans IA et grilles de relecture (`docs/qualification-metier.md`).
- [ ] Campagne réelle OpenAI, Anthropic et Mistral : différée à la demande de l’utilisateur, sans appel ni dépense IA pour le moment.
- [ ] Essais représentatifs relus par un professionnel du droit français.

Les modèles sont des supports de rédaction ; les références applicables sont recherchées et vérifiées au moment du travail.

## 3. Comptes et espaces de travail

Objectif : permettre les essais de plusieurs utilisateurs avec une séparation effective de leurs données.

- [x] Comptes, connexion, déconnexion, expiration et révocation des sessions.
- [x] Assistant de première utilisation en cinq étapes, reprise par utilisateur/espace, connexions selon le rôle, contrôle Euro-Office et premier document sans IA.
- [x] Espaces individuels et espaces de cabinet ; reprise des données du pilote.
- [x] Invitations et rôles administrateur, éditeur et lecteur.
- [x] Accès aux dossiers privés et aux dossiers partagés contrôlé côté serveur.
- [x] Isolation des pièces, conversations, documents, exports et sessions Euro-Office.
- [x] Clés IA et connexion Openlegi par compte individuel ou par cabinet, administrées pour ses membres, sans repli personnel.
- [x] Tests avec deux espaces et plusieurs rôles, notamment accès direct par identifiant, export et révocation.

Critère de fin : un utilisateur ne peut ni consulter ni modifier les données d’un autre espace ; un lecteur ne peut pas modifier un dossier partagé, y compris via l’API et l’éditeur.

## 4. Hébergement de test en France

- [ ] Choix d’un hébergeur et d’une région en France ; nom de domaine de test.
- [ ] Déploiement de l’application, du stockage et d’Euro-Office.
- [ ] HTTPS, gestion des secrets, sauvegarde et restauration vérifiée.
- [ ] Politique de conservation couvrant également les caches Euro-Office.
- [ ] Supervision et journaux sans clés API ni contenu confidentiel inutile.
- [ ] Vérification des adresses e-mail et récupération de compte pour un service distant.
- [ ] Essais à distance après validation de l’isolation et des accès.

Décisions à prendre avant provisionnement : fournisseur, budget et domaine. La localisation du serveur ne détermine pas à elle seule le traitement des données par les fournisseurs IA.

## 5. Préparation de la diffusion open source

- [x] Licence ISC confirmée pour le code original ; fichier `LICENSE` ajouté (Mert Ozgur, 2026).
- [ ] Vérifier les licences des dépendances et les conditions de distribution d’Euro-Office ; conserver les mentions requises.
- [x] Installation locale Docker Compose, configuration initiale, mises à jour, sauvegarde et restauration documentées dans `docs/installation.md`.
- [x] Parcours d’installation sur volumes vierges et restauration dans un second projet Docker, avec édition Word/PDF et accès chiffré conservé (`docs/installation-validation.md`).
- [ ] Ajouter un guide de contribution et une procédure de signalement des vulnérabilités.
- [x] Exemples de configuration sans secrets ni données de dossiers, génération automatique du secret Docker.
- [ ] Vérifier le contenu et l’historique du dépôt avant publication publique.

Les accès aux fournisseurs IA et aux autres services externes restent soumis à leurs propres conditions et coûts. L’auto-hébergement implique les coûts de l’infrastructure choisie.

## 6. Publication et retours de la communauté

- [ ] Retour des utilisateurs pilotes et corrections prioritaires.
- [ ] Revue des accès et de l’isolation avant toute utilisation à plusieurs.
- [ ] Documentation d’exploitation, sauvegarde, restauration et dépannage.
- [ ] Informations de confidentialité et description des flux vers les services externes.
- [ ] Première version publique documentée, notes de version et suivi des contributions.
