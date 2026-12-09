# Revue avant publication open source

## Préparation du 9 décembre 2026

Le périmètre retenu est la publication des sources du pilote. Le dépôt GitHub est privé à la date de cette revue. Les [notes du pilote](../notes-pilote.md) décrivent les fonctions testées, les essais métier restant à mener et les conditions d’installation.

| Vérification | Résultat observé |
| --- | --- |
| CI sur `main` | `tests` et `secrets` réussis au commit `e9c96864e2f4`. Le contrôle Gitleaks porte sur l’historique récupéré par la CI, avec l’exception documentée pour l’import XML immuable. [Exécution GitHub](https://github.com/xifi1/Peritumia/actions/runs/48194451428) · [Périmètre du corpus](../../legi/README.md) |
| Licences et provenance | `npm run licenses:check` valide les 437 entrées npm et l’empreinte de la source Office. Les notices identifient la DILA et l’export LEGI du 13 juillet 2025. Les réserves sur les images précompilées figurent ci-dessous. |
| Contenu GitHub | Huit branches distantes, six pull requests créées par des robots, aucun artefact Actions ni release recensé. Gitleaks n’a signalé aucun secret dans les titres, descriptions et commentaires examinés. L’adresse d’auteur reste visible dans l’historique Git. |
| Journaux Actions | Gitleaks a contrôlé le texte des journaux de 45 exécutions. Huit archives ne contenaient pas de journal texte et une archive était indisponible lors du contrôle. Aucune alerte dans les textes analysés. |
| Installation depuis GitHub | Clonage partiel testé avec un compte autorisé. Les sources de l’application, les scripts et le fichier Compose sont disponibles sans télécharger les XML du corpus. [Commandes d’installation](../../README.md#lancer) |

Au moment de l’ouverture, vérifier les changements intervenus depuis cette revue, y compris les journaux et artefacts récents. La protection de `main` reste à configurer. Après la bascule, vérifier l’accès au dépôt et aux guides sans connexion, puis actualiser les mentions d’accès dans le README, le guide d’installation, la vitrine et sa page de licence. Le parcours navigateur de la vitrine vérifie également ces mentions.

## Revue historique du 1er octobre 2026

Date : **1er octobre 2026**. Périmètre : dépôt au commit `990e941` et modifications de préparation présentes dans l’arbre de travail. Le dépôt est toujours privé ; cette revue ne le publie pas et ne vaut pas certification juridique ou audit de sécurité exhaustif.

**Addendum du 1er octobre 2026 :** après cette revue, l’auteur a choisi **AGPL-3.0-only** pour les nouvelles versions du code original. Voir [NOTICE](../../NOTICE) et [le guide de licence](licensing.md). Les mentions ISC et les comptes de dépendances ci-dessous décrivent l’état historique examiné ; les composants tiers et leurs mentions additionnelles ne sont pas relicenciés. L’inventaire courant reste celui de `third-party/npm-inventory.json`.

## Contribution et automatisation

- `CONTRIBUTING.md`, `SECURITY.md`, formulaire de bug et modèle de pull request ajoutés ; contact public et signalement privé : **admin@peritumia.fr**.
- GitHub Actions : compilation, tests unitaires, parcours navigateur sans fournisseurs réels, site public, contrôle des licences, `npm audit` et Gitleaks sur l’historique. Installation/restauration Docker hebdomadaire et à la demande.
- Permissions `contents: read`, actions épinglées par commit, aucun secret IA/MCP fourni aux tests. Captures de test fictives conservées 3 jours en cas d’échec. Dependabot couvre npm et les actions.
- Le workflow doit encore être exécuté sur GitHub après envoi des changements. Les validations locales ne sont pas un résultat GitHub Actions. La protection de branche et les règles de revue doivent être configurées lors de l’ouverture du dépôt.

## Licences

**Code original : ISC**, copyright Mert Ozgur 2026. L’inventaire du verrou couvre **433 entrées npm**, dépendances de développement et variantes de plateforme incluses. `npm run licenses:check` échoue en cas de dérive de l’inventaire, de licence inconnue ou de modification du bootstrap bureautique épinglé.

La revue des fichiers livrés a précisé les licences manquantes de busboy, streamsearch et png-js (MIT), et l’expression BSD de duck (BSD-2-Clause). L’option MIT est retenue pour JSZip. Les polices DM Sans et Libre Caslon Display sont sous OFL ; les outils Lightning CSS sous MPL restent identifiés. Le détail et les attributions sont dans [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).

Le bootstrap ONLYOFFICE, auparavant minifié, est maintenant livré sous sa forme source lisible, non modifiée, avec son en-tête et le texte **AGPL-3.0**. Son commit amont et son empreinte sont épinglés. Il n’est pas présenté comme un fichier uniquement ISC. L’analyse d’une adaptation ou d’une distribution combinée doit tenir compte de l’AGPL et des mentions additionnelles, y compris les notices et marques ; la séparation technique seule ne tranche pas leur portée juridique.

Pour l’image Euro-Office utilisée par Compose, les attestations OCI AMD64 et ARM64 désignent le même commit source. Les liens de source/compilation et les onze sous-modules sont conservés dans [euro-office-source.json](../../third-party/euro-office-source.json). Il s’agit de la provenance déclarée par l’amont, sans recompilation indépendante.

### Réserves pour les distributions binaires

La publication du dépôt source n’embarque pas `node_modules` ni l’image Euro-Office. Une distribution de site compilé ou d’image inclut en revanche des composants supplémentaires. Le build génère et embarque `/third-party-notices.txt` avec les textes disponibles des paquets installés, y compris les polices, et le texte AGPL.

Certaines archives npm ne livrent pas de LICENSE autonome : variantes natives esbuild/canvas/rolldown, brotli, dfa, fontkit, hash.js, isarray et tr46. Les métadonnées et notices README disponibles sont conservées, sans inventer les textes absents. Pour Pako, les en-têtes Zlib des sources sont ajoutés aux notices générées, en complément de son fichier LICENSE MIT. L’inventaire des licences incorporées aux binaires natifs (notamment rendu et OCR) et aux images système n’est pas couvert exhaustivement par le verrou npm.

**Avant une diffusion officielle d’images précompilées**, compléter ces notices à partir des sources correspondant aux versions distribuées et vérifier les obligations de fourniture de sources, notamment AGPL/MPL. Les articles 6 et 13 du [texte AGPL livré](../../third-party/licenses/AGPL-3.0.txt) doivent être pris en compte selon le mode de distribution et les modifications. Une référence à la branche `main` ne suffit pas pour une distribution binaire précise. Aucune image n’a été poussée dans un registre par cette préparation.

## Confidentialité

L’éditeur a confirmé l’identité et les coordonnées requises chez l’hébergeur, ainsi qu’une conservation d’un an des e-mails. Les pages publiques reflètent ces réponses. Le consentement préalable à Analytics a été demandé explicitement : aucun chargement avant accord, refus aussi accessible que l’acceptation, retrait dans le footer, expiration à 180 jours, filtrage des URL.

Les tests vérifient le refus, l’accord, le retrait, l’expiration, le stockage indisponible et le mobile. L’endpoint Analytics est simulé afin de ne pas envoyer de visites de test ; ces contrôles ne constituent pas un audit du service Vercel. Les durées du fournisseur sont distinguées entre identifiant, statistiques accessibles et conservation interne dans [publication.md](publication.md).

[docs/privacy.md](../privacy.md) décrit les données locales, les flux IA/MCP/Euro-Office/OCR, les durées codées et les limites de suppression/sauvegarde. La localisation et les politiques des fournisseurs ne sont pas déduites de celle de l’installation.

## Secrets et contenu publiable

Gitleaks 8.30.1 a contrôlé les **13 commits accessibles**, après récupération des branches et tags, sans secret détecté. Cette vérification ne couvre pas d’éventuels objets devenus inaccessibles, caches GitHub ou forks. L’adresse personnelle de l’auteur dans les commits est volontaire et reste conservée, conformément à sa demande ; le contact dans les pages et documents publics est `admin@peritumia.fr`.

Le scan de l’arbre publiable (154 fichiers suivis ou nouveaux non ignorés, exportés sans configuration privée) ne détecte également aucun secret. Les fichiers `.env`, données locales, clés de chiffrement, paramètres Codex et métadonnées Vercel restent exclus. Les rapports détaillés de contrôle restent hors du dépôt. Les captures de produit proviennent d’un espace fictif intercepté, décrit dans [la provenance des visuels](../design/landing.md). Aucun document client ne sert de fixture. Les visuels Harvey/Mobbin ne sont pas redistribués.

Le contrôle de dépendances npm n’a signalé aucune vulnérabilité connue à la date de revue ; il ne prouve pas l’absence de vulnérabilité dans le logiciel, les images système ou Euro-Office. Les essais IA réels restent différés à la demande de l’utilisateur.

## Validations locales

- 43 tests unitaires/intégration réussis, fournisseurs IA et MCP simulés.
- 16 parcours de la suite CI réussis, puis 4 parcours du pilote réussis avec le serveur Euro-Office réel : extraction du document, sélection, insertion, sauvegarde et exports Word/PDF.
- 5 tests du site public réussis, dont consentement et mobile ; 1 test réservé aux redirections Vercel distant non exécuté, car les modifications ne sont pas déployées.
- Compilations application et site public, build Docker Linux/Node 24, inventaire de licences et validation du workflow avec actionlint réussis.
- Aucun secret détecté dans les 13 commits accessibles ni dans les 154 fichiers de l’arbre publiable. Aucun appel IA réel ni publication d’artefact distant.

## Avant ouverture effective

1. Faire passer le workflow sur GitHub et activer les protections de branche adaptées.
2. Pour toute diffusion de binaires/images, traiter les réserves de notices et de sources ci-dessus.
3. Refaire les contrôles de licences et secrets après les derniers changements ; relire les pièces jointes et captures destinées à une release.
4. Publier des notes de version mentionnant le statut de pilote et la qualification IA différée. Retirer les mentions « dépôt privé » du site uniquement lorsque l’accès public est effectif.
