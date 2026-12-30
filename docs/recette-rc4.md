# Fiche de recette · Peritumia 0.1.0-rc.4

Utilisez un banc isolé avec un relais SMTP fictif et un fournisseur IA simulé. Relevez la version de départ, la révision cible, les identifiants des images, l’architecture et l’heure de début. Suivez le [guide de passage de la RC3 à la RC4](rc4.md#passer-de-la-rc3-à-la-rc4).

## Préparer le témoin en RC3

Dans deux profils distincts, connectez un administrateur et un lecteur du même cabinet de test. Préparez un dossier privé et un dossier partagé. Placez dans le dossier partagé un document Word, une conversation fictive avec un repère unique et deux pièces. [Rattachez l’original](dossiers.md#remise-et-clôture) de la première pièce et conservez le second fichier séparément. Relevez les empreintes des deux fichiers.

Créez deux liens de dépôt d’essai et révoquez le premier. Conservez les liens uniquement sur le banc. Enregistrez dans un registre extérieur les références des retraits, sans les jetons. Créez la sauvegarde A en RC3 et vérifiez sa restauration. Sur la copie passée en RC4, ajoutez une note identifiable, puis révoquez le second lien. Redémarrez avant de créer la sauvegarde B.

## Vérifier les résultats

| Contrôle | Résultat attendu |
| --- | --- |
| Droits | Le lecteur voit le document partagé. Il ne voit ni le dossier privé ni le titre ou le contenu de la conversation dans les données reçues et la recherche. L’administrateur auteur retrouve son échange. |
| Pièces | L’original rattaché se télécharge à l’identique. Le texte de la seconde pièce reste lisible. Le fichier conservé à part correspond à son empreinte et peut être rattaché. |
| Serveur HTTPS | Les deux noms privés répondent en TLS. La clé d’accès fonctionne après reconnexion. Une invitation de test arrive au relais fictif. Lors de [l’exercice sur installation jetable](security/pieces.md#exercice-sur-installation-jetable), un dépôt est refusé si le scanner est indisponible. |
| Word | Après enregistrement et réouverture, contrôlez le texte, le titre, la version et les exports DOCX et PDF. Ouvrez puis fermez le clausier pendant le chargement de Word. Le focus reste sur le bouton et Tab atteint l’assistant de rédaction. |
| Restauration B avec la RC4 | Sur un volume neuf, la note est présente. Les deux liens sont refusés, y compris après un second démarrage. Rejouez les quatre contrôles précédents. |
| Retour à A avec la RC3 | Sur un autre volume vide, la note postérieure au cliché est absente. Le premier lien reste révoqué. Révoquez de nouveau le second sur la copie isolée, puis vérifiez les deux refus après redémarrage. |

## Consigner la décision

Pour chaque étape, indiquez **réussi**, **échoué** ou **non exécuté**. Distinguez le temps de restauration de la base du délai total jusqu’à la reconnexion, à la vérification des accès et à l’export dans Word. Comparez les mesures aux objectifs du cabinet. Relevez les écarts, leur responsable, l’échéance et le contrôle à rejouer. Fermez les accès et révoquez les liens de test sur chaque copie.

Gardez les preuves privées hors du dépôt. Consignez séparément les [essais de migration](developpement.md#vérification), la [reprise automatisée du serveur](serveur-cabinet.md#tests-reproductibles) et la [qualification métier](qualification-metier.md). Aucune sauvegarde, clé, donnée de session ou adresse de partage ne doit figurer dans le compte rendu public.
