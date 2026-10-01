# Vos premiers pas dans Peritumia

L’assistant s’ouvre lorsque l’utilisateur n’a pas encore différé ou terminé le parcours de l’espace actif. Les installations existantes le verront aussi après cette mise à jour. Les documents et connexions déjà présents sont conservés.

## Les cinq étapes

1. **Votre espace** : confirmez votre espace individuel, rejoignez un cabinet dont vous êtes déjà membre ou créez un nouveau cabinet. Une création conserve votre espace personnel. Pour rejoindre un autre cabinet, utilisez le lien d’invitation fourni par son administrateur.
2. **Votre IA** : choisissez OpenAI, Anthropic, Mistral, Ollama ou Open WebUI, enregistrez votre connexion ([guide Ollama et Open WebUI](connexions-ia.md)) et utilisez **Tester et lister les modèles**. Sélectionnez ensuite un modèle de texte compatible avec les appels d’outils. Le test contacte le fournisseur pour lister les modèles ; il ne génère pas de texte et ne valide pas la qualité des réponses. La clé enregistrée reste chiffrée côté serveur.
3. **Openlegi** : saisissez l’URL et les identifiants de votre accès ou importez votre fichier de connexion MCP JSON. **Tester et enregistrer** vérifie l’accès avant de le conserver. Une connexion déjà enregistrée peut être vérifiée à nouveau.
4. **Euro-Office** : lancez le contrôle. Il indique si le serveur d’édition est configuré et s’il répond à Peritumia. L’accès du navigateur, l’édition et les exports doivent ensuite être vérifiés en ouvrant un document. En cas d’indisponibilité, demandez à la personne qui héberge l’application de vérifier l’installation et réessayez.
5. **Premier document** : donnez un titre à une trame de travail. Elle est enregistrée dans **Mes documents**, privée, sans dossier, puis ouverte dans l’éditeur. Elle ne nécessite ni IA ni connexion Openlegi. Si Euro-Office est indisponible, le document reste enregistré et pourra être édité une fois le service rétabli.

## Individuel, cabinet et rôles

L’espace individuel utilise ses propres accès. Un cabinet utilise les accès communs administrés pour ses membres ; il ne reprend pas les clés de leur espace individuel. Les administrateurs peuvent modifier les connexions. Les éditeurs peuvent utiliser les accès partagés et créer leur premier document. Les lecteurs peuvent consulter les états et terminer la visite, mais ne voient ni saisie de clés ni bouton de création de document.

Changer d’espace ne copie ni les connexions ni les dossiers. Les mêmes contrôles d’accès côté serveur s’appliquent depuis l’assistant et depuis les paramètres.

## Passer une étape et reprendre

Les étapes restent accessibles par la navigation numérotée. **Continuer** permet d’avancer sans connexion : les éléments manquants restent indiqués au récapitulatif. Terminer le parcours n’affirme pas que tous les services fonctionnent.

**Reprendre plus tard** enregistre l’étape et ouvre l’accueil. Un bouton sur l’accueil permet de reprendre. Le parcours peut toujours être rouvert depuis **Paramètres → Assistant de configuration**, même après l’avoir terminé. Enregistrez le document ouvert avant de relancer la configuration.

Seuls l’étape et le statut du parcours sont stockés dans la table SQLite `onboarding`, par utilisateur et par espace. Ils survivent à la déconnexion et au redémarrage et sont inclus dans la sauvegarde de la base. La progression d’un membre ne termine pas celle des autres. Le résultat du contrôle Euro-Office n’est pas présenté comme une vérification permanente : il doit être relancé après réouverture du parcours.

## Vérifications automatisées

```sh
npm test
npx playwright test tests/e2e/onboarding.spec.ts tests/e2e/accounts.spec.ts tests/e2e/qualification.spec.ts
npm run build
```

Les tests couvrent la reprise après rechargement, la séparation des progressions utilisateur/espace, la persistance après redémarrage, le mobile, la création du document et les rôles. Les listes de modèles et les états Euro-Office de panne/réussite sont simulés pour vérifier l’interface ; Openlegi utilise un serveur MCP de test local. Aucun fournisseur IA réel n’est appelé.

Un contrôle supplémentaire ouvre le premier document dans Euro-Office réel et relit son export Word. Ce test est ignoré si le service local n’est pas disponible ; un résultat ignoré ne valide pas l’intégration à l’éditeur.

Validation du 1er octobre 2026 : 43 tests techniques réussis, les trois tests de cet assistant réussis (dont Euro-Office réel, non ignoré), le parcours des comptes/cabinets et les quatre parcours de qualification réussis. Compilation TypeScript et build validés. Les fournisseurs IA réels n’ont pas été appelés.
