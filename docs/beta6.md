# Peritumia 0.1.0-beta.6 — Chiffrement et récupération des dossiers

Cette préversion chiffre la base de données et les sauvegardes. Une personne habilitée peut vérifier le mode de démarrage, contrôler le kit de secours et restaurer l’installation sur une autre machine. Utilisez des dossiers fictifs pour vos essais.

> [!IMPORTANT]
> **Vous utilisez déjà la bêta 5 ?** Faites une sauvegarde avec l’ancienne version sur un support chiffré, puis [migrez une copie isolée](installation.md#migrer-depuis-la-bêta-5). Conservez l’original, sa clé `credentials.key` et la configuration privée jusqu’à la vérification de la restauration. Le nouveau lanceur refuse de démarrer sur une base en clair.

## Choisir le mode de démarrage

Sur une [installation neuve](installation.md#première-installation), lancez `./scripts/peritumia.sh init`. Choisissez ensuite le mode selon les besoins du cabinet.

- **Manuel** — `./scripts/peritumia.sh up --manual` demande une phrase secrète à chaque démarrage.
- **Automatique** — `./scripts/peritumia.sh up` utilise une clé conservée dans un volume Docker distinct. Une copie des deux volumes permet de déchiffrer la base. Pour séparer la gestion de cette clé, configurez un [secret externe](installation.md#clé-de-démarrage-externe).

Lors du premier lancement, relevez le chemin du kit de secours indiqué dans le terminal. Placez-le hors ligne, séparément des sauvegardes. La phrase de démarrage ne suffit pas pour restaurer une archive.

## Vérifier la récupération

1. Dans **Paramètres → Sécurité**, vérifiez le mode actif et notez l’empreinte publique du kit. Le guide de récupération n’accepte aucun secret dans le navigateur.
2. Enregistrez un document fictif dans Euro-Office et fermez-le. [Sauvegardez l’installation](installation.md#stockage-et-sauvegarde) dans un nouveau dossier.
3. [Vérifiez puis restaurez l’archive](installation.md#restaurer-dans-une-installation-neuve) avec le kit correspondant dans un projet vide, avant son premier démarrage.
4. Reconnectez-vous, comparez l’empreinte du kit et vérifiez le contenu du document en l’exportant au format Word.

La commande `rotate-key` renouvelle la clé de la base. La commande `rotate-recovery` remplace aussi le kit de secours. Les anciennes archives demandent toujours leur kit d’origine. Consultez la [procédure de renouvellement](security/chiffrement.md#récupérer-laccès-et-renouveler-les-clés) avant toute opération.

## Périmètre et limites

SQLCipher chiffre la base avec AES-256. La récupération des clés et les sauvegardes utilisent une protection hybride associant ML-KEM-1024 et P-384. La spécification HPKE hybride et les interfaces correspondantes de Node.js restent expérimentales. Cette version n’a pas fait l’objet d’un audit cryptographique indépendant.

Les anciens fichiers, les exports, les caches d’Euro-Office et les instantanés de l’hôte nécessitent leurs propres mesures de protection. Chiffrez aussi le disque. Le corpus de référence LEGI reste facultatif et séparé.

[Guide de chiffrement](security/chiffrement.md) · [Stockage d’Euro-Office](security/office-storage.md) · [Serveur de cabinet](serveur-cabinet.md) · [Confidentialité](privacy.md)
