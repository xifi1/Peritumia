import type { Example } from "./example";
import { matters } from "./data";

// Reuse the authorities and the verbatim exhibits from the public cabinet.
const sources = matters.flatMap((m) =>
  m.questions.flatMap((q) =>
    q.reasoning.flatMap((step) => (step.source ? [step.source] : [])),
  ),
);
function authority(id: string) {
  const found = sources.find((s) => s.url.endsWith(id));
  if (!found) throw new Error("Missing demo authority " + id);
  return found;
}
const before = authority("LEGIARTI000051869339");
const production = authority("LEGIARTI000006410261");
const scope = authority("JURITEXT000048283868");
const invoices = authority("JURITEXT000053430199");
const provisions = authority("JURITEXT000053430203");
const brumes = matters.find((m) => m.id === "brumes")!;
const rivage = matters.find((m) => m.id === "rivage")!;
const assistance = rivage.issues[2];
const liability = rivage.issues[3];
const bon = brumes.issues[0];

export const research = {
  openlegi: {
    context:
      "Le transporteur détient une preuve. Quel texte invoquer pour l’obtenir dans le procès de l’Atelier des Brumes ?",
    panels: [
      {
        label: "Recherche",
        kind: "fields",
        title: "Code de procédure civile",
        rows: [
          ["Question", "Obtenir le bon de livraison détenu par un tiers"],
          ["Première piste", "Article 145 · Mesure avant tout procès"],
          [
            "Fait décisif",
            "Le tribunal de commerce a reçu au greffe *la copie de l’assignation au fond* le 30 novembre.",
          ],
          [
            "Autre piste",
            "Article 138 · Production par un tiers en cours d’instance",
          ],
        ],
        source: {
          label: "Code de procédure civile, art. 857",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000030360506",
        },
        note: "L’Atelier est déjà partie à une instance au fond. Vérifier si la preuve est destinée à ce même litige.",
      },
      {
        label: "Article 145",
        kind: "document",
        title: "Avant l’ouverture du procès",
        paragraphs: [
          before.rule,
          "Ici, l’Atelier conteste déjà la livraison dans le procès en paiement. La demande viserait les mêmes faits.",
        ],
        source: before,
        note: "Un recours distinct contre le transporteur nécessiterait une analyse séparée.",
      },
      {
        label: "Article 138",
        kind: "document",
        title: "Demande au tribunal saisi",
        paragraphs: [
          production.rule,
          "Le cabinet peut désigner précisément *le bon MS-417, recto verso*, et expliquer pourquoi les annotations du conducteur sont utiles à la défense.",
        ],
        source: production,
        note: "Le juge apprécie la demande et les modalités de communication. Il faut tenir compte d’un éventuel empêchement légitime du tiers (articles 11 et 139).",
      },
    ],
    link: {
      label: "Lire le projet de demande",
      href: "/demo#brumes/travaux/3",
    },
  },
  judilibre: {
    context:
      "L’Atelier pourrait-il solliciter une mesure contre le transporteur en soutenant qu’il est étranger au procès ?",
    panels: [
      {
        label: "Filtres",
        title: "Mesure d’instruction avant procès",
        kind: "fields",
        rows: [
          ["Juridiction", "Cour de cassation · Deuxième chambre civile"],
          ["Recherche", "Article 145 · Identité des parties · Même litige"],
          ["Décision retenue", "26 octobre 2023 · *21-18.619* · Rejet"],
        ],
        note: "Le pourvoi porte sur des litiges prud’homaux et de concurrence déloyale. Il faut distinguer les faits de l’arrêt de ceux du dossier de livraison.",
      },
      {
        label: "Décision",
        title: "Portée des paragraphes 9 à 13",
        kind: "document",
        paragraphs: [
          scope.rule,
          "Dans le dossier de l’Atelier, l’exemplaire du chauffeur servirait au *même procès en paiement*. Le fait que Lysandre soit un tiers ne suffit donc pas à ouvrir la voie de l’article 145.",
        ],
        source: scope,
        note: "Conserver cette distinction avec le numéro de pourvoi dans la note de défense.",
      },
    ],
    link: {
      label: "Retrouver l’arrêt dans l’analyse",
      href: "/demo#brumes/assistant/1",
    },
  },
  jurisprudence: {
    context:
      "La librairie La Verrière veut obtenir les factures de chauffage. Que permettent de demander les deux arrêts du 29 janvier 2026 ?",
    panels: [
      {
        label: "Comparatif",
        title: "Bail commercial · Troisième chambre civile",
        kind: "table",
        columns: ["Pourvoi", "Question", "Élément décisif"],
        rows: [
          [
            "24-14.982",
            "Communication des justificatifs",
            "Le locataire les a-t-il demandés ?",
          ],
          [
            "24-16.270",
            "Restitution des provisions",
            "Les charges dues sont-elles prouvées ?",
          ],
        ],
        source: {
          label: "Décret n° 2014-1317 du 3 novembre 2014, art. 8",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000029704046",
        },
        note: "Vérifier que le bail commercial a été conclu ou renouvelé à compter du 5 novembre 2014. La date de l’annexe ne suffit pas à le prouver.",
      },
      {
        label: "24-14.982",
        title: "Communication des justificatifs",
        kind: "document",
        paragraphs: [
          invoices.rule,
          "La gérante rapporte un appel avec le gestionnaire. Rien ne prouve encore qu’elle a demandé au bailleur de lui adresser les justificatifs. Le projet de lettre doit encore être validé et envoyé.",
        ],
        source: invoices,
        note: "Au § 9, la Cour distingue l’envoi des justificatifs demandés et la preuve des charges. L’arrêt ne valide aucune clé de répartition pour La Verrière.",
      },
      {
        label: "24-16.270",
        title: "Sort des provisions",
        kind: "document",
        paragraphs: [
          provisions.rule,
          "Le relevé chiffre les dépenses mais ne retrace aucun versement de la librairie. *Retrouver les paiements* avant de demander une restitution.",
        ],
        source: provisions,
        note: "Le relevé de juillet à novembre est partiel. Aucun retard dans la régularisation annuelle n’est établi ici.",
      },
    ],
    link: {
      label: "Ouvrir la demande de ventilation",
      href: "/demo#verriere/travaux/1",
    },
  },
  veilles: {
    context:
      "Noé Martin suit les décisions concernant les charges des baux commerciaux pour la librairie La Verrière.",
    panels: [
      {
        label: "Veille",
        title: "Baux commerciaux · Suivi hebdomadaire",
        kind: "fields",
        rows: [
          ["Source", "Judilibre · Cour de cassation"],
          ["Mots-clés", "Justificatifs, charges locatives, provisions"],
          ["Attribution", "Noé Martin · Chaque lundi"],
        ],
        note: "Exemple de configuration. Aucune surveillance n’est lancée depuis la démo.",
      },
      {
        label: "Première revue",
        title: "Résultats à qualifier",
        kind: "table",
        columns: ["Arrêt", "Priorité", "Suite proposée"],
        rows: [
          ["24-14.982", "À traiter", "Citer dans la demande de factures"],
          [
            "24-16.270",
            "À conserver",
            "Revoir si un remboursement est demandé",
          ],
        ],
        source: invoices,
        note: "Pour le courrier, retenir le § 9 du premier arrêt après vérification du régime du bail. Le second concerne la restitution des provisions.",
      },
    ],
    link: {
      label: "Consulter l’échéance du 17 décembre",
      href: "/demo#verriere/echeances/1",
    },
  },
  "avant-visa": {
    context:
      "Avant de viser les écritures de l’Atelier, Camille compare les références de la version relue avec celles du nouveau projet.",
    panels: [
      {
        label: "Versions",
        kind: "compare",
        title: "Production du bon de livraison",
        left: [
          "Version 1",
          "Vu les articles 11 et 138 du code de procédure civile…",
        ],
        right: [
          "Version 2",
          "Vu les articles 11, 138 et *139* du code de procédure civile…",
        ],
        source: {
          label: "Code de procédure civile, art. 11",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410104",
        },
        note: "L’article 11 réserve le cas d’un empêchement légitime du tiers. L’article 139, ajouté après relecture, concerne les modalités de la production.",
      },
      {
        label: "Contrôle",
        kind: "fields",
        title: "Référence à relire sur la version 2",
        rows: [
          ["Article", "Code de procédure civile · Article 139"],
          [
            "Point à vérifier",
            "L’original doit-il être remis ou une copie suffit-elle ?",
          ],
          [
            "Passage du projet",
            "*Une copie lisible et intégrale, recto verso*",
          ],
          [
            "Décision du relecteur",
            "Conserver la demande de copie et proposer un délai au tribunal.",
          ],
        ],
        source: authority("LEGIARTI000006410262"),
        note: "Le juge peut retenir l’original, une copie ou un extrait. Les quinze jours proposés par l’Atelier ne constituent pas un délai légal. Le visa interne reste à donner.",
      },
    ],
    link: {
      label: "Lire la demande au tribunal",
      href: "/demo#brumes/travaux/3",
    },
  },
  references: {
    context:
      "Le brouillon de La Verrière affirme que tout retard du bailleur entraîne un remboursement. L’arrêt cité le confirme-t-il ?",
    panels: [
      {
        label: "Citation",
        title: "Brouillon fictif · Affirmation erronée",
        kind: "document",
        paragraphs: [
          "« La transmission tardive du décompte justifie *à elle seule* la restitution des provisions. »",
          "Arrêt invoqué à tort à l’appui de cette phrase · " +
            provisions.label,
        ],
        source: provisions,
        note: "La phrase est celle du brouillon. La Cour juge au § 7 que le retard seul ne suffit pas. Vérifier la preuve des charges exigibles.",
      },
      {
        label: "Portée",
        title: "Le paragraphe 7 change la conclusion",
        kind: "compare",
        left: [
          "Affirmation initiale",
          "Le retard suffirait à obtenir un remboursement.",
        ],
        right: ["Lecture de l’arrêt", provisions.rule],
        source: provisions,
        note: "Remplacer la demande de remboursement automatique par une demande de justificatifs. Ici, le dossier ne démontre ni versement de provisions ni retard annuel.",
      },
    ],
    link: {
      label: "Vérifier deux arrêts sur les charges locatives",
      href: "/demo#verriere/assistant/1",
    },
  },
  legi: {
    context:
      "Le cabinet prépare une consultation sur les mesures d’instruction. Quelle rédaction de l’article 145 consulter pour une instance introduite en novembre 2026 ?",
    panels: [
      {
        label: "Index local",
        title: "Code de procédure civile · Article 145",
        kind: "fields",
        rows: [
          ["Corpus d’exemple", "Export du 1er décembre 2026"],
          ["Date recherchée", "30 novembre 2026"],
          ["Version retenue", "En vigueur depuis le *1er septembre 2025*"],
        ],
        note: "Le résultat illustre un corpus daté. Aucun téléchargement du fonds LEGI depuis la démo.",
      },
      {
        label: "Fiche de lecture",
        title: "Article 145 · Portée du texte",
        kind: "document",
        paragraphs: [
          before.rule,
          "Le demandeur peut choisir la juridiction susceptible de connaître du fond ou, s’il y a lieu, celle du lieu d’exécution de la mesure. Si la mesure porte sur un immeuble, *seule la juridiction du lieu de cet immeuble est compétente*.",
        ],
        source: before,
        note: "Ces règles territoriales concernent les instances introduites à compter du 1er septembre 2025. Elles ne permettent pas de demander une mesure avant procès pour un litige déjà engagé au fond.",
      },
    ],
    link: {
      label: "Voir l’application au litige de l’Atelier",
      href: "/demo#brumes/assistant/1",
    },
  },
  "veille-legi": {
    context:
      "En reprenant une ancienne trame du cabinet, la collaboratrice vérifie ce qui a changé dans l’article 145 du code de procédure civile.",
    panels: [
      {
        label: "Évolution",
        title: "Compétence territoriale · Lecture comparée",
        kind: "compare",
        left: [
          "Au 31 août 2025",
          "L’article 145 ne précise pas lui-même la compétence territoriale.",
        ],
        right: [
          "Depuis le 1er septembre 2025",
          "Le texte prévoit une option territoriale, sauf pour une *mesure portant sur un immeuble*. La juridiction du lieu de l’immeuble est alors seule compétente.",
        ],
        source: before,
        note: "Ces formulations résument les deux rédactions. La date d’introduction de l’instance doit être vérifiée.",
      },
      {
        label: "Document concerné",
        title: "Trame de référé probatoire · Relecture",
        kind: "fields",
        rows: [
          ["Passage", "Désignation de la juridiction"],
          [
            "Champ à ajouter",
            "Lieu de l’immeuble, si la mesure porte sur un immeuble",
          ],
          [
            "Instruction",
            "Vérifier la compétence avant de réutiliser cette trame.",
          ],
          ["Responsable", "Camille Laurent"],
        ],
        source: {
          label: "Code de procédure civile, art. 145 · Ancienne rédaction",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410268",
        },
        note: "Relire aussi l’ancienne version. Le silence du texte sur le ressort ne signifiait pas que le demandeur pouvait saisir n’importe quelle juridiction.",
      },
    ],
  },
  revue: {
    context:
      "Dans le dossier Atelier des Brumes, repérez qui a constaté les dégâts et quel document permettrait de le vérifier.",
    panels: [
      {
        label: "Grille de revue",
        title: "Livraison MS-417 · Trois pièces",
        kind: "table",
        columns: ["Pièce", "Version de la remise", "Limite"],
        rows: [
          ["3 · Bon signé", "20 novembre · Deux plateaux abîmés", "Recto seul"],
          [
            "5 · Conclusions",
            "16 novembre · Sans réserve",
            "Affirmation du vendeur",
          ],
          ["8 · Courriel", "Verso annoté selon Lysandre", "Teneur inconnue"],
        ],
        note: "La date prévue à la commande ne suffit pas pour établir le jour de la remise.",
      },
      {
        label: "Extraits",
        title: "Date de livraison · Sources opposées",
        kind: "compare",
        left: ["Pièce n° 3", bon.left.quote],
        right: ["Pièce n° 5", bon.right.quote],
        note: bon.comment,
      },
      {
        label: "Pièce à obtenir",
        title: "Pièce n° 8 · Courriel de Lysandre",
        kind: "document",
        paragraphs: [brumes.pieces[7].body.split("\n\n")[2]],
        note: "Le conducteur a laissé des observations selon son employeur. Rien ne prouve encore qu’il a accepté les réserves lors de la remise.",
      },
    ],
    link: { label: "Lire le courriel complet", href: "/demo#brumes/pieces/8" },
  },
  contrats: {
    context:
      "Epsilon doit renégocier son contrat de maintenance avec Zêta. Quel risque prend-elle en acceptant la version B ?",
    panels: [
      {
        label: "Intervention",
        title: "Clause 3 · Incident bloquant",
        kind: "compare",
        left: [
          "Version A",
          assistance.left.quote.replace("huit heures", "*huit heures*"),
        ],
        right: [
          "Version B",
          assistance.right.quote.replace(
            "quarante-huit heures",
            "*quarante-huit heures*",
          ),
        ],
        note: "Le délai est multiplié par six. Les deux versions gardent le silence sur le délai de remise en service.",
      },
      {
        label: "Responsabilité",
        title: "Clause 4 · Plafond global",
        kind: "compare",
        left: ["Version A", liability.left.quote.replace("12 000", "*12 000*")],
        right: ["Version B", liability.right.quote.replace("1 440", "*1 440*")],
        source: authority("LEGIARTI000032041115"),
        note: "Le plafond baisse de *88 %*. Il représente 10 % du nouveau forfait annuel. Ce seul chiffre ne permet pas de conclure que la clause prive une obligation essentielle de sa substance.",
      },
      {
        label: "Réversibilité",
        title: "Clause 6 · Restitution des données",
        kind: "compare",
        left: ["Version A", rivage.issues[5].left.quote],
        right: [
          "Version B",
          "La clause 6 a disparu. Le projet passe du préavis à la confidentialité.",
        ],
        source: authority("#art_28"),
        note: "Négocier le format, le coût et le délai d’export. Si Zêta traite des données personnelles pour Epsilon, prévoir aussi le choix entre restitution et suppression prévu par le RGPD.",
      },
    ],
    link: {
      label: "Négocier la restitution des données au regard du RGPD",
      href: "/demo#rivage/assistant/2",
    },
  },
  synthese: {
    context:
      "La représentante des Saules et le chef de chantier ont signé une levée de réserve. Peut-on en déduire la date de réception des travaux ?",
    panels: [
      {
        label: "Chronologie",
        title: "Hall B · Les deux éclairages",
        kind: "timeline",
        events: [
          [
            "18 nov.",
            "Visite de réception",
            "Les appliques B3 et B4 sont éteintes.",
          ],
          [
            "23 nov.",
            "Premier contrôle",
            "L’essai de B4 ne révèle pas de panne.",
          ],
          [
            "30 nov.",
            "Levée signée",
            "B3 est remplacée. Sur B4, l’entreprise resserre une connexion.",
          ],
        ],
        note: "Les interventions et le bon fonctionnement lors de la visite sont documentés. La date d’acceptation des travaux reste à établir.",
      },
      {
        label: "Synthèse sourcée",
        title: "Deux actes à distinguer",
        kind: "fields",
        rows: [
          [
            "Pièce n° 1",
            "La visite et les réserves sont décrites. Le rôle du représentant du maître d’ouvrage reste à établir.",
          ],
          [
            "Pièce n° 3",
            "Les signatures confirment la *levée de la réserve* le 30 novembre.",
          ],
          [
            "À obtenir",
            "Le procès-verbal complet du 18 novembre et les pouvoirs du signataire.",
          ],
        ],
        source: authority("LEGIARTI000006443552"),
        note: "La réception suppose l’acceptation de l’ouvrage par le maître de l’ouvrage, avec ou sans réserves, dans le respect du contradictoire. La levée du 30 novembre ne fixe pas à elle seule le départ de la garantie de parfait achèvement.",
      },
    ],
    link: {
      label: "Déterminer la date de réception des travaux",
      href: "/demo#saules/assistant/1",
    },
  },
} satisfies Record<string, Example>;
