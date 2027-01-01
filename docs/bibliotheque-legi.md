[Peritumia](../README.md) / [Documentation](README.md)

# Bibliothèque LEGI locale

Le [corpus XML](../legi/README.md) du dépôt correspond à l’export du **13 juillet 2025**. Il ne se met pas à jour automatiquement. Vous pouvez utiliser la [connexion Openlegi](configuration.md#openlegi) indépendamment de cette bibliothèque.

[Importer](#construire-lindex) · [Actualiser](#actualiser-les-textes) · [Consulter](#consulter-et-citer-les-articles) · [Docker](#utiliser-lindex-avec-docker) · [Tester](#tester-la-bibliothèque)

## Construire l’index

Si vous avez suivi le [clonage léger](../README.md#lancer), lancez `git sparse-checkout disable` depuis le dépôt pour récupérer le corpus avant de construire l’index. Prévoyez 9,51 Go pour le corpus en plus de celui de l’index.

Le répertoire `legi/` contient les XML de référence. Depuis la RC5, l’import et
la recherche plein texte FTS5 utilisent SQLite 3.55.0 dans le [module SQLCipher
4.22.0 de Peritumia](../scripts/build-sqlcipher.mjs), révision `r1` avec
[deux correctifs FTS5](../third-party/patches/sqlite-fts5.patch). Ce module
ouvre le corpus public sans clé. Le fichier de recherche reste au format SQLite
standard et les index des versions précédentes restent lisibles. Les données
privées du cabinet restent dans leur propre base chiffrée.

La commande `npm run legi:import` vérifie le module natif et le compile si
nécessaire. Prévoyez les [prérequis de compilation](developpement.md) sur
la machine d’import. L’image Docker de l’application contient déjà le module
compilé pour son architecture.

Utilisez une [version de Node.js prise en charge](developpement.md) et lancez
ces commandes à la racine du dépôt.

```sh
npm ci --ignore-scripts
npm run legi:import
```

Par défaut, l’import lit `legi/` et publie `.data/legi.sqlite`. `LEGI_ROOT` et
`LEGI_INDEX_PATH` permettent de choisir d’autres emplacements. Prévoir plusieurs
Go libres pour l’index et sa reconstruction. L’import traite les articles et les
métadonnées des textes en vigueur et hors vigueur ; il ignore les alias ELI et
les fichiers de structure sans contenu d’article. Les chemins de classement,
versions, notes et références croisées présents dans chaque article sont
conservés. Les doublons d’identifiant d’article sont dédupliqués.

Construisez l’index depuis les XML d’une source de confiance. Réservez les
droits d’écriture sur son répertoire au compte qui lance l’import. Ne montez
pas de fichier SQLite fourni par un tiers et ne reprenez que vos propres
imports. L’application consulte cet index en lecture seule. La consultation
et l’import désactivent le chargement d’extensions et la [confiance implicite
dans le schéma SQLite](https://www.sqlite.org/pragma.html#pragma_trusted_schema).

## Actualiser les textes

La reconstruction se fait dans un fichier temporaire, hors du serveur HTTP.
Pour actualiser la bibliothèque, décompresser un **export complet** de la DILA,
renseigner sa date de publication dans `LEGI_EXPORT_DATE` (obligatoire pour un
répertoire externe) et remplacer l’index au même emplacement. Par
exemple, pour un export daté du 15 octobre 2026 :

```sh
LEGI_ROOT=/chemin/vers/export-complet LEGI_EXPORT_DATE=2026-10-15 npm run legi:import
```

Pour consulter un export plus ancien que celui en service, choisir un fichier
d’index distinct avec `LEGI_INDEX_PATH`.

Le premier import établit le point de comparaison. Les imports suivants
conservent les changements de rédaction, d’état, de dates et de versions liées.
Dans **Sources juridiques → Bibliothèque LEGI locale → Veille des articles
cités**, les membres retrouvent les changements concernant les documents de
leurs dossiers, comparent les textes et consignent la version applicable,
la date des faits et leur motif. Les décisions sont rattachées à la version
consultée du document. La disparition d’un article de l’export est signalée
comme une référence à vérifier. Les citations dans Word restent sous le contrôle
du rédacteur.

### Reprendre un import interrompu

L’ancien index reste consultable et n’est remplacé qu’après les contrôles.
La [vérification FTS5](https://www.sqlite.org/fts5.html#the_integrity_check_command)
relit les articles pour contrôler leur correspondance avec l’index plein texte.
Cette étape peut prendre du temps sur un export complet. Une incohérence ou
une erreur XML empêche la publication du nouvel index. La progression
est affichée dans l’application. Après un arrêt forcé, vérifier que le PID indiqué
dans `legi.sqlite.lock` n’est plus actif, supprimer ce verrou abandonné puis
relancer la commande ; le fichier temporaire sera reconstruit. Ne pas retirer le
verrou pendant un import actif.

Pour reprendre un import interrompu du **même corpus inchangé**, après avoir
vérifié que son processus n’est plus actif et retiré son verrou abandonné :
`LEGI_RESUME=1 npm run legi:import`. La reprise contrôle l’intégrité du fichier de
travail et ignore les articles déjà validés. Ne pas utiliser cette option après
une mise à jour des XML ; effectuer alors une reconstruction normale.

## Consulter et citer les articles

Dans **Sources juridiques → Bibliothèque LEGI locale** :

- parcourir les textes, rechercher des mots-clés, un numéro exact ou un identifiant ;
- filtrer par code/texte non codifié, état dans l’export et date d’application ;
- consulter le contenu intégral, les notes, versions et références croisées ;
- copier une citation avec identifiant, dates et lien Légifrance ;
- sélectionner jusqu’à dix articles pour l’assistant ou créer un document cité.

L’**assistant** dispose aussi d’outils de recherche et de lecture du corpus local,
sans connexion Openlegi. Les articles sélectionnés sont relus côté serveur et
transmis au fournisseur IA choisi, comme les pièces utilisées pour la demande.
Les sélections sont conservées avec les conversations enregistrées. Les sources
consultées apparaissent dans la réponse avec leur provenance LEGI. Dans
**l’éditeur Euro-Office**, « Citer un article LEGI » insère la citation à la fin du
document ; enregistrer ensuite le document pour la conserver dans le fichier Word.

L’état « VIGUEUR » désigne l’état dans cet export, pas une vérification en temps
réel. Le filtre de date utilise `[DATE_DEBUT, DATE_FIN[` et exclut les versions
« MORT_NE » ; les dates de fin `2999-01-01` sont des bornes techniques sans fin
renseignée. La date d’export du corpus livré dans le dépôt est le 13 juillet 2025 (`2025-07-13`). Aucune synchronisation automatique
n’est effectuée ; Openlegi et les liens Légifrance servent à compléter les
vérifications. Une version référencée peut être absente de l’export.

## Utiliser l’index avec Docker

Pour Docker, le corpus reste exclu de l’image : construire l’index sur la machine
hôte, puis monter son dossier en lecture seule dans le conteneur et définir
`LEGI_INDEX_PATH` (par exemple `/legal/legi.sqlite`). L’application n’écrit jamais
dans cet index. Le site public Vercel ne contient ni ce corpus ni l’index.

## Tester la bibliothèque

Ces vérifications fonctionnent sans télécharger le corpus complet.

```sh
npm run db:build
node --import tsx --test tests/legi.test.ts tests/legi-watch.test.ts
PERITUMIA_TEST_LEGI=1 npx playwright test tests/e2e/legi.spec.ts
```

Ces tests utilisent des textes fictifs isolés, vérifient les recherches, les
versions, les citations dans un document et les outils IA avec un fournisseur
simulé. Ils ne constituent pas une validation de génération avec une IA distante.

Si Euro-Office est disponible, le scénario
`PERITUMIA_TEST_LEGI=1 PERITUMIA_TEST_LEGI_OFFICE=1 npx playwright test tests/e2e/legi.spec.ts`
vérifie également l’insertion dans un document ouvert, l’enregistrement et
l’export DOCX. Un contrôle optionnel du corpus réel est disponible avec
`PERITUMIA_REAL_LEGI=1 LEGI_INDEX_PATH=/chemin/vers/legi.sqlite npx playwright test tests/e2e/legi-real.spec.ts`.
