# Fiche de recette · Peritumia 0.1.0-rc.3

Relevez la révision exacte et la version de départ selon le [guide RC3](rc3.md). Utilisez des dossiers fictifs, deux comptes distincts et des destinataires de test. Faites les contrôles d’accès sur un espace d’essai privé qui accepte plusieurs membres. Les simulations de la démo publique ne permettent pas de vérifier les droits du serveur.

## Contrôles prioritaires

| Parcours | Manipulation | Résultat attendu |
| --- | --- | --- |
| Lecteur | Partager un dossier contenant un document et un échange IA fictif avec un lecteur. Le rouvrir dans un second profil, puis rechercher une phrase propre à l’échange. | Le document partagé reste consultable. Le titre et le contenu de l’échange sont absents des données reçues et de la recherche. Vérifier aussi l’accès de l’auteur. |
| Assistant | Enregistrer un brouillon avec deux pièces. Depuis le dossier, en écarter une puis ouvrir l’assistant avec le champ de texte vide. Relire la sélection et préparer l’aperçu sans confirmer d’envoi. | Le brouillon précédent ne réintroduit ni le texte ni la pièce écartée. |
| Import | Joindre un fichier accepté puis un fichier refusé. Reprendre le brouillon. | L’erreur reste compréhensible. La pièce acceptée est présente une seule fois dans la sélection et dans l’aperçu. |
| Procédure | Ouvrir une étape vierge dans deux onglets. Enregistrer une note dans le premier, puis tenter de valider ou d’arrêter depuis le second. | La seconde action demande une relecture. La note enregistrée reste disponible. Tester aussi la sauvegarde tardive après validation à vide. |
| Relance | Réaffecter une demande de pièce à un autre destinataire. Préparer les deux aperçus sans envoyer de message. | Seul le destinataire actuel retrouve la demande. Contrôler aussi les dépôts encore à vérifier. |
| Restauration | [Répéter la mise à niveau et le retour arrière](rc3.md#répéter-une-mise-à-niveau-et-un-retour-arrière). | Les données fictives attendues restent lisibles. Après réapplication des révocations, les liens retirés restent refusés après redémarrage. |

## Parcours au clavier et sur petit écran

Sur ordinateur, tablette et mobile, essayez notamment les largeurs de 1 440, 834, 390 et 320 pixels. À chaque étape, vérifiez l’ordre de tabulation, la visibilité du focus, les libellés, les cases à cocher et la fermeture par Échap.

1. Lancez une recherche, ouvrez un résultat puis revenez immédiatement à la liste ou à l’échéancier. Une réponse tardive ne doit pas rouvrir le dossier. Vérifiez le filtre choisi et la position du clavier.
2. Dans Word, ouvrez l’historique puis une version, refermez les fenêtres une à une et revenez à **Mes documents**. Le premier appui sur Tab doit poursuivre la navigation à l’endroit attendu. Recommencez depuis un modèle et le clausier.
3. Modifiez une fiche client et relisez le contrôle de conflit. Changez un questionnaire dans un second onglet. L’ancienne révision ne doit pas pouvoir être publiée. Révoquez tout lien d’essai.
4. Rouvrez une échéance, puis modifiez le bilan de clôture depuis deux onglets. Retrouvez l’échéance dans **À traiter** et vérifiez que le brouillon est conservé après le conflit.
5. Contrôlez les honoraires de deux débiteurs homonymes et la facture concernée après modification. Réservez les versements fictifs au cabinet d’essai.
6. Comparez les compteurs aux dossiers affichés. Filtrez les alertes et vérifiez que l’actualisation ne remplace pas un plafond IA en cours de saisie.
7. Si une connexion INPI dédiée est disponible, comparez deux résultats puis essayez un acte lisible et un PDF dépassant la limite. Contrôlez le refus et l’absence de pièce partielle. Préparez une veille sans l’activer.

## Consigner le résultat

Pour chaque parcours, indiquez la révision, le rôle, le navigateur, la largeur, les étapes, le résultat observé et la décision de reprise. Distinguez **réussi**, **échoué** et **non exécuté**. Ne joignez ni secret, ni cookie, ni lien de partage, ni contenu de dossier à un rapport public.

Consignez séparément les appels externes autorisés, leur fournisseur, le modèle choisi et le mode de facturation. La [recette de rédaction](recette-rc2.md#rédaction-et-euro-office) et la relecture par un praticien complètent ces vérifications. Révoquez les accès de test et retirez les données créées pour l’essai.
