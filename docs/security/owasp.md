# Vérifications de sécurité pour le développement

Cette grille reprend les dix catégories du [Top 10 OWASP 2025](https://top10.owasp.org/2025/) pour guider les revues de code et les essais de Peritumia. Pour chaque changement sensible, consignez les scénarios exécutés, les résultats et les écarts dans la revue technique. Les correspondances avec les mesures de l’ANSSI et les fonctions du NIST CSF 2.0 sont indicatives.

## A01 · Contrôle des accès

Couvrir avec une même matrice les rôles, les objets, les versions Word, les recherches, les exports et les liens publics. Ajouter une vérification d’identité pour les partages sensibles.

**Résultat attendu**

Un lecteur, un ex-membre et un autre cabinet voient uniquement les éléments autorisés. Un partage révoqué devient inutilisable sans attendre sa date d’expiration.

P0 · NIST PR.AA-05 · ANSSI 05, 06, 08, 09, 23

## A02 · Configuration sécurisée

Ajouter une politique CSP en observation puis appliquée, compatible avec Euro-Office. Restreindre les droits et réseaux des conteneurs. Isoler la maintenance du service web.

**Résultat attendu**

Les parcours Word, impression et connexion fonctionnent sous la politique appliquée. Une opération de secours ne dispose ni du réseau général ni des secrets SMTP et Office.

P0 · NIST PR.PS-01 PR.IR-01 · ANSSI 12, 19, 22, 23, 27

## A03 · Chaîne d’approvisionnement logicielle

Épingler Node par empreinte, automatiser les mises à jour, analyser les images et publier une nomenclature couvrant aussi les dépendances natives.

**Résultat attendu**

Une livraison reproduit l’inventaire npm, système et natif. Une image non approuvée ne peut pas être promue.

P0 · NIST GV.SC-09 PR.PS-02 · ANSSI 34, 35, 38

## A04 · Protection cryptographique

Pour un cabinet, rendre le choix du mode explicite et préférer le déverrouillage manuel ou un secret géré à part. Déplacer et contrôler le kit hors hôte. Faire relire le format hybride.

**Résultat attendu**

La sauvegarde de l’hôte ne réunit pas données et moyens de déverrouillage. La perte d’un moyen se résout par un exercice avec le kit.

P0 · NIST PR.DS-01 PR.DS-11 · ANSSI 11, 18, 21, 31, 37

## A05 · Données et commandes non fiables

Vérifier systématiquement la séparation données et commandes pour SQL, HTML, génération Word, CSV et outils. Traiter les résultats des modèles comme du contenu non fiable.

**Résultat attendu**

Les jeux de données fictifs comportant des caractères spéciaux restent du texte dans chaque sortie. Une validation automatique couvre les régressions.

P1 · NIST PR.PS-06 · ANSSI 38

## A06 · Conception des parcours sensibles

Mettre les dépôts externes en quarantaine avant toute analyse documentaire, ajouter un contrôle local, séparer OCR et conversion des volumes métier. Modéliser le chemin client → document → IA.

**Résultat attendu**

Un fichier non vérifié reste en attente, sans aperçu actif, OCR, indexation ou envoi IA. Un refus ne supprime pas l’original probatoire.

P0 · NIST ID.RA-05 PR.DS-10 · ANSSI 04, 19, 22, 41

## A07 · Authentification et sessions

Clés d’accès WebAuthn, authentificateur de secours, réauthentification sensible et révocation par appareil. Viser 30 min d’inactivité en cabinet et conserver le plafond de 12 h.

**Résultat attendu**

Une session inactive se verrouille avec avertissement et possibilité d’enregistrer le travail. La réinitialisation du mot de passe ne désactive pas le second facteur.

P0 · NIST PR.AA-03 · ANSSI 08, 10, 11, 13, 24

## A08 · Intégrité du code et des données

Conserver les protections GitHub actuelles, vérifier les tests et la provenance des versions. Prévoir la revue indépendante au passage en version stable de production. Consigner les exceptions.

**Résultat attendu**

Vérifier l’archive depuis un environnement vierge. L’attestation lie le dépôt, le commit, le processus approuvé et l’empreinte du fichier.

P0 · NIST ID.RA-09 RC.RP-03 · ANSSI 34, 37, 38

## A09 · Journalisation et alertes

Émettre des événements applicatifs minimaux et pseudonymisés. Alerter sur changements de droits, récupération, export massif et interruption de sauvegarde.

**Résultat attendu**

L’opérateur reçoit une alerte corrélée à un identifiant. Le journal externe ne contient ni pièce, ni URL complète, ni consigne IA, ni jeton, ni clé.

P0 · NIST PR.PS-04 DE.AE-06 · ANSSI 36, 39, 40

## A10 · Gestion des erreurs et des pannes

Limiter les messages publics à une liste prévue, retourner un identifiant d’incident et distinguer les erreurs métier des défaillances internes. Bloquer les actions sensibles si le contrôle échoue.

**Résultat attendu**

Une panne simulée du stockage, de l’éditeur ou du fournisseur ne renvoie ni détail technique ni donnée privée. Aucun traitement partiel n’est annoncé comme réussi.

P0 · NIST PR.IR-03 RS.MA-02 · ANSSI 37, 40
