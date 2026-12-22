# Reprendre des pièces et relire un document à plusieurs

Ces deux parcours fonctionnent sans connexion à un fournisseur d’IA. Pour les essayer, utilisez un dossier fictif et, pour les mentions, deux comptes autorisés à rédiger dans un dossier partagé du cabinet.

## Importer une arborescence

1. Créez ou ouvrez le dossier destinataire. Dans **Pièces**, choisissez **Importer une arborescence** puis **Choisir un répertoire**. Le navigateur doit permettre de choisir un répertoire et de calculer des empreintes en local ou en HTTPS.
2. Contrôlez les fichiers proposés. Le navigateur examine les PDF, DOCX, TXT et MD des sous-répertoires et calcule une empreinte SHA-256 par fichier. À cette étape, les fichiers restent sur votre poste. Une même empreinte ne peut être retenue qu’une fois. Pour privilégier une autre copie, cochez-la. Deux documents portant le même nom mais ayant des contenus différents restent distincts.
3. Vérifiez le libellé et le classement de chaque pièce retenue. La suggestion part du nom du fichier, puis des noms de ses répertoires parents. Vous pouvez la remplacer, par exemple pour distinguer un justificatif d’une facture. Les cases permettent d’écarter ce qui ne doit pas entrer dans le dossier. Le filtre de répertoire change seulement les lignes affichées. Le bouton d’import indique la sélection totale.
4. Choisissez **Vérifier la sélection**. La revue réunit tous les fichiers cochés sur toutes les pages et dans tous les répertoires. Décochez les pièces d’une autre affaire. **Revoir les répertoires** permet de réintégrer une pièce.
5. Les chemins relatifs restent sur le poste par défaut. Ne cochez **Conserver les chemins relatifs** que si les membres habilités ont besoin de ces noms de répertoires. Un chemin peut révéler l’identité d’un tiers ou un autre dossier. Le nom du fichier, le libellé et le classement sont toujours conservés.
6. Cliquez sur **Importer la sélection**. Les fichiers sont traités l’un après l’autre. Pour chaque pièce, Peritumia vérifie les droits et l’empreinte, applique les contrôles d’import de l’installation et conserve ensemble le numéro, le texte extrait, l’original et les métadonnées choisies. Les fichiers de votre poste restent inchangés.
7. Contrôlez le bilan avant de fermer. **Arrêter après ce fichier** laisse le traitement en cours se terminer. Les pièces déjà ajoutées restent disponibles. Corrigez les fichiers en échec avant de réessayer. Vous pouvez reprendre le même répertoire après une interruption, les empreintes déjà présentes dans le dossier sont alors exclues.

Après réouverture, retrouvez le classement sous le libellé et filtrez par catégorie. Si vous avez choisi de conserver les chemins, vous pouvez également rechercher un sous-répertoire.

Le traitement est limité à 20 Mo par fichier et 150 pages par PDF. Les fichiers cachés, temporaires, vides, sans texte exploitable ou de format incompatible sont signalés ou écartés. Les répertoires vides ne sont pas repris. Pour vérifier manuellement un scan avant de l’ajouter, décochez-le et utilisez **Vérifier un PDF**. La détection des doublons exige des octets identiques et une empreinte disponible. Une nouvelle numérisation ou une ancienne pièce sans empreinte nécessite un contrôle manuel.

## Vérifier un PDF mixte

Une page peut contenir un en-tête lisible et un scan dont le texte manque. L’alerte **Image non lue** indique une couverture incertaine. Le repérage utilise la surface cumulée des images, avec un seuil de 5 % de la page. Une image décorative peut déclencher l’alerte. Un petit scan peut passer inaperçu.

1. Dans **Vérifier un PDF**, reprenez le fichier original et comparez la page à son texte extrait. Pour un import antérieur à la RC2, cette étape permet de refaire le contrôle sur le fichier.
2. Cliquez sur **Relancer l’OCR sur cette page**. Comparez les dates, les noms et les montants à l’image. Une reconnaissance peut ajouter des erreurs ou répéter une partie de l’en-tête.
3. Vérifiez le numéro de la pièce d’origine avant d’importer une version OCR. Les anciens renvois conservent leur cible. Pour une nouvelle analyse, sélectionnez uniquement la version pertinente afin d’éviter de compter deux fois une même opération.

## Choisir les pièces à communiquer

Une pièce importée par arborescence est **interne au cabinet**, y compris une reprise plus ancienne sans décision de communication. Son classement et son numéro servent au suivi interne. Ils ne l’autorisent pas à sortir. Une mention « officielle » dans un nom de fichier ne permet pas à elle seule de qualifier une correspondance entre avocats.

1. Ouvrez **Modifier la pièce**. Si vous décidez qu’elle peut être proposée à la communication, choisissez **Autoriser la sélection avec un intitulé vérifié**. Saisissez un intitulé destiné aux tiers et contrôlez le nom de la copie. Pour la réserver à nouveau au cabinet, sélectionnez **Interne au cabinet**. Le changement est inscrit au journal du dossier.
2. Pour **Exporter le bordereau Word**, cochez les seules pièces à inscrire. Le projet reprend leur numéro, leur date et leur intitulé, sans colonne de nom source. Pour les imports effectués hors arborescence sans consigne particulière, la sélection reste possible. Si le libellé correspond au nom du fichier, un intitulé générique indique le numéro de pièce.
3. Vérifiez le périmètre et les noms avant de [préparer la remise](dossiers.md#remettre-un-dossier-ou-préparer-les-pièces-pour-télérecours), le tamponnage, la plaidoirie ou le lot Télérecours. Les pièces internes sont exclues de ces sélections. Vérifiez séparément chaque intitulé personnalisé, le contenu, les propriétés des fichiers et les informations du dossier. Renommer une copie ne retire aucune donnée du fichier lui-même.
4. Le bordereau est un projet à finaliser. Pour la communication relevant du [RIN, articles 2, 3 et 5.5](https://cnb.avocat.fr/rin/titre-premier-des-principes), vérifiez la numérotation et le cachet sur les pièces, puis la date et la signature du bordereau. La production de l’archive ne prouve pas une transmission. Les remises déjà enregistrées restent des archives de leur contenu à cette date.

## Commenter une sélection dans Word

1. Ouvrez un document enregistré dans un dossier. Enregistrez vos modifications puis sélectionnez un passage qui apparaît une seule fois dans la version enregistrée, dans un seul paragraphe, avec au plus 2 000 caractères.
2. Ouvrez **Commentaires internes** dans la barre d’outils de l’éditeur. Cliquez sur **Commenter la sélection Word**, puis vérifiez l’extrait et le numéro de version. Vous pouvez aussi sélectionner l’extrait dans le texte enregistré. Cette possibilité reste disponible si Euro-Office est indisponible.
3. Rédigez le commentaire. Dans **Mentionner des collègues**, cochez les membres à prévenir puis cliquez sur **Publier le commentaire**. Seuls les autres administrateurs et rédacteurs habilités dans le dossier partagé sont proposés. Tous les lecteurs autorisés du document et de la version peuvent voir la discussion.
4. Le collègue retrouve le document dans **Mes mentions dans Word** sur l’accueil. Il ouvre **Commentaires internes** et filtre sur **Mes mentions ouvertes**. **Répondre** permet de poursuivre la discussion. Utilisez **Actualiser** pour consulter les nouveaux échanges. Si un autre membre a répondu entre-temps, relisez son message avant de republier votre réponse.
5. Cliquez sur **Résoudre la discussion** une fois le point traité. La mention disparaît de l’accueil à sa prochaine actualisation. **Discussions résolues** permet d’en consulter l’historique et de rouvrir le point si nécessaire.

La discussion conserve sa citation et le numéro de la version commentée. **Retrouver dans Word** sélectionne le passage exact s’il reste identifiable sans ambiguïté dans le document ouvert. Sinon, revenez à la version indiquée dans l’historique. Une discussion reste rattachée au dossier d’origine. Un déplacement du document vers un autre dossier n’y publie pas les échanges.

Les commentaires internes de Peritumia restent séparés du contenu Word et des fichiers exportés. Résoudre une discussion ne délivre aucun visa. Les commentaires natifs écrits directement dans Euro-Office relèvent du document lui-même et doivent être vérifiés lors de la [revue avant transmission](revue-transmission.md).


## Contrôler le fichier remis

- Avant publication sur l’**Espace client**, le service documentaire inspecte le fichier Word de chaque version. Un DOCX illisible ou contenant du texte masqué bloque la publication. Les commentaires Word, même résolus, et les modifications suivies bloquent les versions définitives et les lots de remise, de dépôt et de plaidoirie.
- Préparez une nouvelle copie. Supprimez les commentaires natifs, acceptez ou refusez les révisions puis vérifiez les données masquées et les propriétés du fichier. Gardez l’original au dossier. Sélectionnez la nouvelle version et recueillez les visas requis sur cette copie. La consultation interne ou le téléchargement pour vérification peuvent conserver les annotations.
- Pour une relecture externe nécessitant ces annotations, choisissez **Projet** et **Inspecter le Word**. Après examen du fichier entier, cochez l’autorisation propre à ce destinataire et à cette version. Le portail remet le fichier complet. Le cabinet conserve la décision, les catégories d’annotations et l’empreinte du fichier. Une modification du destinataire nécessite une nouvelle confirmation. Les anciennes publications sans décision enregistrée ne permettent plus de télécharger un DOCX annoté.
- Le portail conserve l’empreinte SHA-256 du DOCX contrôlé et, si la version ne contenait que du texte mis en forme, la copie Word produite à partir de cette version. Le contrôle automatique ne remplace pas l’examen du fichier entier. Un aperçu textuel peut omettre des annotations, des objets ou des propriétés.
- Les notes de relecture marquées internes sont exclues des sorties, y compris après renommage. Passez par une copie relue et limitée au contenu destiné au tiers. Vérifiez à nouveau les visas.

## Clôturer un dossier

Le bilan tient compte des discussions accessibles sur les différentes versions. Tout nouveau fil, réponse, changement de résolution ou d’accès impose d’actualiser le bilan. Résolvez chaque discussion ouverte dans le document ou indiquez son responsable et le motif du report avec les suites prévues. L’historique de clôture conserve les attributions et les justifications. Évitez de recopier le commentaire. Après clôture, les discussions passent en lecture seule et les mentions quittent l’accueil. Rouvrez le dossier pour reprendre les échanges.
