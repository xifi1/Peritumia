# Vos premiers pas dans Peritumia

L’assistant s’ouvre si vous n’avez pas encore différé ou terminé le parcours dans l’espace actif. Les documents et connexions déjà présents sont conservés.

## Découvrir le cabinet fictif

Sur votre [installation locale](installation.md), choisissez **Essayer avec des dossiers fictifs** dès la première étape ou dans **Paramètres → Compte & équipe**. Vous ouvrez un espace distinct avec deux dossiers de l’Atelier des Brumes. Comparez les dates de livraison, relisez le jugement puis répartissez un versement fictif. Vous pouvez suivre les [douze parcours d’essai](recette-rc1.md) sans connecter l’IA. Pour tester la restauration d’un cabinet fictif, suivez la fiche de votre version sur une installation isolée, [RC4 publiée](recette-rc4.md) ou [RC5 en préparation](recette-rc5.md). Les [vérifications de la RC3](recette-rc3.md) portent sur les droits et la reprise du travail. Les [contrôles complémentaires de la RC2](recette-rc2.md) couvrent aussi la rédaction assistée et le choix du modèle.

Le repère **Essai** est visible aussi par les membres invités. Leurs droits déterminent les dossiers qu’ils voient. La création est réservée aux rédacteurs et administrateurs d’une installation locale. Invitez uniquement des testeurs par lien. Les connexions à la messagerie et à l’IA sont bloquées. L’édition et certaines recherches peuvent encore utiliser le réseau.

Les modifications et imports restent enregistrés et entrent dans les sauvegardes. Utilisez exclusivement des données fictives. Pour sortir, ouvrez **Mon compte → Espace actif**. Le créateur peut choisir **Reprendre l’essai** depuis son espace habituel. Les invités le retrouvent dans la liste des espaces.

Pour supprimer le cabinet fictif, son créateur ouvre **Paramètres → Compte & équipe** dans l’essai, choisit **Effacer l’essai**, saisit `EFFACER` et confirme. Les travaux de tous les membres dans cet espace sont supprimés de la base active, y compris les dossiers privés. Les autres espaces et les comptes sont conservés. Les sauvegardes, journaux de sécurité, caches et fichiers téléchargés restent à gérer séparément.

**⌘ K** sur Mac ou **Ctrl K** ouvre la recherche. Sur mobile, utilisez le bouton de recherche dans l’espace. Le préfixe `>` limite la liste aux commandes disponibles. Une saisie ordinaire d’au moins deux caractères lance aussi une recherche sur le serveur de l’installation. Essayez `>clients`, puis sélectionnez un dossier dans la recherche et essayez `>jugement`. Déplacez-vous avec les flèches et validez avec Entrée.

## Les cinq étapes

1. **Votre espace** : confirmez votre espace individuel, rejoignez un cabinet dont vous êtes déjà membre ou créez un nouveau cabinet. Une création conserve votre espace personnel. Pour rejoindre un autre cabinet, utilisez le lien d’invitation fourni par son administrateur.
2. À l’étape **Votre IA**, choisissez votre fournisseur. Pour OpenAI en installation locale, choisissez la clé API de l’espace ou connectez votre compte ChatGPT pour utiliser son forfait éligible. Utilisez **Tester et lister les modèles**, puis sélectionnez un modèle de texte compatible avec les appels d’outils. Le test demande le catalogue au fournisseur sans générer de texte. [Guide des connexions IA](connexions-ia.md)
3. **Openlegi** : saisissez l’URL et les identifiants de votre accès ou importez votre fichier de connexion MCP JSON. **Tester et enregistrer** vérifie l’accès avant de le conserver. Une connexion déjà enregistrée peut être vérifiée à nouveau.
4. **Euro-Office** : lancez le contrôle. Il indique si le serveur d’édition est configuré et s’il répond à Peritumia. L’accès du navigateur, l’édition et les exports doivent ensuite être vérifiés en ouvrant un document. En cas d’indisponibilité, demandez à la personne qui héberge l’application de vérifier l’installation et réessayez.
5. **Premier document** : donnez un titre à une trame de travail. Elle est enregistrée dans **Mes documents**, privée, sans dossier, puis ouverte dans l’éditeur. Elle ne nécessite ni IA ni connexion Openlegi. Si Euro-Office est indisponible, le document reste enregistré et pourra être édité une fois le service rétabli.

## Individuel, cabinet et rôles

L’espace individuel utilise ses propres accès. Dans un cabinet, les administrateurs gèrent les connexions partagées. Les éditeurs peuvent les utiliser et créer leur premier document. Sur une installation locale, les administrateurs et les éditeurs peuvent également relier un compte ChatGPT dont le quota leur est réservé dans l’espace actif. Les lecteurs peuvent consulter les états et terminer la visite.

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
