# Licence du code et diffusion de Peritumia

Décision de l’auteur du **1er octobre 2026** : le code original de Peritumia passe d’ISC à **GNU Affero General Public License, version 3 uniquement**, identifiant SPDX **AGPL-3.0-only**.

## Périmètre

`NOTICE` porte le copyright © 2026 Mert Ozgur et le choix de version. `LICENSE` conserve le texte intégral non modifié de l’AGPLv3. L’exemple « or any later version » figurant dans les instructions générales à la fin de ce texte n’est pas la déclaration de licence de Peritumia : aucune option de version ultérieure n’est accordée par `NOTICE`.

Les licences des dépendances, polices et composants tiers ne changent pas. Conserver leurs copyrights, textes et mentions additionnelles, notamment ceux du bootstrap ONLYOFFICE et d’Euro-Office. `THIRD_PARTY_NOTICES.md`, les notices générées et l’inventaire npm détaillent ces composants. L’AGPL de Peritumia ne concède aucun droit sur les marques des tiers et ne supprime pas leurs conditions applicables.

Les droits déjà accordés aux destinataires de versions antérieures sous ISC ne sont pas révoqués. Leur historique Git reste intact. Les nouvelles contributions au code original sont proposées sous AGPL-3.0-only ; les fichiers tiers restent soumis à leur licence propre.

L’utilisation commerciale reste permise. Les documents clients, comptes, clés, tokens et pièces simplement traités par l’application n’ont pas à être publiés du fait de sa licence. Ne jamais les joindre à une archive de sources.

## Sources de la version diffusée

Le [dépôt public de Peritumia](https://github.com/xifi1/Peritumia) donne accès aux sources et à leur historique. Pour retrouver les sources d’une version, sélectionnez le commit correspondant.

Avant toute nouvelle diffusion de versions compilées, y compris le JavaScript du site public, préparer un accès aux sources correspondantes conformément à l’article 6. Pour une version modifiée avec interaction par réseau, proposer également un accès gratuit, visible et effectif aux sources aux utilisateurs concernés conformément à l’article 13. Cet accès peut être servi par l’exploitant ; il doit correspondre à la version effectivement utilisée, pas simplement à une branche susceptible de changer.

Pour chaque diffusion :

1. Identifier le commit ou l’archive exacte, en incluant les modifications locales distribuées.
2. Fournir le code requis, les fichiers d’interface, la configuration de construction et les scripts nécessaires pour construire et installer cette version. Inclure les sources tierces requises ou organiser leur mise à disposition selon les licences applicables ; un verrou npm ou un digest Docker seuls ne sont pas des sources.
3. Conserver `LICENSE`, `NOTICE`, les notices tierces et les mentions des modifications. Afficher depuis l’interface une offre de sources réellement accessible aux utilisateurs concernés. Le lien « Licence et sources » actuel donne accès aux informations de licence ; il ne remplace pas une offre effective de téléchargement des sources.
4. Exclure toute configuration privée, secret, base de données, sauvegarde et document de cabinet. Relire et analyser les archives avant leur mise en ligne.
5. Conserver les sources et leur accès pendant la durée requise par le mode de diffusion retenu.

Les notices générées au build regroupent la licence du projet et celles des paquets installés. Elles ne constituent pas, à elles seules, une archive de sources correspondantes. La [revue de l’image Docker bêta 10.2](docker-hub-beta10.2.md) documente les fichiers et les sources complémentaires associés aux deux manifestes examinés. La [revue du dépôt source](open-source-review.md) est historique. Une redistribution des images auxiliaires d’Euro-Office, de Caddy ou de ClamAV demande une analyse distincte de leurs propres composants.

## Vérifications du dépôt

`npm run licenses:check` contrôle le choix de licence dans `package.json` et le verrou, la déclaration `NOTICE`, le texte AGPL intégral, l’inventaire tiers et l’empreinte du bootstrap Office non modifié. Ces contrôles préviennent les dérives de fichiers ; ils ne certifient pas la conformité de chaque mode de distribution ou intégration.

Le contrôle hors ligne `node scripts/image-sources.mjs` compare les références des images fournisseurs dans les trois Dockerfile de services, les notices et la [provenance Euro-Office](../../third-party/euro-office-source.json). Il fait aussi partie de `npm test`.

Lors d’une proposition de mise à jour de Caddy ou d’Euro-Office par Dependabot, lancer `node scripts/image-sources.mjs --refresh` depuis la racine du dépôt. Le script interroge GitHub et son registre public. Il compare les empreintes des métadonnées OCI et les révisions déclarées pour les deux architectures avec le commit et les sous-modules de la version Euro-Office. Vérifier le diff des notices et du fichier de provenance avant de les inclure dans la proposition. Ce rapprochement ne remplace ni une vérification de signature de l’éditeur ni une recompilation indépendante.

Consulter également les articles 1, 4 à 7 et 13 de l’[AGPLv3](https://www.gnu.org/licenses/agpl-3.0.en.html) et l’[identifiant SPDX AGPL-3.0-only](https://spdx.org/licenses/AGPL-3.0-only.html).
