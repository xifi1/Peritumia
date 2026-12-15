# Partager un espace client

Un espace correspond à une publication pour un destinataire. Le destinataire accède uniquement à ce que le cabinet a choisi et aux échanges associés. Il ne voit ni la liste des dossiers du cabinet, ni les notes internes, ni les versions suivantes. Les deux éléments d’accès donnent les mêmes droits à toute personne qui les détient. Ce dispositif ne vérifie pas l’identité civile du destinataire.

## Publier depuis le cabinet

1. Dans **Mes dossiers**, ouvrez le dossier puis **Suivi client → Espace client → Créer un accès client**. Un rédacteur habilité à exporter le dossier ouvert peut publier. Un lecteur peut consulter l’historique.
2. Renseignez le destinataire et la durée, de 1 à 30 jours. L’intitulé du destinataire aide le cabinet à identifier l’accès. Il ne déclenche aucun envoi.
3. Choisissez les éléments à communiquer. Indiquez les prochaines étapes et, si nécessaire, le texte exact d’une instruction à confirmer. Sélectionnez les versions Word, en distinguant projets et documents définitifs. Vérifiez les commentaires, métadonnées et révisions du DOCX avant tout partage. [Contrôlez le fichier remis](import-et-commentaires.md#contrôler-le-fichier-remis). Une version définitive annotée est bloquée. Pour une relecture externe d’un projet annoté, inspectez le fichier et autorisez explicitement ces annotations pour le destinataire choisi. La mention « Définitif » ne constitue pas un visa.
4. Si vous demandez des justificatifs, contrôlez le destinataire de chaque demande sélectionnée. Le client peut déposer ses fichiers sur cette même page. Examinez-les dans **Dépôts clients** avant acceptation.
5. Pour communiquer les honoraires, ouvrez le relevé pour contrôler les lignes et cochez la case de partage. Le relevé communiqué contient les dates, libellés, montants et catégories de la révision choisie. Les notes sur les accords restent au cabinet.
6. Confirmez votre contrôle et publiez. **Transmettez le lien et le code de douze caractères par deux canaux distincts.** Le cabinet ne pourra pas réafficher ces éléments après fermeture. Pour changer le contenu ou remplacer un accès perdu, révoquez l’accès puis créez-en un nouveau.

Une adresse locale est accessible sur l’ordinateur qui héberge Peritumia. Pour un client à distance, utilisez une [installation de cabinet en HTTPS](serveur-cabinet.md). L’espace client est servi par cette installation, indépendamment du site de présentation.

## Consulter et répondre

Le cabinet peut joindre un [questionnaire à embranchements](questionnaires-prefacturation.md). Les réponses peuvent être reprises avant l’envoi. Le cabinet vérifie ensuite chaque donnée avant de préparer un projet de courrier.

Le destinataire ouvre le lien et saisit le code. Il peut relire le texte extrait, télécharger la version Word partagée, commenter un document précis, envoyer un message et confirmer l’instruction affichée. La confirmation est distincte d’une consultation et ne vaut pas signature. L’aperçu en texte peut omettre la mise en forme ou certains objets. La version Word reste le fichier de référence des commentaires. Une demande de signature porte uniquement sur le PDF identifié par son empreinte.

Utilisez **Fermer l’espace** après consultation. La page se verrouille après dix minutes d’inactivité. Un onglet suspendu peut différer ce verrouillage. Le cabinet retrouve les retours avec **Actualiser les échanges**. Un message adressé au cabinet ne déclenche aucun courriel. Une même publication accepte 100 messages et une confirmation.

## Demander une signature électronique

1. Partagez la version Word définitive. Dans l’historique de l’espace, choisissez **Demander une signature** à côté de cette version. Après toute modification du texte, créez un nouvel accès et révoquez l’ancien. Les visas exigés pour la publication restent nécessaires.
2. Cliquez sur **Télécharger le PDF à vérifier**. Peritumia recompose le texte de la version enregistrée. Ce PDF possède une mise en page simplifiée. Comparez-le intégralement au Word et vérifiez notamment la numérotation, les renvois et les montants. Les documents complexes, par exemple avec tableaux ou images, nécessitent un autre circuit. La génération est limitée à 200 000 caractères et 150 pages.
3. Si le résultat convient, confirmez votre vérification et choisissez **Publier la demande de signature**. Le serveur compare l’empreinte du PDF à celle du fichier contrôlé. Informez le destinataire par le canal habituel. Aucun courriel ne part automatiquement.
4. Le destinataire ouvre l’espace avec son lien et son code. Il peut refuser la demande. Pour signer, il télécharge et relit le PDF, saisit son prénom et son nom, coche son consentement et confirme **Signer ce PDF**. Une seule réponse est admise par version et par accès. Si le navigateur le permet, le nom saisi reste chiffré dans l’onglet pendant dix minutes au maximum, dans la limite de la durée d’accès. Le consentement ne se rétablit jamais automatiquement.
5. Les deux parties conservent **le PDF et la preuve JSON**. Le PDF signé garde les mêmes octets. La signature est détachée et ne s’affiche pas dans un lecteur PDF. Dans le cabinet, choisissez **Actualiser les échanges**, puis **Vérifier un PDF et sa preuve de signature**. Le contrôle se fait dans le navigateur, sans téléverser les fichiers. Lorsque la référence est connue, le contrôle compare aussi l’empreinte du JSON à la trace conservée dans ce dossier.
6. Cliquez sur **Ajouter aux contrats signés** pour rattacher le PDF au suivi avec le membre actuel comme responsable. Ajustez ensuite le responsable, les obligations et les échéances dans [Contrats signés](suivi-contrats.md). La preuve de signature reste accessible dans l’historique de l’espace client. Elle est distincte du justificatif de notification d’une décision de reconduction.

Pour une nouvelle demande, le serveur compare aussi le texte du PDF avec celui du Word publié, y compris si ce Word a été généré à partir du texte de l’éditeur. Pour un ancien partage sans fichier Word conservé, republiez la version avant de demander une signature. Un écart entre la date de réception du JSON et l’archive bloque la récupération de la preuve. Cette vérification de cohérence ne certifie pas l’heure.

Après signature, la version Word reste attachée au dossier. Vous pouvez enregistrer de nouvelles versions, mais le document ne peut plus être supprimé ou déplacé. Même après révocation du lien ou clôture du dossier, les rédacteurs habilités à exporter retrouvent **Télécharger le PDF** et **Preuve de signature** dans l’historique. Les règles d’accès et de visa en vigueur continuent de s’appliquer. La suppression du dossier efface aussi cette archive.

### Portée de la preuve

Le navigateur génère une clé de signature éphémère avec Web Crypto sur une connexion HTTPS ou locale. Il signe le champ `payload` encodé en UTF-8 avec ECDSA P-256 et SHA-256. La signature au format P1363 et la clé publique SPKI sont encodées en base64. Le texte signé inclut le nom déclaré, le consentement, la référence unique de la demande, la version, l’empreinte de sa source enregistrée et l’empreinte SHA-256 du PDF. La clé privée reste dans le navigateur. Les deux parties peuvent contrôler les empreintes des fichiers sans les transmettre à un fournisseur.

L’accès repose sur la possession du lien et du code. L’identité civile et les pouvoirs du signataire ne sont pas vérifiés. L’heure de réception est celle du serveur, hors du texte signé. Ce circuit ne délivre aucun certificat qualifié, aucun horodatage de confiance ni signature intégrée de type PAdES. Un couple PDF et preuve inconnu du dossier peut être cohérent avec une clé fournie par un tiers. Comparez la référence et les empreintes avec l’historique conservé par le cabinet. Vérifiez que le procédé convient à l’acte envisagé.

## Déposer des justificatifs sans espace client

Le lien joint à une relance ne demande aucun code. Toute personne qui le détient peut lire les intitulés sélectionnés et déposer un fichier. Vérifiez le destinataire, regroupez uniquement ses demandes et choisissez une durée adaptée. Pour un dossier confidentiel, utilisez l’espace avec code séparé.

Seul un rédacteur habilité à exporter peut créer le lien dans un dossier ouvert. La modification des règles d’accès du dossier, la perte du droit d’écriture du créateur et la clôture révoquent aussi les liens simples. Une réouverture ne les réactive pas. Recréez les anciens liens dont l’émetteur ne peut être identifié.

Le bilan de clôture distingue les justificatifs déjà déposés qui restent à vérifier. Si un fichier arrive entre le bilan et la confirmation, actualisez le bilan puis affectez le suivi. Contrôlez les fichiers reçus avant de modifier ou de supprimer la demande associée. La modification de la demande ferme les emplacements précédents et efface les fichiers en attente liés à l’ancienne demande.

## Contrôle et conservation

- Les secrets sont scindés entre le fragment du lien et le code. La clé complète est transmise dans l’en-tête d’autorisation des requêtes. Le serveur ne conserve que son empreinte. Configurez vos journaux et mandataires pour exclure les données de connexion, en-têtes et corps des requêtes.
- L’accès et la version partagée sont vérifiés à chaque demande. Les documents en cours de visa ou renvoyés pour correction restent indisponibles. Le double visa s’applique à la version retenue si le dossier l’exige. Toute modification de la politique du dossier, la perte du droit d’écriture du créateur ou la clôture du dossier révoque l’espace et le dépôt associé.
- **Révoquer l’accès** bloque les nouvelles requêtes. La révocation et l’expiration ne suppriment ni les données déjà affichées ou téléchargées par le destinataire, ni les dépôts reçus par le cabinet.
- L’historique conserve les ouvertures de l’espace, regroupées par minute, les demandes de téléchargement, les justificatifs transmis, les messages, les confirmations et la révocation. Un téléchargement demandé ne prouve pas sa réception. L’historique et la sélection publiée restent rattachés au dossier jusqu’à sa suppression. Adaptez la notice de confidentialité des dépôts à cet usage dans **Paramètres → Compte & équipe**.
