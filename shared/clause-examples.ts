import type { ClauseText } from "./clauses";

// Starting points for review. Only a workspace publication enters its catalogue.
const examples = [
  [
    "Réversibilité · restitution simple",
    "Fin de contrat",
    "Client",
    "Pour une reprise autonome des données. Préciser le format exploitable attendu.",
    "À la fin de la prestation, le prestataire remet au client ses données au format {{Format de restitution}}, dans un délai de {{Délai de restitution}}.",
  ],
  [
    "Réversibilité · reprise accompagnée",
    "Fin de contrat",
    "Client",
    "Lorsque le client prévoit un transfert à une nouvelle équipe. Définir les travaux et leur prise en charge.",
    "Le prestataire accompagne le transfert vers l’équipe désignée par le client pendant {{Durée de transition}}. Cet accompagnement comprend {{Travaux de transfert}}, selon les conditions financières suivantes : {{Conditions financières}}.",
  ],
  [
    "Recette · validation expresse",
    "Livraison et recette",
    "Client",
    "Pour une livraison dont les critères de conformité sont convenus en amont.",
    "Le client examine le livrable au regard de {{Critères de recette}} dans un délai de {{Délai de vérification}} et communique par écrit son acceptation ou ses réserves.",
  ],
  [
    "Recette · livraisons par lots",
    "Livraison et recette",
    "Prestataire",
    "Pour un projet découpé en lots autonomes. Identifier la personne chargée de chaque validation.",
    "Chaque lot décrit dans {{Annexe des lots}} fait l’objet d’une recette distincte. Les observations sont adressées à {{Contact de recette}} selon le calendrier convenu dans cette annexe.",
  ],
  [
    "Gouvernance · suivi de projet",
    "Suivi de la prestation",
    "Les deux parties",
    "Pour un projet nécessitant des décisions communes régulières.",
    "Les représentants des parties se réunissent {{Fréquence}} pour examiner l’avancement des travaux. Les décisions et actions convenues sont consignées dans {{Support de suivi}}.",
  ],
  [
    "Périmètre · demande de modification",
    "Suivi de la prestation",
    "Prestataire",
    "Quand une demande additionnelle peut modifier le prix ou le calendrier.",
    "Toute demande de modification du périmètre est adressée à {{Interlocuteur}}. Le prestataire précise ses effets sur le prix et les délais. Les parties conviennent par écrit des modifications avant leur réalisation.",
  ],
  [
    "Assistance · signalement",
    "Assistance",
    "Client",
    "Pour organiser le point de contact et le suivi d’un incident.",
    "Les incidents sont signalés via {{Canal de signalement}} pendant {{Plages de service}}. Le prestataire communique une référence de suivi et indique les prochaines étapes.",
  ],
  [
    "Facturation · par jalon",
    "Prix",
    "Prestataire",
    "Lorsque chaque facture correspond à un jalon identifiable dans le projet.",
    "Le prestataire établit ses factures selon {{Échéancier}}. Chaque facture identifie le jalon concerné et comporte {{Justificatifs attendus}}.",
  ],
  [
    "Documentation · remise",
    "Livraison et recette",
    "Client",
    "Pour organiser la remise des documents nécessaires à la reprise de la prestation.",
    "Le prestataire remet {{Documents attendus}} au format {{Format documentaire}} à la date de {{Date de remise}}.",
  ],
  [
    "Confidentialité · accès au projet",
    "Confidentialité",
    "Les deux parties",
    "Pour préciser le cercle des destinataires au sein des équipes du projet.",
    "Chaque partie réserve l’accès aux informations désignées dans {{Périmètre confidentiel}} aux personnes dont la mission nécessite cet accès et leur communique les engagements de confidentialité applicables.",
  ],
];
export const clauseExamples: ClauseText[] = examples.map(
  ([title, family, party, guidance, body]) => ({
    title,
    family,
    party,
    guidance,
    body,
    contract: "Prestation de services",
  }),
);
