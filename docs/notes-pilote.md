# Peritumia 0.1.0 — notes du pilote

Peritumia permet à un professionnel du droit français de préparer un dossier, de retrouver ses pièces et de rédiger un document Word sur sa propre installation. Le premier essai peut se faire avec un dossier fictif et sans clé IA. [Installer le pilote](../README.md#lancer) · [Créer son premier document](premiers-pas.md)

## Parcours disponibles

- **Préparer les pièces.** Numérotez les pièces d’un dossier, vérifiez l’OCR d’une page de PDF, retrouvez un passage dans le texte extrait et exportez le bordereau en Word.
- **Rédiger et relire.** Créez une trame Word, éditez-la dans Euro-Office et exportez-la en DOCX ou PDF. L’historique permet de comparer deux versions enregistrées et de consigner la vérification d’une source sur la version relue.
- **Travailler en cabinet.** Partagez un dossier avec les membres autorisés. Les administrateurs peuvent adapter et publier les modèles du cabinet. Les travaux en cours conservent la révision du modèle utilisée à leur création.
- **Consulter les textes.** La bibliothèque facultative recherche les versions d’articles dans l’export LEGI du 13 juillet 2025. Vérifiez la référence et sa date d’application avant de citer un texte dans un acte. [Guide de la bibliothèque](../README.md#bibliothèque-legi-locale)

## Qualification

Les contrôles locaux ont couvert l’édition et l’enregistrement dans Euro-Office, les exports Word et PDF, ainsi qu’une installation Linux avec HTTPS et SMTP. La CI a validé sur GitHub les tests du code, les dépendances, les licences et le scan de l’historique au commit `e9c96864e2f4`. [Résultats de la CI](https://github.com/xifi1/Peritumia/actions/runs/48194451428)

L’évaluation des productions de fournisseurs IA réels et leur relecture par des professionnels du droit restent à mener. Pour participer, utilisez les dossiers fictifs du protocole. [Qualification métier](qualification-metier.md) · [Guide de contribution](../CONTRIBUTING.md)

Le code original est sous AGPL-3.0-only. Le projet fournit les sources et les scripts de construction Docker. Les composants tiers et les données LEGI ont leurs propres conditions de réutilisation. [Licence](../LICENSE) · [Notices tierces](../THIRD_PARTY_NOTICES.md)
