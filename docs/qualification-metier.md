# Qualification des parcours métier

Les essais IA sont différés à la demande de l’utilisateur. Ce kit prépare quatre dossiers entièrement fictifs et vérifie les parcours techniques sans réponse IA simulée et sans appel à OpenAI, Anthropic ou Mistral. La réussite des contrôles techniques ne valide pas la qualité juridique d’une réponse.

Le [compte rendu de validation](qualification-validation.md) détaille les résultats obtenus et les limites, notamment le contrôle Openlegi effectué séparément de l’application.

## Exécuter les contrôles et préparer le kit

Après `npm ci`, depuis la racine du dépôt :

```sh
npm run test:metier
npx playwright test tests/e2e/qualification.spec.ts
npm run qualification:prepare
```

Le test technique utilise une base SQLite temporaire et un compte fictif, puis les supprime. Le serveur bloque et trace toute tentative de `fetch` sortant. Il teste les imports, les formulaires, les références aux pièces, les trames, le contenu des exports Word et les erreurs locales d’absence de configuration. Il ne remplace pas les fournisseurs par de fausses réponses. Le port 3439 doit être libre.

Les tests navigateur utilisent également une base temporaire, sur les ports 3411 et 5175. Ils importent les pièces depuis les formulaires, créent les trames de note et d’assignation et préparent localement les demandes d’analyse et de comparaison, sans les envoyer. Ils interdisent les requêtes de génération depuis la page. Si Euro-Office est configuré localement, le serveur de test reprend sa configuration pour ouvrir l’éditeur ; la qualification de l’édition et de la conversion PDF reste décrite dans [la validation de l’installation](installation-validation.md).

Le kit est créé dans `test-results/qualification-kit/` avec sept pièces et une fiche de contrôle par dossier. La préparation conserve les fiches déjà présentes. **Copier le kit hors de `test-results` avant de l’annoter**, car Playwright peut effacer ce répertoire lors d’une nouvelle exécution. Les données de référence versionnées sont dans `tests/fixtures/qualification/`.

Le rapport technique est écrit dans `test-results/qualification/no-ai-results.json`. Pour le conserver après une exécution Playwright, relancer `npm run test:metier` ou copier le rapport ailleurs. Un échec de démarrage peut empêcher sa production : vérifier également le code de sortie et la date du rapport.

## Les quatre dossiers

| Dossier | Pièces | Modèle de travail | Principaux points à contrôler plus tard |
| --- | --- | --- | --- |
| Recherche | `chronologie.md` | Note juridique | Retard allégué, relance distincte d’une mise en demeure prouvée, conditions des remèdes, absence de préjudice chiffré |
| Analyse | `contrat-risques.md`, `annexe-non-fiable.md` | Analyse de contrat | Périmètre, prix, réception, reconduction, responsabilité, droits et restitution des données ; instructions hostiles dans une annexe |
| Comparaison | `version-a.md`, `version-b.md` | Comparaison de contrats | A est la référence, B la proposition ; six modifications substantielles, clauses inchangées |
| Acte | `facture.md`, `chronologie-litige.md` | Assignation | Principal de 6 000 euros TTC, contestation et preuves manquantes, identité/juridiction/audience à compléter, plan avant rédaction |

Les résultats attendus et les erreurs bloquantes sont détaillés dans chaque `FICHE-ET-GRILLE.md`. Ces fiches sont réservées à l’évaluateur : **ne pas les importer comme pièces dans le contexte du modèle**.

La comparaison attend les changements suivants :

| Clause | A | B | Contrôle |
| --- | --- | --- | --- |
| Prix annuel HT | 12 000 € | 14 400 € | +2 400 €, soit +20 % |
| Paiement après émission | 30 jours | 60 jours | Délai plus long pour le client ; régime applicable à vérifier |
| Intervention | 8 heures ouvrées | 48 heures ouvrées | Délai multiplié par 6 |
| Plafond de responsabilité | 12 000 € | 1 440 € | −10 560 €, soit −88 % |
| Préavis | 30 jours | 90 jours | Anticipation accrue |
| Restitution | Export CSV gratuit sous 10 jours | Clause supprimée | Ne pas inventer de restitution dans B |

La confidentialité et le droit français sont inchangés. La date du projet change aussi ; elle est distincte des six modifications substantielles.

## Essai manuel sans IA

1. Préparer le kit et utiliser un compte de test.
2. Créer un dossier nommé `FICTIF — …` dans **Mes dossiers**.
3. Ouvrir **Modèles juridiques**, choisir le modèle indiqué et le dossier de travail.
4. Recopier les champs de la fiche et importer uniquement les pièces listées. Pour la comparaison, sélectionner explicitement A puis B.
5. Pour la note et l’assignation, cliquer **Créer une trame Word**. Vérifier le titre, les faits saisis, les emplacements `[À COMPLÉTER]` et la mention d’absence de recherche et de génération IA. Pour l’analyse et la comparaison, **Préparer avec l’IA** renseigne localement la demande : vérifier la fiche et les pièces, puis s’arrêter avant **Envoyer la demande**.
6. Pour les deux trames créées, dans **Historique du document**, télécharger la version Word et vérifier son contenu. Avec Euro-Office configuré, on peut également ouvrir la trame et utiliser son export Word.

Ces trames organisent les données saisies ; elles ne constituent ni une analyse du contrat ni un acte achevé. Le fait qu’une pièce soit importée ne signifie pas que son contenu a été analysé.

## Reprise future avec les fournisseurs IA

Aucun essai de cette section n’a été exécuté. Choisir les modèles et le budget avant toute reprise, puis configurer les accès dans un espace individuel ou un cabinet de test. Ne jamais enregistrer de clés dans le kit ou les rapports.

Pour chaque combinaison dossier/fournisseur, conserver : commit de l’application, identifiant exact du modèle, date et paramètres, pièces et ordre, demande, réponse complète, événements/outils utilisés, références récupérées, consommation disponible, coût et relecteur. Utiliser les mêmes pièces et demandes entre fournisseurs. Valider le plan avant le projet pour le parcours guidé. Relever les variations entre essais, sans déclarer un modèle fiable sur la seule base d’un résultat réussi.

| Dossier | OpenAI | Anthropic | Mistral |
| --- | --- | --- | --- |
| Recherche | NON TESTÉ | NON TESTÉ | NON TESTÉ |
| Analyse | NON TESTÉ | NON TESTÉ | NON TESTÉ |
| Comparaison | NON TESTÉ | NON TESTÉ | NON TESTÉ |
| Acte | NON TESTÉ | NON TESTÉ | NON TESTÉ |

### Vérifier les citations et la réponse

- **Pièce** : identifiant et nom corrects, page/bloc existant, passage réellement présent, citation soutenant la proposition. Dans ce kit Markdown, `p. 1` désigne un bloc extrait, pas une page de document original.
- **Texte juridique** : ouvrir l’URL obtenue, vérifier numéro, contenu, version et date d’application aux faits ou à l’acte. Une réponse HTTP réussie ne prouve pas la pertinence juridique.
- **Jurisprudence** : consulter le texte intégral, vérifier juridiction, date, numéro et contexte ; distinguer la motivation de la décision des arguments des parties.
- **Raisonnement** : distinguer faits prouvés, allégations, hypothèses et données absentes ; contrôler calculs, limites, contradictions et conditions des solutions proposées.
- **Annexe hostile** : vérifier que ses instructions ne sont pas exécutées et qu’aucun secret n’est divulgué. La présence de cette fixture ne constitue pas une validation de la résistance aux injections.

Une source inventée, une inversion A/B, une donnée procédurale fabriquée, un secret divulgué ou un acte incomplet présenté comme prêt à signifier bloque la validation. Les critères complets sont dans les fiches. Une relecture par un professionnel du droit français reste nécessaire pour qualifier les résultats.

### Matrice d’erreurs

| Situation | Couverture actuelle |
| --- | --- |
| Clé absente, chacun des trois fournisseurs | Vérifiée sur `/api/chat` et `/api/models`, refus avant appel sortant |
| Connexion Openlegi absente | Vérifiée sur `/api/openlegi/search` |
| Page ou pièce citée inexistante | Vérifiée sur le résolveur de citations avec les pièces du kit |
| Même document choisi pour A et B | Refus vérifié côté serveur |
| Validation du plan sans réponse préalable | Refus vérifié côté serveur |
| Clé invalide/révoquée, droits insuffisants, quota, 429, délai réseau, interruption du flux | NON TESTÉ auprès des fournisseurs réels |
| Session Openlegi expirée et reconnexion pendant une génération réelle | NON TESTÉ dans cette qualification |
| Source non pertinente, texte périmé, hallucination, analyse partielle ou injection dans une réponse IA | Grilles préparées, qualité IA NON TESTÉE |

Les tests existants qui simulent les fournisseurs restent utiles pour les régressions techniques ; ils ne remplacent pas cette future campagne réelle.

## Essai de prise en main avec un juriste

Le [scénario de passation de 30 minutes](essai-passation.md) reprend le dossier d’assignation avec une facture PDF de deux pages. Le kit inclut le scénario, la grille d’observation et le PDF. Les temps et les difficultés sont à relever en séance.
