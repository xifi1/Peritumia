# Feuille de route Peritumia

Cette feuille de route reprend les besoins exprimés et l’état vérifié du dépôt au 30 septembre 2026. Priorité confirmée par l’utilisateur : fonctions métier, modèles, rédaction et analyse juridique. Les lots suivants restent à planifier.

## 1. Pilote local — réalisé

- [x] Interface en français, inspirée de la direction graphique Harvey.
- [x] Six parcours de travail juridique et dossiers clients.
- [x] Openlegi MCP : recherche et consultation des sources.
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
- [ ] Essais représentatifs relus par un professionnel du droit français.

Les modèles sont des supports de rédaction ; les références applicables sont recherchées et vérifiées au moment du travail.

## 3. Comptes et espaces de travail

Objectif : permettre les essais de plusieurs utilisateurs avec une séparation effective de leurs données.

- [ ] Comptes, connexion, déconnexion, expiration et révocation des sessions.
- [ ] Espaces individuels et espaces de cabinet ; reprise des données du pilote.
- [ ] Invitations et rôles administrateur, éditeur et lecteur.
- [ ] Accès aux dossiers privés et aux dossiers partagés contrôlé côté serveur.
- [ ] Isolation des pièces, conversations, documents, exports et sessions Euro-Office.
- [ ] Clés personnelles séparées par utilisateur ; clés d’équipe séparées par espace.
- [ ] Tests avec deux espaces et plusieurs rôles, notamment accès direct par identifiant, export et révocation.

Critère de fin : un utilisateur ne peut ni consulter ni modifier les données d’un autre espace ; un lecteur ne peut pas modifier un dossier partagé, y compris via l’API et l’éditeur.

## 4. Hébergement de test en France

- [ ] Choix d’un hébergeur et d’une région en France ; nom de domaine de test.
- [ ] Déploiement de l’application, du stockage et d’Euro-Office.
- [ ] HTTPS, gestion des secrets, sauvegarde et restauration vérifiée.
- [ ] Politique de conservation couvrant également les caches Euro-Office.
- [ ] Supervision et journaux sans clés API ni contenu confidentiel inutile.
- [ ] Essais à distance après validation de l’isolation et des accès.

Décisions à prendre avant provisionnement : fournisseur, budget et domaine. La localisation du serveur ne détermine pas à elle seule le traitement des données par les fournisseurs IA.

## 5. Commercialisation — Stripe en mode test

- [ ] Définition des offres individuel / cabinet, tarifs et règles de sièges.
- [ ] Compte Stripe de test, souscriptions et portail client.
- [ ] Webhooks vérifiés et traitement des événements répétés.
- [ ] Droits d’accès liés à l’abonnement ; essais, résiliation et échecs de paiement.
- [ ] Parcours complet vérifié sans paiement réel.

Décisions à prendre : tarifs, durée d’essai et traitement des sièges supplémentaires. Les consommations IA restent facturées par le fournisseur de l’utilisateur.

## 6. Préparation de l’ouverture commerciale

- [ ] Retour des utilisateurs pilotes et corrections prioritaires.
- [ ] Revue des accès, des dépendances et des conditions de distribution d’Euro-Office.
- [ ] Documentation d’exploitation, restauration et support.
- [ ] Documents contractuels et informations de confidentialité validés.
- [ ] Validation explicite de l’ouverture et du passage des paiements en mode réel.
