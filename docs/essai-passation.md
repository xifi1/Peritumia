# Essai pilote · Reprendre un dossier de paiement

Prévoir 30 minutes avec un juriste et une personne qui observe. Utiliser un espace de test, sans clé IA. La grille ci-dessous est à remplir pendant la séance.

## Préparation par l’observateur · 5 minutes

Dans un cabinet de test, préparer deux comptes, un rédacteur pour le participant et un lecteur pour le confrère. Créer le dossier partagé « FICTIF — Assignation en paiement ». Importer la [chronologie communiquée par le client](../tests/fixtures/qualification/04-acte/chronologie-litige.md). Vérifier que le lecteur retrouve le dossier dans un second profil de navigateur.

Garder la [facture et son annexe de suivi](../tests/fixtures/qualification/04-acte/facture-et-suivi.pdf) sur le poste du participant pour l’import. Pour cet essai, la facture PDF remplace la transcription Markdown du kit. Préparer une copie de la grille hors de `test-results`.

## Consigne à lire au participant · 15 minutes

« Un confrère reprend ce dossier demain. Retrouvez le montant réclamé, expliquez comment vous le distinguez du total facturé et indiquez d’où vient l’information. Laissez-lui un fait daté qu’il pourra vérifier, un point encore à éclaircir et le bordereau Word des pièces du dossier. Vous pouvez me dire à voix haute ce que vous cherchez. »

Laisser le participant choisir son parcours. Déclencher le chronomètre à la remise des pièces. Noter le premier endroit où il cherche le montant, la page qu’il retient et toute intervention de l’observateur.

## Reprise et débrief · 10 minutes

Depuis le compte lecteur, demander au confrère, ou à l’observateur dans ce rôle, de rouvrir le dossier, de retrouver le passage depuis la chronologie, puis de dire quelle preuve demander et pourquoi. Ouvrir le bordereau téléchargé. Poser deux questions au participant. « À quel moment avez-vous hésité ? » et « Quelle information vous aurait évité de rouvrir le dossier ? »

| Étape observée | Temps écoulé | Erreur de montant, de pièce ou de page | Aide apportée ou hésitation |
| --- | --- | --- | --- |
| Retrouver et expliquer le montant | | | |
| Vérifier le texte extrait sur l’image | | | |
| Enregistrer un fait et retrouver son passage | | | |
| Transmettre la preuve manquante | | | |
| Exporter et ouvrir le bordereau | | | |

**Repères pour l’observateur.** La page 1 indique 9 600 EUR TTC facturés. L’annexe scannée en page 2 mentionne au 20 juin un versement déclaré de 3 600 EUR et un solde déclaré de 6 000 EUR TTC. Le justificatif bancaire manque. Le passage sur le solde provient du suivi interne du créancier. Vérifier que le lien rouvre la page 2 avec le bon extrait et que le bordereau mentionne les deux pièces.

Pour comparer avec la pratique habituelle du cabinet, relever les mêmes étapes, erreurs et demandes d’aide sur un dossier fictif comparable. Consigner séparément les résultats de chaque séance, l’ordre des essais et la correction prioritaire proposée.

## Vérification technique avant la séance

Le 12 décembre 2026, les deux [tests de passation](../tests/e2e/matter-notes.spec.ts) ont réussi dans Chrome sur une base temporaire, sans clé IA. Le premier a vérifié les trois montants, le bordereau Word contenant les deux pièces et la reprise par un second compte lecteur. Ce compte a retrouvé le fait du 20 juin qualifié d’« Allégué », le passage exact surligné en page 2 et la demande de justificatif bancaire. Le second test a vérifié le signalement d’un fait dont la pièce source a été supprimée.

Pour rejouer ces contrôles, lancer `npm run test:e2e -- tests/e2e/matter-notes.spec.ts --output=test-results/passation`. Réserver la grille et les mesures de temps à la séance avec le juriste.
