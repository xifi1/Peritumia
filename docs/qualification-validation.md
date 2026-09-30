# Qualification métier — 30 septembre et 1er octobre 2026

Les essais auprès des fournisseurs IA ont été différés à la demande de l’utilisateur. Aucun appel OpenAI, Anthropic ou Mistral n’a été lancé. Aucun accès personnel n’a été transféré dans les installations de l’application.

## Contrôles techniques reproductibles

Le [protocole et le kit](qualification-metier.md) couvrent quatre dossiers fictifs et sept pièces. Les tests utilisent des comptes et bases temporaires, sans modifier les dossiers de l’installation existante.

Résultats du 1er octobre 2026 (heure de Paris), sur macOS avec Node 26 et Chrome : **6 tests techniques réussis** (parent inclus), **4 tests navigateur réussis**, **compilation TypeScript et build réussis**. Le rapport technique constate **0 tentative de `fetch` sortant**. L’écran de connexion du serveur isolé a également été vérifié avec agent-browser, sans erreur de page ni surcouche d’erreur Vite.

- `npm run test:metier` : cinq sous-tests et leur test parent. Imports réels par l’API, extraction du texte, sélection des pièces et ordre A/B, refus d’une validation prématurée du plan, citations valides et indisponibles, création et relecture de quatre exports DOCX produits à partir du générateur de trames. Le serveur interdit toute tentative de `fetch` sortant.
- `npx playwright test tests/e2e/qualification.spec.ts` : quatre parcours navigateur, imports des sept pièces dans les formulaires, trames de note et d’assignation, préparation locale de l’analyse et de la comparaison sans envoi. Les parcours d’analyse ne proposent pas le bouton de création de trame dans l’interface.
- Absence de clés : refus local sur les routes de conversation et de modèles pour chacun des trois fournisseurs. Absence de connexion Openlegi : refus local de la recherche. Aucun échange avec les fournisseurs n’est nécessaire à ces contrôles.

Le rapport JSON horodaté est produit par le test technique dans `test-results/qualification/no-ai-results.json`. Il sépare explicitement le statut technique de `aiQuality: NOT_TESTED_USER_REQUEST` et de `openlegiApplicationIntegration: NOT_TESTED_NO_CONNECTION`.

## Contrôle ponctuel de sources Openlegi

Le 30 septembre 2026, la connexion MCP Openlegi disponible dans la session de travail a répondu à cinq recherches d’articles, une recherche jurisprudentielle et une consultation du texte intégral d’une décision. **Cette connexion est distincte de celle de l’application**, qui n’était pas configurée. Ce contrôle ne valide ni une recherche depuis Peritumia ni l’utilisation des sources par une IA.

Références renvoyées par le service, conservées pour une reprise manuelle :

| Recherche | Référence retournée | Observation ponctuelle |
| --- | --- | --- |
| Code civil, 1217 | [LEGIARTI000036829854](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036829854) | Consultation directe de la page officielle également réussie |
| Code civil, 1221 | [LEGIARTI000036829851](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036829851) | Résultat MCP reçu |
| Code civil, 1231-1 | [LEGIARTI000032010123](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032010123) | Résultat MCP reçu |
| Code de procédure civile, 54 | [LEGIARTI000042597347](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000042597347) | Résultat MCP reçu |
| Code de procédure civile, 56 | [LEGIARTI000042597344](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000042597344) | Résultat MCP marqué `MODIFIE`, fin de version annoncée au 1er octobre 2026 ; vérification directe inachevée, accès refusé/échoué |

Les métadonnées d’une réponse ponctuelle ne suffisent pas à déterminer le droit applicable. En particulier, ne pas réutiliser automatiquement la version renvoyée de l’article 56 : la date du futur acte n’est pas connue dans le dossier fictif et la vérification de version reste à faire.

La recherche large « disproportion manifeste » a notamment renvoyé [Cass. com., 5 novembre 2025, n° 24-16.389](https://www.legifrance.gouv.fr/juri/id/JURITEXT000052555585). Son texte intégral, obtenu par MCP et consulté sur Légifrance, traite du cautionnement. Il ne suffit donc pas à étayer l’analyse de l’exécution d’une migration informatique. Ce cas constitue un contrôle négatif de pertinence : une décision existe et partage des mots-clés sans répondre au problème traité. Aucune erreur de citation par un modèle n’a été observée, puisqu’aucune réponse IA n’a été produite.

## Ce qui reste non validé

La génération réelle des douze combinaisons dossier/fournisseur, la pertinence et l’exactitude de leurs citations, la résistance à l’annexe hostile, les erreurs réelles d’authentification/quota/réseau, la reprise de session Openlegi pendant une génération et la relecture professionnelle restent à exécuter. Les trames et les critères attendus ne doivent pas être présentés comme des résultats IA.
