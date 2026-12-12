# Rechercher et rattacher une entreprise

## Sélectionner la bonne entité

1. Dans **Nouveau dossier**, allez à **Parties et premiers contacts**. Pour un dossier existant, ouvrez la modification de ses parties. Chaque partie dispose de sa propre commande **Rechercher une entreprise**.
2. Saisissez une dénomination, un SIREN de neuf chiffres ou un SIRET de quatorze chiffres. Appuyez sur Entrée ou choisissez **Rechercher**. La saisie seule ne déclenche aucun appel externe. Utilisez des termes publics, sans titre de dossier, note confidentielle ni détail sur le litige.
3. Vérifiez le SIREN, le statut et les adresses. Une recherche par nom ou par SIREN affiche le siège. Un SIRET peut désigner un autre établissement. Dans ce cas, l’adresse du siège est affichée séparément si elle est diffusible. Le lien **Annuaire des Entreprises** permet de consulter la fiche publique.
4. Si les informations existent, dépliez les dirigeants et les chiffres publiés pour examiner les fonctions, le chiffre d’affaires et le résultat net par exercice. Un tiret indique une valeur absente. Un zéro est une valeur publiée.
5. Cliquez sur **Choisir cette entreprise**, vérifiez la partie concernée puis enregistrez le dossier ou la modification des parties. Le formulaire de recherche n’enregistre pas le dossier. Pour reprendre des coordonnées actualisées, recherchez de nouveau la société et sélectionnez sa fiche.

Les résultats sont présentés par pages de cinq. Les noms, adresses ou identités protégés ne sont pas reconstitués. Le nombre de résultats indiqué par le service peut inclure des fiches écartées, par exemple un ancien SIREN remplacé. L’absence de résultat ne prouve pas l’absence d’immatriculation.

## Transmission et vérification

Le serveur de Peritumia interroge l’[API Recherche d’entreprises](https://www.data.gouv.fr/dataservices/api-recherche-dentreprises) sans clé. Il transmet les termes saisis et les paramètres de recherche et de pagination. Il ne joint pas les autres champs du dossier. Les identifiants séparés par des espaces, des points ou des tirets sont regroupés avant l’envoi.

La consultation conserve temporairement la fiche publique en mémoire sur le serveur, avec une référence liée à votre session et à votre espace. Au moment du rattachement, le serveur relit cette fiche et vérifie le SIREN. La référence est valable au maximum trente minutes. En cas d’expiration ou de redémarrage, relancez la recherche. Les données enregistrées dans la fiche de la partie correspondent à la date de consultation.

Le service publie ses [champs, restrictions de diffusion et limites d’appel](https://recherche-entreprises.api.gouv.fr/openapi.json). Lorsque la limite est atteinte, attendez le délai affiché puis relancez la recherche. La catégorie juridique et le code d’activité proviennent de l’unité légale. Pour interpréter une catégorie, consultez la [nomenclature de l’Insee](https://www.insee.fr/fr/information/2028129).

## Consulter les documents publics de l’INPI

Un administrateur configure les identifiants dans **Paramètres → INPI**. Choisissez l’environnement correspondant au compte. La préproduction sert aux essais. Enregistrez l’accès puis choisissez **Tester la connexion INPI** pour vérifier les identifiants auprès du service. La recherche d’entreprises et les PDF déjà conservés restent disponibles sans cette connexion.

Dans **Entreprises du dossier**, choisissez l’entreprise puis **Documents INPI**. Cliquez sur **Consulter les documents INPI** pour transmettre le SIREN au service. Les filtres de type, de période et de texte portent sur la liste obtenue. La date utilisée est celle du document ou, si elle manque, celle de clôture ou de dernière mise à jour.

**Aperçu** demande le PDF sélectionné à l’INPI et l’affiche page par page. Pour le conserver comme pièce, choisissez **Importer** puis **Confirmer l’import**. L’import demande à nouveau le fichier, conserve l’original et essaie d’en extraire le texte. Si le texte est illisible ou incomplet, consultez l’original. Si le même fichier est déjà reconnu dans les pièces du dossier, Peritumia rattache sa provenance sans créer de doublon.

**PDF conservés au dossier** permet de relire les originaux sans nouvelle requête à l’INPI. Les règles d’export du dossier s’appliquent aux aperçus et aux originaux. Une référence conservée peut ne plus figurer dans la liste publique. Vérifiez son statut avant toute diffusion.
