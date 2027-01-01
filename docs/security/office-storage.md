# Protéger les fichiers d’Euro-Office

[Installation locale](../installation.md) · [Serveur de cabinet](../serveur-cabinet.md) · [Confidentialité](../privacy.md)

Le chiffrement de la base Peritumia couvre les documents enregistrés dans SQLite. Lorsqu’une personne ouvre un document, Euro-Office peut en créer des copies de travail, des fichiers de conversion et des journaux sur son propre stockage. Le cabinet doit donc aussi chiffrer le disque qui héberge Docker et limiter l’accès à l’hôte.

## Ce qui reste sur disque

| Emplacement | Mesure à prendre |
| --- | --- |
| `office-data` | Protéger le cache de travail et les données de l’éditeur. Attendre l’enregistrement des documents avant d’arrêter le service. |
| `office-private` | Restreindre l’accès aux secrets et à la configuration interne de l’éditeur. |
| `office-logs` | Protéger les journaux applicatifs, qui peuvent contenir des URL temporaires. Définir leur durée de conservation et contrôler leurs copies. |
| Stockage Docker et containerd | Inclure la couche inscriptible du conteneur, ses bases internes, ses journaux Docker et les instantanés de la machine. |

En [RC5](../rc5.md#stockage-de-léditeur), PostgreSQL 19.0 peut conserver des modifications en cours sous `/var/lib/postgresql/data`. Ce répertoire se trouve dans la couche inscriptible du conteneur, hors des trois volumes de l’éditeur et de la sauvegarde SQLCipher du cabinet. Le lancement refuse une base d’une autre version majeure. Si vous avez monté votre propre répertoire de données, conservez-le à part et prévoyez une [migration PostgreSQL distincte](https://www.postgresql.org/docs/19/release-19.html) pour le récupérer.

Les trois configurations Compose de Peritumia gardent les volumes existants. Le répertoire `/tmp` de l’éditeur utilise désormais un montage en mémoire de 1 Gio maximum, vidé à l’arrêt du conteneur. [Docker précise que ces pages peuvent passer sur le disque par le swap](https://docs.docker.com/engine/storage/tmpfs/). Chiffrez aussi cet espace d’échange. Les caches des anciennes installations peuvent encore exister dans des volumes, des instantanés ou des sauvegardes.

Les configurations demandent à Docker de limiter ses journaux à trois fichiers de 10 Mo par service avec un [pilote compatible](https://docs.docker.com/engine/logging/drivers/json-file/). Les fichiers internes du volume `office-logs` ont leur propre cycle de vie.

## Préparer un hôte chiffré

- **Linux avec Docker Engine** — Prévoyez un stockage chiffré par LUKS2 pour le système de fichiers de Docker, les volumes, le swap et les instantanés. Si le stockage est dédié, conditionnez le démarrage du moteur au montage effectif des systèmes de fichiers chiffrés. [Le répertoire de containerd peut être distinct de celui de Docker](https://docs.docker.com/engine/daemon/).
- **macOS ou Windows** — Activez [FileVault](https://support.apple.com/fr-fr/guide/mac-help/mh11785/mac) ou [BitLocker](https://support.microsoft.com/fr-fr/windows/security/encryption/bitlocker-drive-encryption) sur le disque contenant la machine virtuelle Docker, Colima ou WSL2. Vérifiez aussi l’emplacement des copies, des sauvegardes et du fichier de pagination.

Sur une installation existante, faites enregistrer les documents et fermer les onglets, puis vérifiez la restauration d’une sauvegarde Peritumia sur une installation isolée. Planifiez la migration du stockage hôte avec l’administrateur. Conservez les volumes d’origine jusqu’à validation de l’ouverture, de la modification et de l’export d’un document fictif sur le nouvel hôte. Évitez de monter un dossier vide sur un volume en service. Les anciennes données seraient masquées.

Les [sauvegardes de Peritumia](../installation.md#stockage-et-sauvegarde) conservent les documents enregistrés. Elles ne récupèrent pas une saisie restée dans le cache d’Euro-Office. Le chiffrement du disque protège un support verrouillé. Un administrateur ayant accès à la machine déverrouillée peut toujours lire les fichiers de travail.

## Vérification facultative sur Linux

Exécutez le [contrôle en lecture seule](../../scripts/check-office-storage.sh) directement sur l’hôte Docker Engine qui exécute l’éditeur. Le compte doit pouvoir interroger le moteur local et lire les points de montage. Choisissez la configuration qui correspond à l’installation.

```sh
# Installation locale
editor=$(docker compose --env-file .env.docker -f compose.yaml ps -q editor)
./scripts/check-office-storage.sh "$editor"

# Serveur de cabinet
editor=$(docker compose --env-file .env.server -f compose.server.yaml ps -q editor)
./scripts/check-office-storage.sh "$editor"
```

Le contrôle examine le répertoire du moteur, `/var/lib/containerd` s’il existe, les trois montages de l’éditeur et le swap actif. Si containerd utilise un chemin personnalisé, ajoutez-le en argument, par exemple `./scripts/check-office-storage.sh "$editor" /srv/containerd`.

Le code de sortie est zéro si les points vérifiés reposent sur des périphériques LUKS détectés localement. Toute autre valeur invite à examiner le stockage. Un volume réseau, une machine virtuelle, un autre mécanisme de chiffrement, un accès refusé ou une configuration complexe peuvent empêcher la détection. Le contrôle ne mesure ni la qualité des clés, ni le chiffrement des copies externes, ni la configuration du fournisseur d’hébergement.
