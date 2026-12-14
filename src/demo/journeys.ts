// Shared by the public tour, catalogue and cabinet. No private data or API imports.
export const journeys = [
  {
    slug: "questionnaire",
    title: "Interroger un client",
    detail:
      "Adaptez les questions aux réponses du client et choisissez les éléments à reprendre dans le courrier.",
    matter: "brumes",
    group: "Échanges avec le client",
    keywords: "questionnaire conditionnel premier contact brouillon",
  },
  {
    slug: "connecteurs",
    title: "Classer un message et vérifier une date",
    detail:
      "Rattachez un courriel au dossier, puis examinez une proposition du calendrier Outlook.",
    matter: "brumes",
    group: "Échanges avec le client",
    keywords: "IMAP messagerie Outlook Microsoft 365 courriel agenda échéances",
  },
  {
    slug: "signature-simple",
    title: "Demander une signature",
    detail:
      "Relisez le mandat, simulez une signature simple côté client et comparez le PDF fictif à sa preuve détachée.",
    matter: "verriere",
    group: "Échanges avec le client",
    keywords: "signature simple espace client justificatif",
  },
  {
    slug: "recherche-locale",
    title: "Retrouver une pièce par son contenu",
    detail:
      "Décrivez une situation avec vos mots et vérifiez le passage retrouvé dans les pièces.",
    matter: "rivage",
    group: "Recherche et sources",
    keywords: "recherche sémantique locale sens synonymes",
  },
  {
    slug: "jurisprudence-word",
    title: "Rechercher une décision dans Word",
    detail:
      "Partez d’un passage du projet, relisez la requête et précisez la portée de l’arrêt avant de le citer.",
    matter: "verriere",
    group: "Recherche et sources",
    keywords: "Judilibre jurisprudence sélection extrait citation",
  },
  {
    slug: "publications",
    title: "Citer une publication",
    detail:
      "Distinguez le texte européen, la doctrine fiscale et les publications des régulateurs avant de les citer.",
    matter: "rivage",
    group: "Recherche et sources",
    keywords: "BOFiP EUR-Lex régulateurs CNIL sources juridiques",
  },
  {
    slug: "negociation",
    title: "Négocier une clause",
    detail:
      "Comparez la proposition du prestataire à la position du cabinet et préparez une révision suivie dans Word.",
    matter: "rivage",
    group: "Contrats et avenants",
    keywords: "négociation clause repli position contrat révisions",
  },
  {
    slug: "comparaison",
    title: "Comparer un contrat et son avenant",
    detail:
      "Lisez les passages divergents dans leur contexte et motivez le choix de la version retenue.",
    matter: "rivage",
    group: "Contrats et avenants",
    keywords: "comparaison source contrats signés avenants préavis",
  },
  {
    slug: "declencheurs",
    title: "Déclencher une procédure",
    detail:
      "Choisissez un responsable et simulez la réception d’un justificatif pour ouvrir un contrôle interne au cabinet.",
    matter: "verriere",
    group: "Gestion du cabinet",
    keywords: "procédure déclencheur automatisations pièces justificatives",
  },
  {
    slug: "agents",
    title: "Programmer un agent",
    detail:
      "Définissez un contrôle et sa fréquence, puis exploitez le rapport dans un projet de note.",
    matter: "brumes",
    group: "Gestion du cabinet",
    keywords: "agents automatisations périodique rapport règles",
  },
  {
    slug: "prefacturation",
    title: "Préparer les honoraires",
    detail:
      "Sélectionnez les diligences à facturer et rapprochez le règlement d’une facture émise ailleurs.",
    matter: "brumes",
    group: "Gestion du cabinet",
    keywords: "préfacturation préfacture paiements règlements rapprochement",
  },
] as const;

export type DemoJourney = (typeof journeys)[number];
export type JourneySlug = DemoJourney["slug"];

export function journeyHref(slug: JourneySlug) {
  return "/demo#parcours/" + slug;
}
