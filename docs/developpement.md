[Peritumia](../README.md) / [Documentation](README.md)

# Développer et tester Peritumia

[Environnement local](#développement-avec-node-sur-lhôte) · [Structure](#structure) · [Tests](#vérification) · [Site public](#site-public-sur-vercel) · [Contribution](#contribuer-et-préparer-la-publication)

Exécutez les commandes depuis la racine du [dépôt cloné](../README.md#lancer). Le corpus LEGI complet est facultatif.

## Développement avec Node sur l’hôte

Installez Node.js 24 ou supérieur pour disposer de SQLite natif, ainsi que Docker et Docker Compose.

```sh
npm ci
npm run office:setup
npm run dev
```

Ouvrir **http://127.0.0.1:5173/app**. L’API de développement écoute sur `127.0.0.1:3001`. Ce mode utilise `.data/` et l’ancien Compose Euro-Office séparé ; ses données ne sont pas importées automatiquement dans la nouvelle installation Docker.

Pour exécuter la version compilée hors Docker : `npm run build`, puis `npm start` et ouvrir `http://127.0.0.1:3001`.

## Structure

- `src/` : interface React, éditeur et client API.
- `shared/workflows.ts` : catalogue de modèles, champs et structure des livrables partagés entre interface et serveur.
- `ROADMAP.md` : avancement et prochaines étapes.
- `compose.yaml`, `Dockerfile`, `scripts/peritumia.sh` : installation complète et maintenance.
- `docs/installation.md` : installation, mise à jour, sauvegarde et restauration.
- `server/` : Express, SQLite, extraction/OCR, MCP, adaptateurs IA.
- `tests/` : vérifications fonctionnelles et tests navigateur.
- `.data/` : données privées locales, jamais à versionner.

Interface adaptée aux ordinateurs et mobiles, polices hébergées localement.

## Vérification

```sh
npm run build
npm test
# Deux lots avec des bases distinctes, sur les ports 3411 et 5175. Euro-Office doit être prêt.
npm run test:e2e
# Installation complète et restauration dans des projets Docker temporaires :
npm run test:docker
# Quatre dossiers fictifs, imports et trames Word sans appel IA :
npm run test:metier
npx playwright test tests/e2e/qualification.spec.ts
npm run qualification:prepare
```

Sur les pull requests et les pushs sur `main`, GitHub Actions découvre automatiquement les tests de `tests/*.test.ts`, `tests/e2e/` et `tests/site/`. Les parcours de l’application tournent en deux groupes sur des bases temporaires, avec Euro-Office et le petit corpus LEGI de test. Pour afficher les parcours d’un groupe, lancez par exemple `npm run test:e2e:ci -- --list --shard=1/2`. Le contrôle du corpus LEGI complet reste optionnel et celui des redirections Vercel nécessite un site déployé.

Le [guide de qualification métier](qualification-metier.md) fournit quatre dossiers fictifs (recherche, analyse, comparaison, acte), sept pièces et des grilles de relecture. Le kit est généré dans `test-results/qualification-kit/` ; le copier ailleurs avant de l’annoter. Les essais réels OpenAI, Anthropic et Mistral sont différés ; les résultats techniques ne valident pas la qualité juridique des réponses.

Les tests des parcours métier couvrent les fiches invalides, le choix et l’ordre des pièces A/B, la validation du plan, la conservation des fiches, les trames sans IA et les tableaux Word. Les tests navigateur couvrent aussi les formulaires sur mobile et le parcours de comparaison temporaire avec réponses IA simulées.

Les tests unitaires incluent un vrai PDF numérique et un vrai PDF scanné traité par OCR, la sélection partielle de contexte et les formats d’appels d’outils des cinq connexions IA (réponses simulées, sans consommation API).

Un test d’intégration démarre une API isolée et vérifie le cycle complet de conversation, la conservation normale, l’absence de conservation temporaire et l’absence de clé en clair sur disque. Le fournisseur y est explicitement simulé. Les tests navigateur vérifient les dossiers, imports, la saisie dans le véritable serveur Euro-Office, l’assistance sur le document et une sélection, l’insertion d’une réponse simulée, les téléchargements DOCX/PDF, la persistance après rechargement, la reprise après navigation, le mobile et les protections d’origine. Euro-Office doit être démarré pour ces tests. Ils utilisent une base temporaire et leurs propres comptes, sans modifier les données de votre installation.

Les connexions personnelles Openlegi sont testées avec un serveur MCP simulé : isolation de deux comptes, import, remplacement, recherche et appels IA, suppression, annulation, erreurs et absence de reprise de la configuration globale. Aucun token réel n’est utilisé par ces tests. La génération IA réelle reste à tester avec les clés de l’utilisateur. Playwright utilise Chrome sur macOS ; définir `PLAYWRIGHT_CHROME` ou installer Chromium et adapter la configuration sur un autre système.

## Page d’accueil du site

La page `/` présente le projet open source à installer dans son propre environnement, les usages, les fournisseurs IA et les conditions du pilote. Son action principale mène aux prérequis et aux étapes d’installation locale et donne accès au dépôt public ainsi qu’à son guide. L’espace de travail reste accessible à `/app`, y compris après rechargement. La landing page ne charge aucune donnée de dossier et n’appelle pas l’API. Elle comprend un menu mobile, des onglets accessibles au clavier, une FAQ et les thèmes clair/sombre selon les préférences du système.

Les captures du produit sont générées avec `node scripts/capture-landing.mjs` lorsque le serveur de développement est lancé. Ce script intercepte toutes les requêtes API et utilise un espace vide, sans lire ni publier les données locales. Les références visuelles et la provenance des assets sont décrites dans `docs/design/landing.md`.

Le footer comporte les liens vers `/mentions-legales`, `/confidentialite` et `/licence`, avec un retour au site et une navigation entre les pages. `LICENSE` contient le texte AGPLv3 intégral ; `NOTICE` précise le choix **AGPL-3.0-only** pour le code original et le copyright Mert Ozgur, 2026. La page licence affiche ces informations et le même texte intégral. Elle est aussi accessible depuis la navigation de l’application. Les composants tiers conservent leurs notices, notamment celles du script d’intégration bureautique. Les informations de confidentialité et les critères de conservation sont suivis dans [la préparation légale](legal/publication.md).

Le [guide de licence et de diffusion](legal/licensing.md) décrit le périmètre du changement, les obligations de sources et les réserves concernant les images précompilées. Le passage à l’AGPL ne rend pas automatiquement le dépôt public et ne révoque pas les droits accordés sur les versions antérieures sous ISC.

## Site public sur Vercel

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

La CI GitHub vérifie les builds, tests, licences, dépendances et secrets sur chaque pull request et poussée sur `main`. Le test Docker complet tourne chaque semaine et sur lancement manuel. Aucun secret IA/Openlegi réel n’est nécessaire.

Documentation utilisée : [OpenAI Responses et outils](https://developers.openai.com/api/docs/guides/function-calling), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), [Mistral Chat](https://docs.mistral.ai/api/endpoint/chat), [client MCP TypeScript](https://ts.sdk.modelcontextprotocol.io/client).
