export const featureCatalog = [
  {
    id: "dossiers",
    title: "Dossiers et premiers contacts",
    features: [
      {
        id: "ouverture",
        preview: "Extraire les mentions d’un avis du greffe",
        title: "Ouverture depuis un document",
        description:
          "Partez d’un Kbis, d’une assignation ou d’un contrat. Vérifiez les parties, le numéro RG et les dates avant d’ouvrir le dossier et de classer la pièce.",
      },
      {
        id: "recherche-globale",
        preview: "Retrouver un passage du dossier",
        title: "Recherche dans tout l’espace",
        description:
          "Avec Ctrl K ou ⌘ K, retrouvez un dossier, un passage de pièce, un courriel, une décision ou un travail accessible. Élargissez la recherche aux termes voisins.",
      },
      {
        id: "recherche-locale",
        preview: "Retrouver la clause de sortie d’un contrat",
        title: "Recherche sémantique locale",
        description:
          "Décrivez une situation avec vos mots. Le moteur du cabinet rapproche les thèmes juridiques et les formulations dans les documents accessibles. Relisez le passage sur la pièce d’origine.",
      },
      {
        id: "graphe",
        preview: "Relier les faits aux pièces",
        title: "Synthèse et graphe des faits",
        description:
          "Retrouvez les changements depuis votre dernière lecture, suivez les liens entre les intervenants et les pièces et expliquez les contradictions relevées dans les extraits.",
      },
      {
        id: "adversaire",
        preview: "Anticiper l’objection du vendeur",
        title: "Contre-arguments et avocat adverse",
        description:
          "Confrontez chaque moyen aux pièces et aux décisions retenues. Préparez les objections et les questions d’audience avant de reprendre les réponses validées dans Word.",
      },
      {
        id: "conflits",
        preview: "Contrôler un nom avant le rendez-vous",
        title: "Premiers contacts et conflits d’intérêts",
        description:
          "Gardez la trace d’une consultation, même sans mandat. À l’ouverture d’un dossier, vérifiez les noms des parties parmi les contacts antérieurs et consignez votre décision en cas de correspondance.",
      },
      {
        id: "questionnaire",
        preview: "Adapter les questions au bon de réception",
        title: "Questionnaires clients conditionnels",
        description:
          "Proposez un questionnaire adapté aux réponses depuis la fiche d’un contact après décision d’intervenir, ou depuis un dossier. Le client peut reprendre son brouillon chiffré. Choisissez les éléments utiles au courrier et les pièces à demander.",
      },
      {
        id: "bodacc",
        preview: "Suivre une annonce au BODACC",
        title: "Fiches entreprises et veille BODACC",
        description:
          "Identifiez un client ou un adversaire par son SIREN, vérifiez les dirigeants déclarés et consultez les annonces commerciales à la demande. Reprenez la société dans vos modèles ou préparez une synthèse sourcée.",
      },
      {
        id: "rne",
        preview: "Examiner les actes d’une société",
        title: "Actes et comptes du RNE",
        description:
          "Avec les accès INPI du cabinet, prévisualisez les PDF publics d’une entreprise et importez les actes ou comptes choisis dans les pièces du dossier.",
      },
      {
        id: "rendez-vous",
        preview: "Préparer le premier entretien",
        title: "Fiche du premier rendez-vous",
        description:
          "Comparez les voies amiables et contentieuses avec le client. Remettez-lui une fiche PDF d’une page avec vos estimations de coût et de délai, son choix et la prochaine démarche.",
      },
      {
        id: "procedures",
        preview: "Suivre les étapes d’une procédure",
        title: "Procédures du cabinet",
        description:
          "Composez une suite de tâches, de demandes de pièces, de projets Word et de décisions. Désignez un responsable par étape et retrouvez les actions sur la vue d’ensemble.",
      },
      {
        id: "declencheurs",
        preview: "Lancer une procédure à réception des factures",
        title: "Déclenchement de procédures",
        description:
          "Choisissez l’événement, le modèle et le responsable. Après acceptation des justificatifs, l’agent peut proposer le lancement d’une procédure interne ou ouvrir automatiquement la première étape. L’équipe garde la main sur les validations.",
      },
      {
        id: "agents",
        preview: "Tester un contrôle du dossier",
        title: "Agents de suivi programmés",
        description:
          "Programmez un contrôle local des pièces, des justificatifs ou des échéances. Précisez la fréquence et la consigne du rapport. Consultez les résultats et conservez une note dans le dossier.",
      },
      {
        id: "travaux",
        preview: "Reprendre le travail du cabinet",
        title: "Travaux du dossier",
        description:
          "Retrouvez les pièces, les conversations et les documents d’une affaire. Recherchez un travail par titre ou filtrez la liste pour reprendre une analyse, une recherche ou un document Word.",
      },
      {
        id: "conclusions",
        preview: "Construire la réponse à Solance",
        title: "Réponse aux conclusions adverses",
        description:
          "Validez les passages repérés dans les écritures adverses et associez vos réponses aux pièces d’appui. Comparez les versions et exportez un projet Word.",
      },
      {
        id: "passation",
        preview: "Transmettre le dossier à un confrère",
        title: "Chronologie et passation",
        description:
          "Datez les faits et reliez-les aux passages qui les étayent. Transmettez une question, un justificatif manquant ou une réserve sur une version Word et suivez son traitement.",
      },
      {
        id: "faits",
        preview: "Confronter deux constats de panne",
        title: "Faits contestés",
        description:
          "Rapprochez plusieurs passages qui étayent ou contredisent un fait. Vérifiez les sources, puis exportez une chronologie Word.",
      },
      {
        id: "cloture",
        preview: "Revoir un dossier clos",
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
        id: "ocr",
        preview: "Lire une pièce numérisée",
        title: "Import et reconnaissance de texte",
        description:
          "Importez des PDF, des documents Word (DOCX), du texte ou du Markdown. Pour un scan, comparez l’image au texte reconnu et relancez l’OCR local sur la page choisie. Il prend en charge le français et l’anglais.",
      },
      {
        id: "bordereau",
        preview: "Parcourir un bordereau de pièces",
        title: "Recherche et bordereau Word",
        description:
          "Attribuez un libellé et une date aux pièces numérotées du dossier. Retrouvez une expression à la page correspondante et exportez le bordereau au format Word.",
      },
      {
        id: "courriels",
        preview: "Classer un échange et ses annexes",
        title: "Classement des courriels et échanges e-Barreau",
        description:
          "Déposez un courriel .eml ou le ZIP d’un échange e-Barreau, puis choisissez les pièces jointes à inscrire au bordereau. Deux messages portant la même pièce conservent leurs originaux et partagent son numéro.",
      },
      {
        id: "connecteurs",
        preview: "Vérifier le rendez-vous du 15 décembre",
        title: "Messagerie IMAP et agenda Outlook",
        description:
          "Après configuration, examinez les messages IMAP ou Microsoft 365 avant de les classer dans le dossier. Comparez les rendez-vous Outlook aux pièces et confirmez les dates à retenir.",
      },
      {
        id: "tampon",
        preview: "Déplacer le tampon sur un plan",
        title: "Tamponnage des pièces PDF",
        description:
          "Prévisualisez la position du tampon, puis téléchargez les copies numérotées à partir du bordereau. Les originaux restent intacts.",
      },
      {
        id: "plaidoirie",
        preview: "Feuilleter un dossier de plaidoirie",
        title: "Dossier de plaidoirie",
        description:
          "Choisissez la version des écritures, renseignez le numéro de RG et sélectionnez les pièces communiquées. Téléchargez la page de garde, les écritures et les pièces dans l’ordre du bordereau.",
      },
      {
        id: "audience",
        preview: "Exploiter une note d’audience",
        title: "Retour d’audience",
        description:
          "Saisissez les échanges et le résultat de l’audience pour préparer le compte rendu Word destiné au client. En cas de renvoi, confirmez la date pour l’ajouter à l’échéancier avec son responsable.",
      },
      {
        id: "citations",
        preview: "Retrouver un renvoi à corriger",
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
        id: "openlegi",
        keywords:
          "article 145 138 CPC code de procédure civile production par un tiers",
        preview: "Chercher comment obtenir une preuve",
        title: "Recherche juridique avec Openlegi",
        description:
          "Avec votre connexion Openlegi, recherchez des sources Légifrance sans clé IA. Dans l’assistant, suivez les étapes d’une recherche et ouvrez les références proposées.",
      },
      {
        id: "judilibre",
        keywords: "article 145 CPC 21-18.619 mesure d’instruction",
        preview: "Lire un arrêt sur la preuve avant procès",
        title: "Décisions et veille Judilibre",
        description:
          "Avec votre accès PISTE, filtrez la jurisprudence par juridiction, chambre, date et solution. Lisez la décision, joignez un passage à votre question ou relancez une veille dans le dossier.",
      },
      {
        id: "jurisprudence-word",
        keywords: "bail commercial charges locatives 24-14.982",
        preview: "Qualifier un arrêt avant de le citer",
        title: "Jurisprudence sur une sélection Word",
        description:
          "Avec votre accès Judilibre, sélectionnez un passage et relisez les termes publics à transmettre. Vérifiez la décision et précisez en quoi l’extrait retenu appuie ou nuance votre argument avant de l’insérer dans Word.",
      },
      {
        id: "publications",
        keywords: "RGPD article 28 sous-traitant CELEX",
        preview: "Citer l’article 28 du RGPD",
        title: "BOFiP, EUR-Lex et régulateurs",
        description:
          "Interrogez le BOFiP ou EUR-Lex par référence et consultez les notices de la CNIL ou de l’AMF. Vérifiez la version sur le portail officiel, puis créez un document de citation avec sa provenance.",
      },
      {
        id: "jurisprudence",
        keywords: "bail commercial charges locatives 24-14.982 24-16.270",
        preview: "Comparer deux arrêts sur les charges",
        title: "Tableau de jurisprudence",
        description:
          "Comparez les décisions Judilibre, justifiez les réponses par des extraits et distinguez les montants demandés des montants accordés. Exportez la sélection en Word et Excel.",
      },
      {
        id: "veilles",
        keywords: "bail commercial charges locatives 24-14.982 24-16.270",
        preview: "Trier les résultats d’une veille",
        title: "Veilles périodiques",
        description:
          "Activez une veille quotidienne ou hebdomadaire par dossier sur Judilibre, le BODACC, l’Annuaire, l’INPI ou Openlegi. Attribuez les nouveautés à un membre du cabinet.",
      },
      {
        id: "avant-visa",
        keywords:
          "article 11 138 139 CPC code de procédure civile production de pièces",
        preview: "Repérer une référence ajoutée",
        title: "Contrôle avant visa",
        description:
          "Consignez l’origine et la portée des références sur une version Word. Repérez les citations nouvelles ou modifiées avant d’accorder un visa.",
      },
      {
        id: "references",
        keywords: "bail commercial charges locatives provisions 24-16.270",
        preview: "Vérifier la portée d’un arrêt",
        title: "Vérification des références",
        description:
          "Repérez les articles et décisions cités, contrôlez les correspondances et consignez votre conclusion. Vous décidez quand interroger Openlegi ou vérifier un pourvoi ou un ECLI sur Judilibre.",
      },
      {
        id: "legi",
        keywords:
          "article 145 CPC code de procédure civile mesure d’instruction",
        preview: "Choisir la version d’un article",
        title: "Bibliothèque LEGI locale",
        description:
          "Après import du corpus, recherchez un article par mot-clé ou numéro et filtrez par date d’application dans cet export daté. Consultez ses versions, copiez sa citation ou retenez-le pour l’assistant ou un document.",
      },
      {
        id: "veille-legi",
        keywords:
          "article 145 CPC code de procédure civile compétence territoriale",
        preview: "Mesurer l’effet d’une modification",
        title: "Veille sur les articles cités",
        description:
          "Après un nouvel import LEGI, retrouvez les documents concernés par une modification. Comparez les rédactions et consignez la version retenue pour les faits du dossier.",
      },
      {
        id: "revue",
        preview: "Croiser les pièces de livraison",
        title: "Tableau de revue documentaire",
        description:
          "Choisissez les pièces et les colonnes, vérifiez les extraits proposés et exportez les résultats en Excel ou en Word.",
      },
      {
        id: "contrats",
        keywords:
          "RGPD réversibilité restitution des données plafond de responsabilité",
        preview: "Comparer deux projets de maintenance",
        title: "Analyse et comparaison de contrats",
        description:
          "Soumettez un contrat à l’assistant pour préparer une matrice de risques. Pour comparer deux projets, désignez la version de référence et examinez les écarts relevés dans le texte.",
      },
      {
        id: "synthese",
        keywords: "construction levée des réserves article 1792-6 code civil",
        preview: "Examiner la réception des travaux",
        title: "Synthèse de dossier et citations",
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
        id: "projet",
        preview: "Passer du plan à la première version",
        title: "Préparation d’un premier projet",
        description:
          "Préparez un contrat, un acte de procédure ou une réponse aux conclusions avec l’assistant. Demandez un projet direct ou validez d’abord un plan à partir de la fiche et des pièces choisies.",
      },
      {
        id: "editeur",
        preview: "Relire un passage annoté",
        title: "Éditeur Word intégré",
        description:
          "Dans Euro-Office, travaillez la mise en page, les tableaux, les commentaires et le suivi des modifications. Interrogez l’assistant sur une sélection ou sur le document, puis exportez en DOCX ou en PDF.",
      },
      {
        id: "revision",
        preview: "Comparer un passage et sa révision",
        title: "Révision par passage",
        description:
          "Relisez côte à côte le passage d’origine et la proposition de l’assistant. Dans Euro-Office, appliquez les corrections retenues avec ou sans suivi des modifications.",
      },
      {
        id: "versions",
        preview: "Parcourir deux versions d’un document",
        title: "Historique et comparaison des versions",
        description:
          "Comparez les paragraphes de deux versions enregistrées, sans IA. Téléchargez une version Word ou restaurez-la tout en conservant les versions précédentes.",
      },
      {
        id: "negociation",
        preview: "Suivre une contre-proposition",
        title: "Négociation par clause dans Word",
        description:
          "Confrontez le passage à la position du cabinet et à sa solution de repli. Conservez la réponse dans le tableau de négociation ou proposez une révision suivie dans Word. Le motif reste interne.",
      },
      {
        id: "regles",
        preview: "Confronter une clause aux règles du cabinet",
        title: "Règles de négociation",
        description:
          "Définissez les positions du cabinet et les solutions de repli, examinez les écarts et soumettez les dérogations à validation.",
      },
      {
        id: "coherence",
        preview: "Corriger les renvois d’un acte",
        title: "Contrôle de cohérence d’un acte",
        description:
          "Repérez les champs à compléter, les renvois à un article introuvable et les annexes numérotées à vérifier. Retrouvez le passage concerné dans l’éditeur.",
      },
      {
        id: "visa",
        preview: "Parcourir un circuit de visa",
        title: "Visa avant envoi",
        description:
          "Soumettez une version Word à un collègue du cabinet. Retrouvez son accord ou ses demandes de correction sur le fichier relu.",
      },
      {
        id: "relecture",
        preview: "Examiner une source citée",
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
        id: "modeles",
        preview: "Choisir une trame de travail",
        title: "45 modèles juridiques",
        description:
          "Préparez une déclaration de créance, une note de plaidoirie ou un recours gracieux. La bibliothèque couvre aussi les contrats de sous-traitance et de licence, les assemblées générales et les demandes d’accès aux données personnelles.",
      },
      {
        id: "entete",
        preview: "Voir le rendu sur papier à en-tête",
        title: "Modèles et papier à en-tête",
        description:
          "Composez une trame avec vos champs, rubriques et pièces attendues, ou importez un papier à en-tête DOCX ou DOTX. Testez et publiez le modèle pour générer des documents Word sans IA.",
      },
      {
        id: "memoire",
        preview: "Préparer un extrait pour le cabinet",
        title: "Mémoire du cabinet",
        description:
          "Retirez les éléments identifiants d’un extrait avant de le réutiliser. La fiche conserve un lien vers la version source pour les personnes autorisées.",
      },
      {
        id: "clausier",
        keywords: "RGPD réversibilité restitution des données CSV JSON",
        preview: "Insérer une variante de clause",
        title: "Clausier de rédaction",
        description:
          "Transformez une sélection Word ou un exemple en variante à publier dans votre espace. Insérez une clause publiée au curseur, complétez ses champs et comparez les révisions avant de remplacer le passage.",
      },
      {
        id: "assemblage",
        preview: "Assembler un contrat avec le clausier",
        title: "Assemblage des contrats",
        description:
          "Insérez les variantes publiées dans les rubriques d’un modèle de contrat du catalogue ou du cabinet. Saisissez une seule fois les valeurs communes et générez sans IA un contrat Word qui garde la révision de chaque clause.",
      },
    ],
  },
  {
    id: "suivi",
    title: "Suivi du cabinet",
    features: [
      {
        id: "actions",
        preview: "Examiner les priorités du jour",
        title: "Actions à traiter",
        description:
          "Depuis l’accueil, ouvrez la version Word à viser, vérifiez un justificatif déposé par le client ou traitez une échéance qui vous est attribuée.",
      },
      {
        id: "espace-client",
        preview: "Voir ce que reçoit le client",
        title: "Espace client à durée limitée",
        description:
          "Partagez des versions Word et un relevé d’honoraires. Le client peut déposer ses pièces, commenter un document et confirmer une instruction avec son lien et son code.",
      },
      {
        id: "signature-simple",
        preview: "Contrôler le PDF et sa preuve",
        title: "Signature électronique simple",
        description:
          "Vérifiez le PDF recomposé à partir du texte Word avant de le proposer à la signature dans l’espace client. Conservez le PDF et sa preuve détachée. L’identité est déclarative, les pouvoirs restent à vérifier.",
      },
      {
        id: "agenda",
        preview: "Retrouver la date dans un message",
        title: "Du message à l’agenda",
        description:
          "Vérifiez le dossier proposé et les dates d’un courriel ou d’un export e-Barreau. Confirmez une échéance, importez le calendrier ou abonnez-vous aux dates attribuées sur serveur HTTPS.",
      },
      {
        id: "justificatifs",
        preview: "Préparer une relance ciblée",
        title: "Justificatifs et suivi client",
        description:
          "Pointez les justificatifs reçus et préparez une relance pour ceux qui manquent. Pour un point d’étape, choisissez les faits à communiquer, puis copiez le courriel ou téléchargez le courrier Word.",
      },
      {
        id: "depot-client",
        preview: "Examiner les fichiers reçus",
        title: "Dépôt des justificatifs par le client",
        description:
          "Joignez à une relance un lien temporaire pour les pièces demandées. Vérifiez les fichiers reçus, ajoutez-les au bordereau ou demandez une nouvelle copie.",
      },
      {
        id: "execution",
        preview: "Suivre les obligations du jugement",
        title: "Exécution des décisions",
        description:
          "Suivez chaque obligation du dispositif, les versements reçus, les documents à remettre et les justificatifs. Comparez les montants saisis et les versements reçus. Vérifiez séparément les intérêts et leur imputation.",
      },
      {
        id: "echeancier",
        preview: "Remonter à l’origine d’une échéance",
        title: "Échéancier et rappels",
        description:
          "Fixez une date depuis la pièce qui la justifie, désignez un responsable et programmez un rappel dans l’application. L’échéancier rassemble les dates des dossiers auxquels vous avez accès.",
      },
      {
        id: "preavis",
        preview: "Retrouver la clause de préavis",
        title: "Contrats signés et préavis",
        description:
          "Reliez la date limite de préavis à la clause du contrat signé. Le portefeuille rassemble les décisions et notifications à traiter, avec leur responsable et leur justificatif.",
      },
      {
        id: "comparaison",
        preview: "Arbitrer un écart de préavis",
        title: "Comparaison des contrats signés et avenants",
        description:
          "Retrouvez les clauses divergentes dans les PDF signés. Vérifiez les pages d’origine, motivez le choix du passage retenu et préparez l’obligation à valider séparément.",
      },
      {
        id: "budget",
        preview: "Suivre le budget d’un dossier",
        title: "Temps passé et budget",
        description:
          "Démarrez un minuteur, corrigez la durée si nécessaire et validez la diligence au tarif du collaborateur avant de l’ajouter au relevé. Suivez le budget du dossier.",
      },
      {
        id: "honoraires",
        preview: "Lire un relevé d’honoraires",
        title: "Honoraires et provisions",
        description:
          "Consignez la convention, les diligences, les provisions et les travaux supplémentaires acceptés. Exportez le relevé Word à joindre à la facture du client.",
      },
      {
        id: "prefacturation",
        preview: "Calculer le solde d’une préfacture",
        title: "Préfacturation et règlements",
        description:
          "Choisissez les diligences à facturer, à offrir ou à reporter. Exportez le relevé interne en CSV et indiquez la référence de la facture émise ailleurs. Dans la bêta 11, les nouveaux règlements et provisions se simulent uniquement dans le cabinet fictif. Vérifiez la comptabilité avant toute relance.",
      },
      {
        id: "aide",
        preview: "Consulter le suivi d’une demande",
        title: "Aide juridictionnelle",
        description:
          "Suivez la décision, l’attestation de mission, les corrections, la transmission à la CARPA et le paiement. Retrouvez les relances à faire sur l’ensemble de vos dossiers accessibles.",
      },
    ],
  },
  {
    id: "remises",
    title: "Remises et dépôts",
    features: [
      {
        id: "remise",
        preview: "Vérifier le contenu d’une remise",
        title: "Remise au client ou au confrère",
        description:
          "Choisissez les fichiers à remettre, rattachez les originaux grâce à leur empreinte et indiquez les documents papier transmis. Retrouvez le lot archivé avec son inventaire Word et joignez l’accusé de réception.",
      },
      {
        id: "expurgation",
        preview: "Comparer l’original et la copie",
        title: "Copies PDF expurgées",
        description:
          "Masquez les mentions à retirer d’une pièce, relisez la copie et sélectionnez-la pour la remise au destinataire. Le dossier conserve le PDF original.",
      },
      {
        id: "telerecours",
        preview: "Contrôler un inventaire de dépôt",
        title: "Préparation d’un dépôt Télérecours",
        description:
          "Numérotez les copies et vérifiez leurs noms, formats et tailles. Décompressez l’archive et vérifiez l’inventaire avant de déposer les fichiers depuis votre compte Télérecours.",
      },
    ],
  },
  {
    id: "espaces",
    title: "Espaces et connexions",
    features: [
      {
        id: "installation",
        preview: "Comparer les deux installations",
        title: "Installation et premiers pas",
        description:
          "Installez Peritumia sur votre ordinateur ou sur le serveur du cabinet. L’assistant de démarrage vous guide jusqu’au premier document. Les guides expliquent comment sauvegarder et restaurer l’installation.",
      },
      {
        id: "espaces",
        preview: "Comparer les droits d’accès",
        title: "Espace personnel et cabinet",
        description:
          "Gardez un dossier privé ou partagez-le avec le cabinet. Invitez les membres avec un rôle d’administrateur, d’éditeur ou de lecteur. En mode serveur, les invitations et la récupération de compte passent par e-mail.",
      },
      {
        id: "confidentialite",
        preview: "Vérifier les restrictions d’un dossier",
        title: "Confidentialité par dossier",
        description:
          "Délimitez l’équipe, les connexions IA et les exports. Imposez le masquage du nom du client et deux visas successifs sur une même version Word. Consultez le journal du dossier.",
      },
      {
        id: "fournisseurs",
        preview: "Comparer les modes de connexion",
        title: "Choix du fournisseur IA",
        description:
          "Connectez OpenAI, Anthropic, Mistral, Ollama ou Open WebUI et choisissez un modèle. OpenAI accepte la clé API de votre espace ou, sur une installation locale, le forfait de votre compte ChatGPT éligible. Ollama peut utiliser un modèle installé sur votre machine.",
      },
      {
        id: "temporaire",
        preview: "Prévisualiser les extraits transmis",
        title: "Relecture avant envoi et sessions temporaires",
        description:
          "Relisez les extraits destinés à l’IA, retirez un passage ou masquez un nom à rétablir dans le brouillon. Une session temporaire garde la conversation et les nouveaux imports hors de la base Peritumia.",
      },
    ],
  },
] as const;

export type Feature = (typeof featureCatalog)[number]["features"][number];
