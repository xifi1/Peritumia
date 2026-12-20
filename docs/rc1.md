# Peritumia 0.1.0-rc.1 · Première version candidate

La RC1 reprend les fonctionnalités de la [bêta 11](beta11.md). Elle renforce les contrôles de l’antivirus, les tests de mise à niveau et les procédures de reprise. Utilisez uniquement des données fictives. Les règlements et provisions restent limités au cabinet d’essai.

## Essayer la révision candidate

Sur un poste de test vierge, vérifiez les [prérequis Docker](installation.md#prérequis). Choisissez une seule méthode.

**Image Docker Hub** · Depuis la branche `main` ou le [kit Compose de la RC1](docker-hub.md#installation-sans-git), lancez `./scripts/peritumia.sh install --docker-hub`. Comparez au préalable l’empreinte dans `compose.docker-hub.yaml` avec celle de [l’image RC1](docker-hub.md).

**Construction locale** · À la racine des sources, vérifiez que `package.json` indique `0.1.0-rc.1` et que la variable `PERITUMIA_APP_IMAGE` est absente de votre environnement. Lancez les commandes suivantes une à une.

```sh
./scripts/peritumia.sh doctor
./scripts/peritumia.sh install
```

Ces commandes construisent la RC1 localement. Dans les sources du tag GitHub `v0.1.0-rc.1`, **omettez `--docker-hub`**. L’empreinte de l’image RC1 est calculée après la création du tag. Cette option y sélectionne donc la bêta 11.

Gardez le kit de secours hors ligne, séparé des sauvegardes. Ouvrez [l’application locale](http://127.0.0.1:8090/app), créez un compte, choisissez **Essayer avec des dossiers fictifs** et suivez la [fiche des douze parcours](recette-rc1.md). L’adresse `/app` existe uniquement sur votre installation. Le site public propose une [démo sans compte](https://peritumia.fr/demo).

Notez la révision Git, l’architecture, l’identifiant de l’image et l’empreinte du ZIP des sources téléchargé depuis l’application. Si la copie de travail contient des changements locaux, conservez également les sources exactes qui ont servi à la construction.

## Répéter une mise à niveau et un retour arrière

Gardez l’installation d’origine hors de l’essai. Utilisez des projets Compose, configurations, ports et volumes distincts. Suivez les procédures de [sauvegarde](installation.md#stockage-et-sauvegarde) et de [restauration](installation.md#restaurer-dans-une-installation-neuve) de chaque version. N’enregistrez ni kit, ni secret, ni lien d’accès dans le compte rendu.

1. Sur une bêta 11 fictive, fermez les documents et arrêtez les écritures. Sauvegardez avec cette version. Conservez ses sources ou son image, sa configuration privée et le kit associé. Vérifiez la sauvegarde et répétez une restauration dans un projet vide.
2. Sur une copie isolée, lancez la version candidate. Vérifiez les comptes, les habilitations, les pièces, les projets, les publications, les dépôts et les liens déjà révoqués. Modifiez une note et révoquez un accès fictif. Vérifiez les changements après redémarrage.
3. Sauvegardez avec la candidate et restaurez dans un autre projet vide avant son premier démarrage. Contrôlez les contenus et l’impossibilité de réutiliser les liens révoqués.
4. Pour revenir en arrière, restaurez **la sauvegarde initiale avec la bêta 11 sur des volumes vides**. Ne démarrez jamais l’ancienne version sur le volume mis à niveau. Les changements postérieurs au cliché sont absents. Des liens supprimés depuis la sauvegarde peuvent fonctionner de nouveau. Gardez le service isolé, rejouez les retraits d’accès et contrôlez les refus après redémarrage avant toute réouverture.

Dans le dépôt de développement, après installation des dépendances, téléchargez l’[archive source de la bêta 11](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-beta.11/peritumia-0.1.0-beta.11-source.tar.gz) puis indiquez son chemin.

```sh
npm cache add semver@7.8.5 --ignore-scripts
npm run test:upgrade -- /chemin/peritumia-0.1.0-beta.11-source.tar.gz
```

La première commande complète le cache npm avec la version de semver requise par la bêta 11. Le test vérifie l’empreinte SHA-256 de l’archive avant extraction, puis installe hors ligne les dépendances de chaque version selon son propre verrou npm. Seul le module natif SQLCipher est copié après vérification du pilote et du script de compilation. Les deux API utilisent des bases chiffrées temporaires. La restauration Compose et les essais sur le serveur cible restent à faire séparément.

## Évaluer la version candidate

| Contrôle | Preuve attendue sur la révision retenue |
| --- | --- |
| Parcours et exploitation | [Fiche de recette](recette-rc1.md) datée, avis du praticien, retours des pilotes, conditions d’exploitation et nouveaux essais après correction. |
| Reprise | Résultats de la migration depuis la bêta 11, du test d’installation Docker et de la restauration isolée. Vérification des retraits d’accès. |
| Application et site | Tests unitaires, parcours avec Euro-Office et LEGI, vitrine et démo sur les formats prévus. Contrôler les redirections sur le déploiement public. |
| Images et serveur | Images Linux AMD64 et ARM64 identifiées, serveur HTTPS, WebAuthn, antivirus et isolation vérifiés. Relire les [analyses des quatre images](security/images.md) et les risques résiduels. |
| Distribution | Révision figée, inventaires, licences, ZIP servi, archive complète et empreintes concordantes. Conserver la CI et les attestations de la version effectivement publiée. |

Un échec de reprise, une perte de données, un accès indu ou un parcours bloqué suspend la publication. Documentez la correction et rejouez les contrôles concernés. Un résultat automatisé ne vaut pas validation par les pilotes ou le praticien. Le traitement de dossiers réels et l’ouverture des encaissements restent hors de cette qualification.
