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
        note: "À la demande de la gérante de La Verrière, Noé a précisé les justificatifs attendus. Il attend le visa de Camille avant d’adresser le courrier au bailleur.",
      },
      {
        kind: "document",
        label: "Version à viser",
        title: "La Verrière · Demande de ventilation des charges",
        paragraphs: [
          "Quelle clause ou quel accord fonde cette révision ? La gérante situe le changement à l’automne. Merci de préciser ce qui justifierait son application dès juillet.",
          "En vue de l’échange du 17 décembre, nous vous prions de nous adresser *les factures de chauffage, les deux grilles successives, le détail des surfaces et coefficients retenus* ainsi que la date d’effet du changement.",
        ],
        note: "Camille vérifie les justificatifs demandés. Pour savoir si l’article R. 145-36 s’applique, elle doit retrouver la date de conclusion ou de renouvellement du bail.",
        source: {
          label: "Code de commerce, art. R. 145-36",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000029704640",
        },
      },
    ],
    link: {
      label: "Lire le courrier au bailleur",
      href: "/demo#verriere/travaux/1",
    },
  },
  "espace-client": {
    context:
      "Le cabinet soumet un premier projet à la gérante de La Verrière avant de solliciter les justificatifs du bailleur.",
    panels: [
      {
        kind: "fields",
        label: "Côté cabinet",
        title: "Publication destinée à la gérante",
        rows: [
          ["Accès", "Lien et code sur deux canaux distincts · 7 jours"],
          [
            "Projet partagé",
            "Première version du 10 décembre, sans commentaires ni révisions Word",
          ],
          [
            "Instruction à confirmer",
            "Je vous autorise à demander les justificatifs au bailleur.",
          ],
          ["Hors partage", "Note interne et versions ultérieures du courrier"],
        ],
        note: "Toute personne détenant les deux éléments peut ouvrir cet espace pendant sa durée de validité. Le cabinet vérifie les coordonnées de la gérante avant de les lui transmettre.",
        source: {
          label: "CNIL · Sécuriser les échanges avec l’extérieur",
          url: "https://www.cnil.fr/fr/securite-securiser-les-echanges-avec-lexterieur",
        },
      },
      {
        kind: "document",
        label: "Côté cliente",
        title: "Retour sur le projet du 10 décembre",
        paragraphs: [
          "Commentaire sur la première version",
          "« Merci de demander aussi sur quelles surfaces le gestionnaire s’est fondé. Je n’ai jamais agrandi ma réserve. »",
          "Instruction confirmée · *Je vous autorise à demander les justificatifs au bailleur.*",
        ],
        note: "Le portail consigne l’instruction sans vérifier l’identité civile de l’auteur ni recueillir de signature. Noé ajoute la demande sur les surfaces au projet soumis au visa de Camille.",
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
        label: "Extrait du courriel",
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
        note: "Camille inscrit la réunion du 16 décembre à l’agenda. Il s’agit d’un rendez-vous de négociation sur deux projets non signés.",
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
          ["Recto du bon signé", "Restaurant", "Reçu"],
          ["Photos originales des plateaux", "Restaurant", "En attente"],
          ["Crédit des 6 000 € à Solance", "Restaurant", "En attente"],
          ["Bon du chauffeur, recto verso", "Lysandre", "En attente"],
        ],
        note: "L’ordre de virement et le débit du compte du restaurant ne prouvent pas à eux seuls le montant crédité à Solance. Lysandre détient l’exemplaire du chauffeur.",
      },
      {
        kind: "document",
        label: "Relance",
        title: "Projet de message à la gérante",
        paragraphs: [
          "Madame,",
          "Merci pour le recto du bon signé. Pourriez-vous nous envoyer dès aujourd’hui *les photos originales des deux plateaux* et, si vous pouvez l’obtenir, *la confirmation bancaire du crédit de 6 000 € au fournisseur* ?",
          "Avez-vous adressé une réclamation au transporteur après la livraison ? Si oui, joignez-en une copie avec le destinataire et la preuve d’envoi. Nous relançons Lysandre pour le bon complet.",
        ],
        note: "Le cabinet recherche aussi les démarches faites dès la réception. La relance de décembre ne prolonge pas le délai de protestation pour avarie.",
        source: {
          label: "Code de commerce, art. L. 133-3",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000021486442",
        },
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
          "La date et les réserves sont lisibles. Le recto signé par le destinataire rejoint le dossier comme *pièce n° 3*.",
        ],
        right: [
          "Aperçu des tables",
          "Les vignettes ne permettent pas de distinguer les éclats. *Demander les originaux* à la gérante.",
        ],
        note: "Le recto ne montre aucun visa du chauffeur. Il reste à vérifier si le transporteur a accepté les réserves, même tacitement, lors de la réception. La demande de photos reste ouverte.",
        source: {
          label: "Cass. com., 3 janv. 1978, n° 76-14.269 · Ancien art. 105",
          url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000007000400",
        },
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
        title: "Jugement fictif du 9 octobre · Extrait",
        paragraphs: [
          "Condamne la société Verneuil Agencement à verser aux Ateliers du Lin *4 800 €* au titre des travaux de reprise.",
          "Ordonne à la société Verneuil Agencement de remettre aux Ateliers du Lin *les plans définitifs de l’atelier*.",
        ],
        note: "Le cabinet distingue la remise des plans de l’indemnité. Celle-ci porte en principe intérêt au taux légal dès le prononcé, même si le jugement est silencieux.",
        source: {
          label: "Code civil, art. 1231-7",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032010135",
        },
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
        note: "Les plans sont remis. L’écart entre 4 800 € et les 2 800 € reçus est de 2 000 € hors intérêts. Pour établir le solde réel, imputer chaque versement d’abord sur les intérêts échus, puis sur le capital.",
        source: {
          label: "Code civil, art. 1343-1",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032035259",
        },
      },
    ],
  },
  echeancier: {
    context:
      "Le cabinet prépare la réponse de l’Atelier des Brumes aux conclusions de Solance du 8 décembre.",
    panels: [
      {
        kind: "document",
        label: "Note interne",
        title: "Calendrier du cabinet · Document n° 6 du dossier",
        paragraphs: [
          "15 décembre à 10 h · Rendez-vous avec la gérante du restaurant. Reprendre le bon de transport et demander si les deux plateaux ont été remplacés.",
          "*21 décembre* · Relecture interne de la réponse avec le décompte actualisé et les justificatifs reçus.",
        ],
        note: "Le cabinet a fixé la relecture au 21 décembre. Ce document de travail ne fixe aucun délai judiciaire et reste à l’écart des pièces à communiquer.",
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
            "Vérifier si Lysandre a transmis le bon recto verso.",
          ],
          [
            "21 déc.",
            "Relecture interne",
            "Si le bon complet manque, relire la demande de production à présenter au tribunal.",
          ],
        ],
        note: "Le tribunal est déjà saisi du litige avec Solance. Camille peut lui demander d’ordonner la production du bon détenu par Lysandre, tiers à cette instance.",
        source: {
          label: "Code de procédure civile, art. 138",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410261",
        },
      },
    ],
    link: {
      label: "Retrouver la relecture du 21 décembre",
      href: "/demo#brumes/echeances/2",
    },
  },
  preavis: {
    context:
      "La société fictive Maison du Canal souhaite éviter la reconduction du contrat d’entretien de son atelier.",
    panels: [
      {
        kind: "document",
        label: "Clause signée",
        title: "Contrat d’entretien · Page 6",
        paragraphs: [
          "Article 9 · Reconduction",
          "Le contrat sera reconduit pour une année le 1er janvier 2027, sauf notification écrite reçue *au plus tard le 15 décembre 2026* par le prestataire.",
        ],
        note: "La date du 15 décembre vient de ce contrat. La clause retient la réception de la notification par le prestataire, d’où l’importance de conserver l’avis de réception.",
        source: {
          label: "Code civil, art. 1103",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032040777",
        },
      },
      {
        kind: "timeline",
        label: "Notification",
        title: "Portefeuille de Noé Martin",
        events: [
          ["2 déc.", "Décision du client", "Ne pas reconduire le contrat."],
          [
            "4 déc.",
            "Notification envoyée",
            "Lettre signée et preuve de dépôt.",
          ],
          [
            "8 déc.",
            "Réception confirmée",
            "Avis de réception joint au contrat.",
          ],
        ],
        note: "La lettre est arrivée à temps selon la clause. En présence d’une relation commerciale établie, vérifier aussi si le préavis écrit suffit au regard de l’ancienneté de la relation et des usages.",
        source: {
          label: "Code de commerce, art. L. 442-1, II",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000054716237",
        },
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
        title: "Budget de la mission initiale · 1 200 € TTC",
        columns: ["Diligence", "Durée", "Montant TTC"],
        rows: [
          ["Étude des projets de juin", "2 h", "480 €"],
          ["Réunion de cadrage", "1 h", "240 €"],
          ["Comparaison des clauses", "1 h 15", "300 €"],
        ],
        note: "Les 4 h 15 validées représentent 1 020 € TTC, soit 85 % du budget initial. Les 180 € disponibles concernent cette mission. Le supplément convenu pour l’atelier est suivi séparément.",
      },
    ],
    link: {
      label: "Lire la note de négociation",
      href: "/demo#rivage/travaux/1",
    },
  },
  honoraires: {
    context:
      "Epsilon confie au cabinet un atelier juridique sur la migration. Le devis technique de Services Zêta reste attendu.",
    panels: [
      {
        kind: "fields",
        label: "Convention",
        title: "Convention écrite · Projets de maintenance",
        rows: [
          ["Mission", "Analyse et négociation des clauses"],
          ["Tarif horaire", "240 € TTC"],
          ["Provision reçue", "400 € TTC"],
          [
            "Avenant",
            "Atelier juridique sur la migration · Forfait de 180 € TTC",
          ],
        ],
        note: "Le 11 décembre, la représentante habilitée d’Epsilon a renvoyé par courriel l’avenant signé précisant l’objet et le prix de l’atelier.",
        source: {
          label: "Code de déontologie des avocats, art. 10",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047776360",
        },
      },
      {
        kind: "table",
        label: "Relevé Word",
        title: "Relevé préparatoire · Extrait",
        columns: ["Nature", "Libellé", "Montant TTC"],
        rows: [
          ["Diligences réalisées", "Revue et réunion · 4 h 15", "1 020 €"],
          ["Supplément accepté", "Atelier à venir", "180 €"],
          ["Provision reçue", "À déduire sur la mission initiale", "400 €"],
        ],
        note: "Après déduction de la provision, les diligences réalisées représentent 620 € TTC à régler. L’atelier à venir est exclu de ce calcul. Le cabinet remettra un compte détaillé avant le règlement définitif.",
        source: {
          label: "Code de déontologie des avocats, art. 12",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000047776364",
        },
      },
    ],
  },
  aide: {
    context:
      "Le Cabinet des Alizés suit la rétribution de deux missions judiciaires au titre de l’aide juridictionnelle.",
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
        note: "Pour Dunes, le cabinet demande au greffe de corriger la référence portée sur l’attestation de mission. Pour Orée, il vérifie la désignation de l’avocat et le règlement de la mission.",
        source: {
          label: "Décret n° 2020-1717, art. 110",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042873142",
        },
      },
      {
        kind: "timeline",
        label: "Mission Orée",
        title: "De la désignation au paiement",
        events: [
          [
            "6 oct.",
            "Décision d’admission enregistrée",
            "Désignation de l’avocat vérifiée.",
          ],
          [
            "12 nov.",
            "Attestation de mission reçue",
            "Nature de la procédure et diligences vérifiées.",
          ],
          [
            "16 nov.",
            "Attestation transmise à la CARPA",
            "Règlement en attente.",
          ],
          [
            "11 déc.",
            "Relance prévue",
            "Vérifier le paiement avant de contacter la CARPA.",
          ],
        ],
        note: "Le bureau d’aide juridictionnelle adresse la copie de la décision d’admission à la CARPA. La relance du 11 décembre est un rappel interne du cabinet.",
        source: {
          label: "Décret n° 96-887, annexe, art. 13 et 15",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000053775901",
        },
      },
    ],
  },
  remise: {
    context:
      "Pour clore le suivi des reprises aux Saules, le cabinet remet les justificatifs à l’avocat qui lui succède, expressément mandaté par la résidence.",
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
        note: "L’empreinte de la fiche correspond au fichier d’origine. Le cabinet vérifie aussi que le confrère reçoit sans délai tous les éléments nécessaires à la reprise du dossier.",
        source: {
          label: "CNB · Règlement intérieur national, art. 9.2",
          url: "https://cnb.avocat.fr/medias/rinconsolide-final---maj-26112026-6b07ed11935589.44008166.pdf#page=17",
        },
      },
      {
        kind: "fields",
        label: "Accusé de remise",
        title: "Remise au confrère successeur",
        rows: [
          ["Archive", "Trois copies et inventaire Word"],
          ["Original papier", "Procès-verbal signé du 30 novembre"],
          ["Accusé joint", "Reçu du 2 décembre signé par le destinataire"],
        ],
        note: "Le reçu identifie l’original remis en main propre. Ni cette remise ni la levée de la réserve ne fixent à elles seules la date de réception des travaux, point de départ de la garantie de parfait achèvement.",
        source: {
          label: "Code civil, art. 1792-6",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006443552",
        },
      },
    ],
    link: {
      label: "Lire le procès-verbal signé",
      href: "/demo#saules/pieces/3",
    },
  },
  expurgation: {
    context:
      "Les Ateliers du Lin demandent au cabinet une copie du bon de réception des plans pour leur suivi technique, sans le nom du contact.",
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
          "Copie pour le client",
          "Accès par la cour. Contact sur place · ▬▬▬▬▬. Réception des plans le 5 novembre.",
        ],
        note: "Le client peut vérifier la date de remise des plans sans diffuser le nom du contact auprès de son équipe technique.",
        source: {
          label: "RGPD, art. 5, § 1, c) · Minimisation",
          url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_5",
        },
      },
      {
        kind: "fields",
        label: "Copie retenue",
        title: "Contrôle avant remise",
        rows: [
          ["Zone retirée", "Nom du contact · page 1"],
          ["Mention conservée", "Réception des plans le 5 novembre"],
          ["Copie relue", "PDF expurgé pour les Ateliers du Lin"],
          ["Original", "Conservé au dossier, exclu de la remise"],
        ],
        note: "Le cabinet relit toutes les pages du PDF destiné au client. Retirer un nom ne suffit pas à garantir l’anonymat du contact.",
        source: {
          label: "CNIL · L’anonymisation de données personnelles",
          url: "https://www.cnil.fr/fr/technologies/lanonymisation-de-donnees-personnelles",
        },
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
          ["1", "Décision de refus de subvention", "PDF · 210 Ko"],
          ["2", "Demande de subvention", "PDF · 450 Ko"],
          ["2", "Accusé de réception de la demande", "Numéro déjà pris"],
        ],
        note: "Le numéro 2 est répété. Le cabinet rétablit une numérotation continue et croissante et vérifie que chaque intitulé permet d’identifier la pièce.",
        source: {
          label: "Code de justice administrative, art. R. 412-2",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036782817",
        },
      },
      {
        kind: "document",
        label: "Lot préparé",
        title: "Inventaire des annexes après correction",
        paragraphs: [
          "001 Decision de refus de subvention.pdf",
          "002 Demande de subvention.pdf",
          "*003 Accuse de reception de la demande.pdf*",
        ],
        note: "Le cabinet décompresse le ZIP puis dépose la requête et chaque pièce séparément sur Télérecours. Il joint l’inventaire détaillé, sauf s’il choisit de le faire générer par Télérecours.",
        source: {
          label: "Code de justice administrative, art. R. 414-5",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000042416950",
        },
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
          "Camille essaie Peritumia avec Docker sur son poste et prépare une trame privée avec des données fictives.",
        ],
        right: [
          "Sur le serveur du cabinet",
          "L’équipe utilise ses propres domaines en HTTPS. La messagerie du cabinet sert aux invitations.",
        ],
        note: "Pour travailler à distance, le cabinet choisit le serveur. Avant d’y déposer un dossier réel, il vérifie les accès, la sécurité des échanges et la restauration des sauvegardes.",
        source: {
          label: "RGPD, art. 32 · Sécurité du traitement",
          url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_32",
        },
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
        title: "Cabinet des Alizés · Exemples de rôles",
        columns: ["Membre", "Rôle", "Exemple d’usage"],
        rows: [
          ["Camille", "Administratrice", "Inviter un membre"],
          ["Noé", "Éditeur", "Préparer le courrier"],
          ["Lou", "Lectrice", "Consulter le projet"],
        ],
        note: "Ces rôles s’exercent sur les dossiers accessibles à chacun. Camille vérifie les habilitations et rappelle aux membres de l’équipe les consignes de secret professionnel.",
        source: {
          label: "CNB · Règlement intérieur national, art. 2.3",
          url: "https://cnb.avocat.fr/medias/rinconsolide-final---maj-26112026-6b07ed11935589.44008166.pdf#page=9",
        },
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
          ["IA autorisée", "Ollama sur le serveur local uniquement"],
          ["Masquage avant envoi à l’IA", "Nom exact du client"],
          ["Exports", "Réservés à Camille Laurent"],
          ["Versions Word", "Deux visas successifs sur la même version"],
        ],
        note: "Ces règles internes ne suffisent pas à préserver le secret. Camille contrôle aussi la configuration d’Ollama, les variantes du nom et les autres éléments identifiants avant tout envoi.",
        source: {
          label: "Secret professionnel · Loi du 31 décembre 1971, art. 66-5",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023780802",
        },
      },
      {
        kind: "timeline",
        label: "Journal",
        title: "Consultation Word · Version 3",
        events: [
          ["9 déc.", "Camille Laurent", "Soumet la version 3 à Noé."],
          ["10 déc.", "Noé Martin", "Donne le premier visa."],
          ["11 déc.", "Iris Valin", "Donne le second visa sur la version 3."],
        ],
        note: "Camille peut télécharger la version 3 depuis l’historique. Une version 4 nécessiterait ses propres visas.",
      },
    ],
  },
  fournisseurs: {
    context:
      "Sur son installation locale, Camille compare les connexions IA avec un exemple de négociation entièrement fictif.",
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
          "Sur une installation locale, Camille peut utiliser le quota de son forfait éligible ou ses crédits.",
        ],
        note: "Le passage du compte à la clé API exige un choix explicite. Aucun de ces modes de facturation n’autorise à lui seul l’envoi de données confidentielles. Camille écarte les dossiers réels de cet essai.",
        source: {
          label: "CNIL · Précautions d’usage de l’IA générative",
          url: "https://www.cnil.fr/fr/les-questions-reponses-de-la-cnil-sur-lutilisation-dun-systeme-dia-generative",
        },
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
        note: "Camille vérifie que le modèle s’exécute sur son poste et contrôle les journaux et les connexions sortantes. La démo ne contacte aucun fournisseur.",
      },
    ],
    link: {
      label: "Voir l’analyse préparée pour Rivage",
      href: "/demo#rivage/assistant/1",
    },
  },
  temporaire: {
    context:
      "Pour préparer le courrier de La Verrière, Noé relit la demande destinée au modèle local autorisé par le cabinet.",
    panels: [
      {
        kind: "compare",
        label: "Aperçu",
        title: "Passages de la demande à l’assistant",
        left: [
          "Sélection initiale",
          "Pour *la librairie La Verrière*, demander les factures de chauffage. Prochain rendez-vous le 17 décembre.",
        ],
        right: [
          "Après relecture",
          "Pour *[CLIENT]*, demander les factures de chauffage.",
        ],
        note: "Noé retire la date inutile et masque le nom. Le remplacement reste réversible et ne garantit pas l’anonymat. Noé contrôle le reste de la demande avant l’envoi.",
        source: {
          label: "CNIL · Minimisation des données",
          url: "https://www.cnil.fr/fr/definition/minimisation",
        },
      },
      {
        kind: "document",
        label: "Brouillon",
        title: "Projet après rétablissement du nom",
        paragraphs: [
          "Madame, Monsieur,",
          "Pour le compte de la librairie *La Verrière*, nous vous remercions de nous adresser les factures de chauffage collectif correspondant au relevé de juillet à novembre.",
        ],
        note: "Peritumia ne conserve ni la conversation temporaire ni ses nouveaux imports en base. Le fournisseur peut garder ses propres journaux. Si Noé enregistre le brouillon, il restera dans son espace.",
      },
    ],
    link: {
      label: "Lire la demande complète",
      href: "/demo#verriere/travaux/1",
    },
  },
} satisfies Record<string, Example>;
