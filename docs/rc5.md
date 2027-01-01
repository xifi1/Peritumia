# Peritumia 0.1.0-rc.5 · Cinquième version candidate

**Réservez cette préversion aux essais sur données fictives.** Consultez le [bilan des analyses](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.5/ALERTES.md) et les [résultats des essais](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.5/VALIDATION.md). Pour tester une installation existante, commencez par [préparer une copie isolée](#passer-de-la-rc4-à-la-rc5).

Dans la RC5, l’accueil d’une installation affiche sa propre version, ouvre l’application et donne accès aux sources de la construction Docker. Dans la démo, les commandes de navigation entre les questions s’activent une fois les scripts prêts. La vitrine publique conserve les instructions de la dernière version disponible.

L’image rend le code de l’application lisible par le compte de service, même lorsque les sources du connecteur Word ont été extraites avec des droits réservés au propriétaire. Les droits du dossier hôte et des volumes de données restent inchangés.

La RC5 actualise les dépendances de l’application et intègre [cinq correctifs de recherche plein texte](../third-party/patches/sqlite-fts5.patch) au pilote SQLCipher du cabinet et de la bibliothèque LEGI. L’application, l’antivirus et l’éditeur utilisent Wolfi. La compilation de ClamAV 1.5.5 inclut la mise à jour du lecteur OneNote. L’image Caddy embarque uniquement le serveur statique et ses ressources. Les scripts de migration recompilent le pilote historique de chaque version avant les essais de restauration.

Les [contrôles des images](security/images.md#ce-qui-est-contrôlé) vérifient que le paquet npm de Peritumia correspond à la version des sources et de l’image. Ils vérifient la référence exacte d’Euro-Office et la présence d’un seul paquet de l’éditeur à la version attendue. La publication exige zéro détection Grype sur chacune des quatre images. Toute correspondance bloque la livraison, même si sa gravité est inconnue, si Grype l’ignore ou si aucun correctif n’est disponible.

## Stockage de l’éditeur

**Le cabinet conserve sa base SQLite chiffrée par SQLCipher.** Les documents enregistrés et leurs versions restent dans la sauvegarde Peritumia. Seul Euro-Office 9.3.10 utilise PostgreSQL 19.0 pour ses travaux d’édition. Chaque nouveau [conteneur de l’éditeur](../deploy/images/euro-office/Dockerfile) initialise une base vierge au premier démarrage. Un simple redémarrage du même conteneur la conserve.

Avant le remplacement, enregistrez les documents dans Peritumia, attendez la confirmation et fermez Word. Conservez les volumes Compose `office-data`, `office-private` et `office-logs` de la copie. Ils sont [hors sauvegarde](installation.md#stockage-et-sauvegarde), tout comme la base interne. Ne montez pas un ancien répertoire PostgreSQL dans le nouveau conteneur. Si votre installation utilise un montage personnalisé, isolez-le et préparez sa migration séparément.

## Installer l’image de la RC5

Sur un poste neuf, vérifiez les [prérequis et le kit Compose RC5](installation.md#installation-locale-de-la-rc5). Contrôlez l’empreinte de l’image dans `compose.docker-hub.yaml` à l’aide du [guide Docker Hub](docker-hub.md).

- **Poste local.** Dans le kit, exécutez `./scripts/peritumia.sh install --docker-hub`. Pour définir une phrase secrète, ajoutez `--manual` dès l’installation.
- **Serveur HTTPS.** Depuis le kit, exécutez `./scripts/peritumia-server.sh init --docker-hub`, puis suivez le [guide du serveur](serveur-cabinet.md#configurer-linstallation). Restaurez toute sauvegarde avant le premier démarrage.

## Essayer la RC5 depuis les sources

Téléchargez et vérifiez l’[archive source du tag `v0.1.0-rc.5`](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.5). **Dans cette archive, `--docker-hub` sélectionne la [RC4](docker-hub.md#retrouver-la-rc4).**

À la racine de la copie à tester, vérifiez que `package.json` indique `0.1.0-rc.5`. Relevez la révision et vérifiez que `PERITUMIA_APP_IMAGE` est absente de l’environnement et du fichier privé d’essai. **Omettez `--docker-hub`** pour construire la RC5.

- **Poste neuf.** Vérifiez les [prérequis](installation.md#prérequis), puis exécutez `./scripts/peritumia.sh doctor` et `./scripts/peritumia.sh install --manual`. Choisissez une phrase secrète et rangez le kit de secours hors ligne, séparément des sauvegardes. Ouvrez [l’accueil local](http://127.0.0.1:8090/) et contrôlez la version dans « Premiers pas ».
- **Serveur HTTPS neuf.** Lancez `./scripts/peritumia-server.sh init` et suivez le [guide serveur](serveur-cabinet.md#configurer-linstallation) avec des domaines privés, des certificats de test et un relais SMTP fictif. Pour une [restauration](serveur-cabinet.md#restaurer-une-sauvegarde-chiffrée), restaurez la sauvegarde avant le premier démarrage.

## Passer de la RC4 à la RC5

1. Préparez les comptes et les données de la [fiche de recette](recette-rc5.md) en RC4. Enregistrez les documents, fermez Word et suspendez les saisies. Conservez les sources et images de départ, la configuration privée, les [originaux des pièces](installation.md#stockage-et-sauvegarde) et le registre des révocations.
2. Créez la sauvegarde A avec la RC4. Vérifiez-la et restaurez-la avec cette même version sur un projet vide. Contrôlez les accès et les documents. Poursuivez uniquement sur cette copie isolée.
3. Arrêtez la copie. Passez au kit Compose ou aux sources de la RC5 en conservant le projet Compose, les volumes et les secrets de la copie. Ne relancez pas `init`. Suivez la [mise à jour locale](installation.md#mettre-à-jour) ou [serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes).
   - **Image publiée.** Indiquez [l’empreinte de la RC5](docker-hub.md#configuration-et-mises-à-jour) dans la configuration privée de la copie. [Reconstruisez les services auxiliaires](security/images.md#corriger-et-revérifier) sans cache avant le redémarrage.
   - **Depuis les sources.** Retirez `PERITUMIA_APP_IMAGE` du fichier privé de la copie et de l’environnement, puis reconstruisez les images sans cache.
4. Vérifiez la version affichée, reconnectez les deux comptes et poursuivez la [recette](recette-rc5.md) jusqu’à la restauration de la sauvegarde B et au retour arrière.

Pour la RC3, la RC2, la RC1 et la bêta 11, répétez l’exercice séparément en utilisant les sources, les sauvegardes et le kit de secours de chaque version de départ. Les [essais automatisés](developpement.md#vérification) contrôlent chaque trajet depuis son archive. Pour une base en clair, consultez d’abord le [guide de migration](installation.md#migrer-depuis-la-bêta-5).

## Revenir à la RC4

Restaurez **la sauvegarde A avec la version de départ sur un autre projet vide**. Ne démarrez jamais cette version sur la base migrée. Recensez les changements intervenus depuis A et [réappliquez les retraits d’accès](installation.md#contrôler-les-accès-après-restauration). Vérifiez les refus après redémarrage avant de rouvrir les accès.

## Décider de la suite

Suspendez la diffusion en cas de perte de données, de fuite entre rôles ou dossiers, d’envoi non confirmé, de reprise incomplète ou de contrôle d’image bloquant. Joignez les résultats par révision et par architecture à la revue. Le [passage à la première version stable](security/cabinet.md#passage-à-la-première-version-stable-de-production) prévoit aussi une vérification indépendante.
