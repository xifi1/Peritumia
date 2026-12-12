# Bêta 3 · Revue documentaire et procédures du cabinet

Pour l’essai, créez un dossier fictif dans **Mes dossiers**. La revue, le suivi des preuves, les modèles de procédure et le minuteur fonctionnent sans clé IA. La révision assistée d’un passage nécessite une connexion IA et Euro-Office. Le contrôle des références peut utiliser l’index LEGI local ou, sur demande, la connexion Openlegi.

## Douze améliorations à essayer

| Dans Peritumia | Essai proposé | Guide |
| --- | --- | --- |
| Tableau d’analyse | Comparez deux contrats, corrigez un montant à partir de sa source et exportez le tableau en Excel ou en Word. | [Revue](revue-beta3.md) |
| Références juridiques | Vérifiez un article à la date retenue et contrôlez une décision citée. | [Références](contentieux-beta3.md) |
| Conclusions adverses | Comparez deux jeux d’écritures, validez les moyens à traiter et préparez un projet Word. | [Réponse](contentieux-beta3.md) |
| Chronologie | Rapprochez deux pièces qui ne s’accordent pas sur la date du même fait. | [Chronologie](contentieux-beta3.md) |
| Règles de négociation | Repérez un écart, comparez la position attendue à la solution de repli et examinez la demande de dérogation. | [Négociation](revue-beta3.md) |
| Éditeur Word | Comparez les reformulations proposées et acceptez un seul des passages. | [Rédaction](atelier-beta3.md) |
| Mémoire du cabinet | Relisez le masquage d’un extrait avant de le publier puis retrouvez la version source. | [Mémoire](atelier-beta3.md) |
| Procédures | Attribuez la vérification initiale à un collègue et choisissez la suite selon la réception du paiement. | [Procédures](#lancer-une-procédure) |
| Cohérence d’un acte | Confrontez le texte aux annexes et vérifiez les marques de révision du fichier enregistré. | [Contrôles](revue-beta3.md) |
| Tampons PDF | Vérifiez la position du numéro sur une copie avant de générer le lot. | [Pièces](contentieux-beta3.md) |
| Temps et honoraires | Mesurez une diligence, relisez la durée et contrôlez le budget avant de la porter au relevé. | [Temps](atelier-beta3.md) |
| Confidentialité | Limitez l’accès au dossier, choisissez les connexions permises et demandez deux visas sur la même version. | [Accès](#régler-la-confidentialité-du-dossier) |

## Lancer une procédure

1. Ouvrez **Procédures** dans le dossier. Sélectionnez **Recouvrement amiable** ou dupliquez ce modèle. Pour partir d’une page vide, choisissez **Nouveau modèle**.
2. Choisissez les tâches, pièces à demander, projets de documents, validations et décisions. Dans un texte de projet, utilisez `{{client}}`, `{{reference}}` et `{{dossier}}`. Les modèles sont partagés dans tout l’espace. Gardez les noms et renseignements propres au dossier hors des modèles. Le créateur et les administrateurs peuvent réviser les modèles enregistrés.
3. Pour chaque décision, choisissez l’étape suivante en cas de réponse positive et de réponse négative. Les renvois vont vers une étape ultérieure ou vers la fin de la procédure. Après un déplacement ou une suppression, contrôlez les renvois, car ceux qui ne sont plus valides reviennent à « Étape suivante ».
4. Attribuez chaque étape à un rédacteur du dossier et démarrez la procédure. L’exécution conserve le modèle utilisé, même si celui-ci évolue ensuite. Le responsable voit son action sur la vue d’ensemble. Il peut la transférer. Un administrateur ayant accès au dossier peut reprendre l’attribution si un collègue le quitte.
5. Pour une pièce, cliquez sur **Ajouter au suivi client**. Si la même demande existe déjà, elle est réutilisée. Confirmez la réception dans le suivi client puis rouvrez la procédure. La création d’un projet ajoute un document et sa première version dans le dossier. Une validation après rédaction porte sur la dernière version de ce projet. Si le texte évolue pendant la relecture, rouvrez la procédure.
6. Dans l’exemple, un règlement reçu termine la procédure. Dans le cas contraire, le cabinet doit examiner les suites avec le client. Consultez l’historique des étapes pour retrouver les décisions et les notes.

Le responsable confirme les étapes. Aucun envoi de courrier ni calcul d’échéance n’est automatique. Une validation de procédure reste distincte du visa d’un document. La fin de la procédure laisse le dossier ouvert. L’arrêt d’une procédure conserve les projets, les justificatifs et l’historique.

## Régler la confidentialité du dossier

Enregistrez le travail ouvert dans Word avant toute modification des règles. La modification ferme les sessions d’édition des documents enregistrés du dossier. Les règles sont facultatives et les dossiers existants conservent leurs accès initiaux lors de la mise à niveau.

- **Accès.** Un administrateur autorisé peut restreindre un dossier partagé à une liste de membres. Le créateur et l’administrateur qui effectue le réglage conservent l’accès. Un autre administrateur exclu ne voit plus ce dossier. Avant le départ du dernier administrateur habilité, désignez un autre administrateur autorisé. Si un départ prive le dossier de son responsable des exports ou du nombre de rédacteurs nécessaires aux visas, ajustez les attributions avant toute nouvelle remise. Le serveur vérifie les droits à chaque opération. Les onglets déjà ouverts se mettent à jour au prochain contrôle de session. Un dossier privé reste réservé à son titulaire.
- **IA.** Sélectionnez les fournisseurs, interdisez toute demande IA associée au dossier ou limitez-la à Ollama sur l’adresse locale du serveur. Le masquage obligatoire porte sur le nom exact du client, sans distinction de casse. Vérifiez les variantes, les personnes physiques, les coordonnées et les pièces dans l’aperçu. Les recherches externes de l’assistant sont désactivées en mode local ou avec masquage. L’utilisateur peut toujours consulter séparément une référence publique via Openlegi.
- **Exports.** Vous pouvez réserver les téléchargements de fichiers du dossier à un rédacteur. Le double visa s’applique aux versions Word enregistrées, y compris dans les lots de remise ou d’audience. Les exports de travail générés à la demande, par exemple un tableau, un bordereau ou un projet de réponse, ne sont pas des versions de document visées. Le responsable des exports reste contrôlé. Une ancienne archive de remise sans liste vérifiable des versions peut nécessiter la préparation d’une nouvelle remise.
- **Double visa.** Prévoyez trois rédacteurs autorisés. Dans l’historique, le demandeur choisit un premier relecteur puis, après son accord, un second collègue. Les décisions concernent une version précise. Téléchargez celle-ci depuis l’historique après le second accord. Toute nouvelle version exige ses propres visas. Le téléchargement direct du document en cours est désactivé.
- **Journal.** Le responsable autorisé peut consulter les 100 derniers événements, notamment les ouvertures de dossier dans l’interface, les changements de règles, les confirmations IA et les autorisations d’export. Une autorisation d’export ne prouve pas une remise à un tiers.

Les restrictions encadrent les opérations de Peritumia. Les personnes autorisées à lire peuvent voir le contenu. Les copies antérieures, captures d’écran, presse-papiers, textes ressaisis hors du dossier et accès directs aux fichiers du serveur restent sous la responsabilité du cabinet.

## Passage depuis la bêta 2

Enregistrez les documents ouverts, sauvegardez l’installation et vérifiez la sauvegarde avant de démarrer la nouvelle version. Conservez les sources et la configuration de la bêta 2. La bêta 3 ajoute ses tables et adapte les index de visa au premier lancement. Un retour à la version précédente nécessite de restaurer la sauvegarde antérieure dans des volumes neufs. La notice `LISEZ-MOI.txt` de l’archive légère détaille les commandes. Consultez aussi les guides [installation](installation.md) et [données traitées](privacy.md).

Cette préversion est destinée aux essais sur des exemples fictifs. L’extraction et les rapprochements nécessitent une relecture. La qualité des réponses des fournisseurs IA réels et l’usage en cabinet restent à évaluer.
