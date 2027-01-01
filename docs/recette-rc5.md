# Fiche de recette · Peritumia 0.1.0-rc.5

Réservez un environnement isolé aux données fictives. Utilisez un relais SMTP de test et un fournisseur IA simulé. Notez la version de départ, la révision cible, les identifiants des images, l’architecture et l’heure de début. Suivez le [guide de passage à la RC5](rc5.md#passer-de-la-rc4-à-la-rc5).

## Préparer le témoin en RC4

Dans deux profils de navigateur, connectez un administrateur et un lecteur du même cabinet. Créez un dossier privé et un dossier partagé. Dans le second, placez un document Word, une conversation IA de l’administrateur avec un repère unique et deux pièces. [Rattachez l’original](dossiers.md#remise-et-clôture) de la première et conservez le second fichier à part. Relevez leurs empreintes.

Créez deux liens de dépôt et révoquez le premier. Tenez un registre des révocations hors de l’installation, sans jeton. Créez la sauvegarde A et vérifiez sa restauration avec la version de départ. Mettez la copie à niveau avec le kit Compose ou les sources de la RC5. Notez la méthode retenue. Ajoutez une note identifiable, révoquez le second lien et redémarrez avant de créer la sauvegarde B.

## Vérifier la RC5 et la reprise

| Contrôle | Résultat attendu |
| --- | --- |
| Construction Docker | Dans une copie jetable, limitez `server/vendor` et `server/vendor/office-plugins.js` au propriétaire (modes `0700` et `0600`). Construisez depuis cette copie. Le compte `node` peut lire le connecteur Word dans l’image sans pouvoir le modifier. Les modes de la copie restent inchangés. |
| Accueil de l’installation Docker | « Premiers pas » affiche la version installée `0.1.0-rc.5`. L’empreinte SHA-256 du ZIP téléchargé correspond au fichier fourni. Le ZIP contient les sources de la révision testée. Aucune commande Docker Hub n’apparaît. |
| Démo de l’installation | À 320 et 1 440 px de large, « Votre installation » ramène à la bonne section sans débordement horizontal. « Ouvrir l’application » mène à `/app`. |
| Droits | Le lecteur voit le document partagé. Le dossier privé, le titre de la conversation et son repère sont absents des données reçues et de la recherche du lecteur. L’administrateur retrouve son échange. |
| Pièces | L’original rattaché se télécharge à l’identique. Le texte de la seconde pièce reste lisible. Le fichier conservé séparément correspond à son empreinte et peut être rattaché. |
| Word | Après enregistrement et réouverture, le titre, le texte et la version sont conservés. Les exports DOCX et PDF reprennent le contenu attendu. |
| Remplacement de l’éditeur | Sur la copie isolée, enregistrez du texte accentué, attendez la confirmation et fermez Word. Recréez uniquement `editor` avec les mêmes volumes Compose. Vérifiez que sa base PostgreSQL 19.0 neuve démarre, puis rouvrez le document depuis Peritumia et enregistrez une nouvelle version. |
| Serveur HTTPS | Les deux domaines privés répondent en TLS. La connexion par clé d’accès fonctionne et l’invitation arrive au relais fictif. Sur [une installation jetable](security/pieces.md#exercice-sur-installation-jetable), un dépôt sain réussit avec l’antivirus disponible et échoue si le scanner est indisponible. |
| Restauration de B en RC5 | Sur un volume neuf, la note est présente. Les deux liens restent refusés après redémarrage. Rejouez les contrôles d’accès, de pièces et de documents. |
| Retour à A avec la version de départ | Sur un autre volume vide, la note est absente. Le premier lien reste révoqué. Révoquez à nouveau le second sur la copie isolée. Après redémarrage, vérifiez les deux refus et un accès autorisé. |

## Contrôler séparément la vitrine et les images

- **Vitrine.** Vérifiez que le site public propose le kit Compose, les sources et les guides de la RC5. Sur le déploiement public, `/app`, `/app/` et `/app/documents` redirigent vers `/#installation`. Aucun lien vers le ZIP de l’instance privée ne doit apparaître. Dans la démo, retardez le chargement des scripts. « Question suivante » reste indisponible pendant le chargement puis avance dès le premier clic. « Question précédente » ramène à la question initiale.
- **Images.** Pour chaque architecture testée, vérifiez qu’un seul paquet applicatif `peritumia` figure dans l’inventaire et que son identifiant est `pkg:npm/peritumia@0.1.0-rc.5`. Rapprochez la référence et l’empreinte d’Euro-Office de son Dockerfile. Contrôlez la version et l’unicité des entrées de l’éditeur, de PostgreSQL et de RabbitMQ dans son inventaire. Dans le [rapport d’analyse](security/images.md#lire-le-rapport), vérifiez que les colonnes « Détections » et « Ignorées » valent zéro pour chacune des quatre images. Consignez les alertes restantes et les limites de l’analyse.

## Consigner la décision

Pour chaque étape, notez **réussi**, **échoué** ou **non exécuté**. Mesurez la restauration de la base puis le délai total jusqu’à la reconnexion, au contrôle des accès et à l’export Word. Identifiez les écarts, leur responsable et le prochain contrôle. Fermez les accès et révoquez les liens de test sur chaque copie.

Conservez séparément les résultats des [migrations](developpement.md#vérification), de la [reprise du serveur](serveur-cabinet.md#tests-reproductibles) et de la [qualification métier](qualification-metier.md). Gardez les preuves privées hors du dépôt. Excluez du compte rendu les sauvegardes, les clés, les données de session et les adresses de partage.
