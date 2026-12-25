# Peritumia 0.1.0-rc.2 · Deuxième version candidate

La RC2 porte sur la rédaction en cabinet, le contrôle des pièces et la reprise des documents dans Euro-Office. Utilisez des dossiers fictifs. L’IA reste facultative et les saisies de règlements et de provisions restent limitées au cabinet d’essai.

## Ce qui change depuis la RC1

- **Choix du modèle.** L’utilisateur ou l’administrateur choisit le modèle pour sa connexion. Peritumia ne présélectionne aucun modèle, y compris GPT‑6.2 Sol. Après la mise à jour, sélectionnez à nouveau le modèle si votre ancien choix était commun à tout le navigateur. Vérifiez le fournisseur, le mode de facturation et le modèle avant de confirmer l’envoi.
- **Rédaction.** Les [consignes du cabinet](../server/cabinet-prompt.md) distinguent les faits établis, les hypothèses et les informations internes. Le contrôle des projets signale notamment les citations introuvables, les engagements à vérifier et les dépassements de longueur. La préparation d’une correction vous laisse relire la demande avant tout nouvel envoi.
- **Pièces.** L’aperçu permet de vérifier les extraits retenus et les noms transmis. Les renvois peuvent couvrir plusieurs pages. Le [contrôle sur pièces](connexions-ia.md#contrôler-une-réponse-sur-pièces) rapproche certains calculs des extraits choisis. Ouvrez les originaux pour vérifier le sens des passages.
- **Euro-Office.** Les réponses en cours restent liées au document concerné. Vérifiez les révisions suivies, les commentaires, les liens vers les pièces et les exports Word et PDF avant remise.
- **Suivi des appels.** Les administrateurs disposent d’un [suivi mensuel et d’un plafond](connexions-ia.md#consommation-et-plafond-ia). Les estimations dépendent des tarifs connus et des compteurs transmis. Le barème ne détermine pas les modèles proposés.

## Essayer la révision candidate

**Kit Compose RC2.** Sur un poste vierge, vérifiez [l’empreinte de la RC2](docker-hub.md#retrouver-la-rc2) et lancez `./scripts/peritumia.sh install --docker-hub` depuis le kit.

**Construction depuis l’archive source GitHub.**

Sur un poste vierge, vérifiez les [prérequis Docker](installation.md#prérequis). À la racine des sources, contrôlez que `package.json` indique `0.1.0-rc.2` et que `PERITUMIA_APP_IMAGE` est absente de l’environnement. Lancez les commandes suivantes séparément.

```sh
./scripts/peritumia.sh doctor
./scripts/peritumia.sh install
```

Dans les sources du tag `v0.1.0-rc.2`, **omettez `--docker-hub`**. L’empreinte incluse correspond à la [RC1](docker-hub.md#retrouver-la-rc1). La construction de l’image RC2 à partir de l’archive vérifiée précède sa diffusion et la mise à jour de l’empreinte dans le kit Compose.

Conservez le kit de secours séparément. Ouvrez [l’application locale](http://127.0.0.1:8090/app), choisissez **Essayer avec des dossiers fictifs** et suivez la [fiche de recette](recette-rc2.md). La [démo publique](https://peritumia.fr/demo) fonctionne sans compte. L’adresse `/app` appartient à votre installation.

## Répéter une mise à niveau et un retour arrière

1. Sur une [RC1](rc1.md) fictive, fermez les documents et suspendez les écritures. [Sauvegardez](installation.md#stockage-et-sauvegarde) avec cette version et testez une [restauration à vide](installation.md#restaurer-dans-une-installation-neuve). Gardez les sources ou l’image, la configuration privée et le kit d’origine.
2. Sur une copie isolée, suivez la [mise à jour locale](installation.md#mettre-à-jour) ou [serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes). Pour construire depuis les sources, retirez la référence `PERITUMIA_APP_IMAGE` de la **copie** du fichier privé et de son environnement. Conservez les volumes et secrets de la copie. Ne relancez pas `init`.
3. Vérifiez les comptes, les habilitations, les retraits d’accès, les pièces, les brouillons, les projets et les exports. Contrôlez le choix du modèle pour deux membres successifs. Modifiez une note et révoquez un lien fictif. Contrôlez ces changements après redémarrage, puis après restauration d’une sauvegarde RC2 dans un projet neuf.
4. Pour revenir en arrière, restaurez **la sauvegarde initiale avec la RC1 sur des volumes vides**. Ne démarrez jamais la RC1 sur la base migrée. Rejouez les révocations postérieures au cliché et contrôlez les refus après redémarrage avant toute réouverture.

Les développeurs peuvent tester la migration sur des bases chiffrées temporaires avec l’[archive source RC1](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.1/peritumia-0.1.0-rc.1-source.tar.gz) et les [dépendances en cache](developpement.md).

```sh
npm run test:upgrade -- /chemin/peritumia-0.1.0-rc.1-source.tar.gz
```

## Décider de la publication

Rattachez les résultats à la révision exacte. Distinguez les simulations, les appels réels facultatifs, les tests des pilotes et la relecture du praticien. Vérifiez la reprise Docker, le serveur, Euro-Office, la vitrine, la démo, les licences, les archives et les [analyses des images](security/images.md). Contrôlez les empreintes des fichiers et les attestations avant diffusion.

Une fuite entre dossiers, un modèle utilisé sans choix explicite, une perte de données ou un échec de restauration suspend la publication. Corrigez la cause et rejouez le parcours. La recette ne couvre pas l’exploitation avec des dossiers réels.
