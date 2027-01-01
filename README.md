<h1 align="center">
  <a href="https://peritumia.fr"><img src="docs/images/peritumia.png" width="100%" alt="Peritumia"></a>
</h1>

<p align="center">
  <strong>L’espace de travail open source des professionnels du droit français</strong><br>
  Analysez les pièces et rédigez vos actes avec ou sans IA, sur votre ordinateur ou le serveur du cabinet.
</p>

<p align="center">
  <a href="https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.4"><img src="https://img.shields.io/badge/0.1.0--rc.4-préversion-645544" alt="0.1.0 RC4 en préversion"></a>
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

> **[RC5 en préparation](docs/rc5.md)** · Pour tester ces sources, vérifiez que `package.json` indique `0.1.0-rc.5`. [Construisez la RC5 sans `--docker-hub`](docs/rc5.md#essayer-la-rc5-depuis-les-sources) et [testez la migration depuis la RC4](docs/recette-rc5.md) sur une copie isolée. Le kit et l’image publiés restent en RC4.

> **[RC4 en préversion](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.4)** · [Installez la RC4](#lancer) et [testez la restauration du cabinet, les droits du lecteur et la réouverture des documents](docs/recette-rc4.md) sur des dossiers fictifs. L’IA reste facultative. Vous ou l’administrateur du cabinet choisissez le modèle. Les règlements et provisions restent réservés au cabinet d’essai.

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

## Ce que vous pouvez vérifier dans la RC4

- **Reprise du cabinet.** [Passez de la RC3 à la RC4](docs/rc4.md#passer-de-la-rc3-à-la-rc4) sur une copie isolée. Restaurez une sauvegarde chiffrée, puis vérifiez les accès et les liens révoqués. Pour revenir en arrière, restaurez la sauvegarde initiale avec la RC3 sur des volumes vides.
- **Documents et pièces.** Enregistrez une lettre dans Word, rouvrez-la et comparez ses exports DOCX et PDF. [Vérifiez aussi l’original d’une pièce](docs/recette-rc4.md#vérifier-les-résultats) et les limites d’accès d’un lecteur.
- **Sécurité des images.** La RC4 met à jour SQLCipher et les dépendances de Caddy et d’Euro-Office. L’antivirus intègre huit correctifs XML. [Consultez les contrôles par image](docs/security/images.md) avant de mettre à jour votre installation.
- **Recherche juridique.** La [bibliothèque LEGI locale](docs/bibliotheque-legi.md) utilise le moteur SQLite corrigé du module SQLCipher. Son index public reste au format SQLite standard, séparé de la base chiffrée du cabinet. Lors d’une reconstruction, Peritumia vérifie le nouvel index de recherche avant de remplacer le précédent.

[Onze simulations sans installation](https://peritumia.fr/demo#parcours) · [Douze parcours sans clé IA](docs/recette-rc1.md) · [Revue des parcours et précautions](docs/legal/revue-globale.md)

## Lancer

> [!IMPORTANT]
> Réservez la RC4 aux essais sur données fictives. Consultez le [bilan des alertes de sécurité](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.4/ALERTES.md) et [préparez la mise à jour sur une copie](docs/rc4.md#passer-de-la-rc3-à-la-rc4). Conservez la sauvegarde, la configuration et le kit de secours de la version précédente. **Depuis la bêta 5, sauvegardez et [migrez une copie de votre installation](docs/installation.md#migrer-depuis-la-bêta-5) avant de démarrer la nouvelle version.**

### Installer la RC4 avec Docker

L’image [**xifi1/peritumia:0.1.0-rc.4**](https://hub.docker.com/r/xifi1/peritumia/tags?name=0.1.0-rc.4) est disponible pour Linux AMD64 et ARM64. Sur macOS, Linux ou Windows avec WSL2, prévoyez Docker avec Compose récent (2.24.4 ou plus recommandé), 6 Go de mémoire pour Docker et 15 Go d’espace libre.

**Sans Git**, téléchargez le [kit Compose RC4](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.4/peritumia-0.1.0-rc.4-compose.tar.gz) et [son empreinte SHA-256](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.4/peritumia-0.1.0-rc.4-compose.tar.gz.sha256) dans un dossier vide. Pour une installation locale neuve, exécutez chaque commande uniquement si la précédente a réussi.

```sh
shasum -a 256 -c peritumia-0.1.0-rc.4-compose.tar.gz.sha256
tar xzf peritumia-0.1.0-rc.4-compose.tar.gz
cd peritumia-0.1.0-rc.4-compose
./scripts/peritumia.sh install --docker-hub
```

**Avec Git**, vous pouvez aussi récupérer le lanceur de `main` sans télécharger les 9,51 Go du corpus LEGI facultatif. Vérifiez que [l’empreinte de la RC4](docs/docker-hub.md) figure bien dans `compose.docker-hub.yaml` avant la dernière commande.

```sh
git clone --branch main --filter=blob:none --sparse --depth=1 https://github.com/xifi1/Peritumia.git
cd Peritumia
git sparse-checkout set --no-cone '/*' '!/legi/global/'
./scripts/peritumia.sh install --docker-hub
```

Le lanceur télécharge l’image par son empreinte, prépare les volumes et les secrets, puis construit Euro-Office. Le [kit est aussi disponible depuis Docker Hub](docs/docker-hub.md#installation-sans-git) sous le tag `0.1.0-rc.4-sources`. La RC4 est publiée sans tag `latest`.

**Conservez le kit de secours hors ligne**, séparément des sauvegardes. Pour exiger une phrase secrète, remplacez dès le premier lancement la commande du kit Compose ou de `main` par `./scripts/peritumia.sh install --docker-hub --manual`.

**Depuis l’archive source** du [tag GitHub `v0.1.0-rc.4`](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.4), exécutez `./scripts/peritumia.sh install` pour [construire la RC4](docs/rc4.md#essayer-la-rc4-depuis-les-sources). Dans cette archive, `--docker-hub` sélectionne encore l’image de la **RC3**.

Ouvrez **[http://127.0.0.1:8090/app](http://127.0.0.1:8090/app)** et créez votre compte. Le [parcours de prise en main](docs/premiers-pas.md) permet de créer un premier document sans clé IA ni connexion Openlegi.

[Image, sources et empreintes](docs/docker-hub.md) · [Installation et dépannage](docs/installation.md) · [Serveur de cabinet avec HTTPS](docs/serveur-cabinet.md) · [Développement avec Node.js](docs/developpement.md)

<details>
<summary>Contrôler une archive source de la RC4</summary>

Dans les [fichiers de la RC4](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.4), téléchargez `peritumia-0.1.0-rc.4-source.tar.gz` et son fichier `.sha256`. Dans le dossier qui contient les deux fichiers, lancez `shasum -a 256 -c peritumia-0.1.0-rc.4-source.tar.gz.sha256`. Si le contrôle réussit, décompressez l’archive et suivez `LISEZ-MOI.txt`.

</details>

## Sécurité du cabinet

Un [contrôle quotidien](docs/security/images.md) reconstruit les images de Peritumia, Euro-Office, ClamAV et Caddy et signale les vulnérabilités détectées. Dès la RC5, la CI bloque la publication si une seule des quatre images présente une alerte, même sans correctif disponible. Pour appliquer un correctif, [mettez à jour l’empreinte de l’image publiée ou reconstruisez les services concernés](docs/security/images.md).

La [bêta 7](docs/beta7.md) a introduit les clés d’accès WebAuthn, un centre de sécurité, un mode confidentiel par dossier et l’analyse locale des fichiers sur le serveur de cabinet. Le [plan de contrôle](docs/security/centre.md) permet de suivre les 42 mesures de l’ANSSI et de consulter leurs correspondances NIST.

Avant une mise à jour, sauvegardez et vérifiez la restauration sur une installation isolée. Conservez le domaine HTTPS d’origine et prévoyez une seconde clé d’accès. [Préparer la mise à jour](docs/rc4.md#passer-de-la-rc3-à-la-rc4) · [Centre de sécurité](docs/security/centre.md) · [Procédures du cabinet](docs/security/cabinet.md)

## Données et intelligence artificielle

Vous hébergez Peritumia sur votre propre machine, sans abonnement au logiciel. L’infrastructure et les services externes peuvent entraîner des frais. Protégez le disque et conservez les originaux de vos pièces. [Données et confidentialité](docs/privacy.md)

Depuis la **bêta 6**, Peritumia chiffre la base avec SQLCipher. Une protection hybride post-quantique sécurise la récupération des clés et les sauvegardes. Suivez le [guide de migration et de récupération](docs/security/chiffrement.md) et protégez aussi le [stockage d’Euro-Office](docs/security/office-storage.md).

L’[assistant IA](docs/connexions-ia.md) est facultatif. Après confirmation, il transmet votre demande, l’historique et les extraits relus au fournisseur choisi. Vérifiez les citations et les textes proposés avant de les utiliser.

**Aucun modèle n’est présélectionné.** Dans **Paramètres → Connexions IA**, choisissez le fournisseur et le modèle à utiliser. En cabinet, l’administrateur configure les clés partagées. Avec OpenAI, choisissez la clé API facturée à l’usage ou, en installation locale, votre compte ChatGPT et son forfait éligible. Peritumia ne change pas automatiquement de mode de facturation. L’application prend aussi en charge Anthropic, Mistral, Ollama et Open WebUI.

### Bibliothèque LEGI locale

Pour rechercher des articles hors ligne, [construisez l’index local](docs/bibliotheque-legi.md). Le corpus du dépôt date du **13 juillet 2025** et ne se met pas à jour automatiquement.

## Contribuer

Consultez la [feuille de route](ROADMAP.md) et le [guide de contribution](CONTRIBUTING.md) pour proposer une amélioration ou lancer les tests. Pour signaler une vulnérabilité, utilisez le [canal privé](SECURITY.md).

Le code original de Peritumia est distribué sous [AGPL-3.0-only](LICENSE). Consultez la [notice](NOTICE) et les [licences des composants tiers](THIRD_PARTY_NOTICES.md).
