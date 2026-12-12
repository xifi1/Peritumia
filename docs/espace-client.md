# Partager un espace client

Un espace correspond à une publication pour un destinataire. Le destinataire accède uniquement à ce que le cabinet a choisi et aux échanges associés. Il ne voit ni la liste des dossiers du cabinet, ni les notes internes, ni les versions suivantes. Les deux éléments d’accès donnent les mêmes droits à toute personne qui les détient. Ce dispositif ne vérifie pas l’identité civile du destinataire.

## Publier depuis le cabinet

1. Dans **Mes dossiers**, ouvrez le dossier puis **Suivi client → Espace client → Créer un accès client**. Un rédacteur habilité à exporter le dossier ouvert peut publier. Un lecteur peut consulter l’historique.
2. Renseignez le destinataire et la durée, de 1 à 30 jours. L’intitulé du destinataire aide le cabinet à identifier l’accès. Il ne déclenche aucun envoi.
3. Choisissez les éléments à communiquer. Indiquez les prochaines étapes et, si nécessaire, le texte exact d’une instruction à confirmer. Sélectionnez les versions Word, en distinguant projets et documents définitifs. Vérifiez les commentaires, métadonnées et révisions du DOCX avant tout partage. La mention « Définitif » ne constitue pas un visa.
4. Si vous demandez des justificatifs, contrôlez le destinataire de chaque demande sélectionnée. Le client peut déposer ses fichiers sur cette même page. Examinez-les dans **Dépôts clients** avant acceptation.
5. Pour communiquer les honoraires, ouvrez le relevé pour contrôler les lignes et cochez la case de partage. Le relevé communiqué contient les dates, libellés, montants et catégories de la révision choisie. Les notes sur les accords restent au cabinet.
6. Confirmez votre contrôle et publiez. **Transmettez le lien et le code de douze caractères par deux canaux distincts.** Le cabinet ne pourra pas réafficher ces éléments après fermeture. Pour changer le contenu ou remplacer un accès perdu, révoquez l’accès puis créez-en un nouveau.

Une adresse locale est accessible sur l’ordinateur qui héberge Peritumia. Pour un client à distance, utilisez une [installation de cabinet en HTTPS](serveur-cabinet.md). L’espace client est servi par cette installation, indépendamment du site de présentation.

## Consulter et répondre

Le destinataire ouvre le lien et saisit le code. Il peut relire le texte extrait, télécharger la version Word partagée, commenter un document précis, envoyer un message et confirmer l’instruction affichée. La confirmation est distincte d’une consultation et ne vaut pas signature. L’aperçu en texte peut omettre la mise en forme ou certains objets. La version Word reste le fichier de référence.

Utilisez **Fermer l’espace** après consultation. La page se verrouille après dix minutes d’inactivité. Un onglet suspendu peut différer ce verrouillage. Le cabinet retrouve les retours avec **Actualiser les échanges**. Un message adressé au cabinet ne déclenche aucun courriel. Une même publication accepte 100 messages et une confirmation.

## Contrôle et conservation

- Les secrets sont scindés entre le fragment du lien et le code. La clé complète est transmise dans l’en-tête d’autorisation des requêtes. Le serveur ne conserve que son empreinte. Configurez vos journaux et mandataires pour exclure les données de connexion, en-têtes et corps des requêtes.
- L’accès et la version partagée sont vérifiés à chaque demande. Les documents en cours de visa ou renvoyés pour correction restent indisponibles. Le double visa s’applique à la version retenue si le dossier l’exige. Toute modification de la politique du dossier, la perte du droit d’écriture du créateur ou la clôture du dossier révoque l’espace et le dépôt associé.
- **Révoquer l’accès** bloque les nouvelles requêtes. La révocation et l’expiration ne suppriment ni les données déjà affichées ou téléchargées par le destinataire, ni les dépôts reçus par le cabinet.
- L’historique conserve les ouvertures de l’espace, regroupées par minute, les demandes de téléchargement, les justificatifs transmis, les messages, les confirmations et la révocation. Un téléchargement demandé ne prouve pas sa réception. L’historique et la sélection publiée restent rattachés au dossier jusqu’à sa suppression. Adaptez la notice de confidentialité des dépôts à cet usage dans **Paramètres → Compte & équipe**.
