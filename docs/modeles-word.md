[Peritumia](../README.md) / [Documentation](README.md)

# Rédiger et relire dans Euro-Office

[Modèles](#utiliser-les-modèles-de-documents) · [Créer un modèle](#créer-un-modèle-de-rédaction) · [Papier à en-tête](#importer-votre-papier-à-en-tête) · [Clausier](#clausier) · [Relecture](#relire-un-document)

## Préparer un premier document

À la première ouverture, [Vos premiers pas](premiers-pas.md) vous guide jusqu’à la création d’une trame Word sans IA. Vous pouvez interrompre ce parcours et le reprendre depuis les paramètres. Peritumia conserve la progression de chaque utilisateur dans chaque espace.

Pour essayer la rédaction assistée et la recherche avec des données fictives, suivez ces étapes.

1. Créer un compte à `/app` (individuel ou cabinet). Pour la recherche en droit français, dans **Paramètres → Données & Openlegi**, ajouter sa propre connexion MCP (URL et token, ou fichier JSON), puis **Tester et enregistrer**. Dans **Sources juridiques**, lancer une recherche avec l’accès de cet espace. Aucune clé IA n’est nécessaire.
2. Dans **Paramètres → Connexions IA**, choisir OpenAI, Anthropic, Mistral, Ollama ou Open WebUI, configurer la connexion de votre espace personnel ou du cabinet ([guide IA](connexions-ia.md)). Utiliser **Tester et lister les modèles**, puis sélectionner un modèle de texte compatible avec les appels d’outils.
3. Ouvrir **Modèles juridiques**, choisir un modèle, renseigner la fiche et sélectionner les pièces. Les six outils libres restent disponibles.
4. Choisir un premier projet direct ou un plan à valider, puis **Préparer avec l’IA** et envoyer la demande depuis l’assistant. En mode guidé, utiliser le bouton de validation après la proposition du plan. **Créer une trame Word** ouvre une structure à compléter sans consommer d’API IA.
5. Ouvrir une réponse dans l’éditeur Euro-Office, modifier, **Enregistrer**, exporter en `.docx` ou en PDF.

## Utiliser les modèles de documents

Dans **Modèles juridiques**, choisissez une catégorie ou recherchez le titre d’un modèle.

| Catégorie | Usage | Modèles disponibles |
| --- | --- | --- |
| Contentieux | Préparer les écritures et les preuves | Projet d’assignation, conclusions en défense, réponse aux conclusions, demande de communication de pièces, dire à expert, note d’analyse d’un rapport d’expertise |
| Contentieux | Préparer une audience et donner suite à la décision | Demande de renvoi d’audience, note de plaidoirie, compte rendu d’audience, demande de copie d’une décision, lettre de transmission d’une décision au client, lettre d’instructions au commissaire de justice |
| Contentieux | Engager une démarche auprès d’un tiers | Mise en demeure, lettre de saisine d’un médiateur, recours gracieux contre une décision administrative, déclaration de créance |
| Contrats | Négocier et conclure | Lettre d’intention de négocier, accord de confidentialité, contrat de prestation de services, contrat de sous-traitance de prestations, contrat de licence de logiciel, bon de commande |
| Contrats | Suivre les prestations et leur terme | Annexe de niveaux de service, avenant au contrat, procès-verbal de recette, plan de réversibilité, notification de non-renouvellement d’un contrat |
| Contrats | Analyser ou résoudre un différend | Analyse des risques contractuels, comparaison de deux contrats, accord d’échelonnement de paiement, protocole d’accord transactionnel |
| Conseil | Accompagner un client | Lettre de mission, mandat spécial de représentation, compte rendu de rendez-vous client, lettre de fin de mission, note juridique, synthèse chronologique de dossier |
| Conseil | Organiser la vie d’une société | Convocation à une assemblée générale de société, procès-verbal d’assemblée générale de société, délégation de signature, note d’audit préalable à une acquisition |
| Conseil | Données personnelles, assurance et locaux | Demande d’accès aux données personnelles, réponse à une demande d’accès aux données personnelles, lettre de réclamation à un assureur, état des lieux de locaux professionnels |

Pour remplir une trame Word, renseignez les champs obligatoires, puis choisissez **Créer une trame Word**. Vos réponses alimentent directement les rubriques du document. Les consignes de rédaction sont accessibles dans **Consulter le plan du modèle**. Les champs facultatifs laissés vides apparaissent dans le document sous la forme **[À COMPLÉTER]**. Pour personnaliser une trame réutilisable, ouvrez **Gérer mes modèles** ou **Gérer les modèles du cabinet**, puis choisissez-la comme point de départ.

## Créer un modèle de rédaction

Dans votre espace individuel, ouvrez **Modèles juridiques → Créer un modèle**. En cabinet, un administrateur peut suivre le même parcours pour publier un modèle à destination de l’équipe. Donnez un nom au modèle, choisissez sa catégorie et précisez son usage et le livrable attendu. Ajoutez les champs à renseigner, organisez les rubriques du document et indiquez les pièces attendues si le dossier en nécessite.

Par exemple, pour une lettre de mission, créez un champ **Nom du client**. Dans le texte d’une rubrique, écrivez « À l’attention de », puis utilisez **Insérer le champ** pour ajouter le nom à cet endroit. Dans **Aperçu du modèle**, essayez une valeur fictive pour vérifier le rendu avant de publier.

Le modèle publié apparaît dans **Modèles juridiques** de l’espace où vous l’avez créé. Les modèles de votre espace individuel restent privés, même si vous êtes aussi membre d’un cabinet. Remplissez la fiche et choisissez **Créer une trame Word** pour obtenir le texte personnalisé sans IA. Pour adapter une trame existante ou réviser une publication, ouvrez **Gérer mes modèles** en individuel ou **Gérer les modèles du cabinet** en cabinet. Chaque travail conserve la version avec laquelle il a commencé.

## Importer votre papier à en-tête

Dans **Modèles juridiques → Créer un modèle**, choisissez **Importer un fichier Word** et sélectionnez un document **DOCX** ou un modèle **DOTX** de 10 Mo maximum. Vous pouvez publier directement un papier à en-tête. Les copies Word conservent le logo incorporé, les coordonnées, les mentions, les en-têtes et pieds de page du fichier d’origine.

Pour personnaliser le document, écrivez par exemple `{{Destinataire}}` aux endroits à remplir avant l’import. Peritumia crée le champ correspondant dans la fiche. Une seule saisie alimente toutes ses occurrences, y compris dans un tableau ou un en-tête. Pour choisir où insérer les rubriques du créateur, placez `{{Contenu}}` seul dans un paragraphe du corps, par exemple entre la formule d’appel et la signature. Sans ce repère, les rubriques sont ajoutées à la fin.

Après publication, ouvrez le modèle, renseignez la fiche et choisissez **Créer une trame Word**. Si vous préparez le texte avec l’assistant, **Ouvrir dans l’éditeur** place la réponse dans le même papier à en-tête. L’historique permet de télécharger le DOCX enregistré. Pour remplacer le papier à en-tête, publiez une nouvelle version du modèle depuis son écran de gestion.

## Clausier

- Dans un document Word, ouvrez **Clausier**. Un rédacteur peut reprendre une sélection ou adapter l’un des 38 exemples regroupés par type de contrat. Relisez la formulation, précisez ses conditions d’usage et remplacez les données du dossier par des champs comme `{{Délai}}`. Un administrateur publie la variante depuis **Brouillons**. Les publications et leurs révisions sont propres à chaque espace.
- Dans **Publications**, rechercher une formulation, filtrer par famille, contrat ou partie représentée et compléter les champs avant l’insertion. **Dans ce document** permet de comparer une clause insérée avec sa dernière publication et de choisir son remplacement. Enregistrer le document pour conserver le texte et sa référence dans le DOCX.

### Assembler un contrat avec le clausier

Consultez le [guide du clausier](clausier-guide.md) pour comparer les positions de négociation, définir les clauses obligatoires ou incompatibles et préparer les ensembles réutilisables du cabinet.

Dans **Modèles juridiques**, ouvrez un modèle de rédaction de la catégorie **Contrats** et choisissez **Assembler avec le clausier**. Les 13 modèles intégrés et les modèles personnels ou du cabinet proposent les rubriques de la version ouverte. Un modèle Word sans plan reçoit ses clauses sous **Clauses complémentaires**.

Choisissez le dossier puis au moins une variante publiée. Chaque liste regroupe les variantes par famille. L’aperçu indique le texte et la version qui seront ajoutés à la rubrique. Pour un accord de confidentialité, vous pouvez notamment choisir **Périmètre**, **Durée** et **Restitution**. Pour une prestation, les trois emplacements **Recette**, **Facturation** et **Réversibilité** portent la mention « À compléter » dans le Word si vous les laissez vides.

Si le catalogue est vide, publiez une première variante depuis le clausier d’un document Word en espace individuel ou en tant qu’administrateur du cabinet.

Renseignez la fiche et les champs des clauses. Si deux variantes utilisent `{{Contact de projet}}`, la même saisie alimente les deux passages. Un champ portant le libellé exact d’une question de la fiche en reprend directement la réponse.

Pour reprendre une préparation, ouvrez le brouillon depuis **Vue d’ensemble → Reprendre mon travail** ou retrouvez le même modèle et le même dossier dans **Assembler avec le clausier**. Les réponses et les clauses sont enregistrées séparément. La révision choisie reste sélectionnée même si le cabinet publie une nouvelle variante entre-temps. Si une révision est indisponible, choisissez une autre variante ou retirez-la.

**Créer le contrat Word** enregistre le projet dans **Mes documents** et le rattache au dossier choisi, le cas échéant. Chaque passage conserve la révision sélectionnée. Pour examiner une publication ultérieure, ouvrez **Clausier → Dans ce document** dans Euro-Office. Le Word initial reste téléchargeable depuis l’historique. L’assemblage fonctionne sans IA.

Le créateur de modèles conserve également les champs, les rubriques et les réponses d’essai. Après une interruption, sélectionnez de nouveau le DOCX ou DOTX en cours d’import. Peritumia vérifie son empreinte avant publication.

## Édition et historique

Quand vous modifiez un document déjà enregistré, Peritumia enregistre le titre et le contenu après cinq secondes de pause et la synchronisation avec Euro-Office. Vérifiez la mention **Document enregistré** avant de quitter la page. Pour un document partagé, les personnes autorisées voient la version enregistrée. Un changement de dossier ou le premier enregistrement d’un document temporaire nécessite votre intervention.

Éditeur Euro-Office intégré en français : mise en page Word, tableaux, commentaires, suivi des modifications, export DOCX/PDF. Assistant sur une sélection ou le document, avec insertion explicite à la fin. Les anciens brouillons HTML sont convertis à l’ouverture ; les fichiers DOCX sont ensuite conservés dans leur format natif.

Historique des documents accessible dans la barre de l’éditeur : aperçu du texte, téléchargement Word d’une version et restauration avec confirmation. Une restauration crée une nouvelle version, conserve les précédentes et garde le dossier actuel. Les versions Word enregistrées préservent le DOCX natif. Les documents antérieurs à cette fonctionnalité commencent leur historique au prochain enregistrement, avec archivage de l’état précédent. Les modifications non enregistrées ne sont pas des versions.

## Relire un document

Dans **Mes documents**, ouvrez **Historique** sur la carte du document ou depuis la barre d’outils de l’éditeur. Sélectionnez la version à examiner, puis une **Version de référence**. Les passages avant et après apparaissent dans le sens indiqué. Cette comparaison porte sur le texte des paragraphes. La mise en page reste consultable dans le fichier Word de chaque version.

**Consigner une relecture** associe à la version choisie une référence, la date retenue pour le dossier et la conclusion du relecteur. Pour un identifiant LEGI cité, Peritumia conserve le texte de la version de l’article, sa note et la date d’export du corpus local. Le relecteur peut préciser la date de son contrôle sur la source officielle ou saisir une autre référence avec son lien. L’application enregistre l’auteur et l’heure de la relecture. Le lecteur d’un dossier partagé peut consulter les relectures et comparer ses versions.

Dans un document d’un dossier partagé du cabinet, **Historique → Visa de la version** permet de soumettre la version sélectionnée à un autre rédacteur ou administrateur. Le relecteur la retrouve dans **Mes documents → Mes visas à traiter**, puis valide le bon à envoyer ou précise les corrections demandées. Chaque enregistrement qui crée une nouvelle version la place à son tour dans l’état **À relire**. Le visa précédent reste consultable sur le fichier approuvé.

Depuis l’historique Word, ouvrez le **tableau de négociation** pour consigner la demande reçue, les instructions du client et la contre-proposition sur une clause. Vous pouvez partir d’une différence entre deux versions, suivre les points ouverts et choisir lesquels exporter. Le Word destiné à l’autre partie reprend l’intitulé de la clause, la demande reçue et la réponse proposée.

Dans l’éditeur ou depuis l’historique, choisissez **Contrôler la cohérence de l’acte** pour repérer les renvois à des articles et annexes numérotés et les champs à compléter. Si des annexes sont jointes séparément, sélectionnez leurs fichiers pour tenir compte de leurs numéros. Dans l’éditeur, cliquez sur le signalement pour atteindre le passage. Dans une version archivée, le passage s’ouvre en lecture.

En cas de difficulté, consultez la [configuration d’Euro-Office](configuration.md#euro-office).
