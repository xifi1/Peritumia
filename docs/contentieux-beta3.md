# Préparer une réponse et vérifier ses sources

Les quatre outils s’ouvrent dans un dossier. Les propositions reposent sur le texte extrait des pièces et des documents enregistrés. La lecture d’un scan dépend de la qualité de l’OCR. Vérifiez les passages dans les originaux avant toute diffusion.

## Contrôler les citations

Dans **Références juridiques**, choisissez l’écrit et, si nécessaire, la date d’application. Cliquez sur **Contrôler localement**.

- Pour un article, le contrôle cherche une version unique du code et du numéro dans l’index LEGI local, ou ouvre directement l’identifiant LEGIARTI. Sans date saisie, il retient la date de l’export LEGI. Une date ultérieure exige une autre vérification. La fiche signale aussi une version qui ne couvre pas la date choisie.
- Pour une décision, le repérage couvre notamment les numéros de pourvoi, certaines références administratives, les identifiants français ECLI, JURITEXT et CETATEXT. Vous pouvez confronter le passage à une autre pièce du dossier. Les citations isolées restent comparables localement.
- Une citation entre guillemets est rapprochée d’une référence adjacente sur la même page ou le même bloc. Cette association peut être erronée. Les différences d’espacement, de casse et d’apostrophe sont tolérées. **Concordance textuelle** signifie que les mots ont été retrouvés. L’attribution, le contexte et la portée restent à apprécier. Un écart peut venir d’une coupure, d’une version différente ou d’une erreur de transcription.
- Si le texte comporte des zones structurées, la fiche indique la zone fournie qui contient l’extrait. À défaut, elle peut relever un titre comme « Réponse de la Cour ». Un extrait des moyens peut exprimer la position d’une partie.

La consultation **Openlegi** est facultative. Chaque clic envoie au serveur configuré pour l’espace uniquement le numéro ou l’identifiant affiché et, le cas échéant, le nom normalisé du code. Le serveur vérifie l’accès au dossier et le format des arguments. Il écarte les champs supplémentaires. L’écrit, la citation, le nom du client et le reste du dossier restent hors de la requête. Une recherche peut renvoyer de simples extraits. Quand un identifiant de décision est proposé, un deuxième clic permet de consulter son texte et de le rapprocher du passage.

Le contrôle est limité aux 250 premiers éléments repérés et à 50 vérifications LEGI distinctes par analyse. Les résultats restent à l’écran, sans enregistrement automatique ni envoi à un fournisseur d’IA.

## Répondre aux conclusions

1. Créez un jeu dans **Réponse aux conclusions adverses** et désignez sa pièce source.
2. Ouvrez **Préremplir les points adverses**. Chaque demande ou moyen proposé renvoie au passage exact. Les règles lexicales proposent jusqu’à 150 passages. Ajoutez manuellement les points omis.
3. En présence du jeu précédent, comparez les extraits. Vérifiez le point repris ou choisissez de créer un nouveau point. Relisez la réponse antérieure avant de la reconduire.
4. Contrôlez les pièces d’appui proposées. Le rapprochement compare les termes des 25 000 premiers passages examinés, avec quatre suggestions au maximum. Vous pouvez écarter un rapprochement, adapter l’intitulé et la réponse ou insérer une trame citant le justificatif retenu.
5. Cliquez sur **Valider le point**. Il reste « À traiter » ou « En préparation ». Seule une relecture explicite par le cabinet permet de le marquer « Répondu ».
6. **Exporter le projet de réponse (Word)** reprend l’ensemble du jeu choisi, les états, les extraits, leurs emplacements et les points restant à compléter. Relisez les mentions de travail avant diffusion.

## Confronter les preuves d’un fait

Dans **Chronologie du dossier**, **Repérer les événements** relève jusqu’à 300 dates par recherche. Vous pouvez cibler une pièce, examiner un fait proposé ou associer le passage à un fait existant. Les personnes ou organisations concernées sont renseignées par le cabinet.

Un fait conserve une source principale et jusqu’à douze passages complémentaires. Utilisez **Ajouter une preuve** pour sélectionner un extrait précis dans la pièce. Indiquez s’il confirme ou contredit le fait, ou reste à vérifier. Les extraits sont contrôlés à l’enregistrement. Si une pièce est supprimée, l’extrait déjà enregistré reste visible et la source indisponible est signalée.

Le filtre **Divergences à examiner** retient les preuves signalées comme contraires et les écarts de date ou de montant en euros entre le fait et les extraits associés. Une même facture peut mentionner plusieurs échéances ou plusieurs montants légitimes. Vérifiez les valeurs dans leur contexte. L’export Word reprend uniquement les faits affichés, dans l’ordre chronologique.

## Tamponner les PDF du bordereau

Dans **Pièces du dossier**, ouvrez **Tamponner les pièces PDF**. Sélectionnez les PDF numérotés du cabinet. Les pièces adverses sont exclues. Si l’original manque, rattachez le PDF importé. Le serveur vérifie son empreinte avant de le conserver. Une pièce ancienne dépourvue d’empreinte doit être réimportée.

Choisissez l’emplacement, l’opacité, la mention facultative et les pages à tamponner. Vérifiez le rendu avec **Voir le tampon**. Les numéros proviennent du bordereau. Le ZIP contient les copies et un bordereau Word limité à la sélection. Les originaux restent inchangés. Conservez les fichiers signés pour vérifier leurs signatures, car une copie tamponnée est un fichier modifié.

Les limites par lot sont de 30 fichiers et 50 Mo. Chaque PDF peut comporter jusqu’à 150 pages. Les PDF chiffrés ou illisibles doivent être traités séparément. Le tamponnage s’exécute dans le processus isolé de traitement documentaire.

Les téléchargements et l’aperçu tamponné respectent les restrictions d’export du dossier. Si les données sélectionnées changent pendant la préparation, actualisez le dossier puis relancez l’opération.

## Vérification sur données fictives

```sh
node --import tsx --test tests/contentieux-beta3.test.ts tests/litigation.test.ts tests/matter-notes.test.ts
PERITUMIA_TEST_LEGI=1 npx playwright test tests/e2e/contentieux-beta3.spec.ts
```

Le parcours navigateur utilise le corpus fictif et intercepte les appels Openlegi. Il vérifie la sélection explicite d’une référence, le contenu de la requête, les exports Word, l’aperçu PDF et l’archive ZIP.
