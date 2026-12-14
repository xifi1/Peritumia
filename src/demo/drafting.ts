import { fillClause } from "../../shared/clauses";
import type { Example } from "./example";

// Use the same field substitution as the editor, with fixed fictional values.
const handover =
  "À la fin du contrat, {{Prestataire}} remet à {{Client}}, sans surcoût et par un canal sécurisé, un export {{Format}} des données du client accompagné d’une description des champs, dans les {{Délai}} suivant la demande du client. Si le prestataire traite des données personnelles pour le compte du client, celui-ci choisit, à la fin de la prestation de traitement, entre leur restitution dans l’export et leur effacement sans restitution. Le prestataire détruit les copies existantes de ces données personnelles, sauf si le droit de l’Union ou d’un État membre en impose la conservation.";
const contract = new Map([
  ["Prestataire", "Services Zêta"],
  ["Client", "Epsilon"],
  ["Format", "CSV"],
  ["Délai", "dix jours"],
]);
const completedHandover = fillClause(handover, contract);

export const drafting = {
  projet: {
    context:
      "Pour l’Atelier des Brumes, demandez au tribunal déjà saisi du litige de paiement la production du bon conservé par le transporteur.",
    panels: [
      {
        kind: "fields",
        label: "Consigne",
        title: "Demande de production · RG 26/05847",
        rows: [
          ["Pour", "Atelier des Brumes, défenderesse"],
          ["Destinataire", "Tribunal de commerce de Nantes"],
          [
            "Objet",
            "Obtenir le recto et le verso de l’exemplaire du chauffeur",
          ],
          ["Repères internes", "Documents n° 3, 5, 7 et 8"],
        ],
        note: "Les numéros du dossier servent ici à préparer le projet. Avant communication, rapprocher les renvois du bordereau des pièces effectivement produites.",
      },
      {
        kind: "table",
        label: "Plan",
        title: "Moyens à développer",
        columns: ["Point", "Élément du dossier", "N° interne"],
        rows: [
          ["Instance en cours", "Avis d’enrôlement du 30 novembre", "7"],
          [
            "Remise contestée",
            "Solance invoque le 16 novembre et une remise sans réserve. Le recto daté du 20 mentionne deux plateaux endommagés.",
            "5 et 3",
          ],
          [
            "Intérêt du verso",
            "Lysandre signale des observations au verso. Leur contenu reste à vérifier.",
            "8",
          ],
        ],
        note: "L’article 138 du code de procédure civile permet à une partie de demander au juge de l’instance une pièce détenue par un tiers, ici Transports Lysandre.",
        source: {
          label: "Code de procédure civile, art. 138",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410261",
        },
      },
      {
        kind: "document",
        label: "Projet",
        title: "Sur la production du bon MS-417",
        paragraphs: [
          "Transports Lysandre confirme détenir l’exemplaire du chauffeur, dont le verso comporte ses observations (pièce n° 8).",
          "Seul ce bon est sollicité. Sa communication permettra de *confronter les mentions des deux exemplaires* et de discuter la date et les conditions de la remise.",
        ],
        note: "Le cabinet propose les destinataires et le délai. Si le juge fait droit à la demande, il fixe les modalités de la production.",
        source: {
          label: "Code de procédure civile, art. 139",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410262",
        },
      },
    ],
    link: {
      label: "Lire la demande au tribunal",
      href: "/demo#brumes/travaux/3",
    },
  },
  editeur: {
    context:
      "Dans le courrier de La Verrière, retrouvez le passage annoté par le cabinet et sa nouvelle rédaction.",
    panels: [
      {
        kind: "document",
        label: "Sélection",
        title: "Demande au bailleur · Projet de courrier",
        paragraphs: [
          "La librairie conteste la clé de 15 % appliquée de juillet à novembre.",
          "Nous vous remercions de *justifier le montant demandé* avant notre rendez-vous.",
        ],
        note: "Commentaire de Noé Martin — Quels documents permettront à la gérante de refaire le calcul ?",
      },
      {
        kind: "document",
        label: "Après révision",
        title: "Demande de ventilation des charges",
        paragraphs: [
          "En vue de l’échange du 17 décembre, nous vous prions de nous adresser *les factures de chauffage, les deux grilles successives, le détail des surfaces et coefficients retenus* ainsi que la date d’effet du changement.",
          "À défaut de justification de la nouvelle clé, nous vous demandons de rectifier le relevé sur la base de 12 %.",
        ],
        note: "L’annexe signée fixe la quote-part à 12 %. Relire le bail et ses avenants pour vérifier si une formule convenue autorise une révision et à quelle date elle s’appliquerait.",
      },
    ],
    link: {
      label: "Relire le courrier complet",
      href: "/demo#verriere/travaux/1",
    },
  },
  revision: {
    context:
      "Dans le dossier Les Saules, vérifiez si le compte rendu attribue à la visite du 18 novembre une portée que les pièces confirment.",
    panels: [
      {
        kind: "compare",
        label: "Révision",
        title: "Compte rendu de clôture · Réception",
        left: [
          "Brouillon",
          "La résidence a *réceptionné les travaux* le 18 novembre avec une réserve sur deux appliques.",
        ],
        right: [
          "Proposition",
          "Le compte rendu du 18 novembre *mentionne une réserve* sur B3 et B4. La date d’acceptation des travaux reste à établir.",
        ],
        note: "La proposition distingue la date de visite de celle de l’acceptation des travaux.",
      },
      {
        kind: "fields",
        label: "Vérification",
        title: "Portée des documents",
        rows: [
          [
            "18 novembre",
            "La pièce n° 1 localise la réserve sur le plan électrique.",
          ],
          ["30 novembre", "La pièce n° 3 constate la levée de la réserve."],
          [
            "À obtenir",
            "Le procès-verbal du 18 novembre, s’il existe, et les éléments montrant qui pouvait accepter les travaux pour la résidence.",
          ],
        ],
        note: "La garantie de parfait achèvement court un an à partir de la réception. Pour la dater, rechercher quand le maître de l’ouvrage a accepté les travaux, avec ou sans réserves. La levée signée le 30 novembre atteste la reprise des deux éclairages.",
        source: {
          label: "Code civil, art. 1792-6",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006443552",
        },
      },
    ],
    link: {
      label: "Examiner la question de la réception",
      href: "/demo#saules/assistant/1",
    },
  },
  versions: {
    context:
      "Retrouvez pourquoi le cabinet a modifié la question adressée à la gérante de l’Atelier des Brumes.",
    panels: [
      {
        kind: "timeline",
        label: "Historique",
        title: "Courrier au restaurant · Deux versions",
        events: [
          [
            "11 déc.",
            "Version 1",
            "Demande de photographies et de justificatifs.",
          ],
          [
            "12 déc.",
            "Version 2",
            "Ajout de questions sur ce que le chauffeur a lu ou dit lors de la remise et sur les témoins présents.",
          ],
        ],
        note: "Les deux versions restent consultables. La plus récente est le projet du 12 décembre.",
      },
      {
        kind: "compare",
        label: "Comparer",
        title: "Paragraphe d’ouverture",
        left: [
          "Version 1",
          "Quand avez-vous constaté les dégâts sur les plateaux ?",
        ],
        right: [
          "Version 2",
          "Votre copie mentionne deux éclats. *Le chauffeur a-t-il lu ou commenté cette mention avant de repartir ? Qui pourrait en témoigner ?*",
        ],
        note: "Pour un éventuel recours contre Lysandre, rechercher si le transporteur a accepté les réserves lors de la remise et si une protestation motivée lui a été notifiée. La simple présence du chauffeur ne tranche pas ces questions.",
        source: {
          label:
            "Cass. com., 3 janvier 1978, n° 76-14.269 · Acceptation des réserves",
          url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000007000400",
        },
      },
    ],
    link: { label: "Lire la dernière version", href: "/demo#brumes/travaux/1" },
  },
  negociation: {
    context:
      "Pour le projet Rivage, préparez la réponse à Services Zêta sur la durée d’une panne bloquante.",
    panels: [
      {
        kind: "compare",
        label: "Positions",
        title: "Clause 3 · Assistance",
        left: [
          "Projet A",
          "Intervention sous *huit heures ouvrées* après le signalement.",
        ],
        right: [
          "Projet B",
          "Intervention sous *quarante-huit heures ouvrées* après le signalement.",
        ],
        note: "Aucune version ne dit quand Epsilon pourra de nouveau utiliser le logiciel.",
      },
      {
        kind: "fields",
        label: "Note interne",
        title: "Réunion du 16 décembre · Arbitrage d’Epsilon",
        rows: [
          ["À demander", "Quelle interruption l’équipe peut-elle absorber ?"],
          [
            "Position proposée",
            "Commencer le diagnostic sous huit heures ouvrées et permettre la reprise de l’activité sous vingt-quatre heures ouvrées.",
          ],
          [
            "Point à discuter",
            "Une solution temporaire permettrait-elle de reprendre les opérations ?",
          ],
        ],
        note: "Ces questions sont réservées au client et à son conseil.",
      },
      {
        kind: "choice",
        label: "Réponse",
        title: "Contre-proposition dans Word · Révision à relire",
        question: "Quelle variante soumettre à l’accord d’Epsilon ?",
        options: [
          [
            "Position du cabinet",
            "En cas d’incident bloquant, le prestataire commence le diagnostic dans les huit heures ouvrées suivant le signalement. Il *rétablit le service* dans les vingt-quatre heures ouvrées suivant ce même signalement.",
          ],
          [
            "Repli",
            "En cas d’incident bloquant, le prestataire commence le diagnostic dans les huit heures ouvrées suivant le signalement. Dans les vingt-quatre heures ouvrées suivant ce même signalement, il rétablit le service *ou fournit une solution de contournement* permettant la reprise de l’activité.",
          ],
        ],
        note: "Précisez les horaires et le canal de signalement. La révision reste un projet. Pour engager irrévocablement Epsilon par une offre, son avocat doit obtenir une autorisation spéciale écrite.",
        source: {
          label: "Code de déontologie des avocats, art. 8 · Mandat",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000047776446",
        },
      },
    ],
    link: {
      label: "Consulter la note de négociation",
      href: "/demo#rivage/travaux/1",
    },
  },
  regles: {
    context:
      "Comparez le préavis qu’Epsilon devrait respecter pour mettre fin au contrat à son échéance aux consignes de négociation du cabinet.",
    panels: [
      {
        kind: "table",
        label: "Règle interne",
        title: "Contrats de maintenance · Côté client",
        columns: ["Position", "Préavis", "Décision"],
        rows: [
          ["Cible", "30 jours", "Conserver la rédaction initiale"],
          ["Repli", "60 jours", "Obtenir l’accord du client"],
          ["Au-delà", "Plus de 60 jours", "Soumettre une dérogation"],
        ],
        note: "Le cabinet propose ces seuils pour négocier cette clause de fin de contrat à l’échéance. Le client peut accepter ou refuser le repli.",
      },
      {
        kind: "fields",
        label: "Écart",
        title: "Version B · Clause 5",
        rows: [
          ["Proposition de Zêta", "*90 jours* avant l’échéance"],
          ["Position de départ", "30 jours dans la version A"],
          ["Statut", "Dérogation à examiner"],
          [
            "Réponse proposée",
            "Revenir au préavis initial pour préserver le temps de décision d’Epsilon.",
          ],
        ],
        note: "Les deux projets restent ouverts à la négociation.",
      },
    ],
    link: {
      label: "Comparer les deux préavis",
      href: "/demo#rivage/analyse/5",
    },
  },
  coherence: {
    context:
      "Avant de transmettre un projet Rivage, vérifiez où mène le renvoi aux conditions de restitution des données.",
    panels: [
      {
        kind: "document",
        label: "Passage",
        title: "Projet de travail · Fin du contrat",
        paragraphs: [
          "À l’échéance, le prestataire organise la restitution des données selon les modalités prévues *à l’article 6*.",
          "Article 7 · Confidentialité et droit applicable",
        ],
        note: "Le renvoi a été ajouté dans ce brouillon. La version A contient une clause 6 de réversibilité. Dans la version B de Zêta, la clause 7 suit immédiatement la clause 5.",
      },
      {
        kind: "fields",
        label: "Contrôle",
        title: "Renvoi sans cible",
        rows: [
          ["Passage", "Fin du contrat, dernier alinéa"],
          ["Cible recherchée", "Article 6 · Réversibilité"],
          ["Constat", "Clause absente du projet B"],
          [
            "Correction proposée",
            "Réintroduire les modalités de sortie avant de confirmer le renvoi.",
          ],
        ],
        note: "Renuméroter l’article 7 laisserait la restitution sans modalités précises.",
      },
    ],
    link: { label: "Voir la clause manquante", href: "/demo#rivage/analyse/6" },
  },
  visa: {
    context:
      "Suivez la relecture du projet de demande de l’Atelier des Brumes avant toute communication au tribunal.",
    panels: [
      {
        kind: "fields",
        label: "Relecture",
        title: "Demande de production · Version 1",
        rows: [
          ["Rédaction", "Camille Laurent"],
          ["Relecture", "Noé Martin"],
          ["Passage soumis", "Ordonner la communication du bon de livraison."],
          [
            "Avis",
            "À corriger. Identifier le détenteur du bon et préciser les faces à produire.",
          ],
        ],
        note: "L’article 11 du code de procédure civile permet au juge d’ordonner, à la demande d’une partie et en l’absence d’empêchement légitime, la production d’un document détenu par un tiers.",
        source: {
          label: "Code de procédure civile, art. 11 · Production par un tiers",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410104",
        },
      },
      {
        kind: "document",
        label: "Nouvelle version",
        title: "Version 2 · Visa à recueillir",
        paragraphs: [
          "Ordonner à *Transports Lysandre*, sauf empêchement légitime, de communiquer aux conseils des deux parties une copie lisible et intégrale, *recto verso*, du bon MS-417 relatif à la livraison Angers – Nantes de novembre 2026, avec ses annotations et signatures, dans les quinze jours de la notification de la décision.",
        ],
        note: "Le cabinet doit encore valider ce projet. Les quinze jours sont le délai qu’il demande au juge de fixer pour cette pièce.",
        source: {
          label:
            "Code de procédure civile, art. 139 · Modalités fixées par le juge",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410262",
        },
      },
    ],
    link: {
      label: "Vérifier le courriel de Lysandre",
      href: "/demo#brumes/pieces/8",
    },
  },
  relecture: {
    context:
      "Dans le dossier La Verrière, documentez la référence qui justifie la demande d’envoi des factures.",
    panels: [
      {
        kind: "document",
        label: "Passage",
        title: "Courrier du 10 décembre · Justificatifs",
        paragraphs: [
          "En vue de l’échange du 17 décembre, nous vous prions de *nous adresser les factures de chauffage*, les deux grilles successives, le détail des surfaces et coefficients retenus ainsi que la date d’effet du changement.",
        ],
        note: "Le bailleur pourrait-il se limiter à proposer une consultation sur place ?",
        source: {
          label: "Code de commerce, art. R. 145-36 · Justificatifs des charges",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000029704640",
        },
      },
      {
        kind: "fields",
        label: "Source relue",
        title: "Fiche de relecture · Charges locatives",
        rows: [
          ["Référence", "Cass. 3e civ., 29 janvier 2026, n° 24-14.982"],
          ["Passage contrôlé", "Paragraphes 9 et 12"],
          ["Relecture", "Noé Martin · 10 décembre 2026"],
          [
            "Conclusion",
            "À la demande de la locataire, le bailleur doit lui adresser les justificatifs des charges imputées. Une consultation sur place ne suffit pas.",
          ],
        ],
        note: "Vérifier que le bail a été conclu ou renouvelé à compter du 5 novembre 2014 pour appliquer l’article R. 145-36. La date de l’annexe ne suffit pas. L’arrêt ne fixe pas la quote-part de la librairie.",
        source: {
          label: "Cass. 3e civ., 29 janvier 2026, n° 24-14.982, § 9 et 12",
          url: "https://www.legifrance.gouv.fr/juri/id/JURITEXT000053430199",
        },
      },
    ],
    link: {
      label: "Retrouver l’arrêt dans l’analyse",
      href: "/demo#verriere/assistant/1",
    },
  },
  modeles: {
    context:
      "Préparez une note de plaidoirie pour l’Atelier des Brumes à partir de la trame du cabinet.",
    panels: [
      {
        kind: "fields",
        label: "Champs",
        title: "Note de plaidoirie · Contentieux",
        rows: [
          ["Affaire et audience", "RG 26/05847 · Date à confirmer"],
          [
            "Position défendue",
            "Obtenir le bon complet avant de discuter les réserves.",
          ],
          [
            "Faits décisifs",
            "Solance invoque une livraison sans réserve. D’après le courriel de Lysandre, le chauffeur a annoté le verso.",
          ],
          ["Objection", "Le restaurant dispose déjà d’une copie."],
        ],
        note: "La date reste à confirmer. Le calendrier du cabinet mentionne un rendez-vous et une relecture interne.",
      },
      {
        kind: "document",
        label: "Note préparée",
        title: "Développement et réponses",
        paragraphs: [
          "La pièce n° 3 est la copie du recto du restaurant. D’après la pièce n° 8, le transporteur conserve l’exemplaire du chauffeur, qui porte ses observations au verso.",
          "Si Solance fait valoir que nous détenons déjà la pièce, *montrer le recto et lire le courriel du transporteur* (pièce n° 8).",
          "Demander la communication des deux faces du seul bon MS-417.",
        ],
        note: "La note associe l’objection attendue aux deux pièces à présenter.",
      },
    ],
    link: {
      label: "Explorer la trame de plaidoirie",
      href: "/demo#modeles/note-plaidoirie",
    },
  },
  entete: {
    context:
      "Personnalisez une trame de demande de justificatifs pour la librairie La Verrière.",
    panels: [
      {
        kind: "fields",
        label: "Trame",
        title: "Cabinet des Alizés · Courrier de gestion",
        rows: [
          ["Papier à en-tête", "Cabinet des Alizés · Correspondance.dotx"],
          ["Client", "Librairie La Verrière"],
          ["Local", "Immeuble des Ormes · Local 04"],
          ["Période", "Juillet à novembre 2026"],
          ["Pièce reçue", "Annexe au bail signée, pièce n° 1"],
          [
            "Pièces à obtenir",
            "Factures de chauffage et grilles de répartition",
          ],
        ],
        note: "Le cabinet conserve son en-tête et remplit les champs propres au dossier.",
      },
      {
        kind: "document",
        label: "Aperçu Word",
        title: "Cabinet des Alizés",
        paragraphs: [
          "Librairie La Verrière · Immeuble des Ormes · Local 04",
          "Madame, Monsieur,",
          "Pour la période de *juillet à novembre 2026*, merci de nous transmettre les justificatifs de chauffage et le calcul de la quote-part du local 04.",
          "Le cabinet",
        ],
        note: "Cet extrait illustre la génération du courrier à partir des champs renseignés, sans requête IA.",
      },
    ],
    link: {
      label: "Vérifier l’annexe du bail",
      href: "/demo#verriere/pieces/1",
    },
  },
  memoire: {
    context:
      "Préparez un extrait de méthode pour la mémoire du cabinet et repérez les détails qui permettraient de reconnaître le dossier Les Saules.",
    panels: [
      {
        kind: "compare",
        label: "Retrait des identifiants",
        title: "Extrait du compte rendu de clôture",
        left: [
          "Source interne",
          "Le procès-verbal du 30 novembre précise que l’entreprise a aussi repris une connexion sur B4.",
        ],
        right: [
          "Extrait proposé",
          "Le procès-verbal de levée des réserves précise que l’entreprise a aussi repris une connexion sur *le second équipement*.",
        ],
        note: "La date et le repère du plan ont été retirés. La fiche reste reliée au dossier source. Pour réutiliser la méthode dans une autre affaire, rédiger une consigne générale et écarter les détails qui permettraient de reconnaître le client.",
      },
      {
        kind: "fields",
        label: "Fiche mémoire",
        title: "Travaux · Vérification de reprises partielles",
        rows: [
          ["Source interne", "Les Saules · Compte rendu du 2 décembre"],
          ["Mots-clés", "Réserves, reprises, équipement"],
          [
            "À réutiliser",
            "Pour chaque équipement, rapprocher la réserve initiale de l’intervention réalisée et de l’essai final.",
          ],
        ],
        note: "La référence au dossier permet aux membres habilités du cabinet de retrouver la pièce couverte par le secret professionnel.",
        source: {
          label: "Loi du 31 décembre 1971, art. 66-5 · Secret professionnel",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023780802",
        },
      },
    ],
    link: {
      label: "Lire le compte rendu source",
      href: "/demo#saules/travaux/1",
    },
  },
  clausier: {
    context:
      "Pour Rivage, adaptez une variante du clausier à la restitution des données d’Epsilon.",
    panels: [
      {
        kind: "compare",
        label: "Révisions",
        title: "Réversibilité · Variante côté client",
        left: [
          "Révision 1",
          "À la fin du contrat, {{Prestataire}} remet à {{Client}} un export {{Format}} sur demande.",
        ],
        right: ["Révision 2", handover],
        note: "La deuxième rédaction précise le délai, le coût et le mode de transmission de l’export. Elle réserve au client le choix du sort des données personnelles traitées pour son compte.",
      },
      {
        kind: "clause",
        label: "Insertion",
        title: "Clause 6 proposée · Restitution",
        template: handover,
        fields: Array.from(contract),
        note: "Epsilon et Zêta négocient le format et le délai de l’export. Si Zêta agit comme sous-traitant pour les données personnelles, cette clause de sortie complète les autres stipulations requises par l’article 28 du RGPD.",
        source: {
          label: "RGPD, art. 28, § 3, g) · Fin de la sous-traitance",
          url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_28",
        },
      },
    ],
    link: {
      label: "Lire l’analyse de la réversibilité",
      href: "/demo#rivage/assistant/2",
    },
  },
  assemblage: {
    context:
      "Pour Rivage, examinez une proposition de contrat réunissant trois clauses du cabinet.",
    panels: [
      {
        kind: "table",
        label: "Sélection",
        title: "Contrat de prestation · Clauses retenues",
        columns: ["Clause", "Révision", "Objet"],
        rows: [
          ["Recette", "3", "Vérifier la livraison"],
          ["Facturation", "1", "Isoler la migration"],
          ["Réversibilité", "2", "Récupérer les données"],
        ],
        note: "La sélection conserve les numéros de révision des trois clauses publiées.",
      },
      {
        kind: "fields",
        label: "Champs communs",
        title: "Valeurs du projet Rivage",
        rows: Array.from(contract),
        note: "Les mêmes noms de parties alimentent les trois clauses.",
      },
      {
        kind: "document",
        label: "Contrat",
        title: "Projet à négocier · Extraits",
        paragraphs: [
          fillClause(
            "Recette · {{Client}} et {{Prestataire}} consignent les résultats de leurs essais dans un procès-verbal commun.",
            contract,
          ),
          fillClause(
            "Facturation · {{Prestataire}} soumet à {{Client}} un devis distinct pour l’assistance à l’intégration des données dans un autre logiciel. La remise de l’export prévu à la clause de réversibilité est incluse dans le forfait.",
            contract,
          ),
          "Réversibilité · " + completedHandover,
        ],
        note: "Ces extraits constituent une contre-proposition. Les pièces du dossier ne montrent aucun accord de Zêta et d’Epsilon sur son contenu.",
        source: {
          label: "Code civil, art. 1113 · Offre et acceptation",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032040896",
        },
      },
    ],
    link: {
      label: "Consulter le modèle de contrat",
      href: "/demo#modeles/contrat-prestation",
    },
  },
} satisfies Record<string, Example>;
