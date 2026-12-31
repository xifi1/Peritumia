# Peritumia 0.1.0-rc.4 · Quatrième version candidate en préparation

La RC4 actualise les dépendances de Caddy et d’Euro-Office, applique huit correctifs XML dans ClamAV et met à niveau le moteur du cabinet vers SQLCipher 4.22.0. La recherche LEGI utilise le moteur SQLite de Node. La reconstruction vérifie la cohérence de l’index de recherche avant de remplacer la version précédente. Les [contrôles des images](security/images.md) conservent les alertes brutes et produisent des preuves par architecture. La [RC3](rc3.md) reste la préversion publiée. Réservez ces essais aux données fictives.

## Essayer la RC4 depuis les sources

Vérifiez que `package.json` indique `0.1.0-rc.4` et notez la révision Git. Dans cette branche, `--docker-hub` sélectionne encore la [RC3](docker-hub.md). Pour construire la RC4, omettez cette option et vérifiez que `PERITUMIA_APP_IMAGE` est absente de l’environnement et du fichier privé du projet d’essai.

- **Poste local neuf.** Vérifiez les [prérequis](installation.md#prérequis), puis lancez `./scripts/peritumia.sh install --manual`. Conservez le kit de secours séparément. Ouvrez [l’application locale](http://127.0.0.1:8090/app).
- **Serveur neuf.** Commencez par `./scripts/peritumia-server.sh init` et suivez le [guide du serveur HTTPS](serveur-cabinet.md#configurer-linstallation). Utilisez des noms privés, des certificats de test et un relais SMTP fictif. Pour restaurer un cabinet, lancez [la restauration](serveur-cabinet.md#restaurer-une-sauvegarde-chiffrée) avant le premier démarrage.

## Passer de la RC3 à la RC4

1. Sur le banc RC3, préparez les deux comptes et les données de la [fiche de recette](recette-rc4.md). Enregistrez les documents, fermez Word et suspendez les saisies. Conservez les sources et images RC3, la configuration privée, les [originaux](installation.md#stockage-et-sauvegarde) et le registre des révocations.
2. Créez une sauvegarde RC3 et restaurez-la avec la RC3 sur un autre projet vide. Contrôlez les rôles et les documents. Poursuivez uniquement sur cette copie isolée.
3. Arrêtez la copie et passez aux sources RC4. Gardez le projet de la copie, ses volumes et ses secrets. Ne relancez pas `init`. Si la copie utilisait l’image publiée, retirez `PERITUMIA_APP_IMAGE` de sa configuration et de son environnement. Reconstruisez les images sans cache selon le [guide local](installation.md#mettre-à-jour) ou le [guide serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes).
4. Reconnectez les deux comptes. Suivez la [fiche de recette](recette-rc4.md) jusqu’au redémarrage, à la restauration d’une nouvelle sauvegarde RC4 et au retour arrière. Relevez les résultats par révision et par architecture.

## Revenir à la RC3

Restaurez **le cliché initial avec la RC3 dans un autre projet vide**. Ne lancez jamais la RC3 sur la base migrée. Relevez les modifications postérieures au cliché à reprendre. Une restauration peut réactiver un lien retiré depuis la sauvegarde. [Réappliquez les révocations](installation.md#contrôler-les-accès-après-restauration) et vérifiez les refus après redémarrage avant de rouvrir les accès.

## Décider de la suite

Suspendez la diffusion en cas de fuite entre rôles ou dossiers, de perte de saisie, d’envoi non confirmé ou d’échec de reprise. Joignez les [contrôles des images](security/images.md), les résultats de la recette et les limites observées à la revue. Le [passage à la première version stable](security/cabinet.md#passage-à-la-première-version-stable-de-production) prévoit une vérification indépendante.
