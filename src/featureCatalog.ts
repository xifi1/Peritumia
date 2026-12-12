export const featureCatalog = [
  {
    id: "dossiers",
    title: "Dossiers et premiers contacts",
    features: [
      {
        title: "Ouverture depuis un document",
        description:
          "Partez d’un Kbis, d’une assignation ou d’un contrat. Vérifiez les parties, le numéro RG et les dates avant d’ouvrir le dossier et de classer la pièce.",
      },
      {
        title: "Recherche dans tout l’espace",
        description:
          "Avec Ctrl K ou ⌘ K, retrouvez un dossier, un passage de pièce, un courriel, une décision ou un travail accessible. Élargissez la recherche aux termes voisins.",
      },
      {
        title: "Synthèse et graphe des faits",
        description:
          "Retrouvez les changements depuis votre dernière lecture, suivez les liens entre les intervenants et les pièces et expliquez les contradictions relevées dans les extraits.",
      },
      {
        title: "Contre-arguments et avocat adverse",
        example: {
          title: "Répondre au vendeur qui conteste les réserves",
          href: "/demo#brumes/assistant/1",
        },
        description:
          "Confrontez chaque moyen aux pièces et aux décisions retenues. Préparez les objections et les questions d’audience avant de reprendre les réponses validées dans Word.",
      },
      {
        title: "Premiers contacts et conflits d’intérêts",
        description:
          "Gardez la trace d’une consultation, même sans mandat. À l’ouverture d’un dossier, vérifiez les noms des parties parmi les contacts antérieurs et consignez votre décision en cas de correspondance.",
      },
      {
        title: "Fiches entreprises et veille BODACC",
        description:
          "Identifiez un client ou un adversaire par son SIREN, vérifiez les dirigeants déclarés et consultez les annonces commerciales à la demande. Reprenez la société dans vos modèles ou préparez une synthèse sourcée.",
      },
      {
        title: "Actes et comptes du RNE",
        description:
          "Avec les accès INPI du cabinet, prévisualisez les PDF publics d’une entreprise et importez les actes ou comptes choisis dans les pièces du dossier.",
      },
      {
        title: "Fiche du premier rendez-vous",
        description:
          "Comparez les voies amiables et contentieuses avec le client. Remettez-lui une fiche PDF d’une page avec vos estimations de coût et de délai, son choix et la prochaine démarche.",
      },
      {
        title: "Procédures du cabinet",
        description:
          "Composez une suite de tâches, de demandes de pièces, de projets Word et de décisions. Désignez un responsable par étape et retrouvez les actions sur la vue d’ensemble.",
      },
      {
        title: "Travaux du dossier",
        description:
          "Retrouvez les pièces, les conversations et les documents d’une affaire. Recherchez un travail par titre ou filtrez la liste pour reprendre une analyse, une recherche ou un document Word.",
      },
      {
        title: "Réponse aux conclusions adverses",
        description:
          "Validez les passages repérés dans les écritures adverses et associez vos réponses aux pièces d’appui. Comparez les versions et exportez un projet Word.",
      },
      {
        title: "Chronologie et passation",
        description:
          "Datez les faits et reliez-les aux passages qui les étayent. Transmettez une question, un justificatif manquant ou une réserve sur une version Word et suivez son traitement.",
      },
      {
        title: "Faits contestés",
        description:
          "Rapprochez plusieurs passages qui étayent ou contredisent un fait. Vérifiez les sources, puis exportez une chronologie Word.",
      },
      {
        title: "Clôture et réouverture",
        description:
          "Vérifiez les accusés de remise et attribuez les échéances et justificatifs en attente. Retrouvez un dossier clos par client, titre, matière ou référence et consultez son historique avant de le rouvrir.",
      },
    ],
  },
  {
    id: "pieces",
    title: "Pièces et bordereaux",
    features: [
      {
        title: "Import et reconnaissance de texte",
        description:
          "Importez des PDF, des documents Word (DOCX), du texte ou du Markdown. Pour un scan, comparez l’image au texte reconnu et relancez l’OCR local sur la page choisie. Il prend en charge le français et l’anglais.",
      },
      {
        title: "Recherche et bordereau Word",
        description:
          "Attribuez un libellé et une date aux pièces numérotées du dossier. Retrouvez une expression à la page correspondante et exportez le bordereau au format Word.",
      },
      {
        title: "Classement des courriels et échanges e-Barreau",
        description:
          "Déposez un courriel .eml ou le ZIP d’un échange e-Barreau, puis choisissez les pièces jointes à inscrire au bordereau. Deux messages portant la même pièce conservent leurs originaux et partagent son numéro.",
      },
      {
        title: "Tamponnage des pièces PDF",
        description:
          "Prévisualisez la position du tampon, puis téléchargez les copies numérotées à partir du bordereau. Les originaux restent intacts.",
      },
      {
        title: "Dossier de plaidoirie",
        description:
          "Choisissez la version des écritures, renseignez le numéro de RG et sélectionnez les pièces communiquées. Téléchargez la page de garde, les écritures et les pièces dans l’ordre du bordereau.",
      },
      {
        title: "Retour d’audience",
        description:
          "Saisissez les échanges et le résultat de l’audience pour préparer le compte rendu Word destiné au client. En cas de renvoi, confirmez la date pour l’ajouter à l’échéancier avec son responsable.",
      },
      {
        title: "Contrôle des pièces citées",
        description:
          "Avant l’export Word, repérez les renvois absents ou ambigus dans un acte. Le contrôle distingue les numéros du cabinet de ceux de la partie adverse.",
      },
    ],
  },
  {
    id: "recherche",
    title: "Recherche et analyse",
    features: [
      {
        title: "Recherche juridique avec Openlegi",
        description:
          "Avec votre connexion Openlegi, recherchez des sources Légifrance sans clé IA. Dans l’assistant, suivez les étapes d’une recherche et ouvrez les références proposées.",
      },
      {
        title: "Décisions et veille Judilibre",
        description:
          "Avec votre accès PISTE, filtrez la jurisprudence par juridiction, chambre, date et solution. Lisez la décision, joignez un passage à votre question ou relancez une veille dans le dossier.",
      },
      {
        title: "Tableau de jurisprudence",
        description:
          "Comparez les décisions Judilibre, justifiez les réponses par des extraits et distinguez les montants demandés des montants accordés. Exportez la sélection en Word et Excel.",
      },
      {
        title: "Veilles périodiques",
        description:
          "Activez une veille quotidienne ou hebdomadaire par dossier sur Judilibre, le BODACC, l’Annuaire, l’INPI ou Openlegi. Attribuez les nouveautés à un membre du cabinet.",
      },
      {
        title: "Contrôle avant visa",
        description:
          "Consignez l’origine et la portée des références sur une version Word. Repérez les citations nouvelles ou modifiées avant d’accorder un visa.",
      },
      {
        title: "Vérification des références",
        example: {
          title: "Vérifier deux arrêts sur les charges locatives",
          href: "/demo#verriere/assistant/1",
        },
        description:
          "Repérez les articles et décisions cités, contrôlez les correspondances et consignez votre conclusion. Vous décidez quand interroger Openlegi ou vérifier un pourvoi ou un ECLI sur Judilibre.",
      },
      {
        title: "Bibliothèque LEGI locale",
        description:
          "Après import du corpus, recherchez un article par mot-clé ou numéro et filtrez par date d’application dans cet export daté. Consultez ses versions, copiez sa citation ou retenez-le pour l’assistant ou un document.",
      },
      {
        title: "Veille sur les articles cités",
        description:
          "Après un nouvel import LEGI, retrouvez les documents concernés par une modification. Comparez les rédactions et consignez la version retenue pour les faits du dossier.",
      },
      {
        title: "Tableau de revue documentaire",
        description:
          "Choisissez les pièces et les colonnes, vérifiez les extraits proposés et exportez les résultats en Excel ou en Word.",
      },
      {
        title: "Analyse et comparaison de contrats",
        example: {
          title: "Négocier la restitution des données au regard du RGPD",
          href: "/demo#rivage/assistant/2",
        },
        description:
          "Soumettez un contrat à l’assistant pour préparer une matrice de risques. Pour comparer deux projets, désignez la version de référence et examinez les écarts relevés dans le texte.",
      },
      {
        title: "Synthèse de dossier et citations",
        example: {
          title: "Déterminer la date de réception des travaux",
          href: "/demo#saules/assistant/1",
        },
        description:
          "Sélectionnez les pièces utiles pour préparer une synthèse avec l’IA. Depuis une citation reconnue, rouvrez la page ou le passage extrait pour vérifier le fait évoqué.",
      },
    ],
  },
  {
    id: "redaction",
    title: "Rédaction et relecture",
    features: [
      {
        title: "Préparation d’un premier projet",
        description:
          "Préparez un contrat, un acte de procédure ou une réponse aux conclusions avec l’assistant. Demandez un projet direct ou validez d’abord un plan à partir de la fiche et des pièces choisies.",
      },
      {
        title: "Éditeur Word intégré",
        description:
          "Dans Euro-Office, travaillez la mise en page, les tableaux, les commentaires et le suivi des modifications. Interrogez l’assistant sur une sélection ou sur le document, puis exportez en DOCX ou en PDF.",
      },
      {
        title: "Révision par passage",
        description:
          "Relisez côte à côte le passage d’origine et la proposition de l’assistant. Dans Euro-Office, appliquez les corrections retenues avec ou sans suivi des modifications.",
      },
      {
        title: "Historique et comparaison des versions",
        description:
          "Comparez les paragraphes de deux versions enregistrées, sans IA. Téléchargez une version Word ou restaurez-la tout en conservant les versions précédentes.",
      },
      {
        title: "Négociation par clause",
        description:
          "Conservez les demandes reçues, les instructions du client et les contre-propositions au fil des versions. Choisissez les points à partager et exportez leur réponse en Word.",
      },
      {
        title: "Règles de négociation",
        description:
          "Définissez les positions du cabinet et les solutions de repli, examinez les écarts et soumettez les dérogations à validation.",
      },
      {
        title: "Contrôle de cohérence d’un acte",
        description:
          "Repérez les champs à compléter, les renvois à un article introuvable et les annexes numérotées à vérifier. Retrouvez le passage concerné dans l’éditeur.",
      },
      {
        title: "Visa avant envoi",
        description:
          "Soumettez une version Word à un collègue du cabinet. Retrouvez son accord ou ses demandes de correction sur le fichier relu.",
      },
      {
        title: "Relecture des sources",
        description:
          "Consignez sur la version relue la référence vérifiée, la date retenue et votre conclusion. Pour un article du corpus LEGI, conservez aussi le texte examiné et la date de l’export.",
      },
    ],
  },
  {
    id: "modeles",
    title: "Modèles et clausier",
    features: [
      {
        title: "45 modèles juridiques",
        description:
          "Préparez une déclaration de créance, une note de plaidoirie ou un recours gracieux. La bibliothèque couvre aussi les contrats de sous-traitance et de licence, les assemblées générales et les demandes d’accès aux données personnelles.",
      },
      {
        title: "Modèles et papier à en-tête",
        description:
          "Composez une trame avec vos champs, rubriques et pièces attendues, ou importez un papier à en-tête DOCX ou DOTX. Testez et publiez le modèle pour générer des documents Word sans IA.",
      },
      {
        title: "Mémoire du cabinet",
        description:
          "Préparez un extrait anonymisé à partir d’une version enregistrée. Retrouvez la source et réutilisez les extraits accessibles.",
      },
      {
        title: "Clausier de rédaction",
        description:
          "Transformez une sélection Word ou un exemple en variante à publier dans votre espace. Insérez une clause publiée au curseur, complétez ses champs et comparez les révisions avant de remplacer le passage.",
      },
      {
        title: "Assemblage d’un contrat de prestation",
        description:
          "Choisissez les clauses publiées de recette, de facturation et de réversibilité. Saisissez une seule fois les valeurs communes et générez sans IA un contrat Word qui garde la révision de chaque clause.",
      },
    ],
  },
  {
    id: "suivi",
    title: "Suivi du cabinet",
    features: [
      {
        title: "Actions à traiter",
        description:
          "Depuis l’accueil, ouvrez la version Word à viser, vérifiez un justificatif déposé par le client ou traitez une échéance qui vous est attribuée.",
      },
      {
        title: "Espace client à durée limitée",
        description:
          "Partagez des versions Word et un relevé d’honoraires. Le client peut déposer ses pièces, commenter un document et confirmer une instruction avec son lien et son code.",
      },
      {
        title: "Du message à l’agenda",
        description:
          "Vérifiez le dossier proposé et les dates d’un courriel ou d’un export e-Barreau. Confirmez une échéance, importez le calendrier ou abonnez-vous aux dates attribuées sur serveur HTTPS.",
      },
      {
        title: "Justificatifs et suivi client",
        description:
          "Pointez les justificatifs reçus et préparez une relance pour ceux qui manquent. Pour un point d’étape, choisissez les faits à communiquer, puis copiez le courriel ou téléchargez le courrier Word.",
      },
      {
        title: "Dépôt des justificatifs par le client",
        description:
          "Joignez à une relance un lien temporaire pour les pièces demandées. Vérifiez les fichiers reçus, ajoutez-les au bordereau ou demandez une nouvelle copie.",
      },
      {
        title: "Exécution des décisions",
        description:
          "Suivez chaque obligation du dispositif, les versements reçus, les documents à remettre et les justificatifs. Retrouvez le solde restant pour chaque obligation de payer.",
      },
      {
        title: "Échéancier et rappels",
        description:
          "Fixez une date depuis la pièce qui la justifie, désignez un responsable et programmez un rappel dans l’application. L’échéancier rassemble les dates des dossiers auxquels vous avez accès.",
      },
      {
        title: "Contrats signés et préavis",
        description:
          "Reliez la date limite de préavis à la clause du contrat signé. Le portefeuille rassemble les décisions et notifications à traiter, avec leur responsable et leur justificatif.",
      },
      {
        title: "Temps passé et budget",
        description:
          "Démarrez un minuteur, corrigez la durée si nécessaire et validez la diligence au tarif du collaborateur avant de l’ajouter au relevé. Suivez le budget du dossier.",
      },
      {
        title: "Honoraires et provisions",
        description:
          "Consignez la convention, les diligences, les provisions et les travaux supplémentaires acceptés. Exportez le relevé Word à joindre à la facture du client.",
      },
      {
        title: "Aide juridictionnelle",
        description:
          "Suivez la décision, l’attestation de fin de mission, les corrections, la transmission à la CARPA et le paiement. Retrouvez les relances à faire sur l’ensemble de vos dossiers accessibles.",
      },
    ],
  },
  {
    id: "remises",
    title: "Remises et dépôts",
    features: [
      {
        title: "Remise au client ou au confrère",
        description:
          "Choisissez les fichiers à remettre, rattachez les originaux grâce à leur empreinte et indiquez les documents papier transmis. Retrouvez le lot archivé avec son inventaire Word et joignez l’accusé de réception.",
      },
      {
        title: "Copies PDF expurgées",
        description:
          "Masquez les mentions à retirer d’une pièce, relisez la copie et sélectionnez-la pour la remise au destinataire. Le dossier conserve le PDF original.",
      },
      {
        title: "Préparation d’un dépôt Télérecours",
        description:
          "Numérotez les copies et vérifiez leurs noms, formats et tailles. Téléchargez l’archive avec son inventaire, puis déposez les fichiers depuis votre compte Télérecours.",
      },
    ],
  },
  {
    id: "espaces",
    title: "Espaces et connexions",
    features: [
      {
        title: "Installation et premiers pas",
        description:
          "Installez Peritumia sur votre ordinateur ou sur le serveur du cabinet. L’assistant de démarrage vous guide jusqu’au premier document. Les guides expliquent comment sauvegarder et restaurer l’installation.",
      },
      {
        title: "Espace personnel et cabinet",
        description:
          "Gardez un dossier privé ou partagez-le avec le cabinet. Invitez les membres avec un rôle d’administrateur, d’éditeur ou de lecteur. En mode serveur, les invitations et la récupération de compte passent par e-mail.",
      },
      {
        title: "Confidentialité par dossier",
        description:
          "Délimitez l’équipe, les connexions IA et les exports. Imposez le masquage du nom du client et deux visas successifs sur une même version Word. Consultez le journal du dossier.",
      },
      {
        title: "Choix du fournisseur IA",
        description:
          "Connectez OpenAI, Anthropic, Mistral, Ollama ou Open WebUI et choisissez un modèle. OpenAI accepte la clé API de votre espace ou, sur une installation locale, le forfait de votre compte ChatGPT éligible. Ollama peut utiliser un modèle installé sur votre machine.",
      },
      {
        title: "Relecture avant envoi et sessions temporaires",
        description:
          "Relisez les extraits destinés à l’IA, retirez un passage ou masquez un nom à rétablir dans le brouillon. Une session temporaire garde la conversation et les nouveaux imports hors de la base Peritumia.",
      },
    ],
  },
];
