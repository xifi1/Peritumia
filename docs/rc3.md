# Peritumia 0.1.0-rc.3 · Troisième version candidate

La RC3 porte sur les droits d’accès, la reprise des saisies et la navigation au clavier. Utilisez uniquement des dossiers fictifs. Le [kit Compose RC3](docker-hub.md#retrouver-la-rc3) contient l’empreinte de l’image de cette version.

## Avant de changer de version

**Vérifiez les comptes lecteurs.** En RC2, le serveur pouvait inclure dans les données du dossier partagé les titres et les messages des conversations IA, même si l’interface du lecteur masquait l’assistant. En RC3, le serveur les exclut pour ce rôle. Les pièces et les documents explicitement partagés restent consultables. La mise à jour ne retire pas les données déjà reçues. Examinez les partages existants et faites fermer puis rouvrir les sessions après la mise à jour.

**Rechargez tous les onglets.** La publication d’un questionnaire de premier contact exige désormais la révision relue. Les intégrations qui publient un questionnaire doivent fournir le champ `expected` correspondant à la version courante. Si celle-ci change, relisez le questionnaire avant de confirmer à nouveau.

## Ce qui change depuis la RC2

- **Assistant.** Ouvrir l’assistant depuis un dossier conserve la sélection explicite, même sans texte. Après un import partiel, vérifiez les fichiers ajoutés et ceux refusés. Relisez les extraits avant tout envoi. L’utilisateur ou l’administrateur choisit toujours le [modèle et la connexion](connexions-ia.md). Aucun modèle n’est présélectionné.
- **Documents.** Le clavier revient au bon endroit après la fermeture d’une fenêtre, la consultation de l’historique ou le retour depuis Word. Les modèles, les variantes de clauses et l’assemblage tiennent compte de la révision des saisies.
- **Euro-Office.** La RC3 utilise [Document Server 9.3.10](https://github.com/Euro-Office/DocumentServer/releases/tag/v9.3.10). Enregistrez et fermez les documents ouverts avant de mettre à jour l’éditeur. Après le redémarrage, vérifiez l’ouverture, l’enregistrement puis la réouverture d’un document d’essai.
- **Serveur de cabinet.** Les [images de Caddy et ClamAV](security/images.md) actualisent les dépendances du proxy et la bibliothèque de compression de l’antivirus. Après reconstruction, vérifiez les deux adresses HTTPS et attendez que le scanner dispose de signatures à jour avant d’importer une pièce fictive.
- **Travail à plusieurs.** Les notes de dossier et de procédure, la clôture, les fiches clients et les honoraires tiennent compte des modifications concurrentes. Vérifiez le contenu conservé avant de reprendre une saisie signalée en conflit.
- **Suivi client.** Une demande réaffectée disparaît de la relance de l’ancien destinataire. Vérifiez les noms, les justificatifs et les demandes encore ouvertes dans l’aperçu.
- **Recherche et pilotage.** Une ancienne recherche ne doit plus remplacer une navigation récente. L’import INPI indique la limite des PDF de 150 pages. Les écrans de pilotage et d’administration corrigent les compteurs, les filtres et le parcours au clavier.

## Essayer la révision candidate

**Kit Compose RC3.** Sur un poste vierge, [vérifiez l’empreinte de la RC3](docker-hub.md#retrouver-la-rc3) puis lancez `./scripts/peritumia.sh install --docker-hub` à la racine du kit.

**Construction depuis le tag GitHub.** Les sources originales du tag RC3 conservent l’empreinte de la [RC2](docker-hub.md#retrouver-la-rc2). Dans ces sources, omettez `--docker-hub`.

Sur un poste vierge avec les [prérequis Docker](installation.md#prérequis), récupérez les sources sans le corpus LEGI facultatif. Notez le résultat de `git rev-parse HEAD` dans la [fiche de recette](recette-rc3.md).

```sh
git clone --branch v0.1.0-rc.3 --filter=blob:none --sparse --depth=1 https://github.com/xifi1/Peritumia.git
cd Peritumia
git sparse-checkout set --no-cone '/*' '!/legi/global/'
git rev-parse HEAD
```

Si vous disposez déjà des sources, commencez ici. Vérifiez que `package.json` indique `0.1.0-rc.3` et que `PERITUMIA_APP_IMAGE` est absente de l’environnement. **Omettez `--docker-hub`** pour construire cette révision. Exécutez chaque commande uniquement si la précédente a réussi.

```sh
./scripts/peritumia.sh doctor
./scripts/peritumia.sh install
```

Conservez le kit de secours à part. Ouvrez [l’application locale](http://127.0.0.1:8090/app) et choisissez **Essayer avec des dossiers fictifs**. La saisie des versements reste réservée au cabinet d’essai. La [démo publique](https://peritumia.fr/demo) présente des simulations sans compte. L’adresse `/app` appartient à votre installation.

## Répéter une mise à niveau et un retour arrière

1. Sur la [RC2](rc2.md), fermez les documents et suspendez les écritures. Conservez les sources ou l’image, la configuration privée et le kit de secours. Préparez une [sauvegarde](installation.md#stockage-et-sauvegarde) et vérifiez sa [restauration à vide](installation.md#restaurer-dans-une-installation-neuve) avec la RC2.
2. Sur une copie isolée, suivez la [mise à jour locale](installation.md#mettre-à-jour) ou [serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes). Pour utiliser l’image RC3, [retrouvez l’empreinte de la RC3](docker-hub.md#retrouver-la-rc3) et [mettez à jour la configuration sur la copie](docker-hub.md#configuration-et-mises-à-jour). Pour reconstruire les sources, retirez `PERITUMIA_APP_IMAGE` du fichier privé de la **copie** et de son environnement. Conservez les volumes et les secrets de la copie. Ne relancez pas `init`.
3. Rechargez les onglets, reconnectez les comptes et vérifiez les accès avec deux rôles. Ouvrez une pièce et un projet Word, modifiez une note et révoquez un lien de dépôt fictif. Vérifiez la persistance de la note et le refus du lien après redémarrage, puis après restauration d’une sauvegarde RC3 dans un projet neuf.
4. Pour revenir en arrière, restaurez **le cliché initial avec sa version d’origine sur des volumes vides**. Ne démarrez jamais la RC2 sur la base migrée. Rejouez les révocations intervenues depuis le cliché, vérifiez les refus après redémarrage et tenez compte des anciennes permissions du lecteur avant de rouvrir les accès.

Les essais automatisés partent de l’[archive source RC2](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.2/peritumia-0.1.0-rc.2-source.tar.gz), de la RC1 et de la bêta 11. Le [guide de développement](developpement.md#vérification) détaille les dépendances à mettre en cache avant les installations hors ligne.

## Décider de la publication

Rattachez les essais à la révision testée. Séparez les résultats automatisés, les essais de recette privée et la relecture des pilotes. Suspendez la diffusion en cas de fuite entre rôles ou dossiers, d’envoi sans confirmation, de perte de saisie ou d’échec de reprise. Vérifiez les archives, le serveur HTTPS, les [analyses des images](security/images.md), les architectures de diffusion et les attestations avant publication. Les essais sur données fictives ne qualifient pas l’exploitation avec des dossiers réels.
