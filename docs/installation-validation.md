# Validation de l’installation Docker — 30 septembre 2026

Validation effectuée sur macOS ARM64, avec Docker dans Colima et Docker Compose autonome 5.5.1. La construction a installé les dépendances via `npm ci` dans l’image Node 24 Debian ; aucun `node_modules`, `.data/`, `.env` ni secret de la machine n’a été copié dans l’image. Les images de base déjà présentes pouvaient être réutilisées : il s’agit de conteneurs et volumes de données vierges, pas d’une réinstallation du système hôte.

## Parcours vérifié

`npm run test:docker` a créé deux projets Docker distincts avec des secrets aléatoires et des volumes neufs. Aucun fournisseur IA réel n’a été appelé.

- Les deux services atteignent l’état sain.
- Le premier compte est créé sur une base vide.
- Une origine étrangère et une requête API sans l’en-tête attendu sont refusées.
- Une clé IA fictive est enregistrée chiffrée.
- Un document est ouvert dans le véritable Euro-Office, modifié et enregistré.
- L’export Word contient la saisie ; l’export PDF produit un fichier PDF.
- La sauvegarde arrête les services, vérifie la base et sa clé, produit l’archive et redémarre les services.
- La session précédente expire ; la reconnexion retrouve le document.
- La sauvegarde est restaurée dans un autre projet, avec une base vide et de nouveaux ports.
- Une seconde restauration sur ce volume désormais rempli est refusée.
- Le compte sauvegardé peut se connecter ; l’accès IA chiffré est toujours lisible.
- Le document restauré s’ouvre dans Euro-Office et son export contient la saisie d’origine.
- Aucun chargement Vercel Analytics n’est observé dans l’application locale.

Le test est passé en environ deux minutes, hors construction et premier démarrage. Les projets temporaires ont été supprimés après validation. Une installation vierge distincte est disponible pour l’essai manuel sur les ports 8090/8091 ; les données du pilote historique n’ont pas été migrées.

## Vérifications complémentaires

- Compilation TypeScript et construction de l’application dans Docker : réussies.
- Tests unitaires/intégration : **37 réussis**, dont le port interne Euro-Office, les origines autorisées, les comptes et les droits.
- Tests navigateur ciblés de la landing et de la protection des fichiers privés : **3 réussis**.
- Tests du site public et des pages légales : **2 réussis**, contrôle du routage Vercel ignoré en l’absence d’une URL distante de test.
- Vérification navigateur de l’écran de connexion de la nouvelle installation.

Le premier essai a révélé que l’affectation de `URL.host` conservait le port public lorsque l’adresse interne utilisait le port HTTP par défaut. La conversion renseigne désormais explicitement `hostname` et `port` ; un test dédié couvre ce cas et le refus des hôtes de téléchargement étrangers.

## Limites de cette validation

Les environnements Windows/WSL2 et Linux AMD64 n’ont pas été exécutés ici. L’image Euro-Office épinglée publie des variantes Linux ARM64 et AMD64. La connexion aux vrais fournisseurs IA/Openlegi reste à tester avec les accès de l’utilisateur. Cette configuration est locale ; elle ne valide pas un déploiement Internet avec HTTPS. Les sauvegardes couvrent les documents enregistrés et les accès Peritumia, pas les saisies temporaires ni les caches et journaux Euro-Office.
