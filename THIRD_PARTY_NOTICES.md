# Licences et attributions tierces

La licence AGPL-3.0-only de [LICENSE](LICENSE), précisée dans [NOTICE](NOTICE), s’applique au code original de Peritumia. Elle ne remplace pas les licences ci-dessous. Conserver ce document et les textes fournis lors d’une redistribution. Les marques des fournisseurs ne sont pas concédées par la licence du projet.

## Dépendances npm et polices

L’[inventaire des licences npm](third-party/npm-inventory.json) couvre le verrou, y compris les outils de développement et les variantes de plateforme. Les notices des paquets réellement installés sont rassemblées au build dans `/third-party-notices.txt`, sans charger un service distant.

- MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD et BlueOak-1.0.0 : conserver les notices applicables ; consulter les textes fournis par chaque paquet.
- `@fontsource/dm-sans` et `@fontsource/libre-caslon-display` : SIL Open Font License 1.1, textes et copyrights conservés dans les notices. Les polices sont servies localement, sans modification ni vente isolée.
- `jszip@3.10.2` : double licence MIT ou GPL-3.0-or-later ; option **MIT** retenue. Le texte amont complet reste conservé.
- `pako@1.0.11` : expression MIT AND Zlib ; conserver les mentions des deux licences et des parties concernées.
- `lightningcss` et ses variantes : MPL-2.0, outils de développement non modifiés. Une redistribution de ces fichiers doit conserver les conditions MPL et l’accès à leurs sources. Les fichiers Peritumia ne sont pas renommés sous MPL.
- Les fichiers LICENSE fournis avec `busboy@1.6.0` et `streamsearch@1.1.0` confirment la licence MIT absente du verrou.
- `argparse@3.0.5`, utilisé par Mammoth, fournit le texte [PSF-2.0](https://spdx.org/licenses/PSF-2.0.html). La construction contrôle les empreintes de l’archive et du texte de licence intégré aux notices.
- `duck@0.1.12` : métadonnée « BSD » précisée en BSD-2-Clause après lecture des deux clauses du fichier livré.
- `@simplewebauthn/browser` et `@simplewebauthn/server` fournissent les contrôles WebAuthn. Le paquet `@zxcvbn-ts/language-common` inclut des données dérivées du corpus de Mark Burnett et de la liste de mots de l’Electronic Frontier Foundation. Son fichier NOTICE.md est reproduit dans les notices de distribution.

Le [registre des notices complémentaires](third-party/npm-notices.json) rattache 20 archives npm à leurs empreintes et à 43 documents. Il couvre les variantes Linux examinées d’esbuild, Canvas et Rolldown, les variantes natives de l’outil de développement agent-browser, ainsi que brotli, dfa, fontkit, isarray et tr46. Pour brotli et dfa, le registre distingue l’auteur déclaré et les [conditions MIT](https://opensource.org/license/mit). Fontkit fournit désormais son propre texte MIT, complété par les attributions tierces.

## PDF, typographie et reconnaissance de texte

- Dans `@pdf-lib/standard-fonts@1.0.0`, les métriques Adobe PDF Core 14 ont été converties en JSON et compressées. Les notices de chaque police sont conservées dans les données et reproduites avec le [fichier Adobe](third-party/licenses/Adobe-AFM.txt) provenant du [recueil Matplotlib](https://github.com/matplotlib/matplotlib/blob/v3.10.8/lib/matplotlib/mpl-data/fonts/pdfcorefonts/readme.txt). Le projet reprend [afm de Christopher Brown](https://github.com/chbrown/afm) sous [MIT](third-party/licenses/afm-MIT.txt) et des fonctions de [base64-arraybuffer de Niklas von Hertzen](https://github.com/niklasvh/base64-arraybuffer/blob/v1.0.2/LICENSE) sous [MIT](third-party/licenses/base64-arraybuffer.txt).
- Les tables CMap d’Adobe, le profil ICC, les polices Foxit et Liberation et les modules JPEG 2000, JBIG2 et QCMS de PDF.js ont leurs propres notices. Le générateur inclut les dix fichiers de licence de leurs sous-dossiers. Les polices Liberation Sans 1.07.4 conservent la GPLv2 et les exceptions du texte fourni. Leurs sources éditables accompagnent le dossier de distribution.
- Le recueil de distribution complète aussi les mentions de QuickJS, Canvas, Skia et Tesseract. Les sources Rust sous MPL-2.0 de la chaîne Canvas se trouvent sous `revue/canvas/rust/sources/` dans l’archive complémentaire. Les conditions de la MPL restent applicables à ces fichiers. This software is based in part on the work of the Independent JPEG Group.

## Chiffrement du stockage

Le serveur compile [SQLCipher Community Edition 4.22.0](https://github.com/sqlcipher/sqlcipher/tree/v4.22.0) sous [licence BSD à trois clauses](third-party/licenses/SQLCipher.txt) avec OpenSSL 4.0.5 dans l’image Wolfi. La compilation native hors Docker conserve les bibliothèques de l’hôte. Le module natif utilise le pilote `better-sqlite3`. La bibliothèque `hpke` assure la protection hybride des clés.

La révision `r2` embarque [cinq correctifs de SQLite FTS5](third-party/patches/sqlite-fts5.patch) issus des révisions [3504ed0](https://github.com/sqlite/sqlite/commit/3504ed01978e059f6cdc1610d91e6ce77b59cd2b), [2e21a28](https://github.com/sqlite/sqlite/commit/2e21a28e8d6f579abceae3e995797a866e83356e), [2f98790](https://github.com/sqlite/sqlite/commit/2f98790dd224128726c92a5771334d50fbab5f3a), [028c36f](https://github.com/sqlite/sqlite/commit/028c36f0c9d947aae67fe00aa37b7464c6596d7a) et [ba0c2b9](https://github.com/sqlite/sqlite/commit/ba0c2b9d4a8f3a74f72b5b6ba05bfc3b711740ed). Le script de compilation contrôle les empreintes des sources, des correctifs et des fichiers corrigés.

## Données juridiques LEGI

La DILA diffuse le corpus LEGI sous Licence Ouverte. L’export inclus dans le dépôt est daté du 13 juillet 2025. [Provenance du corpus et lien vers le producteur](legi/README.md#source-et-réutilisation)

## Bootstrap du plugin bureautique

`server/vendor/office-plugins.js` est la copie **non modifiée et lisible** de `sdkjs-plugins/v1/plugins.dev.js`, publiée par ONLYOFFICE au commit `c2d42ebc6ef4b454246a6c87e21630bc33440ae9` :

https://github.com/ONLYOFFICE/onlyoffice.github.io/blob/c2d42ebc6ef4b454246a6c87e21630bc33440ae9/sdkjs-plugins/v1/plugins.dev.js

Copyright Ascensio System SIA. **AGPL version 3 avec les mentions additionnelles de son en-tête**, conservées intégralement, notamment la limitation de garantie, les notices d’interface et les conditions relatives aux marques/logos. L’en-tête indique également CC BY-SA 4.0 pour les éléments graphiques et écrits techniques du produit. Le texte AGPL est dans [third-party/licenses/AGPL-3.0.txt](third-party/licenses/AGPL-3.0.txt). Le fichier source complet est livré avec le dépôt et l’image Peritumia. Les mentions additionnelles de ce fichier restent applicables ; il n’est pas fusionné dans le bundle React.

La version minifiée utilisée précédemment a été remplacée par cette source le 1er octobre 2026. Son empreinte SHA-256 est `76f9d537f949db461c3ed7275f6fd23f21fe503da3a5337a538ce83d4390583f`. Les obligations de l’AGPL doivent être examinées pour l’ensemble de toute adaptation ou redistribution de cette intégration ; le choix AGPL-3.0-only pour les fichiers originaux ne remplace pas leurs mentions additionnelles ni les obligations de fourniture des sources.

Le 24 décembre 2026, Peritumia a adapté la copie servie au navigateur sous le nom `sdk.js`. [Le serveur](server/office-sdk.ts) remplace le gestionnaire `unload` par `pagehide` et garde le canal de messages si le navigateur conserve la page dans son cache de navigation. Le fichier amont sur disque et son en-tête restent intacts.

## Euro-Office et environnement système

Compose [construit localement l’image de l’éditeur](deploy/images/euro-office/Dockerfile) à partir de celle du [projet Euro-Office](https://github.com/Euro-Office/DocumentServer). Euro-Office est issu d’ONLYOFFICE DocumentServer, développé par Ascensio System SIA ([attribution](https://github.com/Euro-Office/DocumentServer/blob/97b6f07887597602553b40d33b3c7914fbde897f/ATTRIBUTION)). La [licence AGPL-3.0](https://github.com/Euro-Office/DocumentServer/blob/97b6f07887597602553b40d33b3c7914fbde897f/LICENSE) et les licences des composants restent applicables. L’image conserve la version de l’éditeur, ses marques, ses logos et ses notices.

Le 24 décembre 2026, Peritumia a adapté la gestion de la molette dans [`web-apps/apps/api/documents/api.js`](https://github.com/Euro-Office/web-apps/blob/b5346953a64173ba9236f44457c2e4e4a4c3e67c/apps/api/documents/api.js#L1290) et son modèle `api.js.tpl`. Le Dockerfile remplace l’attribut vide `onmousewheel` par un écouteur passif compatible avec la politique de sécurité de la page hôte.

Le 24 décembre 2026, Peritumia a aussi adapté la fermeture de l’éditeur de texte dans `web-apps/apps/documenteditor/main/app.js`. Le [Dockerfile](deploy/images/euro-office/Dockerfile) déclenche le nettoyage du minuteur de reprise sur `pagehide` quand la page quitte définitivement le navigateur. Le gestionnaire `beforeunload` qui avertit en cas de modifications en cours reste en place.

Le 25 décembre 2026, Peritumia a adapté dans ce même fichier le retour du clavier au champ de saisie de Word. Lorsque la destination du clavier est inconnue, l’éditeur attend que le navigateur ait terminé le changement de focus et vérifie que l’utilisateur est toujours dans Word avant de le reprendre.

Le 25 décembre 2026, Peritumia a également modifié l’initialisation du champ de saisie dans `sdkjs/word/sdk-all.js` et le retour différé au document dans `web-apps/apps/documenteditor/main/app.js`. L’éditeur vérifie que le clavier est déjà dans son cadre avant de déplacer le focus. Le chargement de Word peut ainsi se terminer pendant que l’utilisateur consulte une autre partie de l’application.

Le 1er janvier 2027, Peritumia a adapté les scripts de configuration et de démarrage d’Euro-Office pour la RC5. L’image reprend les binaires et ressources de l’éditeur sur un système [Wolfi](https://github.com/wolfi-dev/os). Les notices du paquet amont figurent dans `/usr/share/doc/euro-office-documentserver`.

- Le serveur interne de l’éditeur est compilé depuis les [sources de PostgreSQL 19.0](https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2) sous [licence PostgreSQL](https://www.postgresql.org/about/licence/). L’[empreinte SHA-256](https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2.sha256) est `a89fd70efbad6a08c7dbed8d4872e3af30170d9e5ca9dc7906523be95b4e692d`. Le fichier `COPYRIGHT`, les options de compilation et les empreintes sont conservés dans `/opt/pgsql/share/peritumia`.
- [RabbitMQ 4.4.2](https://github.com/rabbitmq/rabbitmq-server/tree/v4.4.2) et ses extensions principales relèvent de la [MPL-2.0](https://github.com/rabbitmq/rabbitmq-server/blob/v4.4.2/LICENSE). L’[archive Unix](https://github.com/rabbitmq/rabbitmq-server/releases/download/v4.4.2/rabbitmq-server-generic-unix-4.4.2.tar.xz) porte l’empreinte SHA-256 `0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280`. Conservez les fichiers `/opt/rabbitmq/LICENSE*`, y compris les conditions propres aux autres composants.
- Les paquets Wolfi incluent notamment [Erlang/OTP 29.2.1](https://github.com/erlang/otp/releases/tag/OTP-29.2.1) (Apache-2.0), [Valkey 9.2](https://raw.githubusercontent.com/valkey-io/valkey/9.2.2/COPYING) (BSD-3-Clause), [nginx](https://nginx.org/LICENSE) (BSD-2-Clause) et les polices Carlito, Caladea et Liberation (OFL-1.1). Conservez les inventaires SPDX, les textes et les attributions correspondant aux versions installées.

L’image amont examinée est `ghcr.io/euro-office/documentserver:v9.3.10@sha256:cf72abbbd8a1b2ab0516eb5f5a486c826debe763e1b73cf287d332443d03e486`. Les attestations OCI des variantes AMD64 et ARM64 désignent le commit `97b6f07887597602553b40d33b3c7914fbde897f` et les mêmes onze révisions de sous-modules.

La [procédure de compilation amont](https://github.com/Euro-Office/DocumentServer/blob/97b6f07887597602553b40d33b3c7914fbde897f/.github/workflows/build.yml#L145-L196) utilise la branche `main` de `dictionaries` et de `document-templates`. Leurs révisions diffèrent de celles du tag Git. Pour retrouver les sources de l’image, utiliser les révisions de `submodules` dans [third-party/euro-office-source.json](third-party/euro-office-source.json). Le champ `tagSubmoduleDifferences` conserve les deux références du tag à titre de comparaison. Le fichier indique aussi les instructions de compilation. Cette correspondance reste à vérifier par recompilation indépendante.

Avant de redistribuer une image dérivée ou une copie binaire, organiser la fourniture des sources correspondantes et conserver toutes les notices selon les licences applicables.

L’image Peritumia contient le binaire Node.js et sa licence dans `/usr/local/share/doc/node/LICENSE`. Les polices DejaVu, les données Tesseract et les bibliothèques natives proviennent de Wolfi. Consultez les notices sous `/usr/share/doc` et les licences sous `/usr/share/common-licenses`.

## Visuels et services

Les captures de la landing montrent des données fictives de Peritumia. Le visuel architectural est une image originale générée pour le projet ; leur provenance est décrite dans [docs/design/landing.md](docs/design/landing.md). Aucun visuel ou code Harvey/Mobbin n’est redistribué comme ressource du produit.

OpenAI, Anthropic, Mistral, Openlegi et Vercel sont des services externes. La licence du dépôt ne concède aucun accès à leurs API et ne remplace pas leurs conditions de service.

Le bouton « Continuer avec ChatGPT » utilise le logo ChatGPT fourni par OpenAI pour identifier cette connexion. [Ressources de marque pour la connexion ChatGPT](https://developers.openai.com/siwc/ui-ux-guidelines)

Le mode serveur utilise Caddy 2.11.9, sous Apache-2.0, recompilé localement à partir du module officiel avec des dépendances Go actualisées dans le [Dockerfile du proxy](deploy/images/caddy/Dockerfile) ([source](https://github.com/caddyserver/caddy/tree/v2.11.9), [licence](https://github.com/caddyserver/caddy/blob/v2.11.9/LICENSE)). Nodemailer est sous licence MIT-0. Son texte est inclus dans les notices npm générées. Les licences des composants inclus dans l’image Caddy restent applicables. Le proxy minimal contient le serveur Go statique et ses ressources. La construction vérifie les sept exporteurs [OpenTelemetry OTLP](https://github.com/open-telemetry/opentelemetry-go/releases/tag/v1.48.0) intégrés au binaire.

Les images Peritumia, Euro-Office et ClamAV embarquent une sélection de [paquets Wolfi](https://github.com/wolfi-dev/os). Chaque ligne de `/usr/share/peritumia/wolfi.tsv` indique le paquet binaire, sa version, le paquet source, la révision Git de sa recette et sa licence. Conservez les inventaires SPDX et les sources correspondant aux révisions distribuées, y compris les modifications locales.

La bibliothèque [OpenSSL 4.0](https://github.com/openssl/openssl/tree/f1e717457f34cf7aabbb05dc47683dc45d6c7b77) est sous [licence Apache-2.0](https://github.com/openssl/openssl/blob/f1e717457f34cf7aabbb05dc47683dc45d6c7b77/LICENSE.txt). La compilation du module SQLCipher incorpore `libcrypto.a`. L’image conserve son empreinte et l’inventaire du paquet de développement. La variante intégrée à Node.js suit les mises à jour de Node.js.

Le [service antivirus](deploy/images/clamav/Dockerfile) recompile [ClamAV 1.5.5](https://github.com/Cisco-Talos/clamav/tree/clamav-1.5.5) et FreshClam. L’[image officielle](https://docs.clamav.net/manual/Installing/Docker.html) fournit les bases de signatures initiales et les textes de licences communes. Les licences du moteur et de ses dépendances Rust se trouvent dans `/usr/share/peritumia/clamav`. La [préparation des sources](deploy/images/clamav/vendor.py) remplace la dépendance OneNote par [onenote_parser 1.1.1](https://crates.io/crates/onenote_parser/1.1.1). Les [archives vérifiées](deploy/images/clamav/fetch-sources.sh), leur verrou Cargo et la recette décrivent la modification du 1er janvier 2027. Les licences de [curl](https://curl.se/docs/copyright.html), de [libxml2](https://gitlab.gnome.org/GNOME/libxml2) et des autres bibliothèques restent applicables.
