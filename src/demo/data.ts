// Fixed snapshot of a fictional practice on 12 December 2026.
// References use the printed exhibit number (one-based), never the display order.
export type DemoPiece = { title: string; date: string; body: string };
export type DemoWork = DemoPiece & { refs: number[] };
export type DemoDeadline = {
  title: string;
  date: string;
  assignee: string;
  detail: string;
};
export type DemoRequest = {
  label: string;
  provider: string;
  received: boolean;
};
export type DemoExcerpt = { piece: number; quote: string };
export type DemoIssue = {
  title: string;
  left: DemoExcerpt;
  right: DemoExcerpt;
  comment: string;
};
export type DemoQuestion = {
  question: string;
  answer: string;
  refs: number[];
  reasoning: {
    title: string;
    text: string;
    source?: { label: string; url: string; rule: string };
    evidence?: DemoExcerpt;
  }[];
  action: string;
  work: number; // One-based position in the matter's work documents.
};
export type DemoMatter = {
  id: string;
  title: string;
  reference: string;
  client: string;
  area: string;
  court: string;
  docket: string;
  updatedAt: string;
  closedAt?: string;
  summary: string;
  pieces: DemoPiece[];
  works: DemoWork[];
  deadlines: DemoDeadline[];
  requests: DemoRequest[];
  issues: DemoIssue[];
  questions: DemoQuestion[];
};

const brumes: DemoMatter = {
  id: "brumes",
  title: "Atelier des Brumes c. Mobilier Solance",
  reference: "DOS-2026-001",
  client: "Atelier des Brumes",
  area: "Droit commercial",
  court: "Tribunal de commerce de Nantes",
  docket: "26/05847",
  updatedAt: "2026-12-12",
  summary:
    "Solance poursuit le restaurant en paiement et conteste toute réserve à la livraison. Le transporteur détient un second exemplaire du bon. Comment l’obtenir et préserver un éventuel recours pour avarie ?",
  pieces: [
    {
      title: "Bon de commande signé",
      date: "2026-10-05",
      body: "Commande MS-417 · Atelier des Brumes\n\nDouze tables en chêne pour la salle du restaurant, à 1 500 € TTC l’unité. Le prix total de 18 000 € TTC comprend le transport et la mise en place.\n\nAcompte à la commande de 6 000 € TTC. Solde payable à la livraison. Mobilier Solance conserve les risques jusqu’à la mise en place des tables dans la salle. Livraison prévue à Nantes le 16 novembre 2026, avant l’ouverture du service de midi.\n\nSigné pour les deux sociétés le 5 octobre 2026.",
    },
    {
      title: "Avis de virement de l’acompte",
      date: "2026-10-06",
      body: "Ordre de virement enregistré le 6 octobre 2026\n\nAtelier des Brumes a demandé un virement de 6 000 € au bénéfice de Mobilier Solance. Le libellé saisi est « Acompte MS-417 ».\n\nCet avis confirme la prise en compte de l’ordre. Le crédit sur le compte du bénéficiaire reste à confirmer.",
    },
    {
      title: "Bon du transporteur signé",
      date: "2026-11-20",
      body: "Transports Lysandre · Angers – Nantes · MS-417\nCopie du recto remise par le restaurant\n\nTransports Lysandre confirme la livraison le 20 novembre 2026 à 09 h 15. Douze tables ont été déposées dans la salle du restaurant.\n\nMention manuscrite à côté de la signature du destinataire\n« Deux plateaux présentent un éclat sur le chant, emballages déchirés. »\n\nSignature du destinataire. Aucun visa du chauffeur visible sur cette copie.",
    },
    {
      title: "Décompte du restaurant",
      date: "2026-11-24",
      body: "Atelier des Brumes · Rapprochement de la commande MS-417\n\nLe prix de la commande s’élève à 18 000 € TTC. Le livre de banque du restaurant fait apparaître un débit de 6 000 € au titre de l’acompte.\n\nAtelier des Brumes retient un solde de 12 000 € TTC après déduction de l’acompte. Ce calcul ne comprend aucune déduction pour les plateaux abîmés.",
    },
    {
      title: "Conclusions adverses du 8 décembre",
      date: "2026-12-08",
      body: "Tribunal de commerce de Nantes · RG 26/05847\n\nExtrait des conclusions de Mobilier Solance\n\nMobilier Solance soutient que la livraison a eu lieu le 16 novembre 2026, sans réserve. Le fournisseur indique avoir imputé un acompte de 3 000 € sur la commande MS-417.\n\nMobilier Solance réclame un solde de 15 000 € TTC à Atelier des Brumes.",
    },
    {
      title: "Calendrier de travail",
      date: "2026-12-11",
      body: "Note interne du cabinet · Préparation de la réponse\n\n15 décembre à 10 h · Rendez-vous avec la gérante du restaurant. Reprendre le bon de transport et demander si les deux plateaux ont été remplacés.\n\n21 décembre · Relecture interne de la réponse avec le décompte actualisé et les justificatifs reçus.",
    },
    {
      title: "Avis d’enrôlement de l’assignation",
      date: "2026-11-30",
      body: "Greffe du tribunal de commerce de Nantes · RG 26/05847\n\nDemanderesse · Mobilier Solance SAS\nDéfenderesse · Atelier des Brumes SARL\n\nLe greffe a reçu le 30 novembre 2026 la copie de l’assignation au fond délivrée à l’Atelier des Brumes.\n\nObjet de la demande · Paiement du solde de la commande de mobilier MS-417.",
    },
    {
      title: "Courriel du service litiges de Lysandre",
      date: "2026-12-10",
      body: "Transports Lysandre · Service litiges\nÀ l’attention du Cabinet des Alizés\nObjet · Livraison MS-417, Angers – Nantes\n\nMaître,\n\nNous conservons l’exemplaire papier du bon MS-417 rapporté par le chauffeur. Les observations du conducteur figurent au verso. Nous attendons l’accord de notre direction pour vous adresser une copie intégrale.\n\nCordialement,\nLe service litiges",
    },
  ],
  works: [
    {
      title: "Projet de courrier à l’Atelier des Brumes",
      date: "2026-12-12",
      body: "Livraison des tables et réserves\n\nMadame,\n\nLe fournisseur soutient devant le tribunal que les tables ont été livrées sans réserve. Votre copie mentionne deux éclats. Le chauffeur a-t-il lu ou commenté cette mention avant de repartir ? Qui pourrait en témoigner ?\n\nMerci de nous transmettre dès aujourd’hui les photos d’origine et la copie de toute réclamation adressée au transporteur après la livraison, avec les preuves d’envoi et le nom du destinataire. Nous devons vérifier si un recours contre lui reste possible.\n\nAvez-vous pu utiliser les deux tables pour le service ? Si des réservations ont dû être refusées, conservez les échanges correspondants. Précisez aussi si Solance a proposé une réparation ou un remplacement.\n\nPour le décompte, nous aurons besoin d’une confirmation bancaire du crédit de l’acompte au fournisseur.\n\nBien cordialement,\nLe cabinet",
      refs: [1, 2, 3, 4, 5, 8],
    },
    {
      title: "Note de préparation du rendez-vous",
      date: "2026-12-11",
      body: "Commande MS-417 · Entretien du 15 décembre\n\n1. Reconstituer la remise\nQui a ouvert les colis et à quel moment ? Faire préciser si les éclats étaient visibles avant la mise en place. Conserver les originaux des photographies et identifier les témoins.\n\n2. Évaluer la gravité du manquement\nCombien de couverts ont été perdus ? Les dix autres tables ont-elles servi ? Relever les dates des services perturbés et comparer le plan de salle aux réservations.\n\n3. Préparer la réponse à Solance\nSi les tables étaient utilisables, écarter une défense fondée uniquement sur la suspension de tout le solde. Vérifier les demandes de reprise, la réponse du vendeur et l’état actuel des plateaux. Distinguer le montant déjà versé de la contestation liée aux dégâts.",
      refs: [1, 2, 3, 4, 5, 6],
    },
    {
      title: "Projet de demande de production du bon de livraison",
      date: "2026-12-12",
      body: "Tribunal de commerce de Nantes · RG 26/05847\nPour l’Atelier des Brumes SARL, défenderesse\nContre Mobilier Solance SAS, demanderesse\n\nSur la production d’une pièce détenue par un tiers\n\nDans ses conclusions du 8 décembre 2026, Mobilier Solance allègue une livraison sans réserve le 16 novembre. Le recto remis par le restaurant porte la date du 20 novembre et décrit deux éclats sur les plateaux (pièce n° 3). Cette copie ne permet pas de savoir si le conducteur a eu connaissance des réserves lors de la remise.\n\nTransports Lysandre confirme détenir l’exemplaire du chauffeur, dont le verso comporte ses observations (pièce n° 8). Seul ce bon est sollicité. Sa communication permettra de confronter les mentions des deux exemplaires et de discuter la date et les conditions de la remise.\n\nPar ces motifs\n\nVu les articles 11, 138 et 139 du code de procédure civile, il est demandé au tribunal, avant dire droit, de\n\n• Ordonner à Transports Lysandre, sauf empêchement légitime, de communiquer aux conseils des deux parties une copie lisible et intégrale, recto verso, du bon MS-417 relatif à la livraison Angers – Nantes de novembre 2026, avec ses annotations et signatures, dans les quinze jours de la notification de la décision.\n\n• Réserver aux parties la faculté de présenter leurs observations après cette communication et réserver les dépens.",
      refs: [3, 5, 7, 8],
    },
  ],
  deadlines: [
    {
      title: "Préparer le rendez-vous sur les réserves de livraison",
      date: "2026-12-15",
      assignee: "Camille Laurent",
      detail:
        "Rendez-vous à 10 h avec la gérante. Réunir le bon signé, les photos et le relevé bancaire.",
    },
    {
      title: "Faire relire la réponse aux conclusions de Solance",
      date: "2026-12-21",
      assignee: "Camille Laurent",
      detail:
        "Relecture interne des moyens de défense. En l’absence du verso du bon, joindre la demande de production au tribunal.",
    },
  ],
  requests: [
    {
      label: "Confirmation bancaire du crédit de 6 000 € au fournisseur",
      provider: "Client",
      received: false,
    },
    {
      label: "Photographies des deux tables endommagées",
      provider: "Client",
      received: false,
    },
    {
      label: "Bon de livraison portant les réserves",
      provider: "Client",
      received: true,
    },
    {
      label: "Copie recto verso de l’exemplaire du chauffeur",
      provider: "Transports Lysandre",
      received: false,
    },
  ],
  issues: [
    {
      title: "Livraison · Dates différentes",
      left: {
        piece: 3,
        quote:
          "Transports Lysandre confirme la livraison le 20 novembre 2026 à 09 h 15.",
      },
      right: {
        piece: 5,
        quote:
          "Mobilier Solance soutient que la livraison a eu lieu le 16 novembre 2026, sans réserve.",
      },
      comment:
        "Le 16 novembre correspond aussi à la date prévue à la commande. Le bon signé porte une autre date et mentionne deux plateaux abîmés.",
    },
    {
      title: "Solde · Montants différents",
      left: {
        piece: 4,
        quote:
          "Atelier des Brumes retient un solde de 12 000 € TTC après déduction de l’acompte.",
      },
      right: {
        piece: 5,
        quote:
          "Mobilier Solance réclame un solde de 15 000 € TTC à Atelier des Brumes.",
      },
      comment:
        "Les parties retiennent le même prix de départ. Le fournisseur déduit 3 000 € et le restaurant 6 000 €. La banque doit encore confirmer le montant crédité.",
    },
  ],
  questions: [
    {
      question:
        "Peut-on encore invoquer l’article 145 une fois le tribunal saisi ?",
      answer:
        "Pour le procès en paiement de l’Atelier, l’article 145 est écarté car cette instance est déjà ouverte au fond. Le vendeur nie toute réserve. Pour vérifier ce que le chauffeur a constaté, l’Atelier peut demander au tribunal d’ordonner la production du bon recto verso sur le fondement des articles 11, 138 et 139 du code de procédure civile.",
      refs: [3, 5, 7, 8],
      work: 3,
      reasoning: [
        {
          title: "La date décisive est celle de la demande de preuve",
          text: "Le tribunal de commerce a été saisi par la remise au greffe d’une copie de l’assignation le 30 novembre (art. 857 du code de procédure civile). Une requête déposée aujourd’hui viserait les conditions de livraison de la même commande MS-417, déjà discutées au fond.",
          source: {
            label: "Code de procédure civile, art. 145",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000051869339",
            rule: "Avant tout procès sur le litige visé, un motif légitime de conserver ou d’établir une preuve utile peut justifier une mesure d’instruction légalement admissible. Elle se demande en référé ou, si le recours à une procédure non contradictoire est justifié, sur requête.",
          },
          evidence: {
            piece: 7,
            quote:
              "Le greffe a reçu le 30 novembre 2026 la copie de l’assignation au fond délivrée à l’Atelier des Brumes.",
          },
        },
        {
          title: "Le transporteur est un tiers. Cela change-t-il le litige ?",
          text: "La Cour de cassation n’exige pas que les mêmes parties s’opposent dans les deux procédures. Ici, même dirigée contre Lysandre, la requête servirait à contredire Solance sur l’absence de réserves dans le procès auquel l’Atelier est déjà partie. Un recours propre contre le transporteur appellerait une analyse distincte.",
          source: {
            label: "Cass. 2e civ., 26 oct. 2023, n° 21-18.619",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000048283868",
            rule: "Au dépôt de la requête, une instance au fond portant sur le même litige fait obstacle à la mesure si le requérant y est partie, même si les autres parties diffèrent. Dans l’affaire jugée, les litiges étaient alors distincts (§§ 9 à 13).",
          },
          evidence: {
            piece: 5,
            quote:
              "Mobilier Solance soutient que la livraison a eu lieu le 16 novembre 2026, sans réserve.",
          },
        },
        {
          title: "Pourquoi une seconde copie serait-elle utile ?",
          text: "Solance pourrait objecter que le restaurant possède déjà le bon. Sa copie se limite au recto. Lysandre confirme que le chauffeur a écrit au verso. Ses observations pourraient corroborer les réserves, les contredire ou ne rien dire des éclats.",
          source: {
            label: "Code de procédure civile, art. 138",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410261",
            rule: "En cours d’instance, une partie peut demander au juge saisi d’ordonner la production d’une pièce détenue par un tiers.",
          },
          evidence: {
            piece: 8,
            quote:
              "Nous conservons l’exemplaire papier du bon MS-417 rapporté par le chauffeur. Les observations du conducteur figurent au verso.",
          },
        },
        {
          title: "Limiter la demande au bon MS-417",
          text: "Solliciter, sauf empêchement légitime, une copie intégrale et lisible des deux faces, signatures comprises. Les quinze jours proposés au juge sont un délai demandé par l’Atelier. La comparaison avec la mention manuscrite du restaurant justifie cette demande ciblée. Le registre complet des tournées serait inutile.",
          source: {
            label: "Code de procédure civile, art. 139",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410262",
            rule: "La demande est sans forme. Si elle est fondée, le juge fixe les modalités de production, en original, en copie ou par extrait, avec une éventuelle astreinte.",
          },
          evidence: {
            piece: 3,
            quote:
              "Deux plateaux présentent un éclat sur le chant, emballages déchirés.",
          },
        },
      ],
      action:
        "Relancer Lysandre pour obtenir une transmission volontaire. À défaut, déposer la demande dans le dossier RG 26/05847 et prévoir un délai pour que chaque partie puisse discuter le bon.",
    },
    {
      question:
        "Les réserves manuscrites suffisent-elles à préserver un recours contre le transporteur ?",
      answer:
        "Le recours pour avarie risque d’être éteint. La copie de l’Atelier décrit les dégâts, mais elle ne permet pas de savoir si le chauffeur a accepté les réserves lors de la remise.",
      refs: [3, 5, 8],
      work: 1,
      reasoning: [
        {
          title: "Retrouver les démarches faites dès la réception",
          text: "Il s’agit d’un transport intérieur entre Angers et Nantes pour un restaurant. Même en retenant la date la plus tardive, le 20 novembre, le délai de protestation est écoulé au 12 décembre. Le courriel de Lysandre ne renseigne pas sur les démarches accomplies à l’époque.",
          evidence: {
            piece: 3,
            quote:
              "Transports Lysandre confirme la livraison le 20 novembre 2026 à 09 h 15.",
          },
          source: {
            label: "Code de commerce, art. L. 133-3",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000021486442",
            rule: "Pour l’avarie ou la perte partielle dans ce transport intérieur entre professionnels, le destinataire doit en principe notifier au transporteur une protestation motivée par lettre recommandée ou acte extrajudiciaire dans les trois jours suivant la réception, hors jours fériés. Une demande d’expertise au titre de l’article L. 133-4 formée dans ce délai vaut protestation.",
          },
        },
        {
          title: "Ce que le chauffeur a accepté sur place",
          text: "Le nombre de plateaux, la nature des dégâts et l’état des emballages donnent du poids aux réserves. Lysandre pourrait cependant soutenir que la gérante les a ajoutées après le départ du chauffeur. Le verso et les témoins de la remise permettront de rechercher une acceptation, même tacite, à cet instant.",
          evidence: {
            piece: 3,
            quote:
              "Deux plateaux présentent un éclat sur le chant, emballages déchirés.",
          },
          source: {
            label: "Cass. com., 3 janv. 1978, n° 76-14.269",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000007000400",
            rule: "Sous l’ancien article 105 du code de commerce, la Cour a exigé l’acceptation des réserves lors de la réception pour leur reconnaître valeur de protestation. Un courrier ultérieur du transporteur ne suffisait pas.",
          },
        },
        {
          title: "Distinguer le recours et la défense au paiement",
          text: "Même si l’action pour avarie contre Lysandre est éteinte, la copie reste utile pour discuter l’affirmation de Solance selon laquelle la livraison s’est faite sans réserve. Elle ne permet pas, à elle seule, de dater les dégâts.",
          evidence: {
            piece: 5,
            quote:
              "Mobilier Solance soutient que la livraison a eu lieu le 16 novembre 2026, sans réserve.",
          },
        },
      ],
      action:
        "Demander à la gérante la preuve d’envoi, le contenu et le destinataire de toute réclamation. Vérifier si une expertise a été demandée à temps. Un recommandé tardif ne régulariserait pas le délai écoulé.",
    },
    {
      question:
        "Deux tables endommagées justifient-elles de suspendre tout paiement ?",
      answer:
        "Une suspension intégrale serait difficile à défendre en l’état. Pour établir la gravité du manquement de Solance, il manque un élément décisif. Le restaurant pouvait-il assurer le service malgré les dégâts ?",
      refs: [1, 3, 4, 6],
      work: 2,
      reasoning: [
        {
          title: "À quel moment les tables ont-elles été abîmées ?",
          text: "Solance pourrait imputer les éclats au transport. Or le contrat lui laisse les risques jusqu’à la mise en place. Il faut relier les dégâts à cette période, par exemple grâce aux photos du déballage et aux témoignages du personnel.",
          evidence: {
            piece: 1,
            quote:
              "Mobilier Solance conserve les risques jusqu’à la mise en place des tables dans la salle.",
          },
          source: {
            label: "Code civil, art. 1196",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041294",
            rule: "En principe, les risques suivent le transfert de propriété. Les circonstances du transfert et les stipulations convenues entre les parties doivent être examinées.",
          },
        },
        {
          title: "Le service de midi pouvait-il avoir lieu ?",
          text: "L’Atelier peut invoquer l’engagement de livrer avant le service et le danger présenté par un chant éclaté. Solance répliquera que dix tables sur douze étaient intactes. L’impossibilité de servir un groupe déjà réservé pèserait davantage qu’un défaut purement esthétique.",
          evidence: {
            piece: 1,
            quote:
              "Livraison prévue à Nantes le 16 novembre 2026, avant l’ouverture du service de midi.",
          },
          source: {
            label: "Code civil, art. 1219",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041509",
            rule: "L’exception d’inexécution permet de suspendre une obligation exigible si le cocontractant manque suffisamment gravement à la sienne. Elle ne fixe aucune réduction définitive du prix.",
          },
        },
        {
          title: "La défense tient-elle encore aujourd’hui ?",
          text: "Le calendrier du cabinet laisse ouverte la question d’un remplacement. Si les deux plateaux ont été repris et la salle remise en service, il faudra réexaminer la suspension et documenter séparément les conséquences du retard initial.",
          evidence: {
            piece: 6,
            quote:
              "Reprendre le bon de transport et demander si les deux plateaux ont été remplacés.",
          },
        },
      ],
      action:
        "Au rendez-vous, reconstituer les services perturbés avec le plan de salle, les réservations annulées et les échanges sur la réparation. Rapprocher séparément l’acompte et le décompte avant de chiffrer la part incontestée.",
    },
  ],
};

// Plain text of the two qualification fixtures, with the original clause numbering.
const rivage: DemoMatter = {
  id: "rivage",
  title: "Projet Rivage · Contrat de prestation",
  reference: "DOS-2026-002",
  client: "Société Démo Client Epsilon",
  area: "Droit des contrats",
  court: "",
  docket: "",
  updatedAt: "2026-12-11",
  summary:
    "Epsilon négocie la maintenance de son logiciel avec Services Zêta. En cas de panne bloquante, le prestataire propose de plafonner sa responsabilité à 1 440 € sans garantir de délai de rétablissement. Son dernier projet supprime aussi la clause de restitution des données.",
  pieces: [
    {
      title: "Version A · Projet initial",
      date: "2026-06-01",
      body: `Client : Société Démo Client Epsilon. Prestataire : Société Démo Services Zêta. Projet du 1er juin 2026, non signé. Identités et données entièrement fictives.

1. Prix
Prix annuel forfaitaire : 12 000 euros HT.

2. Paiement
Le paiement intervient trente jours après l’émission de la facture.

3. Assistance
Le prestataire intervient sous huit heures ouvrées après signalement d’un incident bloquant.

4. Responsabilité
Le plafond global de responsabilité du prestataire est fixé à 12 000 euros.

5. Fin du contrat
Le client peut mettre fin au contrat à son échéance moyennant un préavis de trente jours.

6. Réversibilité
À la fin du contrat, le prestataire remet gratuitement un export CSV des données dans les dix jours suivant la demande du client.

7. Confidentialité et droit applicable
Les parties gardent confidentielles les informations reçues. Le contrat est soumis au droit français.`,
    },
    {
      title: "Version B · Proposition du prestataire",
      date: "2026-06-15",
      body: `Client : Société Démo Client Epsilon. Prestataire : Société Démo Services Zêta. Projet du 15 juin 2026, non signé. Identités et données entièrement fictives.

1. Prix
Prix annuel forfaitaire : 14 400 euros HT.

2. Paiement
Le paiement intervient soixante jours après l’émission de la facture.

3. Assistance
Le prestataire intervient sous quarante-huit heures ouvrées après signalement d’un incident bloquant.

4. Responsabilité
Le plafond global de responsabilité du prestataire est fixé à 1 440 euros.

5. Fin du contrat
Le client peut mettre fin au contrat à son échéance moyennant un préavis de quatre-vingt-dix jours.

7. Confidentialité et droit applicable
Les parties gardent confidentielles les informations reçues. Le contrat est soumis au droit français.`,
    },
    {
      title: "Courriel de reprise des négociations",
      date: "2026-12-10",
      body: "Projet Rivage · Direction des achats d’Epsilon\n\nBonjour,\n\nLe déploiement du logiciel reprend en janvier. Nos deux seuls projets de maintenance restent ceux de juin. Nous rencontrons Services Zêta le 16 décembre.\n\nPourriez-vous isoler les changements qui touchent le budget, le dépannage et la récupération des données en fin de contrat ? Nous attendons encore le chiffrage d’une éventuelle migration.\n\nMerci,\nLa direction des achats",
    },
  ],
  works: [
    {
      title: "Note de négociation pour Epsilon",
      date: "2026-12-11",
      body: `Réunion du 16 décembre · Deux projets non signés

Position proposée · Avant d’accepter la version B, obtenir un engagement de rétablissement et convenir des modalités de sortie.

Incident bloquant · Le délai d’intervention passerait de huit à quarante-huit heures ouvrées. Zêta pourrait commencer le diagnostic dans le délai alors que le logiciel reste inutilisable. Demander à Epsilon combien de temps elle peut fonctionner sans le logiciel et à quel coût.

Clause 3 à proposer · « En cas d’incident bloquant, le prestataire commence le diagnostic dans les huit heures ouvrées suivant le signalement. Dans les vingt-quatre heures ouvrées suivant ce même signalement, il rétablit le service ou fournit une solution de contournement permettant la reprise de l’activité. »

Responsabilité · Le plafond global tomberait de 12 000 € à 1 440 €, soit une baisse de 88 %. Le nouveau plafond représente 10 % du forfait annuel proposé. Demander un plafond par année contractuelle au moins égal au forfait annuel, à revoir selon le coût d’un arrêt. La seule baisse du plafond ne suffit pas à le faire écarter sur le fondement de l’article 1170 du Code civil.

Sortie · Le préavis à l’échéance passerait de trente à quatre-vingt-dix jours. Réintroduire la clause 6 et identifier les données à restituer. Si Zêta traite des données personnelles pour le compte d’Epsilon, préciser leurs rôles et joindre les stipulations requises par l’article 28 du RGPD.

Clause 6 à proposer · « À la fin du contrat, le prestataire remet au client, sans surcoût et par un canal sécurisé, un export CSV des données du client accompagné d’une description des champs, dans les dix jours suivant sa demande. Pour les données personnelles traitées pour le compte du client, celui-ci peut choisir leur suppression au lieu de leur restitution. Le prestataire détruit les copies de ces données, sauf si le droit de l’Union ou d’un État membre en impose la conservation. »

Budget · Le forfait annuel passerait de 12 000 € à 14 400 € HT, soit 2 400 € supplémentaires. Le délai proposé passerait de trente à soixante jours après émission de la facture. Vérifier la nature des factures. Pour une facture périodique au sens fiscal, le plafond est de quarante-cinq jours après émission (article L. 441-10, I, du code de commerce).

Migration · La maintenance seule ne permet pas de savoir si Zêta fournit un service de traitement de données au sens de l’article 2, point 8, du règlement (UE) 2023/2854. Vérifier les prestations et les exceptions de l’article 31. Si l’article 29 s’applique, les frais de changement de fournisseur sont plafonnés aux coûts directement liés à ce changement, puis interdits à compter du 12 janvier 2027. Isoler dans le devis les prestations supplémentaires réellement distinctes.`,
      refs: [1, 2, 3],
    },
  ],
  deadlines: [
    {
      title:
        "Négocier le plafond de responsabilité et la restitution des données",
      date: "2026-12-16",
      assignee: "Camille Laurent",
      detail:
        "Faire valider les clauses de rétablissement du service et de restitution des données par la direction des achats avant la réunion avec Zêta.",
    },
  ],
  requests: [
    {
      label: "Chiffrage de la migration des données",
      provider: "Services Zêta",
      received: false,
    },
    {
      label: "Deux projets de contrat de juin",
      provider: "Epsilon",
      received: true,
    },
  ],
  issues: [
    {
      title: "Prix · Hausse de 20 %",
      left: { piece: 1, quote: "Prix annuel forfaitaire : 12 000 euros HT." },
      right: { piece: 2, quote: "Prix annuel forfaitaire : 14 400 euros HT." },
      comment: "La proposition augmente le budget de 2 400 € HT par an.",
    },
    {
      title: "Paiement · Délai doublé",
      left: {
        piece: 1,
        quote:
          "Le paiement intervient trente jours après l’émission de la facture.",
      },
      right: {
        piece: 2,
        quote:
          "Le paiement intervient soixante jours après l’émission de la facture.",
      },
      comment:
        "Les projets prennent tous deux comme point de départ l’émission de la facture. Vérifier si le délai de soixante jours est admissible, notamment si la facturation est périodique au sens fiscal.",
    },
    {
      title: "Assistance · Délai d’intervention",
      left: {
        piece: 1,
        quote:
          "Le prestataire intervient sous huit heures ouvrées après signalement d’un incident bloquant.",
      },
      right: {
        piece: 2,
        quote:
          "Le prestataire intervient sous quarante-huit heures ouvrées après signalement d’un incident bloquant.",
      },
      comment:
        "Pour un incident bloquant, le prestataire se donne six fois plus de temps pour intervenir.",
    },
    {
      title: "Responsabilité · Plafond réduit de 88 %",
      left: {
        piece: 1,
        quote:
          "Le plafond global de responsabilité du prestataire est fixé à 12 000 euros.",
      },
      right: {
        piece: 2,
        quote:
          "Le plafond global de responsabilité du prestataire est fixé à 1 440 euros.",
      },
      comment:
        "La baisse de 10 560 € représente 88 % du plafond initial. Les 1 440 € proposés correspondent à 10 % du nouveau forfait annuel de 14 400 € HT.",
    },
    {
      title: "Fin du contrat · Préavis prolongé",
      left: {
        piece: 1,
        quote:
          "Le client peut mettre fin au contrat à son échéance moyennant un préavis de trente jours.",
      },
      right: {
        piece: 2,
        quote:
          "Le client peut mettre fin au contrat à son échéance moyennant un préavis de quatre-vingt-dix jours.",
      },
      comment: "Le préavis demandé au client augmente de soixante jours.",
    },
    {
      title: "Réversibilité · Clause absente de la version B",
      left: {
        piece: 1,
        quote:
          "À la fin du contrat, le prestataire remet gratuitement un export CSV des données dans les dix jours suivant la demande du client.",
      },
      right: { piece: 2, quote: "7. Confidentialité et droit applicable" },
      comment:
        "La version B passe directement de la clause 5 à la clause 7. Le passage sur la restitution des données a disparu.",
    },
  ],
  questions: [
    {
      question:
        "En cas de panne prolongée, Epsilon pourrait-elle faire écarter le plafond de responsabilité ?",
      answer:
        "La durée de la panne ne suffirait pas. Pour invoquer l’article 1170 si elle acceptait la version B, Epsilon devrait montrer en quoi le plafond prive de sa substance une obligation essentielle de Zêta. Or la clause d’assistance fixe un délai pour intervenir, sans garantir la date de remise en service.",
      refs: [1, 2],
      reasoning: [
        {
          title: "Quelle prestation Zêta promet-elle ?",
          text: "Si Zêta commence le dépannage à temps mais que la panne persiste, la durée de l’arrêt ne suffit pas à établir une violation du délai prévu à la clause 3. Aucun des deux projets ne fixe de délai pour rétablir le service.",
          evidence: {
            piece: 2,
            quote:
              "Le prestataire intervient sous quarante-huit heures ouvrées après signalement d’un incident bloquant.",
          },
        },
        {
          title: "L’effet du plafond sur l’obligation essentielle",
          text: "Epsilon pourrait soutenir que l’assistance en cas de blocage est au cœur de la maintenance et qu’un plafond global limité à 10 % du forfait annuel rend cette promesse illusoire. Pour étayer cet argument, il faudrait chiffrer les conséquences prévisibles d’un retard d’intervention, y compris si plusieurs incidents épuisent le plafond.",
          evidence: {
            piece: 2,
            quote:
              "Le plafond global de responsabilité du prestataire est fixé à 1 440 euros.",
          },
          source: {
            label: "Code civil, art. 1170",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041115",
            rule: "Une clause qui vide de sa substance une obligation essentielle du débiteur est réputée non écrite. Le texte ne fixe aucun seuil chiffré.",
          },
        },
        {
          title: "La défense de Zêta",
          text: "Zêta pourrait invoquer un partage négocié des risques. Dans l’arrêt Faurecia II, la Cour a tenu compte notamment d’une remise importante et d’une indemnisation qui restait significative. Ici, le forfait augmente alors que le plafond baisse, et les projets ne font apparaître aucune contrepartie comparable.",
          evidence: {
            piece: 1,
            quote:
              "Le plafond global de responsabilité du prestataire est fixé à 12 000 euros.",
          },
          source: {
            label: "Cass. com., 29 juin 2010, n° 09-11.841, Faurecia II",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000022427254",
            rule: "Sous le droit antérieur à la réforme de 2016, la Cour a admis la limitation malgré un manquement à une obligation essentielle, au regard de l’économie du contrat.",
          },
        },
      ],
      work: 1,
      action:
        "Négocier deux délais distincts dès le signalement, l’un pour intervenir, l’autre pour rétablir le service ou fournir une solution de contournement. Proposer un plafond annuel au moins égal au forfait, à ajuster au risque documenté.",
    },
    {
      question:
        "Le RGPD suffit-il pour récupérer toutes les données d’Epsilon en fin de contrat ?",
      answer:
        "Non. Même si Zêta est sous-traitante au sens du RGPD, l’article 28 ne garantit ni la restitution des données non personnelles ni un export CSV gratuit sous dix jours. Epsilon a intérêt à réintroduire la clause 6.",
      refs: [1, 2, 3],
      reasoning: [
        {
          title: "Epsilon peut-elle déjà invoquer la clause 6 ?",
          text: "Seule la version A prévoit un export gratuit. La version B passe de la clause 5 à la clause 7 et le courriel du 10 décembre parle encore de projets. Aucun document ne révèle une acceptation, même tacite, de la clause 6.",
          evidence: {
            piece: 1,
            quote:
              "À la fin du contrat, le prestataire remet gratuitement un export CSV des données dans les dix jours suivant la demande du client.",
          },
          source: {
            label: "Code civil, art. 1113",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032040896",
            rule: "Une offre et une acceptation concordantes peuvent ressortir de déclarations ou d’actes qui manifestent sans ambiguïté la volonté de s’engager.",
          },
        },
        {
          title: "Le rôle de Zêta reste à établir",
          text: "La clause de confidentialité ne précise ni les données accessibles à Zêta ni les opérations de maintenance. Vérifier si Epsilon détermine les finalités et les moyens du traitement et si Zêta traite pour son compte des données personnelles, par exemple dans les journaux d’incidents.",
          evidence: {
            piece: 2,
            quote:
              "Les parties gardent confidentielles les informations reçues.",
          },
          source: {
            label: "RGPD, art. 4, points 7 et 8",
            url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_4",
            rule: "Le responsable du traitement en détermine les finalités et les moyens, seul ou avec d’autres. Le sous-traitant traite les données personnelles pour son compte. Les rôles dépendent des fonctions réellement exercées.",
          },
        },
        {
          title: "Restitution et migration",
          text: "Si la sous-traitance est confirmée, Epsilon doit pouvoir choisir entre le renvoi et l’effacement des données personnelles concernées. Reste à organiser la reprise des autres données et à distinguer la livraison des fichiers de leur intégration dans un autre logiciel.",
          evidence: {
            piece: 3,
            quote:
              "Nous attendons encore le chiffrage d’une éventuelle migration.",
          },
          source: {
            label: "RGPD, art. 28, § 3, g) et § 9",
            url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_28",
            rule: "L’écrit encadrant la sous-traitance doit prévoir qu’en fin de prestation, le sous-traitant supprime ou renvoie les données personnelles au choix du responsable du traitement et détruit les copies, sauf conservation imposée par le droit de l’Union ou d’un État membre.",
          },
        },
      ],
      work: 1,
      action:
        "Annexer un inventaire des données à restituer et demander un export d’essai avant signature. Négocier le format, le délai et la gratuité de l’export. Avant d’accepter un devis de migration, vérifier si le règlement (UE) 2023/2854 limite ou interdit les frais de changement de fournisseur.",
    },
  ],
};

const verriere: DemoMatter = {
  id: "verriere",
  title: "La Verrière · Charges du bail",
  reference: "DOS-2026-003",
  client: "Librairie La Verrière",
  area: "Baux commerciaux",
  court: "",
  docket: "",
  updatedAt: "2026-12-10",
  summary:
    "Le gestionnaire a porté la part de chauffage de la librairie de 12 % à 15 %. Le bail permet-il de revoir cette clé sans nouvel accord et de l’appliquer dès juillet ?",
  pieces: [
    {
      title: "Annexe au bail · Répartition des charges",
      date: "2026-07-01",
      body: "Immeuble des Ormes · Local 04\n\nLa librairie occupe le rez-de-chaussée et la réserve attenante. La part du local 04 dans les charges de chauffage est de 12 %.\n\nLes compteurs individuels d’électricité sont relevés séparément. La présente annexe porte les signatures du bailleur et de la locataire.",
    },
    {
      title: "Relevé de chauffage du gestionnaire",
      date: "2026-12-04",
      body: "Immeuble des Ormes · Période de juillet à novembre 2026\n\nLes factures de chauffage collectif s’élèvent à 8 000 €. Le gestionnaire applique une part de 15 % au local 04. La somme imputée à la librairie est donc de 1 200 €.\n\nLe prochain relevé couvrira la période de décembre à mars.",
    },
    {
      title: "Message de la gérante de la librairie",
      date: "2026-12-08",
      body: "Bonjour,\n\nLa réserve fait partie du local depuis notre arrivée. Le gestionnaire m’a expliqué par téléphone qu’il avait revu la répartition à l’automne. Je n’ai reçu ni la nouvelle grille, ni le détail des factures.\n\nNous avons prévu un échange avec lui le 17 décembre.\n\nLa gérante de La Verrière",
    },
  ],
  works: [
    {
      title: "Demande de ventilation des charges",
      date: "2026-12-10",
      body: "Immeuble des Ormes · Local 04\n\nMadame, Monsieur,\n\nLa librairie conteste la clé de 15 % appliquée de juillet à novembre. L’annexe signée inclut déjà la réserve attenante et fixe la part du local à 12 %. Sur la base annoncée de 8 000 €, l’écart atteint 240 €.\n\nQuelle clause ou quel accord fonde cette révision ? La gérante situe le changement à l’automne. Merci de préciser ce qui justifierait son application dès juillet.\n\nEn vue de l’échange du 17 décembre, nous vous prions de nous adresser les factures de chauffage, les deux grilles successives, le détail des surfaces et coefficients retenus ainsi que la date d’effet du changement. À défaut de justification de la nouvelle clé, nous vous demandons de rectifier le relevé sur la base de 12 %.\n\nBien cordialement,\nLe cabinet",
      refs: [1, 2, 3],
    },
  ],
  deadlines: [
    {
      title: "Examiner la répartition avec le gestionnaire",
      date: "2026-12-17",
      assignee: "Noé Martin",
      detail:
        "Vérifier la clause de révision dans le bail complet et confronter la date d’effet de la nouvelle grille aux factures de juillet à novembre.",
    },
  ],
  requests: [
    {
      label: "Grilles de répartition et date de prise d’effet",
      provider: "Bailleur et gestionnaire",
      received: false,
    },
    {
      label: "Factures de chauffage collectif",
      provider: "Bailleur et gestionnaire",
      received: false,
    },
    { label: "Annexe signée du bail", provider: "Librairie", received: true },
  ],
  issues: [
    {
      title: "Chauffage · Clés de répartition différentes",
      left: {
        piece: 1,
        quote: "La part du local 04 dans les charges de chauffage est de 12 %.",
      },
      right: {
        piece: 2,
        quote: "Le gestionnaire applique une part de 15 % au local 04.",
      },
      comment:
        "Les trois points d’écart représentent 240 € sur la période. La grille évoquée au téléphone manque au dossier.",
    },
  ],
  questions: [
    {
      question:
        "Le bailleur peut-il se contenter de proposer une consultation des factures ?",
      answer:
        "Sous le régime de l’article R. 145-36, le bailleur doit adresser les justificatifs demandés. Il faut vérifier la date de conclusion ou de renouvellement du bail et prouver la demande au bailleur. L’annexe de juillet et le projet de courrier ne suffisent pas.",
      refs: [2, 3],
      reasoning: [
        {
          title: "Deux obligations distinctes",
          text: "Le relevé du 4 décembre couvre seulement juillet à novembre. Le bailleur pourrait faire valoir que l’échéance du récapitulatif annuel est à venir. La librairie peut néanmoins demander dès maintenant les documents qui justifient la somme déjà imputée.",
          source: {
            label: "Code de commerce, art. R. 145-36",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000029704640",
            rule: "Pour un bail commercial conclu ou renouvelé depuis le 5 novembre 2014, le bailleur communique, sur demande du locataire, les justificatifs des sommes imputées. Cette obligation est distincte du récapitulatif annuel.",
          },
          evidence: {
            piece: 2,
            quote: "Les factures de chauffage collectif s’élèvent à 8 000 €.",
          },
        },
        {
          title: "Obtenir la transmission effective",
          text: "La gérante décrit un échange téléphonique avec le gestionnaire. Pour éviter un débat sur la teneur de cet appel, écrire au bailleur et conserver la preuve de réception. Une simple invitation à consulter les factures sur place ne suffirait alors pas.",
          source: {
            label: "Cass. 3e civ., 29 janv. 2026, n° 24-14.982",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000053430199",
            rule: "Pour un bail commercial soumis à l’article R. 145-36, le bailleur doit adresser au locataire qui les demande les justificatifs des charges imputées. Les tenir à sa disposition ne suffit pas."
          },
          evidence: {
            piece: 3,
            quote:
              "Je n’ai reçu ni la nouvelle grille, ni le détail des factures.",
          },
        },
        {
          title: "Quelle demande si le bailleur tarde ?",
          text: "Aucun versement de provisions n’est établi. Même en cas de paiement, fonder une demande de remboursement sur le seul retard du décompte annuel serait fragile. Le point décisif reste la preuve de la dépense et de la part exigible de la librairie.",
          source: {
            label: "Cass. 3e civ., 29 janv. 2026, n° 24-16.270",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000053430203",
            rule: "Malgré une régularisation annuelle tardive, le bailleur peut conserver les provisions à hauteur des charges exigibles dont il établit la réalité et le montant, même en justice.",
          },
        },
      ],
      work: 1,
      action:
        "Adresser au bailleur, avec copie au gestionnaire, une demande portant sur les factures, les grilles successives et le calcul propre au local 04 avant l’échange du 17 décembre.",
    },
    {
      question:
        "Le bailleur peut-il imposer la nouvelle clé de chauffage dès juillet ?",
      answer:
        "La librairie peut invoquer les 12 % de l’annexe signée. Vérifier au préalable la date du bail et de ses renouvellements pour identifier les textes applicables. Pour défendre les 15 %, le bailleur devra justifier à la fois la révision de la clé et sa date d’effet.",
      refs: [1, 2, 3],
      reasoning: [
        {
          title: "Une clé fixe ou une formule de calcul ?",
          text: "L’annexe fixe un taux précis et mentionne déjà la réserve attenante. Le bailleur pourrait toutefois soutenir qu’il a simplement appliqué une formule de révision convenue dès la signature. Il faut relire le bail complet et ses avenants.",
          source: {
            label: "Code civil, art. 1193",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041314",
            rule: "Une modification du contrat suppose l’accord des parties, sauf si la loi l’autorise.",
          },
          evidence: {
            piece: 1,
            quote:
              "La part du local 04 dans les charges de chauffage est de 12 %.",
          },
        },
        {
          title: "Quelle surface aurait changé ?",
          text: "Si l’immeuble accueille plusieurs locataires, une variation des surfaces exploitées ailleurs dans l’immeuble pourrait modifier le calcul, même à surface constante pour la librairie. L’explication donnée au téléphone ne précise ni la surface concernée ni le fait qui aurait déclenché la révision.",
          source: {
            label: "Code de commerce, art. L. 145-40-2",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000029103688",
            rule: "Dans un ensemble loué à plusieurs locataires, le bail répartit les charges en fonction des surfaces exploitées. Le bailleur doit signaler les éléments susceptibles de modifier cette répartition.",
          },
          evidence: {
            piece: 3,
            quote: "La réserve fait partie du local depuis notre arrivée.",
          },
        },
        {
          title: "Une révision à l’automne, un effet en juillet",
          text: "Le relevé applique la même clé aux cinq mois alors que la gérante situe la révision à l’automne. Une erreur de calcul remontant à juillet et un changement ultérieur de pondération appellent des justifications différentes. Il faut dater le fait invoqué et contrôler les coefficients convenus.",
          source: {
            label: "Code de commerce, art. R. 145-35",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000029704677",
            rule: "Les parties peuvent convenir de pondérations à communiquer aux locataires. Les charges des locaux vacants ou imputables à d’autres locataires ne peuvent être transférées à la librairie.",
          },
          evidence: {
            piece: 2,
            quote: "Le gestionnaire applique une part de 15 % au local 04.",
          },
        },
      ],
      work: 1,
      action:
        "Vérifier la date de conclusion ou de renouvellement du bail pour confirmer les textes applicables. Demander un calcul par période et, si rien ne justifie la hausse, une rectification de 1 200 € à 960 € sous réserve des factures.",
    },
  ],
};

const saules: DemoMatter = {
  id: "saules",
  title: "Les Saules · Réception des travaux",
  reference: "DOS-2026-004",
  client: "Résidence Les Saules",
  area: "Droit de la construction",
  court: "",
  docket: "",
  updatedAt: "2026-12-02",
  closedAt: "2026-12-02",
  summary:
    "La résidence et l’entreprise ont levé la réserve sur les éclairages B3 et B4 le 30 novembre. Le dossier est clos, mais quelle date retenir pour le départ de la garantie de parfait achèvement ?",
  pieces: [
    {
      title: "Compte rendu de la visite de réception",
      date: "2026-11-18",
      body: "Résidence Les Saules · Hall du bâtiment B\n\nLes peintures et les revêtements ont été vérifiés en présence du chef de chantier. Deux appliques restent éteintes au-dessus des boîtes aux lettres.\n\nLa réserve porte sur les emplacements B3 et B4 du plan électrique.",
    },
    {
      title: "Fiche d’intervention de l’électricien",
      date: "2026-11-23",
      body: "Résidence Les Saules · Intervention du matin\n\nUne seule applique est à remplacer dans le hall B. Le luminaire B3 est hors service. Un premier essai sur B4 n’a pas révélé de panne.\n\nMatériel commandé pour le 27 novembre.",
    },
    {
      title: "Procès-verbal de levée des réserves",
      date: "2026-11-30",
      body: "Visite du 30 novembre · Hall B\n\nL’entreprise a remplacé l’applique B3 et resserré une connexion sur B4. Les deux éclairages ont fonctionné pendant la visite.\n\nLa représentante de la résidence et le chef de chantier confirment la levée de la réserve et signent le présent procès-verbal.",
    },
  ],
  works: [
    {
      title: "Compte rendu de clôture",
      date: "2026-12-02",
      body: "Éclairage du hall B\n\nLa réserve du 18 novembre visait B3 et B4. La fiche du 23 novembre ne prévoyait qu’un remplacement. Le procès-verbal du 30 novembre précise que l’entreprise a aussi repris une connexion sur B4. Les deux éclairages fonctionnaient lors de la visite.\n\nLe procès-verbal signé, transmis à l’avocat successeur mandaté par la résidence, permet de clore le suivi de ces reprises le 2 décembre 2026. Pour apprécier la garantie de parfait achèvement, vérifier la nature du marché et établir la date à laquelle le maître de l’ouvrage a accepté les travaux. La levée de la réserve ne fait pas repartir ce délai.\n\nEn cas de nouvelle panne, conserver un constat daté, prévenir aussitôt l’entreprise par écrit et saisir le cabinet pour vérifier les délais d’action.",
      refs: [1, 2, 3],
    },
  ],
  deadlines: [],
  requests: [
    {
      label: "Fiche d’intervention sur les appliques",
      provider: "Électricien",
      received: true,
    },
    {
      label: "Procès-verbal signé par les deux parties",
      provider: "Résidence",
      received: true,
    },
  ],
  issues: [
    {
      title: "Éclairage · Deux pannes, un remplacement",
      left: {
        piece: 1,
        quote:
          "Deux appliques restent éteintes au-dessus des boîtes aux lettres.",
      },
      right: {
        piece: 2,
        quote: "Une seule applique est à remplacer dans le hall B.",
      },
      comment:
        "Le procès-verbal du 30 novembre explique l’écart. Une nouvelle applique a été posée en B3. En B4, il a suffi de resserrer une connexion.",
    },
  ],
  questions: [
    {
      question: "La visite du 18 novembre vaut-elle réception des travaux ?",
      answer:
        "Le 18 novembre est une date plausible, mais le compte rendu seul ne permet pas de la retenir avec certitude. Il faut établir que le maître de l’ouvrage a accepté les travaux en maintenant la réserve sur B3 et B4.",
      refs: [1, 3],
      reasoning: [
        {
          title: "Qui a accepté les travaux ?",
          text: "Le titre du compte rendu, la présence du chef de chantier et la précision de la réserve plaident pour une réception. Mais le document ne précise ni qui représentait le maître de l’ouvrage ni si cette personne a déclaré accepter les travaux. Une visite de contrôle reste possible.",
          source: {
            label: "Code civil, art. 1792-6",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006443552",
            rule: "La réception suppose que le maître de l’ouvrage accepte les travaux, avec ou sans réserves, dans le respect du contradictoire.",
          },
          evidence: {
            piece: 1,
            quote:
              "La réserve porte sur les emplacements B3 et B4 du plan électrique.",
          },
        },
        {
          title: "Ce que confirme la signature du 30 novembre",
          text: "L’entreprise pourrait invoquer la levée signée pour soutenir qu’une réception avait déjà eu lieu. Le document conforte cette hypothèse, mais son objet se limite à la reprise des deux éclairages. Il ne date pas l’acceptation initiale de l’ensemble des travaux.",
          evidence: {
            piece: 3,
            quote:
              "La représentante de la résidence et le chef de chantier confirment la levée de la réserve et signent le présent procès-verbal.",
          },
        },
        {
          title: "Une réception tacite reste-t-elle possible ?",
          text: "Les pièces ne renseignent ni le paiement du prix ni la prise de possession des travaux. Il faut aussi vérifier le périmètre du marché et l’état d’avancement des travaux. Si la résidence utilisait déjà le hall avant le chantier, la poursuite de cet usage serait à elle seule insuffisante. Rechercher un acte traduisant sans ambiguïté la volonté de recevoir les travaux.",
          source: {
            label: "Cass. 3e civ., 23 mai 2024, n° 22-22.938",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000049602729",
            rule: "Dans cette affaire, le maître de l’ouvrage occupait déjà les lieux. Des finitions du marché indivisible restaient à exécuter et à payer. Ces circonstances ne permettaient pas de présumer une réception tacite (§§ 19 à 22).",
          },
        },
      ],
      work: 1,
      action:
        "Demander le procès-verbal complet du 18 novembre, les pouvoirs du représentant et les échanges avec l’entreprise. À défaut, rapprocher les règlements du marché des éléments de prise de possession.",
    },
    {
      question:
        "Si B4 retombe en panne, la levée de la réserve ferme-t-elle tout recours ?",
      answer:
        "Non. Le procès-verbal atteste que B4 fonctionnait le 30 novembre. En cas de nouvelle panne, il faudra distinguer une reprise inefficace d’un désordre nouveau et vérifier le délai écoulé depuis la réception.",
      refs: [1, 2, 3],
      reasoning: [
        {
          title: "Une réparation durable ou un essai concluant ?",
          text: "L’entreprise pourrait opposer la levée signée après le resserrage de la connexion. Or B4 était éteinte le 18 novembre et le premier essai du 23 n’a révélé aucune panne. Un défaut intermittent reste donc plausible, à vérifier avant d’attribuer la nouvelle panne à la même cause.",
          evidence: {
            piece: 2,
            quote: "Un premier essai sur B4 n’a pas révélé de panne.",
          },
        },
        {
          title: "Quel délai pour le parfait achèvement ?",
          text: "Vérifier que les éclairages relèvent des travaux de construction couverts par la garantie. Si c’est le cas et si la réception avec réserve est établie au 18 novembre, le délai d’un an court dès cette date. La levée du 30 novembre constate l’exécution des reprises et n’ouvre pas une nouvelle année de garantie. La clôture du dossier le 2 décembre ne déplace pas non plus ce point de départ.",
          source: {
            label: "Code civil, art. 1792-6",
            url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006443552",
            rule: "Pendant un an à partir de la réception, l’entrepreneur répond des désordres réservés au procès-verbal et de ceux révélés ensuite et signalés par écrit, hors usure normale ou effets de l’usage.",
          },
          evidence: {
            piece: 3,
            quote: "Les deux éclairages ont fonctionné pendant la visite.",
          },
        },
        {
          title: "Préserver les deux hypothèses",
          text: "Si la même connexion est en cause, documenter pourquoi la reprise aurait échoué malgré la levée. Si une cause distincte s’est révélée après la réception, la réserve initiale risque de ne pas la couvrir. Une notification écrite immédiate à l’entrepreneur évite de miser sur une seule qualification.",
          source: {
            label: "Cass. 3e civ., 15 avr. 2021, n° 19-25.748",
            url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000043473473",
            rule: "Pour demander réparation au titre du parfait achèvement d’un désordre révélé après réception, même une assignation délivrée dans l’année ne remplace pas la notification préalable à l’entrepreneur (§ 7).",
          },
        },
      ],
      work: 1,
      action:
        "En cas de panne, dater le constat, notifier les symptômes par écrit avec preuve de réception et proposer un examen contradictoire de B4. Vérifier aussitôt la date limite pour agir en justice sans attendre le retour de l’entreprise.",
    },
  ],
};

export const matters: DemoMatter[] = [brumes, rivage, verriere, saules];
