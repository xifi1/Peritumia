import type { Example } from "./example";

export const operations = {
  actions: {
    context:
      "Au Cabinet des Alizés, Camille prépare ses rendez-vous et les documents à viser.",
    panels: [
      {
        kind: "table",
        label: "À traiter",
        title: "Accueil de Camille Laurent · 12 décembre",
        columns: ["Dossier", "Action", "Objet"],
        rows: [
          ["La Verrière", "Viser", "Courrier au bailleur"],
          ["Atelier des Brumes", "Préparer", "Rendez-vous du 15 déc."],
          ["Rivage", "Négocier", "Réunion du 16 déc."],
        ],
        note: "Noé attend une relecture du courrier avant son échange avec le gestionnaire.",
      },
      {
        kind: "document",
        label: "Version à viser",
        title: "La Verrière · Demande de ventilation des charges",
        paragraphs: [
          "La gérante situe le changement à l’automne. Merci de préciser ce qui justifierait son application dès juillet.",
          "En vue de l’échange du 17 décembre, nous vous prions de nous adresser *les factures de chauffage, les deux grilles successives, le détail des surfaces et coefficients retenus* ainsi que la date d’effet du changement.",
        ],
        note: "Camille peut vérifier que le projet demande les deux grilles, indispensables pour comparer les périodes.",
      },
    ],
    link: {
      label: "Lire le courrier au bailleur",
      href: "/demo#verriere/travaux/1",
    },
  },
  "espace-client": {
    context:
      "Le cabinet attend l’accord de la gérante de La Verrière avant de solliciter les justificatifs du bailleur.",
    panels: [
      {
        kind: "fields",
        label: "Côté cabinet",
        title: "Accès réservé à la gérante",
        rows: [
          ["Accès", "Lien et code distincts · 7 jours"],
          ["Projet partagé", "Demande de ventilation du 10 décembre"],
          ["Instruction", "Autoriser la demande de justificatifs au bailleur"],
          ["Hors partage", "Note interne sur la stratégie contentieuse"],
        ],
        note: "Une nouvelle version du courrier devra faire l’objet d’un nouveau partage.",
      },
      {
        kind: "document",
        label: "Côté cliente",
        title: "Retour sur le projet du 10 décembre",
        paragraphs: [
          "Commentaire de la gérante",
          "« Merci de demander aussi sur quelles surfaces le gestionnaire s’est fondé. Je n’ai jamais agrandi ma réserve. »",
          "Instruction confirmée · *Je vous autorise à demander les justificatifs au bailleur.*",
        ],
        note: "Le cabinet retrouve séparément le commentaire sur le projet et la confirmation de l’instruction.",
      },
    ],
    link: {
      label: "Consulter le message initial",
      href: "/demo#verriere/pieces/3",
    },
  },
  agenda: {
    context:
      "Dans le projet Rivage, le courriel d’Epsilon évoque deux dates de nature différente.",
    panels: [
      {
        kind: "document",
        label: "Courriel",
        title: "Direction des achats · 10 décembre 2026",
        paragraphs: [
          "Le déploiement du logiciel reprend *en janvier*. Nos deux seuls projets de maintenance restent ceux de juin. Nous rencontrons Services Zêta *le 16 décembre*.",
          "Pourriez-vous isoler les changements qui touchent le budget, le dépannage et la récupération des données en fin de contrat ?",
        ],
        note: "Le mois de reprise du logiciel ne donne pas de date précise. La réunion, elle, est datée.",
      },
      {
        kind: "fields",
        label: "Agenda",
        title: "Négociation avec Services Zêta",
        rows: [
          ["Dossier retenu", "Projet Rivage · DOS-2026-002"],
          ["Date confirmée", "16 décembre 2026"],
          ["Responsable", "Camille Laurent"],
          [
            "À préparer",
            "Plafond de responsabilité et restitution des données",
          ],
        ],
        note: "Une seule échéance est retenue pour le calendrier du cabinet.",
      },
    ],
    link: {
      label: "Voir la réunion dans le dossier",
      href: "/demo#rivage/echeances/1",
    },
  },
  justificatifs: {
    context:
      "Avant le rendez-vous avec l’Atelier des Brumes, le cabinet distingue les justificatifs attendus de chaque interlocuteur.",
    panels: [
      {
        kind: "table",
        label: "Demandes",
        title: "Livraison MS-417 · Pièces attendues",
        columns: ["Justificatif", "Auprès de", "État"],
        rows: [
          ["Bon signé", "Restaurant", "Reçu"],
          ["Photos des plateaux", "Restaurant", "En attente"],
          ["Crédit de l’acompte", "Restaurant", "En attente"],
          ["Verso du bon", "Lysandre", "En attente"],
        ],
        note: "Le transporteur détient l’exemplaire du chauffeur. La gérante n’a pas à le fournir.",
      },
      {
        kind: "document",
        label: "Relance",
        title: "Projet de message à la gérante",
        paragraphs: [
          "Madame,",
          "Nous avons bien reçu votre copie du bon signé. Pour notre rendez-vous du 15 décembre, pourriez-vous nous transmettre *les photos originales des deux plateaux* et *la confirmation bancaire du crédit de l’acompte* ?",
          "Nous sollicitons directement le transporteur pour le verso du bon.",
        ],
        note: "La relance au restaurant reprend uniquement les deux justificatifs qui lui restent à transmettre.",
      },
    ],
    link: {
      label: "Voir les demandes en attente",
      href: "/demo#brumes/client/2",
    },
  },
  "depot-client": {
    context:
      "L’Atelier des Brumes a fourni le recto du bon de livraison et doit encore transmettre les photos originales.",
    panels: [
      {
        kind: "fields",
        label: "Dépôt",
        title: "Justificatifs remis par la gérante",
        rows: [
          ["Demande", "Bon de transport et photos des dégâts"],
          ["Fichier reçu", "Bon signé.pdf · 1 page"],
          ["Fichier reçu", "Aperçu des tables.pdf · 2 pages"],
          ["État initial", "À examiner par le cabinet"],
        ],
        note: "Les fichiers déposés sont examinés avant leur inscription au bordereau.",
      },
      {
        kind: "compare",
        label: "Après contrôle",
        title: "Décisions du cabinet",
        left: [
          "Bon signé",
          "La date et les réserves sont lisibles. Le recto rejoint le dossier comme *pièce n° 3*.",
        ],
        right: [
          "Aperçu des tables",
          "Les vignettes ne permettent pas de distinguer les éclats. *Demander les originaux* à la gérante.",
        ],
        note: "La demande de photos reste ouverte malgré le dépôt d’un fichier.",
      },
    ],
    link: { label: "Ouvrir la pièce acceptée", href: "/demo#brumes/pieces/3" },
  },
  execution: {
    context:
      "Dans le dossier fictif des Ateliers du Lin, une décision prévoit un paiement et la remise de plans.",
    panels: [
      {
        kind: "document",
        label: "Dispositif",
        title: "Jugement du 9 octobre · Extrait",
        paragraphs: [
          "Condamne la société Verneuil Agencement à verser aux Ateliers du Lin *4 800 €* au titre des travaux de reprise.",
          "Ordonne à la société Verneuil Agencement de remettre aux Ateliers du Lin *les plans définitifs de l’atelier*.",
        ],
        note: "Le cabinet suit chaque obligation séparément, même lorsque le débiteur est le même.",
      },
      {
        kind: "timeline",
        label: "Exécution",
        title: "Justificatifs reçus",
        events: [
          ["28 oct.", "Premier versement", "1 800 € · Relevé bancaire"],
          ["5 nov.", "Plans remis", "Accusé de réception signé"],
          ["2 déc.", "Deuxième versement", "1 000 € · Avis de crédit"],
        ],
        note: "Les plans ont été remis. Après 2 800 € reçus, il reste 2 000 € à recouvrer.",
      },
    ],
  },
  echeancier: {
    context:
      "L’Atelier des Brumes attend une réponse aux écritures de Solance après le rendez-vous du 15 décembre.",
    panels: [
      {
        kind: "document",
        label: "Pièce source",
        title: "Calendrier de travail · Pièce n° 6",
        paragraphs: [
          "15 décembre à 10 h · Rendez-vous avec la gérante du restaurant. Reprendre le bon de transport et demander si les deux plateaux ont été remplacés.",
          "*21 décembre* · Relecture interne de la réponse avec le décompte actualisé et les justificatifs reçus.",
        ],
        note: "Le 21 décembre est la date de relecture choisie par le cabinet.",
      },
      {
        kind: "timeline",
        label: "Rappel",
        title: "Réponse aux conclusions · Camille Laurent",
        events: [
          ["15 déc.", "Entretien", "Identifier les témoins de la livraison."],
          [
            "18 déc.",
            "Rappel dans l’application",
            "Vérifier si Lysandre a transmis le verso.",
          ],
          [
            "21 déc.",
            "Relecture interne",
            "À défaut du verso, joindre la demande de production.",
          ],
        ],
        note: "Le rappel du 18 laisse à Camille le temps de préparer la demande avant la relecture.",
      },
    ],
    link: {
      label: "Retrouver la relecture du 21 décembre",
      href: "/demo#brumes/echeances/2",
    },
  },
  preavis: {
    context:
      "Dans le dossier fictif Maison du Canal, le cabinet suit le non-renouvellement d’un contrat d’entretien.",
    panels: [
      {
        kind: "document",
        label: "Clause signée",
        title: "Contrat d’entretien · Page 6",
        paragraphs: [
          "Article 9 · Reconduction",
          "Le contrat sera reconduit pour une année le 1er janvier 2027, sauf notification écrite reçue *au plus tard le 15 décembre 2026* par le prestataire.",
        ],
        note: "La clause vise la réception de la notification. Le cabinet suit aussi la preuve de cette réception.",
      },
      {
        kind: "timeline",
        label: "Notification",
        title: "Portefeuille de Noé Martin",
        events: [
          ["2 déc.", "Décision du client", "Ne pas reconduire le contrat."],
          ["4 déc.", "Notification envoyée", "Copie de la lettre signée."],
          [
            "8 déc.",
            "Réception confirmée",
            "Avis de réception joint au contrat.",
          ],
        ],
        note: "La pièce du 8 décembre documente la réception avant le 15 décembre.",
      },
    ],
  },
  budget: {
    context:
      "Sur Rivage, Camille déduit une interruption du temps consacré à la comparaison des clauses.",
    panels: [
      {
        kind: "fields",
        label: "Minuteur",
        title: "Diligence du 11 décembre",
        rows: [
          ["Travail", "Analyse des clauses 3, 4 et 6"],
          ["Durée mesurée", "1 h 25"],
          ["Interruption", "10 minutes sur un autre dossier"],
          ["Durée retenue", "*1 h 15* à 240 € TTC par heure"],
        ],
        note: "Après correction, la diligence à valider représente 300 € TTC.",
      },
      {
        kind: "table",
        label: "Budget",
        title: "Budget de la mission · 1 200 € TTC",
        columns: ["Diligence", "Durée", "Montant TTC"],
        rows: [
          ["Étude des projets de juin", "2 h", "480 €"],
          ["Réunion de cadrage", "1 h", "240 €"],
          ["Comparaison des clauses", "1 h 15", "300 €"],
        ],
        note: "Après validation, 1 020 € sont consommés, soit 85 % du budget. Il reste 180 € pour la suite.",
      },
    ],
    link: {
      label: "Lire la note de négociation",
      href: "/demo#rivage/travaux/1",
    },
  },
  honoraires: {
    context:
      "Pour Rivage, Epsilon a accepté une prestation supplémentaire après la revue des deux projets.",
    panels: [
      {
        kind: "fields",
        label: "Convention",
        title: "Revue du contrat de maintenance",
        rows: [
          ["Mission", "Analyse et négociation des clauses"],
          ["Tarif horaire", "240 € TTC"],
          ["Provision reçue", "400 € TTC"],
          ["Hors mission", "Atelier de préparation à la migration · 180 € TTC"],
        ],
        note: "La direction des achats a donné son accord pour l’atelier par courriel du 11 décembre.",
      },
      {
        kind: "table",
        label: "Relevé Word",
        title: "Annexe au projet de facture",
        columns: ["Nature", "Libellé", "Montant TTC"],
        rows: [
          ["Diligences", "Revue et réunion · 4 h 15", "1 020 €"],
          ["Supplément accepté", "Atelier migration", "180 €"],
          ["Provision reçue", "Acompte sur honoraires", "400 €"],
        ],
        note: "La provision figure à part pour distinguer les prestations des sommes déjà versées.",
      },
    ],
  },
  aide: {
    context:
      "Le Cabinet des Alizés vérifie deux missions d’aide juridictionnelle avant de relancer la CARPA.",
    panels: [
      {
        kind: "table",
        label: "Relances",
        title: "Missions du cabinet · Semaine du 7 décembre",
        columns: ["Dossier", "Prochaine étape", "Contact"],
        rows: [
          ["Dunes", "Attestation à corriger", "Greffe"],
          ["Orée", "Paiement à vérifier", "CARPA"],
        ],
        note: "Pour Dunes, la correction porte sur la référence de la décision. Seul le dossier Orée a déjà été transmis.",
      },
      {
        kind: "timeline",
        label: "Mission Orée",
        title: "Suivi de l’attestation de fin de mission",
        events: [
          ["6 oct.", "Décision enregistrée", "Référence interne · Orée"],
          [
            "12 nov.",
            "Attestation reçue",
            "Référence de la décision vérifiée.",
          ],
          ["16 nov.", "Transmission à la CARPA", "Règlement en attente."],
          [
            "11 déc.",
            "Relance prévue",
            "Vérifier le paiement avant de contacter la CARPA.",
          ],
        ],
        note: "Au 12 décembre, la relance reste visible tant que le paiement n’est pas enregistré.",
      },
    ],
  },
  remise: {
    context:
      "Pour clore le suivi des reprises aux Saules, le cabinet remet au conseil de la résidence les justificatifs des travaux.",
    panels: [
      {
        kind: "table",
        label: "Inventaire",
        title: "Lot du 2 décembre · Hall B",
        columns: ["Référence", "Document", "Support"],
        rows: [
          ["Pièce n° 1", "Visite du 18 novembre", "PDF"],
          ["Pièce n° 2", "Fiche de l’électricien", "PDF"],
          ["Pièce n° 3", "Levée des réserves", "PDF et original papier"],
        ],
        note: "L’empreinte de la fiche de l’électricien correspond au fichier d’origine rattaché à la remise.",
      },
      {
        kind: "fields",
        label: "Réception",
        title: "Remise au conseil de la résidence",
        rows: [
          ["Archive", "Trois copies et inventaire Word"],
          ["Original papier", "Procès-verbal signé du 30 novembre"],
          ["Accusé joint", "Reçu du 2 décembre signé par le destinataire"],
        ],
        note: "Le reçu précise quel original a été remis en main propre en complément du lot numérique.",
      },
    ],
    link: {
      label: "Lire le procès-verbal signé",
      href: "/demo#saules/pieces/3",
    },
  },
  expurgation: {
    context:
      "Dans le dossier fictif des Ateliers du Lin, le cabinet prépare pour l’expert une copie du relevé de livraison.",
    panels: [
      {
        kind: "compare",
        label: "Avant et après",
        title: "Bon de réception · Page 1",
        left: [
          "Original au dossier",
          "Accès par la cour. Contact sur place · *Léa Prunel*. Réception des plans le 5 novembre.",
        ],
        right: [
          "Copie pour l’expert",
          "Accès par la cour. Contact sur place · ▬▬▬▬▬. Réception des plans le 5 novembre.",
        ],
        note: "L’expert peut vérifier la date de remise des plans sans connaître le nom de la personne présente.",
      },
      {
        kind: "fields",
        label: "Copie retenue",
        title: "Contrôle avant remise",
        rows: [
          ["Zone retirée", "Nom du contact · page 1"],
          ["Mention conservée", "Réception des plans le 5 novembre"],
          ["Copie relue", "Bon de réception expurgé.pdf"],
          ["Original", "Conservé au dossier, exclu de la remise"],
        ],
        note: "La copie vérifiée est celle qui figure dans la sélection destinée à l’expert.",
      },
    ],
  },
  telerecours: {
    context:
      "Pour l’association fictive Les Terrasses, le cabinet prépare les annexes d’un recours contre un refus de subvention.",
    panels: [
      {
        kind: "table",
        label: "Contrôle",
        title: "Pièces sélectionnées",
        columns: ["N°", "Intitulé", "Contrôle"],
        rows: [
          ["1", "Décision de refus", "PDF · 210 Ko"],
          ["2", "Demande initiale", "PDF · 450 Ko"],
          ["2", "Accusé de réception", "Numéro déjà pris"],
        ],
        note: "La troisième copie reprend le numéro 2. Le cabinet corrige la numérotation avant de constituer l’archive.",
      },
      {
        kind: "document",
        label: "Archive prête",
        title: "Inventaire après correction",
        paragraphs: [
          "001 Decision de refus.pdf",
          "002 Demande initiale.pdf",
          "*003 Accuse de reception.pdf*",
        ],
        note: "L’archive contient les copies et leur inventaire. Le dépôt s’effectue ensuite depuis le compte Télérecours du cabinet.",
      },
    ],
  },
  installation: {
    context:
      "Le Cabinet des Alizés choisit où installer Peritumia avant d’ouvrir son premier document.",
    panels: [
      {
        kind: "compare",
        label: "Installation",
        title: "Deux environnements de travail",
        left: [
          "Sur mon ordinateur",
          "Camille essaie Peritumia avec Docker sur son poste et prépare une trame privée.",
        ],
        right: [
          "Sur le serveur du cabinet",
          "L’équipe utilise ses propres domaines en HTTPS. La messagerie du cabinet sert aux invitations.",
        ],
        note: "Pour travailler à plusieurs à distance, le cabinet retient l’installation serveur.",
      },
      {
        kind: "fields",
        label: "Premiers pas",
        title: "Assistant de démarrage de Camille",
        rows: [
          ["Espace", "Cabinet des Alizés"],
          ["IA et Openlegi", "Configuration différée"],
          ["Euro-Office", "Serveur d’édition joignable"],
          ["Premier document", "Trame de rendez-vous · Privée"],
        ],
        note: "Camille ouvre la trame dans Mes documents et teste l’éditeur avant de créer un dossier partagé.",
      },
    ],
    link: { label: "Voir les options d’installation", href: "/#installation" },
  },
  espaces: {
    context:
      "Camille prépare une note privée puis rejoint le Cabinet des Alizés pour travailler avec Noé.",
    panels: [
      {
        kind: "compare",
        label: "Mes espaces",
        title: "Deux espaces pour Camille Laurent",
        left: [
          "Espace personnel",
          "Dossier privé · Projet de formation. Les notes et les connexions restent dans l’espace de Camille.",
        ],
        right: [
          "Cabinet des Alizés",
          "Dossier partagé · La Verrière. Camille et Noé retrouvent l’annexe du bail et le courrier au bailleur.",
        ],
        note: "Changer d’espace ne copie ni les dossiers ni les connexions.",
      },
      {
        kind: "table",
        label: "Membres",
        title: "Équipe du Cabinet des Alizés",
        columns: ["Membre", "Rôle", "Exemple d’usage"],
        rows: [
          ["Camille", "Administratrice", "Inviter un membre"],
          ["Noé", "Éditeur", "Préparer le courrier"],
          ["Lou", "Lectrice", "Consulter le projet"],
        ],
        note: "Ces rôles s’appliquent dans le cabinet, sur les dossiers accessibles à chacun.",
      },
    ],
    link: {
      label: "Parcourir les dossiers du cabinet",
      href: "/demo#dossiers",
    },
  },
  confidentialite: {
    context:
      "Le Cabinet des Alizés soumet une consultation confidentielle du dossier fictif Azur à deux relecteurs successifs.",
    panels: [
      {
        kind: "fields",
        label: "Accès",
        title: "Azur · Règles du dossier",
        rows: [
          ["Équipe autorisée", "Camille Laurent, Noé Martin et Iris Valin"],
          ["IA autorisée", "Ollama local uniquement"],
          ["Nom du client", "Masquage obligatoire"],
          ["Exports", "Camille Laurent · Deux visas sur la même version Word"],
        ],
        note: "Camille soumet la version 3 de la consultation à Noé pour une première relecture.",
      },
      {
        kind: "timeline",
        label: "Journal",
        title: "Consultation Word · Version 3",
        events: [
          ["9 déc.", "Camille Laurent", "Soumet la version 3."],
          ["10 déc.", "Noé Martin", "Donne le premier visa."],
          ["11 déc.", "Iris Valin", "Donne le second visa sur la version 3."],
        ],
        note: "Camille peut télécharger la version 3 depuis l’historique. Une version 4 nécessiterait ses propres visas.",
      },
    ],
  },
  fournisseurs: {
    context:
      "Sur son installation locale, Camille compare les connexions proposées pour préparer la note de négociation Rivage.",
    panels: [
      {
        kind: "compare",
        label: "OpenAI",
        title: "Choix du mode de connexion",
        left: [
          "Clé API de l’espace",
          "Les appels sont facturés au projet OpenAI associé à la clé.",
        ],
        right: [
          "Compte ChatGPT",
          "Camille choisit son compte personnel et utilise le quota de son forfait éligible ou ses crédits.",
        ],
        note: "Dans cet exemple, Camille retient son compte ChatGPT. Le passage à la clé API exige un changement explicite.",
      },
      {
        kind: "fields",
        label: "Ollama local",
        title: "Autre configuration sur le poste de Camille",
        rows: [
          ["Fournisseur", "Ollama"],
          ["Serveur", "Machine de Camille"],
          ["Modèle", "Modèle de texte installé sur le poste"],
          ["Clé", "Aucune dans cet exemple"],
        ],
        note: "Sur son installation, Camille peut tester la connexion et choisir un modèle disponible. La démo ne contacte aucun fournisseur.",
      },
    ],
    link: {
      label: "Voir l’analyse préparée pour Rivage",
      href: "/demo#rivage/assistant/1",
    },
  },
  temporaire: {
    context:
      "Avant de préparer une relance pour La Verrière, Noé vérifie les extraits retenus dans une session temporaire.",
    panels: [
      {
        kind: "compare",
        label: "Aperçu",
        title: "Passages de la demande à l’assistant",
        left: [
          "Sélection initiale",
          "Pour la librairie *La Verrière*, demander les factures de chauffage. Prochain rendez-vous le 17 décembre.",
        ],
        right: [
          "Après relecture",
          "Pour *[CLIENT]*, demander les factures de chauffage.",
        ],
        note: "Noé masque le nom de la librairie et retire la date du rendez-vous, inutile à la rédaction.",
      },
      {
        kind: "document",
        label: "Brouillon",
        title: "Projet après rétablissement du nom",
        paragraphs: [
          "Madame, Monsieur,",
          "Pour le compte de la librairie *La Verrière*, nous vous remercions de nous adresser les factures de chauffage collectif correspondant au relevé de juillet à novembre.",
        ],
        note: "La conversation temporaire et ses nouveaux imports restent hors de la base. Noé peut enregistrer le brouillon séparément.",
      },
    ],
    link: {
      label: "Lire la demande complète",
      href: "/demo#verriere/travaux/1",
    },
  },
} satisfies Record<string, Example>;
