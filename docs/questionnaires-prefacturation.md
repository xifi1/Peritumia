# Questionnaires, préfacturation et règlements

## Préparer un dossier avec un premier contact

1. Dans **Mes dossiers → Premiers contacts et conflits**, enregistrez les noms, rôles et variantes utiles. Recherchez les rapprochements, examinez les éventuels retours des confrères et consignez votre décision. Seule la décision **Intervention retenue** pour les parties actuelles permet de créer un lien.
2. Dans **Questionnaires → Proposer un questionnaire**, choisissez **Facture impayée**, **Livraison contestée** ou **Préparation d’un contrat**. Vous pouvez ajouter une question et définir une durée de 1 à 30 jours. Vérifiez l’aperçu. Le lien et le code doivent circuler par deux canaux différents. Peritumia ne les envoie pas.
3. Le destinataire ouvre son espace avec les deux éléments. Dans le parcours d’impayé, un paiement partiel fait apparaître la question sur les règlements. Une livraison contestée entraîne les questions sur le bon de réception, les réserves ou les autres preuves, puis la correspondance. Changer une réponse retire les champs devenus inutiles et leurs valeurs.
4. Le navigateur chiffre le brouillon avant sa sauvegarde sur l’instance. Attendez l’indication d’enregistrement avant de quitter. Le même lien et le même code permettent de reprendre la saisie tant que l’accès reste valide. **Transmettre mes réponses** remet les réponses au cabinet et clôt la saisie. Pour apporter des corrections, demandez un nouveau lien.
5. Le cabinet clique sur **Actualiser les réponses**. Cochez uniquement les données à reprendre et ajustez les valeurs retenues. Si vous corrigez **Paiement partiel** de « Oui » à « Non », le détail des règlements et les justificatifs associés sont retirés de la sélection. Les réponses d’origine restent intactes. Choisissez les justificatifs à demander. Le contrôle de l’autre partie recherche les noms déclarés et corrigés parmi les fiches accessibles. Il ne garantit pas l’absence de conflit.
6. Confirmez la sélection, puis cliquez sur **Ouvrir un dossier pour ce contact**. Choisissez le questionnaire dans **Courrier à préparer à l’ouverture**. Vérifiez la sélection, les rapprochements et l’audience du dossier. À la création, le projet apparaît dans les documents et les justificatifs dans le suivi client. Sans sélection, aucune réponse n’est reprise.

Si les réponses révèlent une autre partie, vous pouvez l’ajouter lors de l’ouverture. Cliquez sur **Vérifier les noms**, examinez les rapprochements, puis confirmez de nouveau votre décision pour les parties modifiées. Si vous avez déjà modifié les parties sur la fiche du premier contact, consignez **Intervention retenue** pour cette nouvelle version et validez à nouveau la sélection avant d’ouvrir le dossier.

Les réponses initiales et la sélection restent distinctes. Après ouverture, le titulaire du premier contact peut les revoir dans **Contrôle des parties** s’il garde accès au dossier en écriture. L’ouverture ferme les liens du premier contact. Modifier les parties ou demander de nouvelles vérifications révoque également les accès concernés. La révocation supprime le brouillon chiffré associé et conserve les réponses déjà transmises. La possession du lien et du code permet l’accès sans vérification d’identité supplémentaire.

### Depuis un dossier existant

Dans **Suivi client → Espace client → Créer un accès client**, ajoutez le questionnaire à la sélection. Après réception, contrôlez les réponses dans l’espace du dossier et créez le projet. Un seul projet peut être créé à partir de cette réponse. Les demandes de pièces déjà présentes sont conservées. Pour recevoir les fichiers, ouvrez explicitement un [dépôt dans l’espace client](espace-client.md). Aucun courrier, fichier ou accès supplémentaire n’est publié automatiquement.

## Préparer les honoraires d’un dossier

Dans **Honoraires du dossier**, validez le temps enregistré et ajoutez les frais à refacturer et provisions reçues comme lignes du relevé. Un travail proposé ou accepté ne figure pas dans la préfacturation tant que vous n’avez pas créé sa diligence réalisée.

1. Cliquez sur **Préparer la préfacturation**. Choisissez la date de fin. Les lignes disponibles jusqu’à cette date comprennent les reports antérieurs. Répétez l’opération dans chaque dossier concerné.
2. Pour chaque diligence ou frais, choisissez **Facturer**, **Offrir** ou **Reporter**. Les lignes sans montant positif doivent être complétées, offertes ou reportées. Indiquez un motif individuel ou commun pour les offres et reports. La durée réelle issue du chronomètre reste conservée. Une ligne offerte ou reportée compte pour zéro minute facturée dans cette préfacturation.
3. Contrôlez les provisions. La déduction facultative impute les sommes disponibles de la plus ancienne à la plus récente, dans la limite des charges retenues. Le reliquat reste disponible. Une validation fige les lignes facturées, offertes et les provisions utilisées. Vérifiez les montants avant de confirmer.
4. Exportez le CSV avec un compte habilité à exporter le dossier. La préfacturation est une préparation interne. L’émission de la facture et la tenue comptable restent dans l’outil choisi par le cabinet.
5. **Rattacher une facture** enregistre sa référence externe et son échéance. **Enregistrer un règlement** exige un montant positif au plus égal au solde et une référence de règlement unique dans le dossier. Pour un versement couvrant plusieurs factures, distinguez les affectations par des références différentes. Ne saisissez pas une seconde fois une provision déjà imputée.
6. Un solde positif après l’échéance passe **En retard**. Vérifiez les encaissements, ajustez le texte, puis confirmez la préparation de la relance. La transmission reste manuelle. Le suivi autorise une préparation par facture et par jour, selon la date à Paris. L’historique distingue préparation et règlement.

### Échange comptable CSV

Le fichier utilise UTF-8 avec marqueur initial, le point-virgule comme séparateur, la virgule décimale, des champs entre guillemets et des dates AAAA-MM-JJ. Les montants sont en euros TTC. Une apostrophe protège les cellules susceptibles d’être interprétées comme des formules. Le fichier contient l’identité du client, la référence du dossier et les motifs. Réservez-le aux personnes autorisées.

| Ligne | Données à utiliser lors de l’import |
| --- | --- |
| Diligence ou frais | Importer uniquement la colonne **À facturer TTC (EUR)** pour les lignes **Facturer**. Les minutes réelles et facturées restent distinctes. |
| Provision | Soustraire uniquement **Provision imputée (EUR)**. Le montant initial peut être supérieur au montant imputé. |
| Règlement | Rapprocher la référence du règlement dans **Libellé**, la date et **Règlement (EUR)**. |
| Synthèse | Contrôler le solde TTC, l’état, la référence de facture et l’échéance. Ne pas additionner le solde aux lignes. |

Le numéro PF est local au dossier. Utilisez l’**Identifiant de préfacture** et l’**Identifiant de ligne** ensemble pour rapprocher les exports successifs. Une provision partiellement consommée ou un report conserve son identifiant de ligne dans une autre préfacture. Pour un règlement, utilisez l’identifiant de préfacture et la référence du versement. Une nouvelle extraction actualise les informations de paiement et garde les identifiants. Le compteur recense les demandes d’export, sans confirmer leur import dans le logiciel destinataire.
