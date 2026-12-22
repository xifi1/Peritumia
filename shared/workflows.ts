import { clauseFields, substituteFields, validClauseFields } from "./clauses";
import { contractDocumentTemplates } from "./contract-document-templates";
import { litigationDocumentTemplates } from "./litigation-document-templates";
import { advisoryDocumentTemplates } from "./advisory-document-templates";
import { procedureDocumentTemplates } from "./procedure-document-templates";
import { commercialDocumentTemplates } from "./commercial-document-templates";
import { practiceDocumentTemplates } from "./practice-document-templates";

export type WorkflowField = {
  id: string;
  label: string;
  placeholder: string;
  required?: boolean;
  multiline?: boolean;
};
export type WorkflowSection = {
  title: string;
  instruction: string;
  body?: string;
};
export type TemplateWordFile = {
  name: string;
  fields: string[];
  contentMarker: boolean;
};
export type WorkflowTemplate = {
  id: string;
  title: string;
  category: "Contentieux" | "Contrats" | "Conseil";
  taskId: string;
  kind: "draft" | "analysis";
  description: string;
  output: string;
  minDocuments: number;
  maxDocuments?: number;
  fields: WorkflowField[];
  sections: WorkflowSection[];
  expectedPieces?: string[];
  wordFile?: TemplateWordFile;
  wordLayout?: "document";
};
export type TeamTemplate = WorkflowTemplate & {
  family: string;
  revision: number;
  baseId: string | null;
};
export type WorkflowRun = {
  templateId: string;
  answers: Record<string, string>;
  documentIds: string[];
  planApproved: boolean;
};
export type PreparedWorkflow = {
  workflow: WorkflowRun;
  matterId: string;
  temporary: boolean;
  guided: boolean;
  temporaryPieces: import("../src/types").Piece[];
};
const facts: WorkflowField = {
  id: "facts",
  label: "Faits et chronologie",
  placeholder:
    "Décrivez les faits connus, les dates et les éléments contestés.",
  required: true,
  multiline: true,
};
const parties: WorkflowField = {
  id: "parties",
  label: "Parties et qualité",
  placeholder: "Identité, rôle et coordonnées disponibles de chaque partie.",
  required: true,
  multiline: true,
};
const position: WorkflowField = {
  id: "position",
  label: "Partie représentée et objectif",
  placeholder: "Pour qui intervenez-vous ? Quel résultat recherchez-vous ?",
  required: true,
  multiline: true,
};
const court: WorkflowField = {
  id: "court",
  label: "Juridiction et cadre de la procédure",
  placeholder:
    "Juridiction envisagée ou saisie, nature de la procédure, représentation et stade du dossier.",
  required: true,
  multiline: true,
};
const requests: WorkflowField = {
  id: "requests",
  label: "Demandes envisagées",
  placeholder:
    "Mesures demandées, montants connus et justification de chaque demande.",
  required: true,
  multiline: true,
};
const constraints: WorkflowField = {
  id: "constraints",
  label: "Contraintes et points à vérifier",
  placeholder:
    "Données manquantes, dates connues, pièces attendues, limites de la mission…",
  multiline: true,
};
const section = (title: string, instruction: string) => ({
  title,
  instruction,
});
export const workflowTemplates: WorkflowTemplate[] = [
  {
    id: "assignation",
    title: "Projet d’assignation",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    description:
      "Organisez les faits, les moyens et les demandes avant la rédaction de l’acte.",
    output: "Projet d’acte et liste des informations à compléter",
    minDocuments: 0,
    fields: [parties, court, facts, requests, constraints],
    sections: [
      section(
        "Juridiction, parties et mentions de l’acte",
        "Adapter les mentions à la juridiction et à la procédure après vérification des sources. Laisser les informations de délivrance et de comparution inconnues à compléter.",
      ),
      section(
        "Faits et procédure",
        "Présenter une chronologie sourcée par les pièces.",
      ),
      section(
        "Discussion",
        "Relier chaque demande à ses moyens de fait, aux pièces et aux fondements vérifiés.",
      ),
      section(
        "Demandes",
        "Énoncer les demandes et les montants justifiés, sans ajouter de prétention non demandée.",
      ),
      section(
        "Bordereau de pièces",
        "Lister les pièces effectivement fournies et distinguer les pièces manquantes.",
      ),
    ],
  },
  {
    id: "conclusions-defense",
    title: "Conclusions en défense",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    description:
      "Construisez une défense à partir des faits, des demandes adverses et de vos pièces.",
    output: "Projet de conclusions et points de défense à vérifier",
    minDocuments: 0,
    fields: [
      parties,
      court,
      position,
      facts,
      {
        id: "opposing",
        label: "Demandes et moyens adverses",
        placeholder:
          "Résumez les prétentions et arguments à traiter, ou identifiez la pièce jointe correspondante.",
        required: true,
        multiline: true,
      },
      constraints,
    ],
    sections: [
      section(
        "Parties et cadre procédural",
        "Identifier les parties et le cadre fourni, sans inventer de numéro de rôle.",
      ),
      section(
        "Faits et procédure",
        "Distinguer faits admis, contestés et non établis.",
      ),
      section(
        "Discussion en défense",
        "Traiter chaque prétention adverse et expliciter les preuves disponibles.",
      ),
      section(
        "Demandes au juge",
        "Rédiger un dispositif cohérent avec la défense et la mission.",
      ),
      section(
        "Pièces et vérifications",
        "Renvoyer aux pièces et aux fondements à vérifier.",
      ),
    ],
  },
  {
    id: "reponse-conclusions",
    title: "Réponse aux conclusions",
    category: "Contentieux",
    taskId: "response",
    kind: "draft",
    description:
      "Répondez aux écritures adverses, argument par argument, en identifiant les pièces utiles.",
    output: "Tableau de réponse et projet de conclusions",
    minDocuments: 1,
    fields: [
      court,
      position,
      {
        id: "opposingFile",
        label: "Écritures adverses à traiter",
        placeholder:
          "Nom du fichier joint et, si connue, date des conclusions.",
        required: true,
      },
      {
        id: "defence",
        label: "Position et arguments de réponse",
        placeholder:
          "Arguments à maintenir, points contestés, éléments nouveaux.",
        required: true,
        multiline: true,
      },
      constraints,
    ],
    sections: [
      section(
        "Cartographie des arguments adverses",
        "Pour chaque argument : citation et emplacement, réponse proposée, pièce utile, point restant à vérifier.",
      ),
      section(
        "Faits et procédure",
        "Présenter uniquement les évolutions établies du dossier.",
      ),
      section(
        "Discussion en réponse",
        "Traiter les arguments sans réponse, sans attribuer à l’adversaire de propos absents des écritures.",
      ),
      section(
        "Demandes et pièces",
        "Rédiger les demandes cohérentes avec la position fournie et identifier les pièces citées.",
      ),
    ],
  },
  {
    id: "mise-en-demeure",
    title: "Mise en demeure",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    description:
      "Préparez un courrier exposant les faits, les obligations invoquées et la demande du client.",
    output: "Projet de courrier à compléter",
    minDocuments: 0,
    fields: [
      parties,
      facts,
      requests,
      {
        id: "deadline",
        label: "Délai souhaité et mode d’envoi envisagé",
        placeholder:
          "Indiquez votre consigne, ou « à déterminer ». Aucun délai n’est calculé automatiquement.",
      },
      constraints,
    ],
    sections: [
      section(
        "Destinataire et objet",
        "Identifier le destinataire, l’émetteur et l’objet de la demande.",
      ),
      section(
        "Rappel des faits et engagements",
        "Rappeler les faits documentés et les obligations invoquées.",
      ),
      section(
        "Demande de régularisation",
        "Décrire l’action attendue. Ne pas inventer de délai ou d’effet juridique.",
      ),
      section(
        "Suites envisagées et annexes",
        "Présenter les suites proportionnées à la mission et lister les pièces jointes.",
      ),
    ],
  },
  {
    id: "contrat-prestation",
    title: "Contrat de prestation de services",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    description:
      "Cadrez une prestation, ses livrables, son prix et la répartition des obligations.",
    output: "Projet de contrat et clauses à arbitrer",
    minDocuments: 0,
    fields: [
      parties,
      position,
      {
        id: "services",
        label: "Prestation et livrables",
        placeholder: "Périmètre, livrables, exclusions, critères de réception.",
        required: true,
        multiline: true,
      },
      {
        id: "commercial",
        label: "Conditions économiques et calendrier",
        placeholder: "Prix, échéancier, durée et modalités de paiement connus.",
        required: true,
        multiline: true,
      },
      constraints,
    ],
    sections: [
      section(
        "Parties, objet et périmètre",
        "Définir la prestation et ses exclusions sans élargir les engagements convenus.",
      ),
      section(
        "Exécution et réception",
        "Préciser les livrables, obligations et critères d’acceptation convenus.",
      ),
      section(
        "Prix, durée et paiement",
        "Reprendre les conditions connues, laisser les arbitrages ouverts.",
      ),
      section(
        "Responsabilité, confidentialité et droits",
        "Reprendre uniquement les engagements établis. Laisser à confirmer tout point sans accord explicite.",
      ),
      section(
        "Fin du contrat et différends",
        "Adapter la fin du contrat et le règlement des différends après vérification du régime applicable.",
      ),
    ],
  },
  {
    id: "analyse-contrat",
    title: "Analyse des risques contractuels",
    category: "Contrats",
    taskId: "analysis",
    kind: "analysis",
    description:
      "Examinez les clauses du contrat selon les intérêts de la partie que vous accompagnez.",
    output: "Synthèse, matrice des risques et priorités de négociation",
    minDocuments: 1,
    fields: [
      position,
      {
        id: "contractContext",
        label: "Contexte du contrat",
        placeholder:
          "Type de contrat, activité, phase de négociation, statut des parties.",
        required: true,
        multiline: true,
      },
      {
        id: "focus",
        label: "Points d’attention",
        placeholder:
          "Responsabilité, durée, résiliation, prix, propriété intellectuelle, données…",
        multiline: true,
      },
      constraints,
    ],
    sections: [
      section(
        "Périmètre et synthèse",
        "Identifier les documents lus, le point de vue adopté et les limites de l’analyse.",
      ),
      section(
        "Matrice des risques",
        "Tableau Markdown : clause / extrait et emplacement / constat / impact pour la partie / priorité haute, moyenne, basse ou indéterminée / proposition de négociation. Motiver chaque priorité ; distinguer déséquilibre commercial et difficulté juridique.",
      ),
      section(
        "Points absents ou non déterminables",
        "Distinguer clause absente dans un document lu intégralement, clause non retrouvée dans les extraits et information manquante.",
      ),
      section(
        "Actions de négociation",
        "Proposer des modifications concrètes, avec leurs arbitrages et les références effectivement vérifiées.",
      ),
    ],
  },
  {
    id: "comparaison-contrats",
    title: "Comparaison de deux contrats",
    category: "Contrats",
    taskId: "analysis",
    kind: "analysis",
    description:
      "Comparez une version de référence et une nouvelle version, puis mesurez l’effet des changements.",
    output: "Tableau des écarts et recommandations",
    minDocuments: 2,
    maxDocuments: 2,
    fields: [
      position,
      {
        id: "focus",
        label: "Objectif de la comparaison",
        placeholder: "Points négociés et changements à examiner en priorité.",
        required: true,
        multiline: true,
      },
      constraints,
    ],
    sections: [
      section(
        "Versions et périmètre",
        "Identifier explicitement la version A de référence et la version B à comparer.",
      ),
      section(
        "Tableau des changements",
        "Tableau Markdown : thème / clause et emplacement en A / clause et emplacement en B / nature du changement / impact / action proposée. Distinguer ajout, suppression, modification de fond, reformulation et changement non déterminable.",
      ),
      section(
        "Effet des modifications",
        "Évaluer les changements du point de vue de la partie représentée. Ne pas présenter l’analyse IA comme un diff exhaustif mot à mot.",
      ),
      section(
        "Recommandations",
        "Prioriser les arbitrages et les vérifications. Ne pas conclure à une suppression si les extraits ne permettent pas de l’établir.",
      ),
    ],
  },
  {
    id: "note-juridique",
    title: "Note juridique",
    category: "Conseil",
    taskId: "research",
    kind: "draft",
    description:
      "Transformez une question et un contexte factuel en une note structurée et sourcée.",
    output: "Note de recherche et recommandations",
    minDocuments: 0,
    fields: [
      {
        id: "question",
        label: "Question juridique",
        placeholder: "La question précise à résoudre.",
        required: true,
        multiline: true,
      },
      facts,
      {
        id: "recipient",
        label: "Destinataire et niveau de détail",
        placeholder: "Client, direction juridique, associé…",
      },
      constraints,
    ],
    sections: [
      section(
        "Question et synthèse",
        "Formuler la question et une réponse conditionnée aux faits établis.",
      ),
      section(
        "Faits et hypothèses",
        "Séparer les faits fournis des hypothèses nécessaires.",
      ),
      section(
        "Analyse et sources",
        "Confronter les faits aux textes et décisions réellement consultés.",
      ),
      section(
        "Recommandations et points ouverts",
        "Proposer les suites possibles, leurs limites et les informations manquantes.",
      ),
    ],
  },
  {
    id: "synthese-dossier",
    title: "Synthèse chronologique de dossier",
    category: "Conseil",
    taskId: "summary",
    kind: "analysis",
    description:
      "Reconstituez la chronologie et reliez les faits aux pièces disponibles.",
    output: "Chronologie sourcée, acteurs et points à éclaircir",
    minDocuments: 1,
    fields: [
      {
        id: "objective",
        label: "Objet de la synthèse",
        placeholder:
          "Préparation d’une audience, reprise de dossier, point client…",
        required: true,
        multiline: true,
      },
      {
        id: "scope",
        label: "Période et périmètre",
        placeholder: "Dates, acteurs ou questions à privilégier.",
        multiline: true,
      },
      constraints,
    ],
    sections: [
      section(
        "Synthèse et acteurs",
        "Identifier les acteurs et la situation avec les seules informations établies.",
      ),
      section(
        "Chronologie sourcée",
        "Tableau Markdown : date connue ou indéterminée / fait / pièce et page / caractère établi, allégué ou contradictoire.",
      ),
      section(
        "Contradictions et pièces manquantes",
        "Signaler les divergences et les lacunes sans reconstituer des faits inconnus.",
      ),
      section(
        "Prochaines actions",
        "Lister les vérifications et les pièces à obtenir, sans calculer de délai de procédure.",
      ),
    ],
  },
  ...litigationDocumentTemplates,
  ...contractDocumentTemplates,
  ...advisoryDocumentTemplates,
  ...procedureDocumentTemplates,
  ...commercialDocumentTemplates,
  ...practiceDocumentTemplates,
];
export const findWorkflow = (id: string, custom: WorkflowTemplate[] = []) =>
  workflowTemplates.find((t) => t.id === id) ?? custom.find((t) => t.id === id);
export function missingFields(
  template: WorkflowTemplate,
  answers: Record<string, string>,
) {
  return template.fields
    .filter((f) => f.required && !answers[f.id]?.trim())
    .map((f) => f.label);
}
const workflowFieldPattern = /\{\{([^{}\r\n]+)\}\}/g;
const missingValue = "[À COMPLÉTER]";
export const invalidWordCharacter =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u;

export function workflowSectionError(
  section: WorkflowSection,
  fields: WorkflowField[],
) {
  const body = section.body ?? "";
  if (!validClauseFields(body, workflowFieldPattern))
    return "Insérez les champs sous la forme {{Libellé du champ}}.";
  const labels = new Set(fields.map((f) => f.label.trim().normalize("NFC")));
  const unknown = clauseFields(body, workflowFieldPattern).find(
    (label) => !labels.has(label.normalize("NFC")),
  );
  if (unknown) return `Le champ « ${unknown} » est absent de la fiche.`;
}

export function workflowSectionText(
  section: WorkflowSection,
  fields: WorkflowField[],
  answers: Record<string, string>,
) {
  if (!section.body?.trim()) return missingValue;
  const values = new Map(
    fields.map((f) => [f.label.trim().normalize("NFC"), answers[f.id]?.trim()]),
  );
  return substituteFields(
    section.body,
    workflowFieldPattern,
    (label) => values.get(label.normalize("NFC")) || missingValue,
    100_000,
    `Le texte de la rubrique « ${section.title} » dépasse 100 000 caractères une fois les réponses insérées.`,
  );
}

function literal(value: string) {
  return (
    value
      .replace(/[\\`*_{}\[\]<>#+!|~&=.)-]/g, "\\$&")
      // Keep an indented paragraph literal when Markdown is converted into Word.
      .replace(/^[ \t]+/gm, (indent) =>
        indent.replaceAll(" ", "&#32;").replaceAll("\t", "&#9;"),
      )
  );
}
export function workflowBrief(
  run: WorkflowRun,
  custom: WorkflowTemplate[] = [],
) {
  const template = findWorkflow(run.templateId, custom)!;
  return template.fields
    .map(
      (f) =>
        `**${literal(f.label)}**\n${literal(run.answers[f.id]?.trim() || "[À COMPLÉTER]")}`,
    )
    .join("\n\n");
}
export function workflowOutline(
  run: WorkflowRun,
  custom: WorkflowTemplate[] = [],
) {
  const template = findWorkflow(run.templateId, custom)!;
  const includePreparation = template.wordLayout !== "document";
  const parts = [`# ${literal(template.title)}`];
  if (includePreparation) {
    parts.push(
      "*Trame de travail à compléter — aucune recherche juridique ni génération IA effectuée.*",
      "## Fiche de préparation",
      workflowBrief(run, custom),
    );
  }
  let length = parts.join("\n\n").length;
  for (const [i, section] of template.sections.entries()) {
    const body = section.body
      ? workflowSectionText(section, template.fields, run.answers)
          .split(/\r\n?|\n/)
          .map(literal)
          .join("\n\n")
      : missingValue;
    const heading = `## ${i + 1}. ${literal(section.title)}`;
    const instruction =
      includePreparation && section.instruction
        ? `\n\n*${literal(section.instruction)}*`
        : "";
    const block = `${heading}\n\n${body}${instruction}`;
    length += 2 + block.length;
    if (length > 800_000)
      throw new Error(
        "La trame remplie dépasse 800 000 caractères. Raccourcissez les réponses ou le texte des rubriques.",
      );
    parts.push(block);
  }
  const result = parts.join("\n\n");
  if (invalidWordCharacter.test(result))
    throw new Error(
      "La trame contient un caractère incompatible avec Word. Vérifiez le texte du modèle et de ses réponses.",
    );
  return result;
}
