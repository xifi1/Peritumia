[Peritumia](../README.md) / [Documentation](README.md)

# Développer et tester Peritumia

[Environnement local](#développement-avec-node-sur-lhôte) · [Structure](#structure) · [Tests](#vérification) · [Site public](#site-public-sur-vercel) · [Contribution](#contribuer-et-préparer-la-publication)

Exécutez les commandes depuis la racine du [dépôt cloné](../README.md#lancer). Le corpus LEGI complet est facultatif.

## Développement avec Node sur l’hôte

Ces instructions s’appliquent aux sources de la [RC5](rc5.md) (`0.1.0-rc.5`). Pour travailler sur une version antérieure, utilisez les sources correspondantes de la [RC4](https://github.com/xifi1/Peritumia/tree/v0.1.0-rc.4), de la [RC3](https://github.com/xifi1/Peritumia/tree/v0.1.0-rc.3), de la [RC2](https://github.com/xifi1/Peritumia/tree/v0.1.0-rc.2), de la [RC1](https://github.com/xifi1/Peritumia/tree/v0.1.0-rc.1), de la [bêta 11](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.11), de la [bêta 6](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.6) ou de la [bêta 5](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.5). Avant de reprendre une base en clair, consultez le [guide de chiffrement et de migration](security/chiffrement.md).

La CI utilise Node.js 24 à partir de la version 24.24.0. Un arrêt du module natif SQLCipher a été reproduit sous Node 24.19.0 sur macOS ARM64. Pour les essais locaux, utilisez la même branche que la CI ou Node 26 à partir de la version 26.7. Docker et Docker Compose servent à lancer Euro-Office. Le module SQLCipher est compilé sur votre machine.

- Sur Debian ou Ubuntu, installez `build-essential`, `libssl-dev`, `tcl`, `curl`, `patch` et `ca-certificates`.
- Sur macOS, installez les outils de développement Xcode, Tcl et OpenSSL 3. Le script reconnaît les emplacements habituels de Homebrew pour `openssl@3`.
- Si nécessaire, indiquez le dossier contenant `node.h` dans `NODE_HEADERS` et le préfixe d’OpenSSL 3 dans `OPENSSL_PREFIX`.

Depuis la RC5, le cabinet et la recherche LEGI utilisent le [module SQLCipher](../scripts/build-sqlcipher.mjs) compilé avec les [cinq correctifs FTS5](../third-party/patches/sqlite-fts5.patch) publiés du 15 au 18 décembre 2026. La compilation vérifie l’archive, les correctifs et les six sources modifiées. Elle contrôle aussi le classement des résultats et le type de curseur FTS5. Le nom du binaire comprend la révision `r2` pour éviter de réutiliser un ancien module. Les connexions restent séparées. Le cabinet exige sa clé et l’index LEGI conserve son format SQLite public. La RC4 utilisait le moteur intégré à Node pour la recherche.

Le [contrôle de livraison](../scripts/probe-databases.cjs) ouvre un index LEGI fictif en lecture seule après sa création, puis un cabinet chiffré temporaire. Il relève les empreintes des modules utilisés, les versions de SQLite et les versions d’OpenSSL. Le moteur intégré à Node reste inventorié séparément.

Pour une installation neuve avec des données fictives, lancez les commandes suivantes.

```sh
npm ci --ignore-scripts
npm run db:build
npm run db -- init
npm run office:setup
npm run dev
```

Ouvrez **http://127.0.0.1:5173/app**. L’API de développement écoute sur `127.0.0.1:3001`. Les données de `.data/` restent séparées des volumes de l’installation Docker complète. Mettez le kit privé de secours à l’abri hors de la machine, séparément des sauvegardes.

L’option `--ignore-scripts` empêche l’exécution automatique des scripts des paquets npm. `npm run db:build` vérifie l’empreinte des sources de SQLCipher Community, compile le module natif pour la version active de Node et contrôle le moteur obtenu. Pour fournir l’archive source depuis un cache, utilisez `PERITUMIA_SQLCIPHER_ARCHIVE`. Le contrôle d’empreinte reste actif.

Les commandes `npm run db`, `npm run dev`, `npm start` et `npm test` préparent le module si nécessaire. Au premier lancement, `npm run dev` demande aussi l’initialisation. Une ancienne base en clair nécessite une migration explicite.

Pour exécuter la version compilée hors Docker sur une base déjà initialisée, lancez `npm run build`, puis `npm start` et ouvrez `http://127.0.0.1:3001`.

## Structure

- `src/` : interface React, éditeur et client API.
- `shared/workflows.ts` : catalogue de modèles, champs et structure des livrables partagés entre interface et serveur.
- `ROADMAP.md` : avancement et prochaines étapes.
- `compose.yaml`, `Dockerfile`, `scripts/peritumia.sh` : installation complète et maintenance.
- `docs/installation.md` : installation, mise à jour, sauvegarde et restauration.
- `server/` contient Express, l’extraction et l’OCR, MCP et les adaptateurs IA. `server/database.mjs` ouvre la base SQLCipher. `server/storage.mjs` gère les clés et `server/hybrid.mjs` leur protection hybride ainsi que le chiffrement des archives. L’index public LEGI continue d’utiliser `node:sqlite`.
- `scripts/data-maintenance.mjs` assure la maintenance hors ligne. Les licences du moteur et du pilote sont recensées dans les [notices tierces](../THIRD_PARTY_NOTICES.md).
- `tests/` : vérifications fonctionnelles et tests navigateur.
- `.data/` : données privées locales, jamais à versionner.

Interface adaptée aux ordinateurs et mobiles, polices hébergées localement.

## Vérification

Pour les revues de code et les essais de sécurité, consultez la [grille de vérification OWASP Top 10](security/owasp.md).

```sh
npm run licenses:check
npm audit --audit-level=low
node --test scripts/*.test.mjs
npm run build
node scripts/verify-source-archive.mjs dist
npm test
# Préparer le cache après contrôle de chaque archive, sans exécuter ses scripts.
for version in 0.1.0-rc.4 0.1.0-rc.3 0.1.0-rc.2 0.1.0-rc.1 0.1.0-beta.11; do
  node scripts/test-upgrade.mjs "/chemin/peritumia-$version-source.tar.gz" "$version" --cache-only
done
# Les archives historiques utilisent leur propre pilote et leur propre moteur.
# Recompiler hors ligne la 4.21.0 de la bêta 11 à la RC3 et la 4.22.0 de la RC4.
mkdir -p releases
export PERITUMIA_PREVIOUS_SQLCIPHER_ARCHIVE="$PWD/releases/sqlcipher-4.21.0.tar.gz"
curl --fail --silent --show-error --location --proto '=https' --retry 3 --max-time 180 \
  https://codeload.github.com/sqlcipher/sqlcipher/tar.gz/refs/tags/v4.21.0 -o "$PERITUMIA_PREVIOUS_SQLCIPHER_ARCHIVE"
export PERITUMIA_RC4_SQLCIPHER_ARCHIVE="$PWD/releases/sqlcipher-4.22.0.tar.gz"
curl --fail --silent --show-error --location --proto '=https' --retry 3 --max-time 180 \
  https://codeload.github.com/sqlcipher/sqlcipher/tar.gz/refs/tags/v4.22.0 -o "$PERITUMIA_RC4_SQLCIPHER_ARCHIVE"
# Utiliser les archives sources publiées. Le script contrôle leurs empreintes.
npm run test:upgrade -- /chemin/peritumia-0.1.0-rc.4-source.tar.gz 0.1.0-rc.4
npm run test:upgrade -- /chemin/peritumia-0.1.0-rc.3-source.tar.gz 0.1.0-rc.3
npm run test:upgrade -- /chemin/peritumia-0.1.0-rc.2-source.tar.gz 0.1.0-rc.2
npm run test:upgrade -- /chemin/peritumia-0.1.0-rc.1-source.tar.gz 0.1.0-rc.1
npm run test:upgrade -- /chemin/peritumia-0.1.0-beta.11-source.tar.gz 0.1.0-beta.11
npm run test:site -- --forbid-only
# Huit lots sur les ports 3411 et 5175. Euro-Office doit être prêt.
PERITUMIA_TEST_LEGI=1 PERITUMIA_TEST_LEGI_OFFICE=1 CLAUSE_OFFICE_TEST=1 npm run test:e2e
# Installation complète et restauration dans des projets Docker temporaires :
npm run test:docker
# Docker Compose et jq sont requis pour vérifier les flux et les montages.
./scripts/check-isolation.sh
# Pile HTTPS temporaire avec serveur SMTP de test, WebAuthn virtuel et ClamAV
npm run test:server
# Quatre dossiers fictifs, imports et trames Word sans appel IA :
npm run test:metier
npx playwright test tests/e2e/qualification.spec.ts
npm run qualification:prepare
```

Pour la [recette RC5](recette-rc5.md), distinguez la migration depuis une archive antérieure, la restauration sur le profil local et la reprise sur le serveur HTTPS. Les essais du serveur nécessitent les images épinglées, les signatures ClamAV et les ports locaux 18444 et 18445. Le test d’installation utilise les ports 18090 à 18093 et conserve ses deux projets pour inspection. Après vérification, utilisez les commandes de nettoyage affichées par le test pour ces deux projets uniquement. Conservez les journaux de diagnostic et les fichiers privés hors de Git. Les quatre tests du stockage objet utilisent des réponses simulées.

Une erreur destinée à l’écran doit utiliser `PublicError` avec un texte rédigé par l’application. Les diagnostics d’une bibliothèque, les corps de réponse et les valeurs fournies par les utilisateurs ne doivent pas être recopiés dans ce texte. Les autres erreurs reçoivent une référence d’incident. Contrôlez les refus dans `tests/security-center.test.ts` et le parcours administrateur dans `tests/e2e/security-center.spec.ts`.

GitHub Actions découvre les tests de `scripts/*.test.mjs`, `tests/*.test.ts`, `tests/e2e/` et `tests/site/`. Les parcours de l’application sont répartis en huit lots pour respecter la limite d’inscriptions par adresse. La première tâche Playwright exécute les lots impairs, la seconde les lots pairs. Chaque lot démarre une API et une base temporaires, avec Euro-Office et le petit corpus LEGI de test. En CI, un échec laisse les autres lots s’exécuter et bloque la validation. Pour afficher les parcours d’un lot, lancez par exemple `npm run test:e2e:ci -- --list --shard=1/8`. Le corpus LEGI complet reste optionnel. Les redirections Vercel nécessitent un déploiement.

Les contrôles de l’assistant, du portail client et du parcours de la vitrine à la démo partagent [six formats](../tests/helpers/viewports.ts), de 320 × 568 à 1 440 × 900. Le parcours public utilise les interactions tactiles sur les formats mobile et tablette. En cas d’échec, les captures et le contexte Playwright sont conservés trois jours.

Après compilation, la CI vérifie l’empreinte SHA-256 du ZIP et compare chaque entrée aux fichiers de la [liste de diffusion](../scripts/application-sources.txt). Le test Docker répète ce contrôle sur les fichiers téléchargés depuis l’installation construite localement. Une image préconstruite peut provenir d’une autre révision et reste hors de cette comparaison. La vitrine doit répondre HTTP 404 pour le ZIP et son empreinte.

Avant de conserver la livraison, la CI lance `npm run release:verify -- evidence image-audit`. Le contrôle compare le contenu de l’archive décompressée à la révision Git, vérifie les empreintes des fichiers et recalcule les résultats des quatre rapports Grype. Les deux répertoires doivent provenir de la même exécution. Le troisième argument facultatif indique la révision Git attendue (par défaut `HEAD`). La base des rapports doit encore respecter la limite de 48 heures. Ce contrôle de cohérence précède l’attestation de la version.

Le [guide de qualification métier](qualification-metier.md) fournit quatre dossiers fictifs (recherche, analyse, comparaison, acte), sept pièces et des grilles de relecture. Le kit est généré dans `test-results/qualification-kit/` ; le copier ailleurs avant de l’annoter. Les essais réels OpenAI, Anthropic et Mistral sont différés ; les résultats techniques ne valident pas la qualité juridique des réponses.

Les tests des parcours métier couvrent les fiches invalides, le choix et l’ordre des pièces A/B, la validation du plan, la conservation des fiches, les trames sans IA et les tableaux Word. Les tests navigateur couvrent aussi les formulaires sur mobile et le parcours de comparaison temporaire avec réponses IA simulées.

Les tests unitaires incluent un vrai PDF numérique et un vrai PDF scanné traité par OCR, la sélection partielle de contexte et les formats d’appels d’outils des cinq connexions IA (réponses simulées, sans consommation API).

Un test d’intégration démarre une API isolée et vérifie le cycle complet de conversation, la conservation normale, l’absence de conservation temporaire et l’absence de la clé API du fournisseur simulé en clair sur disque. Le fournisseur y est explicitement simulé. Les tests navigateur vérifient les dossiers, imports, la saisie dans le véritable serveur Euro-Office, l’assistance sur le document et une sélection, l’insertion d’une réponse simulée, les téléchargements DOCX/PDF, la persistance après rechargement, la reprise après navigation, le mobile et les protections d’origine. Euro-Office doit être démarré pour ces tests. Ils utilisent une base temporaire et leurs propres comptes, sans modifier les données de votre installation.

Pour le tableau de sécurité, lancez `npx playwright test tests/e2e/security.spec.ts` après compilation du module natif. Le serveur de test utilise une base SQLCipher temporaire et une clé jetable dans ce même répertoire. L’onglet affiche le mode test sans kit de secours. Les tests vérifient aussi les refus d’accès et le guide de récupération, à partir de métadonnées fictives. Ce mode est réservé à des données synthétiques.

Les connexions personnelles Openlegi sont testées avec un serveur MCP simulé : isolation de deux comptes, import, remplacement, recherche et appels IA, suppression, annulation, erreurs et absence de reprise de la configuration globale. Aucun token réel n’est utilisé par ces tests. La génération IA réelle reste à tester avec les clés de l’utilisateur. Playwright utilise Chrome sur macOS ; définir `PLAYWRIGHT_CHROME` ou installer Chromium et adapter la configuration sur un autre système.

## Page d’accueil du site

La page `/` présente le projet open source à installer dans son propre environnement, les usages, les fournisseurs IA et les conditions du pilote. Son action principale mène aux prérequis et aux étapes d’installation locale et donne accès au dépôt public ainsi qu’à son guide. L’espace de travail reste accessible à `/app`, y compris après rechargement. La landing page ne charge aucune donnée de dossier et n’appelle pas l’API. Elle comprend un menu mobile, des onglets accessibles au clavier, une FAQ et les thèmes clair/sombre selon les préférences du système.

Exécutez `node scripts/capture-landing.mjs` pour régénérer les sept captures du produit et leurs variantes WebP. La commande démarre et arrête son propre serveur Vite sur `127.0.0.1:5294`. Elle utilise les données fictives du Cabinet des Alizés et intercepte les appels API. Vérifiez le cadrage et les données de chaque capture avant de les publier. Consultez le [guide de la vitrine](design/landing.md) pour les sources et les tests.

Le footer comporte les liens vers `/mentions-legales`, `/confidentialite` et `/licence`, avec un retour au site et une navigation entre les pages. `LICENSE` contient le texte AGPLv3 intégral ; `NOTICE` précise le choix **AGPL-3.0-only** pour le code original et le copyright Mert Ozgur, 2026. La page licence affiche ces informations et le même texte intégral. Elle est aussi accessible depuis la navigation de l’application. Les composants tiers conservent leurs notices, notamment celles du script d’intégration bureautique. Les informations de confidentialité et les critères de conservation sont suivis dans [la préparation légale](legal/publication.md).

Le [guide de licence et de diffusion](legal/licensing.md) décrit le périmètre du changement, les obligations de sources et les réserves concernant les images précompilées. Le passage à l’AGPL ne rend pas automatiquement le dépôt public et ne révoque pas les droits accordés sur les versions antérieures sous ISC.

## Site public sur Vercel

L’accueil de l’application et la vitrine ont deux calendriers de publication. Dans l’application, « Premiers pas » conserve l’ancre `#installation`, affiche la version du `package.json` compilé et dirige vers `/app`. Les téléchargements locaux du ZIP et de son empreinte sont réservés au mode `production`. Dans le mode `public-site`, le même emplacement présente le dernier kit publié. Mettez à jour ces liens après vérification de la préversion et des images sur le registre. Avant chaque tag, vérifiez les deux rendus avec des versions distinctes.

Le projet Vercel `peritumia` publie uniquement la présentation et les instructions d’installation. `vercel.json` sélectionne `npm run build:site` et le répertoire `dist-site`. Cette compilation exclut l’espace connecté et remplace les liens de connexion par un accès à l’installation. Les anciennes URL `/app` et `/app/...` redirigent temporairement vers `/#installation`. Les routes `/api/*` ne sont pas déployées et renvoient 404.

Le domaine canonique est `https://peritumia.fr`. Les domaines `www.peritumia.fr`, `peritumia.eu`, `www.peritumia.eu` et `peritumia.vercel.app` redirigent vers le même chemin sur ce domaine. La compilation génère le contenu HTML, le titre, la description et l’URL canonique de chaque page à partir du catalogue de routes de `src/PublicPages.tsx`. Le sitemap est annoncé dans `robots.txt`. Après publication, son adresse à soumettre dans la propriété `peritumia.fr` de Google Search Console est `https://peritumia.fr/sitemap.xml`.

Vercel fournit la configuration de Web Analytics à Vite pendant la compilation. Les clés IA, les accès à Openlegi et à Judilibre ainsi que les données de cabinet restent dans l’installation de l’utilisateur.

Le workflow **Deploy public site** publie le commit de `main` après le succès de **CI**. Après les tests du site, `node scripts/stage-vercel-site.mjs <répertoire-vide>` y copie les sources publiques, les images publiées, les manifestes npm et la notice des dépendances générée par `npm run licenses:notices`. Vercel CLI envoie ce répertoire à Vercel, où Vite compile le site avec la configuration du nouveau déploiement. Le workflow vérifie les routes, les redirections et les ressources servies, puis attribue les domaines de production si le commit est toujours le dernier de `main`. Les déploiements Git directs sont désactivés dans `vercel.json`.

Le jeton de déploiement `VERCEL_TOKEN` doit être ajouté directement aux secrets de l’environnement GitHub **Production**. Le workflow limite les publications à `main`. Les identifiants non secrets du projet et de l’équipe sont définis dans le workflow. Le jeton est transmis par variable d’environnement uniquement aux étapes qui communiquent avec Vercel. Il n’est nécessaire ni à la compilation ni à l’application. Après ajout ou renouvellement du secret, relancer **Deploy public site** depuis l’onglet Actions sur `main` ; le déclenchement manuel reconstruit et teste le site avant publication.

Vercel Web Analytics mesure les visites du site public **après consentement**. Accepter et refuser sont aussi accessibles ; le choix expire après 180 jours et peut être retiré via « Choix de mesure d’audience » dans le footer. Le module et le script sont chargés après accord, uniquement dans le build `public-site`. Les installations locales, y compris `/app`, ne chargent pas Analytics. Les URL sont limitées aux pages publiques, sans paramètres ni fragments ; aucun événement métier n’est configuré. Les flux et limites sont décrits dans [docs/privacy.md](privacy.md).

Les commandes `npm run dev` et `npm run build` restent celles de l’application complète locale, avec `/app` et son API. Pour prévisualiser uniquement le site public :

```sh
npm run build:site
npx vite preview --mode public-site --outDir dist-site --host 127.0.0.1 --port 5176
npm run test:site
```

La prévisualisation Vite permet de vérifier le HTML public et le sitemap. Après déploiement, `SITE_TEST_URL=https://peritumia.fr npm run test:site` vérifie aussi les redirections Vercel des anciennes routes de l’application, leur rechargement et l’absence d’API et de fichiers privés.

## Contribuer et préparer la publication

- [Notes du pilote 0.1.0](notes-pilote.md), périmètre fonctionnel et validations.
- [Guide de contribution](../CONTRIBUTING.md) et modèles GitHub pour les bugs et pull requests.
- [Signalement privé des vulnérabilités](../SECURITY.md) : admin@peritumia.fr.
- [Licences et attributions](../THIRD_PARTY_NOTICES.md), inventaire reproductible avec `npm run licenses:check` et notices générées à chaque build.
- [Revue de publication](legal/open-source-review.md) : périmètre des scans, confidentialité et réserves à traiter avant redistribution de binaires.

La CI GitHub vérifie les compilations, les tests, les licences, les dépendances, les secrets et l’installation Docker sur chaque pull request, sur `main`, sur les tags `v*`, chaque semaine et sur lancement manuel. Aucun secret IA ou Openlegi réel n’est nécessaire.

Documentation utilisée : [OpenAI Responses et outils](https://developers.openai.com/api/docs/guides/function-calling), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), [Mistral Chat](https://docs.mistral.ai/api/endpoint/chat), [client MCP TypeScript](https://ts.sdk.modelcontextprotocol.io/client).
