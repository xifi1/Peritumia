# Bêta 10 · Onze nouveaux parcours pour le cabinet

[Guide des onze parcours](parcours-cabinet.md) · [Version et empreintes](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.10.2) · [Docker Hub](https://hub.docker.com/r/xifi1/peritumia)

Utilisez cette préversion avec des données fictives. Pour découvrir les nouveautés, partez d’un questionnaire de premier contact, vérifiez les conflits et ouvrez un dossier. Préparez une réponse dans Word, comparez les avenants puis vérifiez les justificatifs et la préfacturation.

- Les [agents et procédures](parcours-cabinet.md#programmer-un-agent) contrôlent le dossier localement. Toute demande à l’assistant reste à confirmer.
- Le [portail](espace-client.md) propose une signature simple sur un PDF de texte vérifié. Le nom est déclaratif. Conservez le PDF avec son fichier de preuve. La suppression du dossier supprime aussi son archive.
- La [préfacturation](questionnaires-prefacturation.md) prépare les éléments pour votre logiciel de facturation. Les relances restent à relire et à envoyer séparément.
- Les [connexions IMAP et Microsoft](parcours-cabinet.md#messagerie-et-agenda) sont facultatives et désactivées par défaut. Vérifiez les permissions avant de les activer. Aucune connexion directe au RPVA n’est ajoutée.
- Pour la [recherche juridique](recherche-contextuelle.md), le rapprochement sémantique se fait localement. Vérifiez les termes des requêtes avant de consulter les services publics.

La **révision 10.2** conserve le texte natif des courtes pages PDF sans illustration. Elle évite qu’une reconnaissance optique altère une clause déjà lisible, par exemple un préavis dans un avenant. Elle intègre la mise à jour de l’inventaire des licences et remplace les tags 10 et 10.1 pour les installations.

## Première installation

La [branche principale](../README.md#lancer) propose désormais la [bêta 11](beta11.md). Pour retrouver l’image **0.1.0-beta.10.2**, utilisez le [kit Compose et les empreintes de cette révision](https://github.com/xifi1/Peritumia/blob/86bc6ebb2201d28cd652affc32780f17ff14e58e/docs/docker-hub.md#installation-sans-git).

Dans l’archive source du tag, utilisez `./scripts/peritumia.sh init` puis `./scripts/peritumia.sh up` pour construire la bêta 10. Dans cette archive, `init --docker-hub` pointe sur la version antérieure, la bêta 9.1. Pour installer l’image de la bêta 10, utilisez le kit Compose et l’empreinte indiqués sur la [page de la version](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.10.2).

## Avant de changer de version

**Depuis les bêtas 8, 9 et 9.1**, y compris pour passer de la construction locale à l’image publiée, demandez aux utilisateurs d’enregistrer et de fermer les documents Word, puis suspendez les modifications. Depuis l’installation actuelle, utilisez le lanceur local ci-dessous ou `./scripts/peritumia-server.sh` pour le profil serveur. Choisissez un nouveau dossier de sauvegarde et indiquez le chemin du kit correspondant.

```sh
./scripts/peritumia.sh backup /chemin/prive/avant-beta10
./scripts/peritumia.sh stop
./scripts/peritumia.sh drill /chemin/prive/avant-beta10 /support/kit.recovery.key
```

Le contrôle `drill` restaure l’archive et vérifie la base sur un volume temporaire isolé. Poursuivez après sa réussite. Gardez une copie hors de l’hôte, les anciennes sources et la configuration privée. Rangez le kit séparément, hors ligne.

**Pour une installation antérieure**, suivez la procédure adaptée à son format de stockage. Depuis la bêta 5, [migrez une copie de la base en clair](installation.md#migrer-depuis-la-bêta-5). Depuis la bêta 6, préparez aussi le [passage aux clés d’accès du cabinet](beta7.md#avant-de-changer-de-version). Depuis la bêta 7, suivez la [procédure de reconstruction des images](beta8.md#installer-et-vérifier).

## Installer et vérifier

1. Une fois la restauration vérifiée, récupérez le lanceur correspondant à la version cible. Si vous utilisez une archive, vérifiez son empreinte avant de l’extraire dans un répertoire distinct. Conservez le même projet Compose, ses volumes et son fichier privé (`.env.docker` ou `.env.server`). Ne relancez pas `init`. Sur serveur, conservez vos domaines HTTPS, le mode de déverrouillage et les secrets associés.
2. Suivez la [mise à jour locale](installation.md#mettre-à-jour) ou la [mise à jour du serveur](serveur-cabinet.md#exploitation-mises-à-jour-et-sauvegardes). En mode Docker Hub, vérifiez puis inscrivez manuellement la référence complète de la version cible dans `PERITUMIA_APP_IMAGE` avant le redémarrage. Seul le parcours depuis les sources nécessite de reconstruire `app`.
3. Rouvrez un dossier d’essai, ses pièces et la dernière version de son document Word. Vérifiez les accès avant de partager un questionnaire ou une demande de signature. Contrôlez les montants existants avant de les reprendre dans une préfacture.
4. Si vous activez une automatisation, examinez d’abord le rapport avec **Analyser maintenant**. Vérifiez le responsable et les droits des membres concernés avant d’autoriser le démarrage automatique.

En cas de retour à la version précédente, préservez les travaux effectués depuis la bascule. Restaurez la sauvegarde d’avant mise à jour avec les anciennes sources, dans un projet distinct sur des volumes vides, puis vérifiez les accès avant réouverture. [Restauration locale](installation.md#restaurer-dans-une-installation-neuve) · [Restauration sur serveur](serveur-cabinet.md#restaurer-une-sauvegarde-chiffrée)
