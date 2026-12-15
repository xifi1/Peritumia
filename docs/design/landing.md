# Landing page Peritumia

## Direction

Page éditoriale pour les professionnels du droit français, dans la continuité de l’identité de l’application : Libre Caslon Display, DM Sans, monochrome chaud, contrastes nets et mouvement discret. Inspiration de la composition Harvey, contenu et réalisation propres à Peritumia. Aucun logo client, témoignage, résultat chiffré ou garantie de conformité inventé.

La vitrine et l’application partagent leur palette claire dans `src/base.css`. Dans l’espace de travail, Libre Caslon Display identifie le document ou le parcours ouvert. Les commandes et les champs utilisent DM Sans. Sur mobile, le menu se ferme avec son bouton ou avec Échap et rend le focus à la commande qui l’a ouvert.

Référence consultée via le plugin Mobbin : https://mobbin.com/sites/sections/2e23b7a5-3438-48b3-ae2c-0b8e468e15a5 (Harvey, hero avec grand titre à gauche, texte/action à droite et aperçu produit en dessous).

## Navigation et contenu

- `/` : landing page sans appel API ni chargement des dossiers.
- Sur `/fonctionnalites`, chaque entrée de `src/featureCatalog.ts` correspond à un exemple de `src/demo/examples.ts`. Un lien comme `/fonctionnalites#exemple/contrats` ouvre la démonstration dans le catalogue. Le contenu des exemples est chargé à la première ouverture. La recherche et les changements de vue restent locaux. Les liens vers le cabinet peuvent ouvrir directement une pièce ou un travail par son numéro, par exemple `/demo#brumes/pieces/8`.
- `/app` : pilote existant dans une installation locale, importé à la demande ; liens natifs pour préserver retour navigateur et rechargement. Sur Vercel, le mode `public-site` exclut ce module, remplace le lien par « Installer Peritumia » et redirige `/app` vers `/#installation`. La FAQ précise que le site public ne propose pas de comptes en ligne.
- `/demo` ouvre le tableau de bord du Cabinet des Alizés, accessible sans compte et en lecture seule. Les analyses préparées à l’avance relient une question de droit aux passages des pièces fictives, à la portée des articles et arrêts et à un document de travail. Seul un clic volontaire sur le lien de la source ouvre le site officiel de l’éditeur dans un nouvel onglet. La recherche reste locale. La démo ne permet aucun dépôt de document et ne sollicite ni l’API du cabinet ni un fournisseur d’IA.
- Les six onglets de l’accueil relient les captures aux onze simulations du [cabinet fictif](https://peritumia.fr/demo#parcours). Le visiteur peut agrandir chaque image et examiner les détails à taille réelle. Échap ferme la capture et rend le focus au bouton.
- Les onze parcours proviennent de `src/demo/journeys.ts`. Un lien comme `/demo#parcours/comparaison` ouvre directement l’exercice. La recherche du cabinet et les rubriques du dossier donnent également accès aux simulations. L’état de chaque exercice reste en mémoire et se réinitialise avec « Recommencer ». L’historique et la restauration des pages dépendent du navigateur. La recherche sémantique et le calcul des honoraires utilisent le code partagé de l’application sur des pièces et des montants fictifs. La messagerie, le calendrier, les signatures et les envois sont simulés.
- Les rubriques `/demo#pilotage` et `/demo#sources` s’appuient sur les mêmes pièces, échéances et références que les dossiers. La page Fonctionnalités comprend un filtre des nouveautés et renvoie à la simulation correspondante depuis chaque exemple concerné.
- Menu mobile avec fermeture au clic et Échap, onglets navigables aux flèches/Début/Fin, FAQ native `details`, lien d’évitement.
- Thèmes clair et sombre selon le système ; transitions supprimées en mode mouvement réduit.
- Le bouton « Explorer Peritumia » et le lien « Démo » du menu ouvrent le cabinet fictif. L’aperçu du dossier Atelier des Brumes ouvre directement `/demo#brumes/assistant/1`. Les onglets de la vitrine et le catalogue proposent aussi des liens vers des cas précis. Le lien « Installer Peritumia » mène au choix ordinateur ou serveur, qui affiche les prérequis et commandes du parcours choisi. L’accès à `/app` reste disponible pour une installation existante.
- La section d’installation donne accès à l’image [Docker Hub](https://hub.docker.com/r/xifi1/peritumia), aux sources GitHub et aux guides de migration, d’installation locale et du serveur. Elle indique la licence AGPL-3.0-only du code original.
- Les commandes pour une installation neuve partent du [clonage léger de la branche principale](../../README.md#lancer). Pour un poste local neuf, `install --docker-hub` enchaîne le diagnostic, l’initialisation et le démarrage. Sur un serveur neuf, `init --docker-hub` prépare le fichier de configuration. Le parcours serveur précise comment placer le kit de secours sur un support distinct et choisir le déverrouillage manuel.
- Les connexions individuelles et celles du cabinet sont distinguées. Le stockage local ne masque pas les transmissions aux fournisseurs IA et à Openlegi. Le stade pilote local, les coûts externes et la nécessité de relecture sont précisés.

## Footer et pages légales

Footer compact sans grand mot-symbole, avec trois liens : Mentions légales, Confidentialité, Licence open source. Le même composant est présent sur chaque page légale, avec indication de la page courante. Les liens natifs permettent le retour navigateur et le rechargement. Les réécritures Vercel concernent la démo et ces trois routes (avec ou sans barre finale), sans règle générale qui masquerait une erreur sur `/api`.

La licence AGPL-3.0-only est affichée depuis le fichier `LICENSE` du dépôt. La notice de confidentialité précise comment retirer son consentement sur le site public et à qui s’adresser pour les données d’un dossier de cabinet. Les durées et leurs sources figurent dans [la revue de publication](../legal/publication.md).

## Assets

- Les sept captures de `public/landing` couvrent l’accueil, la recherche sémantique, la comparaison d’actes, les modèles, le questionnaire client, les agents et la préfacturation. La commande `node scripts/capture-landing.mjs` lance temporairement Vite sur le port local 5294, ouvre les interfaces de `/app` et `/depot`, puis arrête le serveur. Les réponses aux requêtes de l’API sont fournies par `scripts/landing-fixtures.mjs` à partir des données fictives de la démo. Le script bloque les accès externes et les appels non prévus.
- `public/landing/architecture.jpg` : image originale générée avec l’outil intégré `image_gen` le 30 septembre 2026, puis encodée en JPEG source et en WebP pour le web. Image décorative (`alt=""`), sans prétendre représenter un bâtiment ou une institution spécifique.
- Chaque JPEG dispose de variantes WebP en 720 px et en taille native, produites par `node scripts/optimize-landing.mjs`. La page utilise `srcset` pour éviter le téléchargement des grands fichiers sur mobile.
- Polices servies localement depuis les dépendances existantes. Aucun chargement d’asset depuis Mobbin ou un CDN en production.

Prompt du visuel architectural :

> Use case: photorealistic-natural. Create an original editorial architectural photograph for the French legal AI product Peritumia, a sober premium legal technology website. Wide horizontal composition 1536x1024. A close, abstract study of pale Parisian limestone architecture: monumental fluted columns at right edge and rhythmic receding colonnade, strong oblique late-afternoon sunlight crossing a quiet stone floor, deep charcoal shadows, subtle natural grain. Cropped architectural detail, no recognizable landmark, no people, no justice statue, no scales, no lettering, no logos, no UI. Restrained nearly monochromatic warm gray palette, no orange or golden glow. Tactile natural stone, rigorous geometry and editorial photographic realism. Useful as a panoramic crop behind a product screenshot with architecture visible around edges; keep central area low-detail. This image should feel contemplative, authoritative and sophisticated.

## Vérification

Les tests de `tests/site/journeys.spec.ts` parcourent les onze simulations, vérifient les sept agrandissements, la navigation, la réinitialisation et l’absence de transmission des saisies et de sauvegarde des choix dans le stockage local ou de session. Les contrôles de `tests/site/feature-examples.spec.ts` ouvrent les fiches du catalogue et vérifient leurs sources et les liens vers les dossiers à 320 et 1 440 px.

`tests/e2e/landing.spec.ts` couvre les largeurs 320, 390, 768, 1024 et 1440 px, les CTA, le menu mobile, les thèmes, les onglets clavier, la FAQ, le chargement des images, l’absence d’appels API sur la landing et l’accès/rechargement de `/app`.

Validation du 30 septembre 2026 : compilation TypeScript/Vite réussie ; 13 parcours navigateur passent (dont 2 pour la landing et 11 pour le pilote). Inspection des captures en clair/sombre et sur mobile. Audit Lighthouse mobile sur la version compilée locale : performance 97, accessibilité 100, bonnes pratiques 100, SEO 100 ; LCP 2,3 s, CLS 0,032. Ces mesures locales ne constituent pas une garantie de performance en hébergement distant.
