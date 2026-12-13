import { fillClause } from "../../shared/clauses";
import type { Example } from "./example";

// Use the same field substitution as the editor, with fixed fictional values.
const handover =
  "À la fin du contrat, {{Prestataire}} remet à {{Client}}, sans surcoût, un export {{Format}} accompagné de la description des champs. La remise intervient dans les {{Délai}} suivant la demande formulée par {{Client}}.";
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
      "Pour l’Atelier des Brumes, préparez une demande ciblée au tribunal afin d’obtenir les observations du chauffeur.",
    panels: [
      {
        kind: "fields",
        label: "Consigne",
        title: "Demande de production · RG 26/05847",
        rows: [
          ["Pour", "Atelier des Brumes, défenderesse"],
          ["Destinataire", "Tribunal de commerce de Nantes"],
          ["Objet", "Obtenir les deux faces du bon MS-417"],
          ["Pièces", "3, 5, 7 et 8"],
        ],
        note: "Le restaurant possède déjà le recto. Pourquoi demander une deuxième copie ?",
      },
      {
        kind: "table",
        label: "Plan",
        title: "Moyens à développer",
        columns: ["Point", "Élément du dossier", "Pièce"],
        rows: [
          ["Instance en cours", "Avis d’enrôlement du 30 novembre", "7"],
          [
            "Remise contestée",
            "Une livraison sans réserve selon Solance, deux éclats selon le bon",
            "5 et 3",
          ],
          [
            "Intérêt du verso",
            "Lysandre confirme les annotations du chauffeur",
            "8",
          ],
        ],
        note: "La demande se limite au seul bon de cette livraison.",
      },
      {
        kind: "document",
        label: "Projet",
        title: "Sur la production du bon MS-417",
        paragraphs: [
          "Transports Lysandre confirme détenir l’exemplaire du chauffeur, dont le verso comporte ses observations (pièce n° 8).",
          "Seul ce bon est sollicité. Sa communication permettra de *confronter les mentions des deux exemplaires* et de discuter la date et les conditions de la remise.",
        ],
        note: "Le projet complet précise qui communiquera le document, à qui et dans quel délai.",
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
        note: "Le commentaire a conduit à préciser les justificatifs attendus et la demande de rectification.",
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
            "Le procès-verbal complet et l’identité du signataire pour la résidence.",
          ],
        ],
        note: "La correction porte sur la réception. Le constat de remise en état reste inchangé.",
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
            "Ajout d’une question sur la présence du chauffeur lors des réserves.",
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
        note: "La comparaison fait ressortir les questions ajoutées sans lancer d’analyse IA.",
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
            "Diagnostic sous huit heures et reprise sous vingt-quatre heures ouvrées.",
          ],
          [
            "Point à discuter",
            "Une solution temporaire permettrait-elle de reprendre les opérations ?",
          ],
        ],
        note: "Ces questions sont réservées au client et à son conseil.",
      },
      {
        kind: "document",
        label: "Réponse",
        title: "Contre-proposition à soumettre à Zêta",
        paragraphs: [
          "En cas d’incident bloquant, le prestataire commence le diagnostic dans les huit heures ouvrées suivant le signalement.",
          "Dans les *vingt-quatre heures ouvrées suivant ce même signalement*, il rétablit le service ou fournit une solution de contournement permettant la reprise de l’activité.",
        ],
        note: "Seul le texte proposé figure dans cet extrait destiné au prestataire.",
      },
    ],
    link: {
      label: "Consulter la note de négociation",
      href: "/demo#rivage/travaux/1",
    },
  },
  regles: {
    context:
      "Confrontez le préavis de résiliation du projet Rivage à une règle de négociation fictive du cabinet.",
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
        note: "Ces seuils illustrent les instructions du cabinet pour la négociation.",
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
        note: "Le brouillon reprend un renvoi de la version A alors que la version B passe directement de la clause 5 à la clause 7.",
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
        note: "La demande de correction reste attachée à la version soumise.",
      },
      {
        kind: "document",
        label: "Nouvelle version",
        title: "Version 2 · Visa à recueillir",
        paragraphs: [
          "Ordonner à *Transports Lysandre*, sauf empêchement légitime, de communiquer aux conseils des deux parties une copie lisible et intégrale, *recto verso*, du bon MS-417 relatif à la livraison Angers – Nantes du 16 au 20 novembre 2026, avec ses annotations et signatures, dans les quinze jours de la notification de la décision.",
        ],
        note: "Le nouveau texte répond à l’observation. Le cabinet doit encore valider cette version.",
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
            "Conserver la demande d’envoi et vérifier que le régime examiné s’applique au bail.",
          ],
        ],
        note: "L’arrêt concerne la communication des justificatifs. La clé de répartition de la librairie reste à examiner séparément.",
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
            "Solance conteste les réserves. Le chauffeur a annoté le verso.",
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
          "La pièce n° 3 ne montre qu’une face du bon. Le transporteur confirme avoir conservé celle où le chauffeur a écrit ses observations.",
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
          ["Pièce attendue", "Annexe au bail signée"],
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
      "Réutilisez le raisonnement du dossier Les Saules sans reprendre les détails qui identifient la résidence.",
    panels: [
      {
        kind: "compare",
        label: "Anonymisation",
        title: "Extrait du compte rendu de clôture",
        left: [
          "Source interne",
          "Le procès-verbal du 30 novembre précise que l’entreprise a aussi repris une connexion sur B4.",
        ],
        right: [
          "Extrait proposé",
          "Le procès-verbal de levée des réserves précise que l’entreprise a aussi repris une connexion sur *le second équipement*.",
        ],
        note: "La date et le repère du plan ont été retirés de l’extrait proposé.",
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
        note: "La fiche conserve la provenance de l’extrait pour permettre au cabinet de relire le contexte.",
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
        note: "La deuxième rédaction précise le délai, le coût et la documentation attendue.",
      },
      {
        kind: "clause",
        label: "Insertion",
        title: "Clause 6 proposée · Restitution",
        template: handover,
        fields: Array.from(contract),
        note: "Le cabinet peut reprendre cette variante dans sa contre-proposition et compléter les modalités de transmission.",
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
            "Facturation · {{Prestataire}} soumet à {{Client}} un devis distinct pour toute assistance à la migration.",
            contract,
          ),
          "Réversibilité · " + completedHandover,
        ],
        note: "Ces extraits illustrent un scénario de négociation. Les projets A et B restent inchangés.",
      },
    ],
    link: {
      label: "Consulter le modèle de contrat",
      href: "/demo#modeles/contrat-prestation",
    },
  },
} satisfies Record<string, Example>;
