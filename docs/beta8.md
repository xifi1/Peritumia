# Bêta 8 · Mise à jour des images Docker

Cette préversion est réservée aux essais sur données fictives. [Télécharger la bêta 8 et son empreinte SHA-256](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.8) · [Installer en local](installation.md) · [Installer sur un serveur](serveur-cabinet.md)

Peritumia et Euro-Office sont construits localement. Le serveur de cabinet construit aussi ClamAV et Caddy. Le [contrôle quotidien des images](security/images.md) signale les alertes. Lors de la publication, la préparation des fichiers s’arrête si Grype détecte une vulnérabilité élevée ou critique avec correctif disponible. Des alertes peuvent subsister. Les contrôles GitHub ne mettent pas à jour votre installation.

## Avant de changer de version

- **Bêta 5** — [Migrez une copie de la base en clair](installation.md#migrer-depuis-la-bêta-5) avant tout démarrage.
- **Bêta 6** — Préparez le [passage aux clés d’accès sur le serveur](beta7.md#avant-de-changer-de-version). Fermez les documents, sauvegardez avec la bêta 6 et testez la restauration sur une destination isolée. Arrêtez les services avant de changer de version.
- **Bêta 7** — Fermez les documents et suspendez les modifications. Depuis les anciennes sources, utilisez le lanceur local ci-dessous ou remplacez-le par `./scripts/peritumia-server.sh` pour un cabinet. Adaptez les chemins et choisissez un dossier de sauvegarde neuf.

```sh
./scripts/peritumia.sh backup /chemin/prive/avant-beta8
./scripts/peritumia.sh stop
./scripts/peritumia.sh drill /chemin/prive/avant-beta8 /support/kit.recovery.key
```

En bêta 7, l’exercice `drill` restaure la sauvegarde et vérifie la base sur un volume temporaire sans réseau. En cas d’échec, interrompez la mise à jour. Conservez les anciennes sources et la configuration privée. Copiez la sauvegarde hors de l’hôte et rangez le kit séparément, hors ligne.

## Installer et vérifier

1. Vérifiez l’empreinte de l’archive et extrayez-la dans un nouveau dossier. Conservez le même projet Compose, ses volumes et son fichier privé (`.env.docker` ou `.env.server`). Sur le serveur, gardez les domaines HTTPS et la configuration des secrets.
2. Depuis les nouvelles sources, [reconstruisez les images sans cache et redémarrez](security/images.md#corriger-et-revérifier) en suivant uniquement votre profil. Ne supprimez aucun volume.
3. Vérifiez la connexion, l’import d’une pièce fictive, l’enregistrement, la réouverture et l’export d’un document. Sur le serveur, testez la clé d’accès de secours et vérifiez que l’antivirus accepte les imports.

Pour revenir à la version précédente, restaurez sa sauvegarde avec ses sources dans un projet distinct sur des volumes vides. Préservez les travaux plus récents et réexaminez les accès révoqués avant de rouvrir le service.
