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
            "Le greffe a déjà reçu *l’assignation au fond* le 30 novembre.",
          ],
          [
            "Autre piste",
            "Article 138 · Production par un tiers en cours d’instance",
          ],
        ],
        note: "Les deux textes concernent la preuve. C’est la date de saisine qui oriente la recherche dans ce dossier.",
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
        note: "Identifier le litige auquel la preuve doit servir avant de retenir ce fondement.",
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
        note: "Le juge appréciera l’utilité de la pièce et les modalités de communication.",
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
        note: "Le rejet du pourvoi ne dit pas, à lui seul, si la mesure serait admise dans l’affaire de l’Atelier.",
      },
      {
        label: "Décision",
        title: "Portée des paragraphes 9 à 13",
        kind: "document",
        paragraphs: [
          scope.rule,
          "Dans le dossier de l’Atelier, l’exemplaire du chauffeur servirait au *même procès en paiement*. La différence de parties ne suffit donc pas.",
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
        note: "Les deux décisions portent sur des obligations différentes du bailleur.",
      },
      {
        label: "24-14.982",
        title: "Communication des justificatifs",
        kind: "document",
        paragraphs: [
          invoices.rule,
          "La gérante a téléphoné au gestionnaire. Vérifier si elle peut prouver une demande de transmission adressée au bailleur.",
        ],
        source: invoices,
        note: "À joindre à la demande de factures et de grilles de répartition.",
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
        note: "Séparer la question des délais de celle du montant réellement dû.",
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
        note: "Deux décisions antérieures ressortent lors de la première recherche. Une seule intéresse le courrier à préparer.",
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
        note: "Une référence est apparue après la première relecture.",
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
        note: "La conclusion du contrôle vaut pour la version examinée. Le visa reste à donner.",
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
        title: "Projet de réclamation · Passage à vérifier",
        kind: "document",
        paragraphs: [
          "« La transmission tardive du décompte justifie *à elle seule* la restitution des provisions. »",
          "Référence proposée · " + provisions.label,
        ],
        note: "Le numéro de pourvoi correspond à un arrêt réel. Reste à vérifier le sens de la décision.",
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
        note: "Retirer cette affirmation et demander les justificatifs du montant des dépenses.",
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
          "La rédaction consultée précise aussi le tribunal territorialement compétent. Une règle particulière s’applique lorsque la mesure porte sur un immeuble.",
        ],
        source: before,
        note: "Conserver la date de la version consultée avec la référence du code.",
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
          "L’article présente la mesure d’instruction avant procès sans préciser ici le ressort du tribunal.",
        ],
        right: [
          "Depuis le 1er septembre 2025",
          "Deux alinéas précisent le choix de la juridiction et le cas particulier des *mesures portant sur un immeuble*.",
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
        note: "Le modèle reste inchangé pendant l’examen de la nouvelle rédaction.",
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
          ["8 · Courriel", "Le chauffeur a annoté le verso", "Teneur inconnue"],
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
        note: "Le transporteur confirme détenir le bon. La teneur des observations reste à établir.",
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
        note: "Le plafond baisse de 90 %. Examiner le risque d’arrêt de service avant d’accepter cette limite.",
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
        note: "Préparer une clause qui précise le format, le coût et le délai de restitution.",
      },
    ],
    link: {
      label: "Négocier la restitution des données au regard du RGPD",
      href: "/demo#rivage/assistant/2",
    },
  },
  synthese: {
    context:
      "La résidence Les Saules a signé une levée de réserve. Le cabinet peut-il dater la réception des travaux ?",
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
            "Le défaut de B4 ne se reproduit pas.",
          ],
          [
            "30 nov.",
            "Levée signée",
            "B3 est remplacée. Sur B4, l’entreprise resserre une connexion.",
          ],
        ],
        note: "Les pièces établissent la réparation. Reste à dater l’acceptation initiale des travaux.",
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
        note: "Garder la date de réception ouverte dans la note au client.",
      },
    ],
    link: {
      label: "Déterminer la date de réception des travaux",
      href: "/demo#saules/assistant/1",
    },
  },
} satisfies Record<string, Example>;
