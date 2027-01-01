# Feuille de route Peritumia

Revue du 22 décembre 2026. Les priorités exprimées sont les fonctions métier, les modèles, la rédaction et l’analyse juridique. Le projet vise la diffusion open source et l’auto-hébergement, sans abonnement à Peritumia. La section 7 suit la livraison des améliorations métier et leur évaluation auprès des utilisateurs pilotes.

## 1. Pilote local — réalisé

- [x] Interface en français, inspirée de la direction graphique Harvey.
- [x] Six parcours de travail juridique et dossiers clients.
- [x] [Entreprises des dossiers](docs/entreprises.md) avec rapprochement par SIREN, veille BODACC manuelle ou programmée, import de pièces publiques INPI et synthèse locale.
- [x] Vérifier la recherche d’entreprises et la veille BODACC en direct avec un SIREN public, dans une base isolée.
- [ ] Valider la consultation et l’import avec les identifiants INPI d’un exploitant.
- [x] [Judilibre via PISTE](docs/judilibre-connexion.md) avec recherche filtrée, consultation des décisions, vérification des références, veille manuelle ou programmée par dossier et extraits pour l’assistant.
- [ ] Valider le connecteur avec un abonnement PISTE réel en complément des tests simulés.
- [x] Openlegi MCP : connexion par espace individuel ou cabinet, saisie/import JSON, recherche, suppression et stockage chiffré.
- [x] Connexions OpenAI, Anthropic et Mistral avec les clés de l’utilisateur.
- [x] Connexions Ollama et Open WebUI configurables par espace, avec test de connexion et choix du modèle. [Guide des connexions IA](docs/connexions-ia.md)
- [x] Bibliothèque LEGI locale avec recherche à une date donnée, consultation des versions, sélection pour l’assistant et citation dans Word. Le corpus intégré correspond à l’export du 13 juillet 2025. [Fonctionnement de la bibliothèque](README.md#bibliothèque-legi-locale)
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
- Contrôle du 9 décembre 2026. Les quatre dossiers sont passés avec `npm run test:metier`, ainsi que le contrôle d’absence de sortie réseau. La qualité des productions IA reste à qualifier.
- [x] Essayer l’assistant avec OpenAI sur des dossiers fictifs pendant la préparation de la RC2.
- [ ] Étendre l’évaluation métier à Anthropic et Mistral.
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
- [x] Profil serveur générique : domaines de l’exploitant, Caddy/HTTPS, ports internes non publiés et maintenance intégrée.
- [ ] Validation DNS, certificats publics et restauration sur l’hébergement réellement choisi.
- [ ] Politique de conservation couvrant également les caches Euro-Office.
- [ ] Supervision et journaux sans clés API ni contenu confidentiel inutile.
- [x] SMTP configurable, invitations par e-mail, premier compte protégé, vérification d’adresse et récupération à usage unique avec révocation des sessions.
- [ ] Essais à distance après validation de l’isolation et des accès.

Décisions à prendre avant provisionnement : fournisseur, budget et domaine. La localisation du serveur ne détermine pas à elle seule le traitement des données par les fournisseurs IA.

## 5. Préparation de la diffusion open source

- [x] Licence AGPL-3.0-only confirmée pour le code original ; fichier `LICENSE` ajouté (Mert Ozgur, 2026).
- [x] Revue des licences npm et Euro-Office, inventaire, notices et provenance des sources (`docs/legal/open-source-review.md`).
- [ ] Compléter les notices des composants natifs et les obligations de sources avant distribution officielle d’images précompilées.
- [x] Installation locale Docker Compose, configuration initiale, mises à jour, sauvegarde et restauration documentées dans `docs/installation.md`.
- [x] Parcours d’installation sur volumes vierges et restauration dans un second projet Docker, avec édition Word/PDF et accès chiffré conservé (`docs/installation-validation.md`).
- [x] Guide de contribution, procédure de sécurité, formulaires GitHub et CI avec tests, licences, dépendances et secrets.
- [x] CI exécutée sur GitHub. Le passage examiné a réussi les travaux Docker et de détection de secrets. L’audit npm a interrompu le travail qui enchaîne compilation et tests. [Exécution vérifiée](https://github.com/xifi1/Peritumia/actions/runs/47905183457)
- [x] Corriger localement les dépendances signalées. Le 9 décembre 2026, après installation propre sous Node 24, l’audit npm est passé de douze dépendances signalées à zéro. L’inventaire des licences a été régénéré. Les 53 tests unitaires et d’intégration, 30 parcours navigateur de l’application et 5 de la vitrine ont réussi. Le profil de cabinet sous Linux a également validé HTTPS, SMTP et Euro-Office.
- [x] Après intégration du correctif des dépendances, les travaux `tests` et `secrets` de la CI GitHub ont réussi sur `main` au commit `e9c96864e2f4`. Le travail Docker est réservé aux exécutions planifiées ou manuelles. [Résultats sur GitHub](https://github.com/xifi1/Peritumia/actions/runs/48194451428)
- [ ] Protéger `main` avec les contrôles requis après ce passage.
- [x] Exemples de configuration sans secrets ni données de dossiers, génération automatique du secret Docker.
- [x] Contrôle des secrets dans l’historique accessible et revue du contenu publiable ; rapport et limites documentés.

Les accès aux fournisseurs IA et aux autres services externes restent soumis à leurs propres conditions et coûts. L’auto-hébergement implique les coûts de l’infrastructure choisie.

## 6. Publication et retours de la communauté

- [ ] Retour des utilisateurs pilotes et corrections prioritaires.
- [x] Revue des droits applicatifs et tests d’isolation entre comptes, rôles et espaces. [Rapport et périmètre](docs/security/access-control.md)
- [ ] Rejouer les parcours d’accès avec plusieurs profils sur l’installation de cabinet retenue avant les essais à distance du lot 4.
- [x] Guides d’exploitation, de sauvegarde, de restauration et de dépannage pour l’installation locale et le serveur de cabinet. La recette sur l’hébergeur retenu reste suivie au lot 4. [Installation locale](docs/installation.md) · [Serveur de cabinet](docs/serveur-cabinet.md)
- [x] Pipeline de publication de la vitrine statique sur Vercel. Le déploiement de l’espace de travail du cabinet relève du lot 4. [Workflow du site public](.github/workflows/deploy-site.yml)
- [x] Informations de confidentialité, consentement Analytics et description des flux vers les services externes (`docs/privacy.md`).
- [x] [Notes du pilote 0.1.0](docs/notes-pilote.md), procédure d’installation et guide de contribution disponibles pour préparer l’ouverture.
- [x] Ouvrir le [dépôt GitHub](https://github.com/xifi1/Peritumia) au public et actualiser les mentions d’accès sur la vitrine.
- [ ] Suivre les premières contributions de la communauté.

## 7. Améliorations métier

### Premier lot livré — préparer et vérifier les pièces d’un dossier

- [x] **Bordereau de pièces.** Numérotation stable par dossier, libellé modifiable, date facultative et export Word. Les anciennes pièces reçoivent un numéro à la migration. Changer le libellé préserve les citations existantes.
- [x] **Recherche dans les pièces.** La recherche porte sur les noms, numéros, libellés et textes extraits du dossier ouvert. Chaque résultat de contenu ouvre la page ou le bloc correspondant.
- [x] **Vérification de l’OCR.** Le bouton **Vérifier un PDF** permet de comparer l’image de la page et son texte, puis de relancer l’OCR sur les pages choisies avant de confirmer l’import.
- [x] **Qualification technique.** Un essai Chrome vérifie la reconnaissance d’un montant scanné, sa recherche sur mobile en présence de fichiers homonymes, le contenu de l’export Word et la réouverture d’une citation après changement de libellé. Les tests de comptes couvrent la migration, les droits du lecteur et les accès entre espaces. [Parcours navigateur](tests/e2e/pieces.spec.ts) · [Contrôles des accès](tests/accounts.test.ts)

### Deuxième lot livré — relire et réutiliser le travail du cabinet

- [x] **Relecture des sources.** Depuis l’historique, consigner sur une version précise la référence, la date retenue pour le dossier, la date éventuelle du contrôle officiel et la conclusion signée par le compte connecté. Pour un article LEGI cité, conserver le texte de la version revue et la date de l’export local.
- [x] **Comparaison de deux versions Word enregistrées.** Choisir une version de référence et consulter les paragraphes ajoutés, retirés ou modifiés, y compris avec le rôle lecteur. La comparaison fonctionne sans IA depuis la liste des documents et l’éditeur.
- [x] **Modèles propres au cabinet.** Les administrateurs peuvent adapter les champs et les rubriques d’une trame, puis publier une révision. Les fiches et les plans en cours restent liés à la publication d’origine. La génération Word sans IA et l’isolation de deux cabinets sont couvertes par les [tests navigateur](tests/e2e/cabinet-work.spec.ts).

Pour évaluer le premier lot, reprendre le dossier fictif d’assignation et y joindre un PDF mixte de test. Demander à un pilote de retrouver le montant facturé, de vérifier sa transcription, puis de produire le bordereau. Relever le temps nécessaire et les erreurs de pièce ou de page avant et après le lot.

### Troisième lot livré — clausier de rédaction

- [x] Reprendre un passage Word ou adapter l’un des 38 exemples du clausier couvrant les 13 modèles de contrats, renseigner ses conditions d’usage et soumettre un brouillon dans l’espace de travail.
- [x] Publier une révision avec le rôle administrateur, rechercher une variante et compléter ses champs avant de l’insérer au curseur.
- [x] Retrouver la révision dans le document enregistré, comparer les formulations puis remplacer le passage choisi. Le [parcours navigateur](tests/e2e/clauses.spec.ts) couvre la sélection, la réouverture et l’export dans Euro-Office. Les [tests du clausier](tests/clauses.test.ts) vérifient les rôles, les révisions concurrentes et l’isolation des espaces.

Pour le pilote, choisir les variantes effectivement utilisées par le cabinet et faire relire leurs notes d’usage avant publication.

### Quatrième lot — chronologie et passation du dossier

- [x] Consigner et qualifier un fait depuis un extrait de pièce, le dater si la date est connue et retrouver le passage précis.
- [x] Transmettre une question, un justificatif manquant ou une réserve sur une version Word. Suivre les points ouverts, traités et les faits sans justificatif disponible.
- [x] Préparer la [séance pilote](docs/essai-passation.md) sur facture fictive avec annexe scannée et grille d’observation.
- [ ] Observer la séance avec un professionnel et prioriser les corrections d’après ses erreurs, ses hésitations et le temps mesuré.

### Cinquième lot — assemblage du contrat de prestation

- [x] Choisir les variantes publiées de recette, facturation et réversibilité depuis le modèle de prestation de services ou une adaptation du cabinet.
- [x] Saisir une seule fois les champs communs et créer un Word sans IA. Chaque clause garde sa révision pour la relecture dans Euro-Office. [Parcours d’assemblage](docs/modeles-word.md#assembler-un-contrat-avec-le-clausier)
- [x] Étendre l’assemblage à tous les modèles de rédaction de contrats et aux modèles personnalisés, en utilisant le plan de chaque révision.

### Sixième lot — créateur de modèles de rédaction

- [x] Créer un modèle vierge dans le cabinet, définir ses champs et ses rubriques, et insérer les réponses dans le texte du document.
- [x] Essayer le modèle avec des valeurs fictives, publier une version, puis l’utiliser sur un dossier pour générer une trame Word sans IA. [Guide du créateur](docs/modeles-word.md#créer-un-modèle-de-rédaction)
- [x] Importer un fichier DOCX ou DOTX avec l’identité du cabinet. Les documents produits conservent le logo, les mentions et la mise en page de la version utilisée. [Importer le papier à en-tête](docs/modeles-word.md#importer-votre-papier-à-en-tête)

### Septième lot — suivi du cabinet et relecture avant communication

- [x] Générer un point d’étape client à partir de faits choisis, relire le courriel et exporter le courrier sur le papier à en-tête du cabinet.
- [x] Suivre les justificatifs attendus par modèle et préparer une relance ciblée sur les pièces manquantes.
- [x] Contrôler les mentions de pièces avant l’export Word en distinguant les numéros du cabinet et les numéros adverses.
- [x] Confirmer une échéance sur sa pièce source, l’attribuer, la retrouver dans l’échéancier et la traiter depuis le dossier.
- [x] Classer un ZIP e-Barreau, conserver les originaux et sélectionner les pièces à ajouter au bordereau.
- [x] Éditer un relevé des diligences, provisions et travaux supplémentaires avec la référence de l’accord du client.

### Huitième lot — du premier contact à la remise du dossier

- [x] Vérifier les parties et les consultations antérieures à l’ouverture du dossier et consigner les décisions de l’avocat.
- [x] Préparer une fiche client d’une page sur les options amiables et contentieuses, le choix du client et la prochaine démarche.
- [x] Prévisualiser les données de l’assistant, retirer des passages, pseudonymiser les noms et les rétablir dans le projet de courrier.
- [x] Suivre les attestations, les transmissions à la CARPA, les paiements et les relances des missions d’aide juridictionnelle.
- [x] Préparer une remise au client ou au confrère successeur avec originaux vérifiés, inventaire et accusé.
- [x] Exporter les copies numérotées et l’inventaire à déposer par l’avocat dans Télérecours.

### Neuvième lot — écritures, négociation et suivi de l’exécution

- [x] Suivre chaque moyen ou prétention adverse, son passage, la réponse et sa pièce d’appui entre deux jeux de conclusions.
- [x] Suivre les demandes et contre-propositions par clause, conserver les instructions internes et sélectionner les points à communiquer en Word.
- [x] Repérer les renvois internes et annexes numérotés à vérifier ainsi que les champs restant à compléter.
- [x] Joindre à une relance un dépôt client limité aux justificatifs sélectionnés, puis accepter chaque pièce ou demander une nouvelle copie.
- [x] Adresser une demande de visa à un collègue sur une version Word précise et conserver sa décision dans l’historique.
- [x] Relier les obligations d’une décision à son dispositif et suivre les paiements, les obligations de faire et les justificatifs.

### Dixième lot — modèles de documents

- [x] Ajouter six trames Word préremplies par la fiche, adaptables en cabinet et en espace individuel.
- [x] Compléter le catalogue avec la demande de renvoi d’audience, la transmission d’une décision au client, le procès-verbal de recette, le protocole d’accord transactionnel, le mandat spécial de représentation et la lettre de fin de mission.
- [x] Porter le catalogue à 45 modèles avec 24 trames supplémentaires pour les procédures, les contrats commerciaux et le conseil aux particuliers et aux entreprises. [Catalogue des documents](docs/modeles-word.md#utiliser-les-modèles-de-documents)

### Onzième lot — préparation d’audience, veille et suivi contractuel

- [x] Classer un courriel .eml et ses pièces jointes en conservant le message original et les numéros existants.
- [x] Préparer un dossier de plaidoirie avec la version choisie des écritures, la page de garde, le bordereau et les pièces communiquées.
- [x] Comparer deux imports LEGI et consigner la version retenue d’un article cité dans un document.
- [x] Suivre les clauses de préavis des contrats signés, les reconductions, les responsables et les justificatifs de notification.
- [x] Préparer et relire une copie PDF expurgée pour un destinataire avant la remise.

### Douzième lot — actions du jour, retour d’audience et clôture

- [x] Depuis l’accueil, viser la version Word demandée, examiner une pièce déposée et traiter une échéance sur trois dossiers distincts.
- [x] Créer le compte rendu Word depuis le dossier de plaidoirie et rattacher le renvoi confirmé à la version source dans l’échéancier.
- [x] Vérifier les accusés de remise et attribuer les points en attente avant de clôturer un dossier. Retrouver les dossiers clos, consulter leur historique et les rouvrir.
- [x] Rejouer la [passation fictive](docs/essai-passation.md) avec deux comptes de test et vérifier l’extrait source et le bordereau Word. La séance avec un professionnel reste suivie au quatrième lot.

### Treizième lot — revue documentaire et procédures du cabinet

Les [douze améliorations de la bêta 3](docs/beta3.md) sont regroupées dans une seule préversion.

- [x] Comparer les pièces dans un tableau personnalisable, justifier les cellules et exporter en Word et Excel.
- [x] Contrôler les références juridiques, préparer la réponse aux conclusions, confronter plusieurs preuves et tamponner les PDF.
- [x] Appliquer des règles de négociation et approfondir les contrôles de cohérence avant signature.
- [x] Réviser les passages choisis dans Word et réutiliser les extraits validés de la mémoire du cabinet.
- [x] Configurer des procédures conditionnelles, attribuer les étapes et conserver la trace des validations.
- [x] Mesurer le temps, valider une diligence au tarif du collaborateur et suivre le budget.
- [x] Limiter l’accès, les fournisseurs IA et les exports par dossier, imposer le masquage du nom du client et deux visas sur la même version.
- [ ] Mesurer la qualité des propositions et le temps de relecture en conditions pilotes avec des professionnels volontaires.

### Quatorzième lot — intelligence du dossier et stratégie juridique

Les [douze évolutions de la bêta 4](docs/beta4.md) étendent les parcours du cabinet.

- [x] Reprendre un dossier depuis un repère de lecture, explorer le graphe des faits et rapprocher les versions contradictoires des pièces.
- [x] Relier les moyens aux preuves et à la jurisprudence, essayer les objections adverses et préparer les réponses validées.
- [x] Comparer les décisions Judilibre, consigner le contrôle de portée sur une version et programmer les veilles choisies.
- [x] Rechercher dans les travaux accessibles et ouvrir un dossier sur pièce après relecture.
- [x] Classer un message, transformer une date en échéance et exporter ou suivre les dates dans un agenda.
- [x] Publier une sélection pour un client et recueillir des instructions avec un accès révocable.
- [ ] Faire relire un dossier complet par des professionnels et mesurer les omissions, faux rapprochements et corrections nécessaires avant diffusion.

### Quinzième lot — accueil et navigation dans les dossiers

La [bêta 5](docs/beta5.md) raccourcit les parcours depuis l’accueil et la liste des dossiers.

- [x] Accéder depuis l’accueil aux dossiers récents, aux actions et aux rappels d’échéance.
- [x] Retrouver un dossier actif ou clos par plusieurs critères et revenir aux résultats filtrés.
- [x] Ouvrir une vue d’ensemble, puis une rubrique à la fois, avec un sommaire filtrable sur ordinateur et téléphone.
- [x] Conserver la question et les pièces choisies en ouvrant l’assistant depuis le dossier.
- [x] [Reprendre une saisie](docs/dossiers.md#reprendre-une-saisie) après interruption, avec un brouillon privé et un contrôle des modifications entre onglets.
- [ ] Compléter les [mesures de navigation](docs/audit-ux-dossiers.md) par des essais sur appareils physiques et avec un lecteur d’écran.

### Seizième lot — continuité du travail et suivi des contrats

- [x] [Retrouver les brouillons privés](docs/dossiers.md#reprendre-une-saisie) depuis l’accueil et rouvrir les formulaires avec leur contexte.
- [x] [Guider le choix des clauses](docs/clausier-guide.md) selon le contrat, la partie, la position de négociation et les règles du cabinet.
- [x] [Suivre les obligations](docs/suivi-contrats.md), les rappels validés, les avenants et leurs justificatifs à partir des passages signés.
- [x] [Contrôler la sélection avant transmission](docs/revue-transmission.md) et exporter un rapport Word interne.
- [x] [Piloter le cabinet](docs/pilotage.md) à partir des actions attribuées, délais, visas, dossiers sans activité, temps validés et budgets.

## 8. Chiffrement au repos et récupération — bêta 6

La [bêta 5](docs/beta5.md) conserve les dossiers et les sauvegardes en clair. Les travaux suivants concernent le [nouveau format de stockage](docs/security/chiffrement.md). Une migration explicite est nécessaire pour reprendre une base existante.

- [x] Chiffrer la base avec SQLCipher et conserver dans cette base la clé de protection des accès aux services externes.
- [x] Séparer la clé de démarrage des données et proposer un déverrouillage manuel par phrase secrète.
- [x] Prévoir un kit de secours hors serveur avec une enveloppe hybride ML-KEM-1024 et P-384, ainsi que des commandes pour renouveler la clé de la base ou le kit.
- [x] Sauvegarder la base et son enveloppe dans une archive chiffrée et authentifiée. Permettre de vérifier cette archive et de la restaurer sur une installation neuve.
- [x] Permettre aux administrateurs de consulter l’état du chiffrement et de préparer une récupération sans transmettre de secret au navigateur.
- [ ] Refaire un exercice de restauration sur l’hébergement retenu, avec des données fictives et des sauvegardes de plusieurs générations.
- [ ] Faire examiner la conception et la mise en œuvre du chiffrement par un spécialiste indépendant.

## 9. Sécurité du cabinet — bêta 7

- [x] Protéger les comptes du serveur par WebAuthn, limiter les sessions et permettre leur révocation.
- [x] Contrôler les pièces avant traitement, isoler la conversion et l’OCR et bloquer les imports du serveur si le scanner est indisponible.
- [x] Renforcer la confidentialité d’un dossier, la revue avant transmission et les restrictions sur les fournisseurs IA.
- [x] Regrouper les alertes, le journal vérifiable, les actions d’urgence et le suivi des contrôles dans le centre de sécurité.
- [x] Préparer la conservation hors site, la vérification des sauvegardes, l’inventaire des composants et les preuves de provenance des versions.
- [ ] Répéter la [mise à niveau](docs/beta7.md) chez l’hébergeur et valider les sauvegardes hors site, la collecte des journaux, les postes et les habilitations avec le cabinet.
- [ ] Conserver les protections GitHub actuelles et organiser les vérifications indépendantes lors du passage en version stable de production, selon le [plan du cabinet](docs/security/cabinet.md).

## 10. Images Docker — bêta 8

- [x] Actualiser les images de Peritumia, Euro-Office, ClamAV et Caddy et vérifier leurs sources.
- [x] Inventorier et [analyser les quatre images](docs/security/images.md) chaque jour et avant publication.
- [x] Bloquer la préparation de la version si une alerte élevée ou critique dispose d’un correctif.
- [ ] Réexaminer les alertes restantes sur les images construites chez l’hébergeur et [tester la mise à jour](docs/beta8.md) sur des données fictives.

## 11. Du premier contact au suivi du cabinet · bêtas 9 et 10

- [x] [Bêta 9](docs/beta9.md) · Reprendre le travail, négocier les clauses, suivre les contrats signés, préparer une remise et piloter le cabinet.
- [x] [Bêta 10](docs/beta10.md) · Relier questionnaires, procédures, espace client, préfacturation, recherche contextuelle, messagerie et agenda.

## 12. Dernière bêta avant la RC · sources 0.1.0-beta.11

- [x] Rapprocher demandes et dispositif, préparer l’exécution et le courrier client.
- [x] Rassembler les éléments à facturer et réserver le suivi des nouveaux règlements et provisions au cabinet fictif.
- [x] Importer une arborescence, vérifier le classement et les doublons.
- [x] Commenter les passages Word enregistrés, mentionner un collègue et résoudre les fils.
- [x] Retrouver les dossiers, échanges et contrats d’un client en contrôlant les homonymes.
- [x] Déléguer temporairement les échéances et visas à un membre déjà habilité.
- [x] Mesurer l’impact d’une pièce sur les faits, réponses et projets.
- [x] Contrôler les écritures, consigner les vérifications et transmettre les réserves.
- [x] Réutiliser les décisions et retours validés dans une jurisprudence interne.
- [x] Proposer deux dossiers fictifs dans un espace local séparé.
- [x] Ouvrir les commandes depuis la recherche avec ⌘ K ou Ctrl K.
- [x] Simplifier la première installation locale et diagnostiquer Docker.

## 13. Première version candidate · [RC1](docs/rc1.md) · 0.1.0-rc.1

La RC1 est réservée aux essais sur données fictives. Les [retours des pilotes et l’avis d’un praticien](docs/recette-rc1.md) restent à recueillir pour compléter les résultats des tests automatisés.

- [x] Vérifier les fonctions historiques et les flux de la vitrine dans la [revue globale de conformité](docs/legal/revue-globale.md).
- [x] Intégrer les [corrections de la revue juridique](docs/legal/suivi-beta11.md) aux douze parcours de la bêta.
- [ ] Faire valider les parcours par un praticien et documenter les conditions réelles d’exploitation. Maintenir le blocage des encaissements réels tant que le périmètre fiscal n’est pas qualifié.
- [x] Préparer la [recette des douze parcours](docs/recette-rc1.md) et les contrôles de retrait des accès.
- [ ] Faire relire les [exercices de la bêta 11](docs/beta11.md) par les pilotes et corriger les blocages relevés.
- [x] Répéter sur des données fictives la mise à niveau depuis la bêta 11 publiée, la restauration chiffrée et le retour arrière avec réapplication des révocations.
- [x] Ajouter à la CI les contrôles de reprise, de concordance avec Git et de cohérence des inventaires et rapports des quatre images.
- [ ] Vérifier les images des architectures cibles, les parcours du serveur HTTPS et les preuves de compilation avant publication.

## 14. Deuxième version candidate · [RC2](docs/rc2.md) · 0.1.0-rc.2

La [fiche de recette RC2](docs/recette-rc2.md) complète les parcours de la RC1. Les essais portent sur des dossiers fictifs et demandent une relecture des pièces et des projets.

- [x] Laisser l’utilisateur ou l’administrateur choisir le modèle d’IA, sans présélection ni changement automatique de mode de facturation.
- [x] Appliquer les [consignes du cabinet](docs/recette-prompt-cabinet.md) à la conversation, à la rédaction guidée et à l’assistant Word.
- [x] Vérifier le retrait des pièces avant l’envoi et distinguer les avertissements de l’application du texte à transférer dans Word.
- [x] Contrôler les citations, ouvrir les plages de pages citées et proposer de raccourcir un plan sur demande.
- [ ] Faire relire les projets et leurs renvois par les pilotes et un praticien.
- [x] Tester les migrations directes depuis la RC1 et la bêta 11 sur des bases chiffrées temporaires, puis restaurer les sauvegardes et réappliquer les révocations.
- [ ] Vérifier les images de distribution sur les architectures cibles et répéter la restauration Docker sur la révision retenue.

## 15. Troisième version candidate · [RC3](docs/rc3.md) · 0.1.0-rc.3

La [fiche de recette RC3](docs/recette-rc3.md) réunit les contrôles d’accès, de conservation des saisies et de navigation au clavier. Cette phase stabilise les parcours existants sur données fictives.

- [x] Exclure les conversations IA des données reçues par un lecteur et vérifier la reprise d’une sélection de pièces explicite.
- [x] Contrôler les modifications concurrentes des notes de procédure, des questionnaires, de la clôture et des projets.
- [x] Revoir l’historique des documents, le retour depuis Word, les recherches, les relances, les honoraires et le pilotage sur quatre formats d’écran.
- [x] Ajouter à la CI la migration depuis la RC2 et répéter la reprise depuis la RC2, la RC1 et la bêta 11.
- [ ] Faire relire les parcours et les livrables par les pilotes et un praticien.
- [ ] Vérifier les images de diffusion, leurs empreintes et les attestations sur la révision retenue pour publication.

## 16. Quatrième version candidate · [RC4](docs/rc4.md) · 0.1.0-rc.4

La [fiche de recette RC4](docs/recette-rc4.md) décrit les contrôles à répéter sur un cabinet fictif après mise à niveau, restauration et retour arrière.

- [x] Mettre à niveau SQLCipher et contrôler l’index LEGI avant son remplacement.
- [x] Actualiser les dépendances des images auxiliaires et vérifier les correctifs XML de ClamAV.
- [x] Ajouter à la CI la migration depuis la RC3, la réouverture d’un document Word et la reprise HTTPS sur des volumes neufs.
- [x] Vérifier les inventaires des images et produire des projets OpenVEX sans retirer d’alerte.
- [ ] Faire examiner les résultats par les pilotes et un praticien avant de décider du passage à la version stable.

## 17. Cinquième version candidate · [RC5](docs/rc5.md) · 0.1.0-rc.5

La [fiche de recette RC5](docs/recette-rc5.md) distingue les essais de l’installation, de la vitrine et de la reprise du cabinet sur données fictives.

- [x] Afficher sur l’installation la version et les sources de sa propre construction, indépendamment de la préversion publiée.
- [x] Activer les commandes de navigation de la démo dès que leur premier clic peut être traité.
- [x] Ajouter à la CI la migration depuis la RC4 en conservant les quatre trajets précédents.
- [x] Vérifier les versions de Peritumia et d’Euro-Office dans les inventaires et refuser un rapport Grype qui écarte des alertes.
- [x] Qualifier les quatre images sur AMD64 et ARM64 avec [zéro détection au moment des contrôles](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.5/ALERTES.md).
- [x] Vérifier la restauration HTTPS sur volumes neufs, les révocations et la réouverture d’un DOCX identique dans Euro-Office avec PostgreSQL 19.0.
- [ ] Faire relire les résultats par les pilotes et un praticien avant le passage à la version stable.
