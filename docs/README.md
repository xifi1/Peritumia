# Documentation de Peritumia

[Retour au projet](../README.md) · [Démo sans compte](https://peritumia.fr/demo) · [RC1](rc1.md) · [Bêta 11](beta11.md) · [Bêta 10.2](beta10.md)

**0.1.0-rc.5 · Cinquième version candidate** · [Installer la RC5 et migrer une copie de la RC4](rc5.md) · [Fiche de recette RC5](recette-rc5.md)

**0.1.0-rc.4 · Quatrième version candidate** · [Installer la RC4 et préparer la mise à jour](rc4.md) · [Tester la reprise du cabinet](recette-rc4.md)

**0.1.0-rc.3 · Troisième version candidate** · [Installer la RC3 et vérifier les accès](rc3.md) · [Fiche de recette RC3](recette-rc3.md)

**0.1.0-rc.2 · Deuxième version candidate** · [Tester la RC2 et la reprise](rc2.md) · [Consigner les essais des pilotes et du praticien](recette-rc2.md)

## Pour commencer

Pour une première installation, utilisez la **RC5** sur des données fictives. Pour une installation antérieure, retrouvez les guides de la [bêta 9.1](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.9.1/docs), de la [bêta 8](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.8/docs), de la [bêta 7](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.7/docs), de la [bêta 6](https://github.com/xifi1/Peritumia/tree/v0.1.0-beta.6/docs) ou de la [bêta 5](https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.5/docs/installation.md). Si vous avez déjà une base en clair ou une archive de la bêta 5, [préparez la migration sur une copie](installation.md#migrer-depuis-la-bêta-5) avant tout démarrage.

1. Vérifiez les [prérequis du poste](installation.md#prérequis), puis installez la RC5 avec le [kit Compose RC5](docker-hub.md) ou depuis [les sources du tag GitHub](rc5.md#essayer-la-rc5-depuis-les-sources). Vérifiez et mettez à l’abri le kit de secours.
2. [Créez votre espace et votre premier document](premiers-pas.md). Vous pouvez passer les étapes de connexion aux services externes.
3. [Explorez les rubriques d’un dossier](beta5.md) avec des pièces fictives, puis [vérifiez les dates et les montants](analyse-dossier.md) dans les passages d’origine.

**RC2** · [Choisir son modèle et suivre les appels](connexions-ia.md) · [Vérifier les réponses de l’assistant](recette-prompt-cabinet.md) · [Essayer la rédaction et Euro-Office](recette-rc2.md#rédaction-et-euro-office)

**Bêta 11** · [Revue globale des 75 fonctionnalités](legal/revue-globale.md) · [Corrections de la revue juridique](legal/suivi-beta11.md) · [Importer une arborescence et relire dans Word](import-et-commentaires.md) · [Contrôler des écritures et analyser un jugement](analyse-dossier.md) · [Fiches clients, facturation et absences](cabinet.md)

**Bêta 10** · [Onze parcours, automatisations, messagerie et agenda](parcours-cabinet.md) · [Recherche contextuelle et sources officielles](recherche-contextuelle.md)

## Travailler sur un dossier

| Je souhaite… | Guides |
| --- | --- |
| Reprendre mon travail | [Brouillons privés](dossiers.md#reprendre-une-saisie) · [Pilotage du cabinet](pilotage.md) |
| Organiser les pièces | [Dossiers et échéances](dossiers.md) · [Courriels et e-Barreau](dossiers.md#classer-un-courriel-ou-un-échange-e-barreau-et-contrôler-les-références-dun-acte) · [Passation](essai-passation.md) |
| Préparer une réponse | [Analyse des pièces](analyse-dossier.md) · [Conclusions et preuves](contentieux-beta3.md) · [Plaidoirie](dossiers.md#préparer-un-dossier-de-plaidoirie) |
| Rédiger dans Word | [Modèles et papier à en-tête](modeles-word.md) · [Clausier et positions de négociation](clausier-guide.md) · [Révision et suivi du temps](atelier-beta3.md) |
| Négocier un contrat | [Revue et contrôle avant signature](revue-beta3.md) · [Obligations, avenants et justificatifs](suivi-contrats.md) |
| Échanger avec le client | [Espace client](espace-client.md) · [Pièces manquantes et relances](dossiers.md#suivre-les-pièces-attendues-et-informer-le-client) · [Revue avant transmission](revue-transmission.md) · [Remise et clôture](dossiers.md#remise-et-clôture) |
| Préparer un dossier et ses honoraires | [Questionnaires et projets de courrier](questionnaires-prefacturation.md) · [Préfacturation, CSV et suivi des règlements](questionnaires-prefacturation.md#préparer-les-honoraires-dun-dossier) |

## Consulter les sources

- **Droit français** — [Connexion Openlegi](configuration.md#openlegi) et [recherche locale dans le corpus LEGI](bibliotheque-legi.md).
- **Jurisprudence** — [Configurer Judilibre](judilibre-connexion.md), [retrouver une décision](judilibre-recherche.md), [contrôler un pourvoi](judilibre-veille.md) et [comparer les décisions du dossier](veille-beta4.md).
- **Entreprises** — [Fiche d’entreprise](entreprises.md), [recherche par nom ou numéro](recherche-entreprises.md), [annonces BODACC](bodacc.md) et [documents du registre national des entreprises](inpi.md).

## Administrer une installation

- [Dépôt Docker Hub](https://hub.docker.com/r/xifi1/peritumia) · [Image publiée, kit Compose et empreintes](docker-hub.md)
- [Passage de la RC4 à la RC5 et retour arrière](rc5.md#passer-de-la-rc4-à-la-rc5) · [Droits du lecteur](security/access-control.md#matrice-appliquée) · [Révocations après restauration](installation.md#contrôler-les-accès-après-restauration)
- [Passage de la RC2 à la RC3 et retour arrière](rc3.md#répéter-une-mise-à-niveau-et-un-retour-arrière)
- [Passage de la RC1 à la RC2 et retour arrière](rc2.md#répéter-une-mise-à-niveau-et-un-retour-arrière)
- [Passage de la bêta 11 à la RC1 et retour arrière](rc1.md#répéter-une-mise-à-niveau-et-un-retour-arrière)
- [Passage à la bêta 11](beta11.md#avant-de-changer-de-version) · [Contrôle des images Docker](security/images.md) · [Clés d’accès et sessions](security/comptes.md) · [Centre de sécurité](security/centre.md)
- [Contrôles du cabinet](security/cabinet.md) · [Vérification des pièces](security/pieces.md) · [Sauvegardes et isolation](security/exploitation.md)

- [Installation locale](installation.md) · [Serveur HTTPS et invitations](serveur-cabinet.md) · [Migration d’un cabinet](serveur-cabinet.md#migrer-un-cabinet-depuis-la-bêta-5)
- [Chiffrement, clés et récupération](security/chiffrement.md) · [Vérifier le kit de secours](installation.md#vérifier-le-kit-et-récupérer-un-accès)
- [Créer une sauvegarde chiffrée](installation.md#stockage-et-sauvegarde) · [Restaurer sur un poste](installation.md#restaurer-dans-une-installation-neuve) ou [sur un serveur](serveur-cabinet.md#restaurer-une-sauvegarde-chiffrée)
- [Comptes, rôles et Euro-Office](configuration.md) · [Connexions aux fournisseurs IA](connexions-ia.md)
- [Données et confidentialité](privacy.md) · [Contrôles d’accès](security/access-control.md) · [Signaler une vulnérabilité](../SECURITY.md)

## Développer et vérifier

- [Guide de contribution](../CONTRIBUTING.md) · [Environnement Node.js, tests et site public](developpement.md) · [Feuille de route](../ROADMAP.md)
- [Scénarios de qualification métier](qualification-metier.md) · [Résultats des essais](qualification-validation.md) · [Validation de l’installation antérieure](installation-validation.md) · [Tester le stockage chiffré](installation.md#reproduire-la-validation-dinstallation)
- [Conception du site](design/landing.md) · [Audit de la navigation dans les dossiers](audit-ux-dossiers.md)
- [Licence et diffusion](legal/licensing.md) · [Pages légales](legal/publication.md) · [Revue avant publication](legal/open-source-review.md) · [Références des exemples interactifs](legal/revue-exemples.md)

## Versions

[Bêta 9](beta9.md) · [Bêta 8](beta8.md) · [Bêta 7](beta7.md) · [Bêta 6](beta6.md) · [Bêta 5](beta5.md) · [Bêta 4](beta4.md) · [Bêta 3](beta3.md) · [Pilote](notes-pilote.md) · [Toutes les versions sur GitHub](https://github.com/xifi1/Peritumia/releases)
