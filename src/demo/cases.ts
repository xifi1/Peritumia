import type { Example } from "./example";
import { matters } from "./data";

const brumes = matters.find((m) => m.id === "brumes")!;

export const cases = {
  ouverture: {
    context:
      "Ouvrez le dossier de l’Atelier des Brumes à partir de l’avis d’enrôlement reçu du greffe.",
    panels: [
      {
        label: "Avis du greffe",
        title: "Tribunal de commerce de Nantes · RG 26/05847",
        kind: "document",
        paragraphs: [
          "Demanderesse · Mobilier Solance SAS",
          "Défenderesse · *Atelier des Brumes SARL*",
          "Le greffe a reçu le 30 novembre 2026 la copie de l’assignation au fond délivrée à l’Atelier des Brumes.",
        ],
        note: "Le cabinet assiste la défenderesse. Le premier nom qui apparaît sur l’avis est celui de son adversaire.",
      },
      {
        label: "Fiche proposée",
        title: "Atelier des Brumes c. Mobilier Solance",
        kind: "fields",
        rows: [
          ["Client", "Atelier des Brumes SARL"],
          ["Adversaire", "Mobilier Solance SAS"],
          ["Juridiction", "Tribunal de commerce de Nantes"],
          ["Numéro de rôle", "*26/05847*"],
          ["Remise au greffe", "30 novembre 2026"],
        ],
        note: "La remise au greffe saisit le tribunal de commerce. L’avis établit cette remise le 30 novembre. La date de signification à l’Atelier est à relever sur l’assignation.",
        source: {
          label: "Code de procédure civile, art. 857",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000030360506",
        },
      },
    ],
    link: { label: "Ouvrir la fiche du dossier", href: "/demo#brumes" },
  },
  "recherche-globale": {
    context:
      "Retrouvez la clause de sortie du projet Rivage à partir des mots employés par Epsilon.",
    panels: [
      {
        label: "Expression exacte",
        title: "Résultats pour « récupération des données »",
        kind: "document",
        paragraphs: [
          "Courriel de reprise des négociations · 10 décembre",
          "« Pourriez-vous isoler les changements qui touchent le budget, le dépannage et la *récupération des données* en fin de contrat ? »",
        ],
        note: "Le client décrit son besoin sans employer le terme choisi dans le contrat.",
      },
      {
        label: "Termes voisins",
        title: "Réversibilité, export et restitution",
        kind: "table",
        columns: ["Document", "Passage retrouvé"],
        rows: [
          ["Version A · Clause 6", "« un *export CSV* des données »"],
          ["Note de négociation", "« identifier les données à *restituer* »"],
          [
            "Analyse du cabinet",
            "« l’article 28 ne garantit ni la *restitution* des données non personnelles ni un export CSV gratuit sous dix jours »",
          ],
        ],
        note: "Les deux projets sont restés en négociation. Seul le projet A décrit l’export CSV. L’article 28 du RGPD vise les données personnelles traitées pour le compte du client.",
        source: {
          label: "RGPD, art. 28, § 3, g)",
          url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_28",
        },
      },
    ],
    link: {
      label: "Comparer les clauses de sortie",
      href: "/demo#rivage/analyse/6",
    },
  },
  graphe: {
    context:
      "Identifiez qui détient la preuve manquante dans le litige entre l’Atelier des Brumes et Solance.",
    panels: [
      {
        label: "Dernier échange",
        title: "Nouveau le 10 décembre · Courriel de Lysandre",
        kind: "document",
        paragraphs: [
          "« Nous conservons l’exemplaire papier du bon MS-417 rapporté par le chauffeur. *Les observations du conducteur figurent au verso.* »",
        ],
        note: "La pièce n° 8 révèle l’existence d’un second exemplaire, dont le cabinet ignore encore le contenu exact.",
      },
      {
        label: "Graphe des faits",
        title: "Livraison MS-417 · Trois intervenants",
        kind: "relations",
        topic: "Réserves à la livraison",
        nodes: [
          {
            name: "Solance",
            fact: "Conteste les réserves",
            proof: 5,
            quote: brumes.issues[0].right.quote,
          },
          {
            name: "Atelier",
            fact: "Produit le bon signé",
            proof: 3,
            quote: brumes.questions[0].reasoning[3].evidence!.quote,
          },
          {
            name: "Lysandre",
            fact: "Conserve le verso",
            proof: 8,
            quote: brumes.questions[0].reasoning[2].evidence!.quote,
          },
        ],
        note: "Le transporteur est le seul à confirmer qu’il conserve les observations du conducteur.",
      },
    ],
    link: {
      label: "Lire le courriel de Lysandre",
      href: "/demo#brumes/pieces/8",
    },
  },
  adversaire: {
    context:
      "Testez la demande de l’Atelier des Brumes en vous plaçant du côté du vendeur.",
    panels: [
      {
        label: "Objection adverse",
        title: "Pourquoi communiquer une seconde fois le bon ?",
        kind: "document",
        paragraphs: [
          "« L’Atelier verse déjà le bon de livraison aux débats sous le numéro 3. Que pourrait apporter un nouvel exemplaire du même document ? »",
        ],
        note: "Objection simulée pour préparer l’audience. Solance conteste les réserves dans ses écritures.",
      },
      {
        label: "Pièces à opposer",
        title: "Deux exemplaires à distinguer",
        kind: "compare",
        left: [
          "Pièce n° 3 · Restaurant",
          "« Copie du *recto* remise par le restaurant »",
        ],
        right: [
          "Pièce n° 8 · Transporteur",
          "« Les observations du conducteur figurent au *verso*. »",
        ],
        note: "Le recto ne permet pas de savoir si le conducteur a vu les réserves avant son départ.",
      },
      {
        label: "Réponse préparée",
        title: "Observations pour l’Atelier des Brumes",
        kind: "document",
        paragraphs: [
          "La copie produite par l’Atelier ne comporte qu’une face. Lysandre confirme que son conducteur a porté des observations sur l’autre.",
          "Notre demande vise *le seul bon MS-417, recto verso*, afin que les deux parties puissent confronter leurs exemplaires.",
        ],
        note: "Si Lysandre ne remet pas volontairement le bon, l’Atelier peut en demander la production au juge déjà saisi du litige avec Solance. Le juge apprécie l’utilité du recto verso et fixe les conditions de communication.",
        source: {
          label: "Code de procédure civile, art. 138 à 141",
          url: "https://www.legifrance.gouv.fr/codes/id/LEGISCTA000006149651/",
        },
      },
    ],
    link: {
      label: "Examiner la stratégie de preuve",
      href: "/demo#brumes/assistant/1",
    },
  },
  conflits: {
    context:
      "Avant d’accepter la mission des Ateliers d’Orme, examinez un contact antérieur avec la partie adverse.",
    panels: [
      {
        label: "Rapprochement",
        title: "Une correspondance dans les consultations",
        kind: "compare",
        left: [
          "Nouvelle demande",
          "Ateliers d’Orme contre *Les Voiles de Craie* · Résiliation du bail de l’entrepôt",
        ],
        right: [
          "Premier contact · 4 juin",
          "*Les Voiles de Craie* · Entretien sur le bail de l’entrepôt, sans ouverture de dossier",
        ],
        note: "Le même nom ressort dans les deux affaires. Vérifier également l’identité du local concerné.",
      },
      {
        label: "Décision interne",
        title: "Contrôle du cabinet · 11 décembre",
        kind: "fields",
        rows: [
          ["Identité", "Même société et même entrepôt"],
          ["Contact antérieur", "Consultation sans mandat"],
          ["Responsable", "Camille Laurent"],
          ["Décision", "*Mission déclinée*"],
        ],
        note: "Le cabinet a déjà conseillé Les Voiles de Craie sur ce bail. Les informations recueillies risqueraient de favoriser la partie adverse. Camille consigne ce motif dans la fiche interne et décline la mission.",
        source: {
          label: "Code de déontologie des avocats, art. 7",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047776444",
        },
      },
    ],
  },
  bodacc: {
    context:
      "Vérifiez l’identité de la Filature de Céladon avant de reprendre son adresse dans un courrier.",
    panels: [
      {
        label: "Fiche entreprise",
        title: "Filature de Céladon · Société fictive",
        kind: "fields",
        rows: [
          ["SIREN masqué", "••• ••• 704"],
          ["Forme", "SAS"],
          ["Présidence", "Maëlle Dorive"],
          ["Siège déclaré", "*Quai des Écheveaux*, Angers"],
        ],
        note: "Le contrat mentionne encore la rue de la Navette. En pratique, rapprochez le SIREN complet de celui du registre avant d’attribuer l’annonce à cette société.",
      },
      {
        label: "Annonces BODACC",
        title: "Historique simulé des publications",
        kind: "timeline",
        events: [
          [
            "8 mars",
            "Annonce d’immatriculation",
            "Siège rue de la Navette, à Angers.",
          ],
          [
            "20 oct.",
            "Transfert de siège",
            "Nouvelle adresse quai des Écheveaux, dans la même ville.",
          ],
        ],
        note: "L’annonce du 20 octobre publie la nouvelle adresse. Pour connaître la date d’effet retenue par la société, consultez la décision de transfert.",
        source: {
          label: "Code de commerce, art. R. 123-159",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000020055512",
        },
      },
    ],
  },
  rne: {
    context:
      "Retrouvez dans les actes de la Filature de Céladon la décision qui explique son changement de siège.",
    panels: [
      {
        label: "Documents RNE",
        title: "Filature de Céladon · Documents publics simulés",
        kind: "table",
        columns: ["Dépôt", "Document", "Sélection"],
        rows: [
          ["8 mars", "Statuts constitutifs", "Écarté"],
          ["14 oct.", "Décision de transfert", "*Retenu*"],
          ["14 oct.", "Statuts mis à jour", "*Retenu*"],
        ],
        note: "Le cabinet sélectionne la décision et les statuts à jour. Sur DATA INPI, leur consultation dans « Documents associés » nécessite une connexion.",
        source: {
          label:
            "INPI · Actes et statuts disponibles dans « Documents associés »",
          url: "https://data.inpi.fr/faq",
        },
      },
      {
        label: "Aperçu de l’acte",
        title: "Décision du 12 octobre · Extrait",
        kind: "document",
        paragraphs: [
          "Le siège de la société est transféré de la rue de la Navette au quai des Écheveaux à Angers, *à compter du 12 octobre*.",
          "L’article 4 des statuts est modifié en conséquence.",
        ],
        note: "La date d’effet du transfert précède de deux jours le dépôt des documents.",
      },
      {
        label: "Pièces retenues",
        title: "Bordereau de la Filature de Céladon",
        kind: "fields",
        rows: [
          ["Pièce n° 1", "Décision de transfert du 12 octobre"],
          ["Pièce n° 2", "Statuts mis à jour · Article 4"],
          ["Provenance", "Registre national des entreprises"],
        ],
        note: "Les deux pièces restent identifiables séparément dans le dossier.",
      },
    ],
  },
  "rendez-vous": {
    context:
      "Comparez avec la gérante de La Verrière deux façons de contester la nouvelle répartition du chauffage.",
    panels: [
      {
        label: "Options",
        title: "Entretien du 9 décembre · Budget indicatif",
        kind: "compare",
        left: [
          "Démarche amiable",
          "Courrier au bailleur et examen de sa réponse. Prévoir *1 h 30* de travail et un point le 17 décembre.",
        ],
        right: [
          "Préparation contentieuse",
          "Étude des pièces et préparation d’un projet d’acte. Prévoir *6 heures* de travail sur deux semaines.",
        ],
        note: "Estimations fictives du cabinet, limitées à la préparation de chaque démarche.",
      },
      {
        label: "Fiche client",
        title: "Librairie La Verrière · Fiche de rendez-vous",
        kind: "fields",
        rows: [
          ["Choix retenu", "*Demander les justificatifs*"],
          ["Budget de travail", "1 h 30 à 120 € HT/h, soit 180 € HT"],
          ["À obtenir", "Factures et grilles successives"],
          ["Prochain point", "17 décembre avec le gestionnaire"],
        ],
        note: "Le montant de 180 € HT couvre la préparation du courrier et l’examen de la réponse. Le cabinet précise les diligences, les honoraires et les frais éventuels dans la convention écrite avec la librairie.",
        source: {
          label: "Loi du 31 décembre 1971, art. 10",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000054616333",
        },
      },
    ],
    link: {
      label: "Consulter le courrier préparé",
      href: "/demo#verriere/travaux/1",
    },
  },
  procedures: {
    context:
      "Organisez la réponse de La Verrière au gestionnaire avant le rendez-vous du 17 décembre.",
    panels: [
      {
        label: "Étapes",
        title: "Contestation des charges · Parcours du cabinet",
        kind: "timeline",
        events: [
          [
            "8 déc.",
            "Réunir les pièces",
            "Noé Martin rapproche le relevé et l’annexe signée.",
          ],
          [
            "10 déc.",
            "Préparer le courrier",
            "Noé rédige une demande de factures et de grilles de calcul.",
          ],
          [
            "17 déc.",
            "Décider de la suite",
            "Examiner les justificatifs avec la gérante et le gestionnaire.",
          ],
        ],
        note: "L’étape de décision reste ouverte tant que la gérante n’a pas examiné les justificatifs.",
      },
      {
        label: "Vue d’ensemble",
        title: "Suivi de Noé Martin · 12 décembre",
        kind: "fields",
        rows: [
          ["Projet à viser", "Demande de ventilation des charges"],
          ["Pièce reçue", "Annexe signée du bail"],
          ["En attente", "*Factures, grilles et date d’effet*"],
          [
            "Action",
            "Après visa, adresser la demande au bailleur et une copie au gestionnaire",
          ],
        ],
        note: "Le projet destiné au bailleur demande les factures, les deux grilles, les surfaces, les coefficients et la date d’effet. Le gestionnaire en recevra copie. Vérifier la date de conclusion ou de renouvellement du bail avant d’invoquer l’article R. 145-36.",
        source: {
          label: "Code de commerce, art. R. 145-36",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000029704640",
        },
      },
    ],
    link: {
      label: "Voir les justificatifs attendus",
      href: "/demo#verriere/client",
    },
  },
  travaux: {
    context:
      "Retrouvez dans le dossier de l’Atelier des Brumes le document à relire avant l’entretien avec la gérante.",
    panels: [
      {
        label: "Documents Word",
        title: "Atelier des Brumes · Trois travaux",
        kind: "table",
        columns: ["Dernière modification", "Document"],
        rows: [
          ["12 déc.", "Demande de production du bon"],
          ["12 déc.", "Courrier à l’Atelier des Brumes"],
          ["11 déc.", "Note de préparation du *rendez-vous*"],
        ],
        note: "La recherche « rendez-vous » isole la note parmi les trois documents.",
      },
      {
        label: "Note retrouvée",
        title: "Entretien du 15 décembre · Extrait",
        kind: "document",
        paragraphs: [
          "Qui a ouvert les colis et à quel moment ? Faire préciser si les éclats étaient visibles avant la mise en place.",
          "Combien de couverts ont été perdus ? Les dix autres tables ont-elles servi ?",
        ],
        note: "Ces questions permettent de documenter les conséquences concrètes pour le restaurant.",
      },
    ],
    link: {
      label: "Lire la note de préparation",
      href: "/demo#brumes/travaux/2",
    },
  },
  conclusions: {
    context:
      "Préparez pour l’Atelier des Brumes une réponse au passage où Solance nie toute réserve.",
    panels: [
      {
        label: "Passage adverse",
        title: "Conclusions du 8 décembre · Document n° 5 du dossier",
        kind: "document",
        paragraphs: [
          "« Mobilier Solance soutient que la livraison a eu lieu le *16 novembre 2026, sans réserve*. »",
        ],
        note: "Dans sa réponse, l’Atelier renvoie aux conclusions de Solance du 8 décembre et traite séparément la date de livraison et les réserves.",
      },
      {
        label: "Pièces d’appui",
        title: "Arguments à reprendre dans les écritures",
        kind: "table",
        columns: ["Point", "Réponse de l’Atelier", "Pièce"],
        rows: [
          ["16 novembre", "Date prévue à la commande", "n° 1"],
          ["Remise selon le bon", "20 novembre à 09 h 15", "n° 3"],
          ["Réserves", "Deux éclats mentionnés au recto", "n° 3"],
          ["Verso", "Conservé par le transporteur", "n° 8"],
        ],
        note: "La production du verso permettrait de discuter les observations du chauffeur.",
      },
      {
        label: "Projet Word",
        title: "Réponse à Solance · Passage révisé",
        kind: "compare",
        left: [
          "Première version",
          "Le chauffeur a reconnu les dégâts à la livraison.",
        ],
        right: [
          "Version relue",
          "Le recto daté du 20 novembre porte la mention de deux éclats (pièce n° 3). *La position du chauffeur reste à établir.*",
        ],
        note: "La nouvelle rédaction évite d’attribuer au chauffeur une déclaration que le cabinet n’a pas lue.",
      },
    ],
    link: {
      label: "Lire le projet de demande de production",
      href: "/demo#brumes/travaux/3",
    },
  },
  passation: {
    context:
      "Reprenez la négociation du projet Rivage avant le rendez-vous d’Epsilon avec Services Zêta.",
    panels: [
      {
        label: "Chronologie",
        title: "Rivage · De la première offre à la reprise des échanges",
        kind: "timeline",
        events: [
          [
            "1er juin",
            "Version A · Pièce n° 1",
            "En fin de contrat, la clause 6 du projet A prévoit un export CSV gratuit dans les dix jours suivant la demande du client.",
          ],
          [
            "15 juin",
            "Version B · Pièce n° 2",
            "Le prestataire passe directement de la clause 5 à la clause 7.",
          ],
          [
            "10 déc.",
            "Courriel · Pièce n° 3",
            "La direction des achats annonce une rencontre le 16 décembre.",
          ],
        ],
        note: "Les deux projets restent à l’état de propositions. La direction des achats attend une position pour la réunion.",
      },
      {
        label: "Passation",
        title: "Note de négociation · Question à Camille Laurent",
        kind: "fields",
        rows: [
          ["Passage", "Clause 6 à proposer"],
          ["Question", "L’export couvre-t-il aussi la migration ?"],
          [
            "Réponse",
            "La clause à proposer organise la remise des fichiers. L’assistance à leur migration reste à définir et à chiffrer.",
          ],
          ["En attente", "*Devis de migration de Zêta*"],
        ],
        note: "La personne qui reprend le dossier sait quelle prestation faire préciser avant le 16 décembre.",
      },
    ],
    link: {
      label: "Parcourir la chronologie de Rivage",
      href: "/demo#rivage/chronologie",
    },
  },
  faits: {
    context:
      "Dans le dossier Les Saules, vérifiez si les deux appliques du hall ont été remplacées.",
    panels: [
      {
        label: "Versions des faits",
        title: "Hall B · Des constatations différentes",
        kind: "compare",
        left: [
          "18 novembre · Visite",
          "« *Deux appliques* restent éteintes au-dessus des boîtes aux lettres. »",
        ],
        right: [
          "23 novembre · Électricien",
          "« *Une seule applique* est à remplacer dans le hall B. »",
        ],
        note: "La première pièce décrit le symptôme. La seconde précise le matériel à commander.",
      },
      {
        label: "Fait vérifié",
        title: "Chronologie du 30 novembre · Pièce n° 3",
        kind: "document",
        paragraphs: [
          "« L’entreprise a remplacé l’applique B3 et resserré une connexion sur B4. Les deux éclairages ont fonctionné pendant la visite. »",
          "Fait retenu · *Deux interventions, un seul remplacement.*",
        ],
        note: "Le procès-verbal permet de préciser la réparation effectuée à chaque emplacement.",
      },
    ],
    link: {
      label: "Comparer les deux constats",
      href: "/demo#saules/analyse/1",
    },
  },
  cloture: {
    context:
      "Consultez les vérifications faites à la clôture du dossier Les Saules avant d’envisager sa réouverture.",
    panels: [
      {
        label: "Bilan de clôture",
        title: "Les Saules · 2 décembre 2026",
        kind: "fields",
        rows: [
          ["Fiche d’intervention", "Reçue de l’électricien"],
          [
            "Procès-verbal signé",
            "Transmis à l’avocat successeur mandaté par la résidence",
          ],
          ["Échéances inscrites à l’agenda", "Aucune"],
          ["Suivi des reprises", "*Clos le 2 décembre*"],
        ],
        note: "Le procès-verbal du 30 novembre constate la levée de la réserve B3/B4. Pour calculer l’année de parfait achèvement, il faut établir la date à laquelle le maître de l’ouvrage a accepté les travaux.",
        source: {
          label: "Code civil, art. 1792-6",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006443552",
        },
      },
      {
        label: "Nouvelle demande",
        title: "Hypothèse de réouverture · Panne sur B4",
        kind: "timeline",
        events: [
          ["23 nov.", "Premier essai", "Aucune panne observée sur B4."],
          [
            "30 nov.",
            "Connexion resserrée",
            "L’éclairage fonctionne pendant la visite.",
          ],
          [
            "À vérifier",
            "Nouvel incident",
            "Dater le constat, notifier par écrit la nouvelle panne à l’entrepreneur et vérifier aussitôt le délai pour agir.",
          ],
        ],
        note: "La consultation de l’historique laisse le dossier clos. La nouvelle panne est une hypothèse de travail.",
      },
    ],
    link: {
      label: "Lire le compte rendu de clôture",
      href: "/demo#saules/travaux/1",
    },
  },
  ocr: {
    context:
      "Vérifiez sur l’annexe scannée de La Verrière le pourcentage de chauffage attribué à la librairie.",
    panels: [
      {
        label: "Premier passage",
        title: "Annexe au bail · Page 1",
        kind: "compare",
        left: [
          "Extrait du document",
          "La part du local 04 dans les charges de chauffage est de *12 %*.",
        ],
        right: [
          "Lecture automatique simulée",
          "La part du local 04 dans les charges de chauffage est de *I2 %*.",
        ],
        note: "Le premier caractère a été lu comme un I majuscule, ce qui empêche de retrouver le taux en recherchant « 12 % ».",
      },
      {
        label: "Nouvelle lecture",
        title: "Reconnaissance locale en français",
        kind: "document",
        paragraphs: [
          "« La librairie occupe le rez-de-chaussée et la réserve attenante. La part du local 04 dans les charges de chauffage est de *12 %*. »",
        ],
        note: "La nouvelle lecture de cette page permet de retrouver le taux et de vérifier le passage sur la pièce originale.",
      },
    ],
    link: {
      label: "Vérifier l’annexe signée",
      href: "/demo#verriere/pieces/1",
    },
  },
  bordereau: {
    context:
      "Retrouvez la première mention de la réversibilité dans le projet Rivage et situez-la dans le bordereau.",
    panels: [
      {
        label: "Recherche",
        title: "« export CSV » · Un résultat dans les pièces",
        kind: "document",
        paragraphs: [
          "Pièce n° 1 · Version A · Page 1, clause 6",
          "« À la fin du contrat, le prestataire remet gratuitement un *export CSV* des données dans les dix jours suivant la demande du client. »",
        ],
        note: "Seul le projet A contient cette clause. La liste ci-dessous est l’inventaire de travail de la négociation.",
      },
      {
        label: "Bordereau Word",
        title: "Projet Rivage · Liste des pièces",
        kind: "table",
        columns: ["N°", "Date", "Libellé"],
        rows: [
          ["1", "01/06/2026", "*Version A* · Projet initial"],
          ["2", "15/06/2026", "Version B · Proposition du prestataire"],
          ["3", "10/12/2026", "Courriel de reprise des négociations"],
        ],
        note: "Le numéro de la pièce reste le même dans le résultat de recherche et dans le bordereau.",
      },
    ],
    link: {
      label: "Voir les pièces du projet Rivage",
      href: "/demo#rivage/pieces",
    },
  },
  courriels: {
    context:
      "Dans le dossier Studio Garance, repérez le même plan reçu par courriel puis dans un échange e-Barreau.",
    panels: [
      {
        label: "Deux envois",
        title: "Studio Garance · Réaménagement de la galerie",
        kind: "compare",
        left: [
          "2 décembre · Courriel .eml",
          "Le client joint le plan.pdf de la galerie et deux photographies.",
        ],
        right: [
          "4 décembre · Archive e-Barreau",
          "Le confrère transmet ses écritures et le même plan, renommé annexe-A.pdf.",
        ],
        note: "Les noms des fichiers diffèrent, mais le contenu des deux plans est identique.",
      },
      {
        label: "Classement",
        title: "Pièces jointes retenues au bordereau",
        kind: "table",
        columns: ["N°", "Libellé", "Origine"],
        rows: [
          ["1", "*Plan de la galerie*", "Courriel et e-Barreau"],
          ["2", "Photographie de l’entrée", "Courriel"],
          ["3", "Photographie du passage", "Courriel"],
        ],
        note: "Le plan et les photos ont chacun leur numéro. Le courriel du client et le message du confrère restent classés séparément. Avant toute production d’une correspondance, le cabinet vérifie sa confidentialité.",
        source: {
          label: "Loi du 31 décembre 1971, art. 66-5",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023780802",
        },
      },
    ],
  },
  tampon: {
    context:
      "Choisissez où apposer le numéro de pièce sur la copie du plan de la galerie du Studio Garance.",
    panels: [
      {
        label: "En haut à droite",
        title: "Plan de la galerie · Aperçu de la copie",
        kind: "stamp",
        position: "top",
        note: "Le tampon recouvre l’indice C qui identifie la révision du plan. Essayez la marge en bas à gauche.",
      },
      {
        label: "En bas à gauche",
        title: "Plan de la galerie · Aperçu de la copie",
        kind: "stamp",
        position: "bottom",
        note: "La copie porte le numéro du bordereau. Le cabinet peut toujours consulter le plan sans tampon.",
      },
    ],
  },
  plaidoirie: {
    context:
      "Préparez le dossier de plaidoirie du Studio Garance en séparant les pièces communiquées de la note interne.",
    panels: [
      {
        label: "Page de garde",
        title: "Studio Garance c. Galerie des Sables",
        kind: "document",
        paragraphs: [
          "Tribunal judiciaire d’Angers · RG 26/DÉMO",
          "Audience du 11 décembre 2026",
          "Pour le Studio Garance · *Conclusions en défense du 9 décembre, version 3*",
        ],
        note: "Le cabinet vérifie que la version 3 correspond aux dernières conclusions notifiées à l’adversaire et remises au tribunal, et que la galerie a eu le temps d’y répondre.",
        source: {
          label: "Code de procédure civile, art. 15",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410108",
        },
      },
      {
        label: "Ordre des pièces",
        title: "Après les écritures · Pièces communiquées",
        kind: "table",
        columns: ["Ordre", "Document", "Statut"],
        rows: [
          ["1", "Plan de la galerie · Indice C", "Inclus"],
          ["2", "Photographie de l’entrée", "Incluse"],
          ["3", "Photographie du passage", "Incluse"],
          ["—", "Note de stratégie", "*Exclue*"],
        ],
        note: "Le cabinet vérifie que la galerie a reçu en temps utile les trois pièces invoquées, puis les classe dans l’ordre du bordereau. La note de stratégie reste interne.",
        source: {
          label: "Code de procédure civile, art. 132",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000021450408",
        },
      },
    ],
  },
  audience: {
    context:
      "Après le renvoi de l’affaire Studio Garance, informez le client et vérifiez la prochaine date.",
    panels: [
      {
        label: "Notes d’audience",
        title: "Studio Garance · Audience du 11 décembre",
        kind: "fields",
        rows: [
          ["Discussion", "Largeur du passage côté cour"],
          ["Pièce demandée", "Plan coté de la galerie"],
          ["Résultat", "*Renvoi au 22 janvier 2027*"],
        ],
        note: "La date d’audience et la date souhaitée pour recevoir le plan doivent être distinguées.",
      },
      {
        label: "Compte rendu",
        title: "Projet de courrier au Studio Garance",
        kind: "document",
        paragraphs: [
          "Madame,",
          "L’affaire a été renvoyée au 22 janvier. Le tribunal souhaite disposer d’un plan indiquant la largeur du passage côté cour.",
          "Pourriez-vous nous transmettre un exemplaire coté *avant le 8 janvier* afin que nous puissions le vérifier ensemble ?",
        ],
        note: "Le courrier distingue la demande du tribunal du calendrier de travail proposé par le cabinet.",
      },
      {
        label: "Agenda",
        title: "Échéances de janvier · Noé Martin",
        kind: "timeline",
        events: [
          [
            "8 janv.",
            "Suivi interne",
            "Vérifier la réception du plan coté et relancer le studio si nécessaire.",
          ],
          [
            "22 janv.",
            "Audience de renvoi",
            "Date annoncée à l’audience du 11 décembre, à vérifier sur l’avis de renvoi du greffe.",
          ],
        ],
        note: "Noé Martin suit les deux dates. Seul le 22 janvier correspond à une audience.",
      },
    ],
  },
  citations: {
    context:
      "Contrôlez les renvois dans un brouillon de l’Atelier des Brumes avant de figer les écritures.",
    panels: [
      {
        label: "Renvois repérés",
        title: "Brouillon de réponse · Trois références",
        kind: "table",
        columns: ["Renvoi", "Passage", "Contrôle"],
        rows: [
          ["Pièce n° 3", "Bon de livraison", "Retrouvée"],
          ["Pièce n° 9", "Courriel de Lysandre", "*Absente*"],
          [
            "Pièce adverse n° 3",
            "Décompte du fournisseur",
            "Bordereau adverse",
          ],
        ],
        note: "Le dossier contient huit pièces numérotées par le cabinet. Pour la pièce adverse n° 3, contrôler le numéro sur le bordereau de Solance puis le contenu sur la copie communiquée.",
      },
      {
        label: "Passage corrigé",
        title: "Vérification du courriel du 10 décembre",
        kind: "compare",
        left: [
          "Brouillon",
          "Le transporteur conserve le bon du chauffeur (*pièce n° 9*).",
        ],
        right: [
          "Après relecture",
          "Transports Lysandre confirme détenir l’exemplaire du chauffeur (*pièce n° 8*).",
        ],
        note: "Le rédacteur a rapproché la date, l’expéditeur et le contenu du message avant de corriger le renvoi.",
      },
    ],
    link: { label: "Vérifier la pièce n° 8", href: "/demo#brumes/pieces/8" },
  },
} satisfies Record<string, Example>;
