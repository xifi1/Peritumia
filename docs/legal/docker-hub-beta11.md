# Sources et licences de l’image Peritumia 0.1.0 bêta 11

Rapprochement technique du 15 décembre 2026 pour `xifi1/peritumia`. L’image applicative est issue du [tag GitHub v0.1.0-beta.11](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.11), commit `795dea68841d009fcc59a6829ddf1b4c3e66f90c`. Les notices, les sources tierces et les modalités de diffusion ci-dessous reprennent les justificatifs de la [revue du 14 décembre 2026](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.11/docs/legal/docker-hub-beta10.2.md). Les vérifications amont, les signatures et les relevés des index Debian datent de la collecte initiale. Ce rapprochement ne constitue ni une nouvelle analyse juridique ni une certification de sécurité.

| Objet contrôlé | SHA-256 |
| --- | --- |
| Index Linux | `6181224025447c99d72a525eeb5a3c5fa99686d3c41ce81bf07e955523455e6a` |
| Manifeste ARM64 | `d7d54857eafca0a8c144bcff238ecdcdce5c3a3ad22e6c87ef484f108fc7d64e` |
| Manifeste AMD64 | `e50ac49b66975d909eb04421ddda6897fe7823f8d99647d571fae4e9d64c33dd` |
| Archive source de l’application | `a12e6121dab0a8e88e4f4fe681c8247b5d936c7779dd674d18e1d19863a4bf01` |
| ZIP embarqué des sources de l’application | `5cb83fba41a1bc3019774f9ce249b7ef7cec006075def452c0a99ae3aec4305e` |
| Verrou npm de l’application | `f5024ec562b0416a1ce47d47b739477873c9dae48ba923643566a3d198ef8778` |
| Notices de distribution ARM64 | `3710c9cf1961ff6c913053fed640f87f73cb3fccc897f70c9dcec8311909fd31` |
| Notices de distribution AMD64 | `88a982e7961f2c940610480599a4c9414986d187771a457d347a549c56e7af68` |

## Vérifications propres à la bêta 11

Les deux variantes ont été comparées à la bêta 10.2. Les deux recueils de notices ont été extraits des nouvelles images. Pour chaque architecture, la seule différence est la valeur de `lockSha256` dans l’inventaire npm en fin de fichier. Elle correspond au verrou de la bêta 11. Seul le numéro de version de Peritumia a changé dans le verrou. Les textes des licences, les dépendances et leurs empreintes sont identiques. Les fichiers `revue/application/controle.json` et `revue/npm/provenance.json` indiquent les empreintes actualisées. Les annexes qui portent encore le nom de la bêta 10.2 décrivent la collecte antérieure.

Les fichiers des modules installés, les polices, le module SQLCipher, Node.js, les avis système, les états dpkg et les relevés de paquets Debian sont inchangés. Pour le verrou interne de npm, le numéro de version de Peritumia est ignoré lors de la comparaison. Les tailles et les empreintes des 185 fichiers Debian du recueil ont été vérifiées à partir du relevé initial. Chaque fichier du ZIP servi aux utilisateurs a été comparé aux sources du tag. L’archive GitHub fournie séparément conserve les guides de la révision d’origine. Le kit Compose contient sa propre notice de modification.

This software is based in part on the work of the Independent JPEG Group.

## Ce qui accompagne l’image

Les chemins ci-dessous sont relatifs à l’archive `peritumia-0.1.0-beta.11-sources-complementaires.tar.gz`. Les fichiers de contrôle associent les objets réellement lus dans les couches Docker à leurs versions. Un paquet cité dans le verrou ou un outil utilisé pour compiler n’est pas nécessairement livré dans le conteneur.

| Ensemble | Constat et pièces de distribution |
| --- | --- |
| Application et intégration bureautique | Le code original est sous AGPL-3.0-only. Le fichier lisible [plugins.dev.js d’ONLYOFFICE](https://github.com/ONLYOFFICE/onlyoffice.github.io/blob/c2d42ebc6ef4b454246a6c87e21630bc33440ae9/sdkjs-plugins/v1/plugins.dev.js) est inchangé dans les deux images. Conserver son en-tête, ses mentions additionnelles, celles relatives aux marques et aux interfaces, et les indications CC BY-SA 4.0 concernant les éléments auxquels elles s’appliquent. |
| npm | Sur les 500 entrées du verrou, 421 figurent dans les notices de construction par architecture et 348 sont installées après suppression des outils de développement. `revue/application/` fournit deux inventaires et les deux recueils extraits de cette version. Les 14 archives distinctes sans texte autonome sont reliées à 45 documents dans `revue/npm/`. Les métadonnées des auteurs restent identifiées comme telles pour brotli, dfa et fontkit. Conserver les textes et attributions, dont les options MIT de JSZip et MIT avec Zlib de pako. Voir les [conditions MIT](https://opensource.org/license/mit), [BSD](https://spdx.org/licenses/BSD-3-Clause.html) et [Apache 2.0, section 4](https://www.apache.org/licenses/LICENSE-2.0). |
| PDF et polices | Les 14 tables compressées de métriques conservent leurs mentions Adobe. Le recueil indique la conversion JSON et reproduit le [texte Adobe AFM](https://spdx.org/licenses/APAFML.html). Les 4 172 largeurs correspondent aux tables de référence. DM Sans et Libre Caslon Display conservent leurs mentions [OFL 1.1](https://openfontlicense.org/open-font-license-official-text/). Les huit fichiers web correspondent octet pour octet aux fichiers installés. Conserver les dix notices imbriquées de PDF.js, les quatre polices Liberation 1.07.4 avec leurs exceptions GPLv2 et les dessins FontForge dans `tiers/`. |
| Canvas et Skia | Les variantes GNU et musl des deux architectures sont incluses. Dix attestations signées rattachent les cinq paquets npm à la même construction. Les 93 archives Rust ont été vérifiées contre Cargo.lock. Les quatre paquets sous MPL-2.0 sont cssparser 0.38.0, cssparser-color 0.6.0, cssparser-macros 0.7.0 et dtoa-short 0.3.5. Indiquer comment obtenir leurs fichiers sources sous `revue/canvas/rust/sources/` et conserver leurs conditions. La [MPL, sections 3.1 à 3.4](https://www.mozilla.org/en-US/MPL/2.0/) vise les fichiers couverts. Le seul verrou npm ne permettait pas de repérer ces dépendances. |
| WebAssembly, OCR et données | Les 33 fichiers contrôlés sont identiques entre architectures. `revue/wasm/` complète les notices du moteur QuickJS, d’Unicode, des bibliothèques d’exécution, des codecs PDF et de neuf modules du worker OCR. Conserver les crédits de l’Independent JPEG Group. Le paquet de vocabulaire zxcvbn impose de conserver sa notice, qui distingue les deux sources de données et renvoie aux [conditions de l’EFF](https://www.eff.org/copyright). |
| Node.js et SQLCipher | Les licences livrées correspondent aux textes des deux archives de `amont/`. Conserver notamment les mentions de Node.js et de ses composants, celles de SQLCipher Community 4.21.0, du pilote better-sqlite3 et d’OpenSSL. Les sources et options de compilation du module natif sont accessibles avec l’archive applicative et les sources complémentaires. |
| Système Debian | 85 paquets par variante, 82 fichiers copyright distincts, trois répertoires partagés avec gcc-14-base, 58 paquets sources et 185 fichiers vérifiés. `revue/systeme/` associe chaque binaire à sa notice et au descripteur Debian. Conserver les licences communes et les sources des utilitaires, de Berkeley DB et des bibliothèques qui les utilisent. Les paquets système restent sous leurs licences respectives. Voir la [politique Debian](https://www.debian.org/doc/debian-policy/ch-docs.html#copyright-information), [Sleepycat, clause 3](https://spdx.org/licenses/Sleepycat.html) et [LGPL 2.1, section 6](https://spdx.org/licenses/LGPL-2.1-only.html). |

## Modalités de diffusion retenues

1. Mettre à disposition des destinataires, sans surcoût, les trois archives du tag `0.1.0-beta.11-sources` sur le même dépôt Docker Hub. Il s’agit du code de l’application, du kit Compose avec son lanceur et du dossier complémentaire. Les annoncer sur la fiche de l’image, avec les empreintes et un moyen simple de les extraire. Cette méthode permet un accès depuis le même emplacement pour les composants sous [GPLv2, section 3](https://spdx.org/licenses/GPL-2.0-only.html). Un miroir GitHub peut compléter cet accès.
2. Préserver ces fichiers et leurs avis de licence pendant la diffusion. Tester le téléchargement avec les droits d’un destinataire. En cas de changement, relier la nouvelle empreinte aux fichiers effectivement fournis. L’[AGPLv3, sections 5, 6, 7 et 13](https://spdx.org/licenses/AGPL-3.0-only.html) traite notamment des mentions, de l’accès aux sources et des versions modifiées utilisées en réseau. Pour une telle version, offrir aux utilisateurs concernés un accès visible et gratuit à ses propres sources. Pour une version modifiée, fournir le lien direct vers ses sources.
3. Les services Euro-Office, ClamAV et Caddy sont construits séparément par Compose. Aucune conclusion de cette revue ne couvre la redistribution de leurs images. Vérifier leurs propres licences, sources et marques avant toute redistribution distincte.

## Limites des preuves

Les signatures de publication de Canvas et les rapprochements binaires ne permettent pas de reconstituer chaque objet Skia après optimisation. Les révisions exactes des compilateurs de QuickJS et d’OpenJPEG restent indéterminées. Des textes supplémentaires sont joints par prudence, sans prétendre que chaque objet des chaînes de compilation est présent dans le binaire. Les sources et notices fournies couvrent les dépendances identifiées. Une nouvelle compilation, même à partir du même tag, doit être comparée à ces deux manifestes.

[Extraire les notices, le kit Compose et les sources complémentaires depuis Docker Hub](../docker-hub.md#installation-sans-git).
