# Bêta 9 · Reprise du travail et suivi des contrats

Cette préversion est destinée aux essais sur données fictives. [Archive et empreinte SHA-256](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.9.1) · [Installation locale](installation.md) · [Serveur de cabinet](serveur-cabinet.md)

La révision **9.1** conserve le rapport de contrôle avant visa ouvert après l’enregistrement d’un avis sur une référence. Dans l’éditeur Word, l’enregistrement manuel et les exports attendent la synchronisation avec Euro-Office après une insertion.

## Ce qui change

| Depuis l’application | Ce que vous pouvez faire |
| --- | --- |
| **Vue d’ensemble → Reprendre mon travail** | Retrouver une saisie privée par dossier ou par formulaire. Les conflits et les échecs de sauvegarde apparaissent en priorité. Quand une source temporaire a expiré, l’aperçu permet de récupérer le texte disponible. [Reprendre une saisie](dossiers.md#reprendre-une-saisie) |
| **Modèles juridiques → Assembler avec le clausier** | Préparer un contrat à partir des 13 modèles intégrés ou d’un modèle personnalisé. Les 38 exemples aident à rédiger des variantes que le cabinet peut publier. Comparez les clauses selon la partie représentée et la position recherchée. Le cabinet peut définir des clauses obligatoires ou incompatibles et réutiliser un ensemble avec les révisions choisies. [Guide du clausier](clausier-guide.md) |
| **Mes dossiers → Contrats signés** | Relier une obligation au passage et à la page d’un PDF signé, désigner un responsable, valider un rappel et consigner l’exécution. Un avenant peut remplacer une obligation tout en conservant la trace des justificatifs antérieurs. [Suivi du contrat](suivi-contrats.md) |
| **Remise et Télérecours → Revue avant transmission** | Vérifier les fichiers sélectionnés pour le client, le confrère ou la juridiction. Relire notamment les renvois aux pièces, les commentaires Word et les visas attendus. Le rapport Word est destiné au cabinet. L’envoi reste une démarche distincte. [Revue avant transmission](revue-transmission.md) |
| **Pilotage du cabinet** | Depuis un compte administrateur, examiner les dossiers ouverts accessibles, les actions attribuées, les délais critiques, les visas, les temps validés et les budgets. Les anciens libellés de prestations ne permettent pas de reconstituer une durée. [Guide de pilotage](pilotage.md) |

La [démo publique du Cabinet des Alizés](https://peritumia.fr/demo) permet d’explorer quatre dossiers fictifs en lecture seule. Le [catalogue](https://peritumia.fr/fonctionnalites) illustre 65 fonctionnalités. Les pièces, les analyses préparées et les références officielles peuvent être consultées sans compte. [Revue des exemples](legal/revue-exemples.md)

## Avant de changer de version

**Depuis la bêta 8**, demandez aux utilisateurs d’enregistrer et de fermer les documents Word, puis suspendez les modifications. Depuis les anciennes sources, utilisez le lanceur local ci-dessous ou `./scripts/peritumia-server.sh` pour le profil serveur. Choisissez un nouveau dossier de sauvegarde et indiquez le chemin du kit correspondant.

```sh
./scripts/peritumia.sh backup /chemin/prive/avant-beta9
./scripts/peritumia.sh stop
./scripts/peritumia.sh drill /chemin/prive/avant-beta9 /support/kit.recovery.key
```

Le contrôle `drill` restaure l’archive et vérifie la base sur un volume temporaire isolé. Poursuivez après sa réussite. Gardez une copie hors de l’hôte, les anciennes sources et la configuration privée. Rangez le kit séparément, hors ligne.

**Pour une installation antérieure**, suivez la procédure adaptée à son format de stockage. Depuis la bêta 5, [migrez une copie de la base en clair](installation.md#migrer-depuis-la-bêta-5). Depuis la bêta 6, préparez aussi le [passage aux clés d’accès du cabinet](beta7.md#avant-de-changer-de-version). Depuis la bêta 7, suivez la [procédure de reconstruction des images](beta8.md#installer-et-vérifier).

## Installer et vérifier

1. Vérifiez l’empreinte de l’archive, puis extrayez les nouvelles sources dans un répertoire distinct. Reprenez le même projet Compose, ses volumes et son fichier privé (`.env.docker` ou `.env.server`). Sur serveur, conservez vos domaines HTTPS, le mode de déverrouillage et les secrets associés.
2. Depuis les nouvelles sources, [reconstruisez les images et redémarrez votre profil](security/images.md#corriger-et-revérifier). Le démarrage prépare les tables nécessaires aux brouillons et aux guides de clauses dans la base de l’installation.
3. Rouvrez un dossier d’essai existant et vérifiez ses pièces et sa dernière version Word. Modifiez une préparation fictive, attendez **Brouillon enregistré**, puis retrouvez-la depuis l’accueil. Les saisies incomplètes peuvent désormais figurer dans la base chiffrée et dans ses sauvegardes. Les préparations en mode temporaire et le contenu des fichiers à joindre sont exclus de cette reprise. [Données conservées](privacy.md)
4. Pour vérifier le nouveau suivi, ouvrez un contrat signé existant, contrôlez une citation sur son PDF et validez vous-même l’obligation et son éventuel rappel. Les obligations antérieures et les temps historiques ne sont pas déduits des documents ou des libellés à la mise à jour. [Suivi des obligations](suivi-contrats.md) · [Données de pilotage](pilotage.md)

En cas de retour à la version précédente, préservez les travaux effectués depuis la bascule. Restaurez la sauvegarde d’avant mise à jour avec les anciennes sources, dans un projet distinct sur des volumes vides, puis vérifiez les accès avant réouverture. [Restauration locale](installation.md#restaurer-dans-une-installation-neuve) · [Restauration sur serveur](serveur-cabinet.md#restaurer-une-sauvegarde-chiffrée)
