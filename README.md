<h1 align="center">
  <a href="https://peritumia.fr"><img src="docs/images/peritumia.png" width="100%" alt="Peritumia"></a>
</h1>

<p align="center">
  <strong>L’espace de travail open source des professionnels du droit français</strong><br>
  Analysez les pièces et rédigez vos actes avec ou sans IA, sur votre ordinateur ou le serveur du cabinet.
</p>

<p align="center">
  <a href="https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.11"><img src="https://img.shields.io/badge/v0.1.0--beta.11-645544" alt="Version 0.1.0 bêta 11"></a>
  <a href="https://hub.docker.com/r/xifi1/peritumia"><img src="https://img.shields.io/badge/Docker_Hub-xifi1%2Fperitumia-645544?logo=docker&amp;logoColor=white" alt="Docker Hub · xifi1/peritumia"></a>
  <a href="https://github.com/xifi1/Peritumia/actions/workflows/ci.yml"><img src="https://github.com/xifi1/Peritumia/actions/workflows/ci.yml/badge.svg?branch=main" alt="Intégration continue sur main"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/AGPL--3.0--only-645544" alt="Licence AGPL-3.0-only"></a>
</p>

<p align="center">
  <a href="https://peritumia.fr/demo"><strong>Démo sans compte</strong></a> &nbsp;·&nbsp;
  <a href="#lancer"><strong>Installer</strong></a> &emsp;
  <a href="https://peritumia.fr/fonctionnalites">Fonctionnalités</a> &nbsp;·&nbsp;
  <a href="docs/README.md">Documentation</a>
</p>

[![Vue d’ensemble du dossier fictif Atelier des Brumes contre Mobilier Solance avec ses échéances, ses pièces et ses travaux](docs/images/dossier.png)](docs/images/dossier.png)

<p align="center">
  <em>Dossier fictif</em> &nbsp;·&nbsp;
  <a href="docs/images/dossier-mobile.png">Voir sur mobile</a>
</p>

> **Bêta 11** · [Essayer les douze nouveautés](docs/beta11.md) avec deux dossiers fictifs, sans clé IA. Sur un poste vierge avec Docker, [installez l’image publiée](#lancer). Pour une installation existante, commencez par [vérifier la restauration](docs/beta11.md#avant-de-changer-de-version). La saisie de règlements et de provisions fictifs reste réservée au cabinet d’essai. [Revue globale et précautions de mise à jour](docs/legal/revue-globale.md)

**RC1 en préparation** · Pour tester les sources candidates sur un poste vierge, suivez le [guide de préparation](docs/rc1.md) et la [recette des pilotes](docs/recette-rc1.md). La dernière image publiée reste la bêta 11.

## Du dossier au courrier

**La livraison a-t-elle eu lieu le 16 ou le 20 novembre ?** Le bon du transporteur contredit les conclusions adverses. Comparez les deux extraits, ouvrez les pièces d’origine, puis rédigez dans Euro-Office un courrier demandant au client de confirmer la date.

<table>
  <thead>
    <tr>
      <th width="50%"><a href="docs/analyse-dossier.md">Comparer les pièces</a></th>
      <th width="50%"><a href="docs/modeles-word.md">Rédiger le courrier</a></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="docs/images/analyse.png"><img src="docs/images/analyse.png" alt="Deux dates de livraison et deux soldes à vérifier, avec un lien vers chaque pièce"></a></td>
      <td><a href="docs/images/courrier.png"><img src="docs/images/courrier.png" alt="Projet de courrier à l’Atelier des Brumes dans l’éditeur intégré"></a></td>
    </tr>
  </tbody>
</table>

[Explorez le Cabinet des Alizés](https://peritumia.fr/demo) sans compte ni installation. Dans le dossier **Atelier des Brumes**, le transporteur détient une preuve et le tribunal est déjà saisi. [Suivez le raisonnement juridique](https://peritumia.fr/demo#brumes/assistant/1), vérifiez les pièces et l’arrêt cité, puis lisez le projet de demande au juge. Les dossiers sont fictifs et accessibles en lecture seule. Les analyses sont préparées à l’avance.

[Essayez les onze parcours du cabinet](https://peritumia.fr/demo#parcours), du [questionnaire client](https://peritumia.fr/demo#parcours/questionnaire) à la [comparaison d’un contrat et de son avenant](https://peritumia.fr/demo#parcours/comparaison) et à la [préfacturation](https://peritumia.fr/demo#parcours/prefacturation). Les simulations utilisent des données fictives dans votre navigateur. « Recommencer » réinitialise vos choix. La démo ne signe aucun document et ne déclenche aucun paiement.

- **[Organiser un dossier](docs/dossiers.md)** — Classez les courriels et les pièces. L’OCR local permet de retrouver un passage dans un document scanné.
- **[Vérifier une référence](docs/veille-beta4.md)** — Consultez Légifrance via [Openlegi](docs/configuration.md#openlegi), recherchez une décision dans [Judilibre](docs/judilibre-recherche.md) et créez une veille.
- **[Préparer un acte](docs/modeles-word.md)** — Partez de l’un des 45 modèles, insérez les clauses du cabinet et exportez en DOCX ou PDF.
- **[Échanger avec le client](docs/espace-client.md)** — Partagez une version précise, demandez les pièces manquantes et recueillez les instructions du client.

## Nouveautés de la bêta 11

[Explorez les douze nouveautés](docs/beta11.md#les-douze-nouveautés) dans le cabinet d’essai. Importez une arborescence, vérifiez les effets d’une pièce sur vos écritures et relisez un projet Word à plusieurs. Comparez les demandes au dispositif du jugement avant de préparer le courrier au client.

### Parcours de la bêta 10

[Découvrez les onze parcours](docs/parcours-cabinet.md). Recueillez les réponses du client, négociez une clause dans Word et comparez les avenants. Organisez le suivi des pièces, des échéances et des règlements depuis le dossier. Les agents programmés s’exécutent localement.

[Guide de la bêta 10.2](docs/beta10.md) · [Sources et preuves de compilation de la bêta 11](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.11)

## Lancer

> [!IMPORTANT]
> La [bêta 11](docs/beta11.md) est destinée aux essais sur données fictives. Avant de mettre à jour une installation existante, [sauvegardez vos données et testez la restauration](docs/beta11.md#avant-de-changer-de-version). **Depuis la bêta 5, sauvegardez et [migrez une copie de votre installation](docs/installation.md#migrer-depuis-la-bêta-5) avant de démarrer la nouvelle version.**

L’image [**xifi1/peritumia:0.1.0-beta.11**](https://hub.docker.com/r/xifi1/peritumia) est disponible pour **Linux AMD64 et ARM64**. Sur macOS, Linux ou Windows avec WSL2, prévoyez Docker avec Compose récent (2.24.4 ou plus recommandé), 6 Go de mémoire pour Docker et 15 Go d’espace libre.

Pour une **installation neuve**, récupérez le lanceur de `main` sans télécharger les 9,51 Go du corpus LEGI facultatif. Le lanceur récupère l’image par son empreinte SHA-256, prépare les volumes et les secrets, puis construit Euro-Office.

```sh
git clone --filter=blob:none --sparse --depth=1 https://github.com/xifi1/Peritumia.git
cd Peritumia
git sparse-checkout set --no-cone '/*' '!/legi/global/'
./scripts/peritumia.sh install --docker-hub
```

**Sans Git**, [récupérez le kit Compose sur Docker Hub](docs/docker-hub.md#installation-sans-git). Le kit de la bêta 11 et la branche `main` acceptent la même commande `install --docker-hub`. La bêta n’a pas de tag `latest`.

**Conservez le kit de secours hors ligne**, séparément des sauvegardes. Le démarrage est automatique par défaut. Pour exiger une phrase secrète, utilisez dès le départ `./scripts/peritumia.sh install --docker-hub --manual` à la place de la commande ci-dessus.

Ouvrez **[http://127.0.0.1:8090/app](http://127.0.0.1:8090/app)** et créez votre compte. Le [parcours de prise en main](docs/premiers-pas.md) permet de créer un premier document sans clé IA ni connexion Openlegi.

[Image, sources et empreintes](docs/docker-hub.md) · [Installation et dépannage](docs/installation.md) · [Serveur de cabinet avec HTTPS](docs/serveur-cabinet.md) · [Développement avec Node.js](docs/developpement.md)

<details>
<summary>Construire Peritumia depuis les sources</summary>

Dans un nouveau dossier du dépôt, lancez `./scripts/peritumia.sh init` sans option puis `./scripts/peritumia.sh up` pour construire le code de votre révision. Vous pouvez aussi télécharger [l’archive source légère de la bêta 11](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-beta.11/peritumia-0.1.0-beta.11-source.tar.gz), vérifier [son empreinte SHA-256](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-beta.11/peritumia-0.1.0-beta.11-source.tar.gz.sha256) avec `shasum -a 256 -c peritumia-0.1.0-beta.11-source.tar.gz.sha256` dans le dossier contenant ces deux fichiers, puis suivre son fichier `LISEZ-MOI.txt`. Dans cette archive, `--docker-hub` sélectionne la bêta 10.2. Pour installer l’image de la bêta 11, utilisez le kit Compose de la bêta 11 ou la branche `main`.

</details>

## Sécurité du cabinet

La [bêta 8](docs/beta8.md) a mis à jour les images Docker de Peritumia, Euro-Office, ClamAV et Caddy. Un [contrôle quotidien](docs/security/images.md) signale les vulnérabilités détectées. Pour appliquer un correctif, [mettez à jour l’empreinte de l’image publiée ou reconstruisez les services concernés](docs/security/images.md).

La [bêta 7](docs/beta7.md) a introduit les clés d’accès WebAuthn, un centre de sécurité, un mode confidentiel par dossier et l’analyse locale des fichiers sur le serveur de cabinet. Le [plan de contrôle](docs/security/centre.md) permet de suivre les 42 mesures de l’ANSSI et de consulter leurs correspondances NIST.

Avant une mise à jour, sauvegardez et vérifiez la restauration sur une installation isolée. Conservez le domaine HTTPS d’origine et prévoyez une seconde clé d’accès. [Préparer la mise à jour](docs/beta11.md#avant-de-changer-de-version) · [Centre de sécurité](docs/security/centre.md) · [Procédures du cabinet](docs/security/cabinet.md)

## Données et intelligence artificielle

Vous hébergez Peritumia sur votre propre machine, sans abonnement au logiciel. L’infrastructure et les services externes peuvent entraîner des frais. Protégez le disque et conservez les originaux de vos pièces. [Données et confidentialité](docs/privacy.md)

Depuis la **bêta 6**, Peritumia chiffre la base avec SQLCipher. Une protection hybride post-quantique sécurise la récupération des clés et les sauvegardes. Suivez le [guide de migration et de récupération](docs/security/chiffrement.md) et protégez aussi le [stockage d’Euro-Office](docs/security/office-storage.md).

L’[assistant IA](docs/connexions-ia.md) est facultatif. Après confirmation, il transmet votre demande, l’historique et les extraits relus au fournisseur choisi. Vérifiez les citations et les textes proposés avant de les utiliser.

Avec OpenAI, choisissez la clé API facturée à l’usage ou, en installation locale, votre compte ChatGPT et son forfait éligible. Peritumia prend aussi en charge Anthropic, Mistral, Ollama et Open WebUI.

### Bibliothèque LEGI locale

Pour rechercher des articles hors ligne, [construisez l’index local](docs/bibliotheque-legi.md). Le corpus du dépôt date du **13 juillet 2025** et ne se met pas à jour automatiquement.

## Contribuer

Consultez la [feuille de route](ROADMAP.md) et le [guide de contribution](CONTRIBUTING.md) pour proposer une amélioration ou lancer les tests. Pour signaler une vulnérabilité, utilisez le [canal privé](SECURITY.md).

Le code original de Peritumia est distribué sous [AGPL-3.0-only](LICENSE). Consultez la [notice](NOTICE) et les [licences des composants tiers](THIRD_PARTY_NOTICES.md).
