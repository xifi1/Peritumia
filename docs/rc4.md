# Peritumia 0.1.0-rc.4 · Quatrième version candidate

La RC4 actualise les dépendances de Caddy et d’Euro-Office, applique huit correctifs XML dans ClamAV et met à niveau le moteur du cabinet vers SQLCipher 4.22.0. La recherche LEGI utilise le moteur SQLite de Node. La reconstruction vérifie la cohérence du nouvel index avant de remplacer le précédent. Les [contrôles des images](security/images.md) conservent les alertes brutes et produisent des preuves par architecture.

Réservez la RC4 aux données fictives. Consultez le [bilan des alertes de sécurité](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.4/ALERTES.md). Pour une installation existante, commencez par [préparer une copie isolée](#passer-de-la-rc3-à-la-rc4).

## Installer l’image de la RC4

Sur un poste neuf, récupérez le [kit Compose RC4 et son empreinte](docker-hub.md#installation-sans-git). Vérifiez l’archive avant de la décompresser, puis contrôlez la version et l’empreinte de l’image dans `compose.docker-hub.yaml`. Dans le kit, choisissez la procédure correspondant à votre installation.

- **Poste local.** Exécutez `./scripts/peritumia.sh install --docker-hub`. Ajoutez `--manual` dès le premier lancement pour choisir une phrase secrète. Conservez le kit de secours hors ligne, séparément des sauvegardes.
- **Serveur HTTPS.** Sur un serveur neuf, exécutez `./scripts/peritumia-server.sh init --docker-hub`. Suivez le [guide du serveur](serveur-cabinet.md#configurer-linstallation). Si vous restaurez une sauvegarde, faites-le avant le premier démarrage.

## Essayer la RC4 depuis les sources

Téléchargez et vérifiez l’[archive source du tag GitHub](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.4) ou récupérez les sources sans le corpus LEGI facultatif.

```sh
git clone --branch v0.1.0-rc.4 --filter=blob:none --sparse --depth=1 https://github.com/xifi1/Peritumia.git
cd Peritumia
git sparse-checkout set --no-cone '/*' '!/legi/global/'
```

Vérifiez que `package.json` indique `0.1.0-rc.4`. **Dans les sources du tag `v0.1.0-rc.4`, l’option `--docker-hub` sélectionne la [RC3](docker-hub.md#retrouver-la-rc3).** Pour construire la RC4, omettez cette option et vérifiez que `PERITUMIA_APP_IMAGE` est absente de l’environnement et du fichier privé du projet d’essai.

- **Poste local neuf.** Vérifiez les [prérequis](installation.md#prérequis), puis lancez `./scripts/peritumia.sh install --manual`. Conservez le kit de secours séparément. Ouvrez [l’application locale](http://127.0.0.1:8090/app).
- **Serveur neuf.** Commencez par `./scripts/peritumia-server.sh init` et suivez le [guide du serveur HTTPS](serveur-cabinet.md#configurer-linstallation). Utilisez des noms privés, des certificats de test et un relais SMTP fictif. Pour restaurer un cabinet, lancez [la restauration](serveur-cabinet.md#restaurer-une-sauvegarde-chiffrée) avant le premier démarrage.

## Passer de la RC3 à la RC4

1. Sur le banc RC3, préparez les deux comptes et les données de la [fiche de recette](recette-rc4.md). Enregistrez les documents, fermez Word et suspendez les saisies. Conservez les sources et images RC3, la configuration privée, les [originaux](installation.md#stockage-et-sauvegarde) et le registre des révocations.
2. Créez une sauvegarde RC3 et restaurez-la avec la RC3 sur un autre projet vide. Contrôlez les rôles et les documents. Poursuivez uniquement sur cette copie isolée.
3. Arrêtez la copie et passez aux fichiers du kit Compose ou aux sources de la RC4. Gardez le projet, les volumes et les secrets de la copie. Ne relancez pas `init`. Suivez la [mise à jour locale](installation.md#mettre-à-jour) ou [serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes).
   - **Image publiée.** Indiquez [l’empreinte de la RC4](docker-hub.md#configuration-et-mises-à-jour) dans la configuration privée de la copie. Reconstruisez [les services auxiliaires](security/images.md#corriger-et-revérifier) sans cache.
   - **Construction depuis les sources.** Retirez `PERITUMIA_APP_IMAGE` de la configuration de la copie et de son environnement. Reconstruisez les images sans cache.
4. Reconnectez les deux comptes. Suivez la [fiche de recette](recette-rc4.md) jusqu’au redémarrage, à la restauration d’une nouvelle sauvegarde RC4 et au retour arrière. Relevez les résultats par révision et par architecture.

## Revenir à la RC3

Restaurez **le cliché initial avec la RC3 dans un autre projet vide**. Ne lancez jamais la RC3 sur la base migrée. Relevez les modifications postérieures au cliché à reprendre. Une restauration peut réactiver un lien retiré depuis la sauvegarde. [Réappliquez les révocations](installation.md#contrôler-les-accès-après-restauration) et vérifiez les refus après redémarrage avant de rouvrir les accès.

## Décider de la suite

Suspendez la diffusion en cas de fuite entre rôles ou dossiers, de perte de saisie, d’envoi non confirmé ou d’échec de reprise. Joignez les [contrôles des images](security/images.md), les résultats de la recette et les limites observées à la revue. Le [passage à la première version stable](security/cabinet.md#passage-à-la-première-version-stable-de-production) prévoit une vérification indépendante.
