import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  assemblyAnswerLimit,
  assemblyClauseLimit,
  assemblyFieldLimit,
  assemblyFieldValues,
  assemblySlots,
  supportsAssembly,
  type AssemblySlotId,
  type ContractAssemblyRequest,
} from "../shared/contract-assembly";
import {
  clauseFields,
  clauseTag,
  fillClause,
  type Clause,
} from "../shared/clauses";
import {
  findWorkflow,
  invalidWordCharacter,
  missingFields,
  workflowSectionText,
  type WorkflowTemplate,
} from "../shared/workflows";
import { currentAccess } from "./access";
import { publishedClause } from "./clauses";
import { htmlToWord } from "./office";
import { get, saveDraft } from "./store";
import { getTemplateWordFile, teamTemplates } from "./team-templates";
import { renderWordTemplate } from "./documents";
import { wordPreviewHtml } from "./team-template-render";

const requestSchema = z.strictObject({
  templateId: z.string().min(1).max(80),
  matterId: z.union([z.uuid(), z.literal("")]),
  answers: z
    .record(z.string().max(80), z.string().max(assemblyAnswerLimit))
    .refine((answers) => Object.keys(answers).length <= 15),
  selections: z
    .array(
      z.strictObject({
        slot: z.enum(assemblySlots.map((s) => s.id)),
        id: z.uuid(),
        revision: z.int().positive(),
      }),
    )
    .min(1)
    .max(assemblySlots.length),
  fields: z.array(
    z.strictObject({
      name: z.string().trim().min(1).max(60),
      value: z.string().max(assemblyFieldLimit).trim().min(1),
    }),
  ),
});
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const sectionForSlot: Record<AssemblySlotId, string> = {
  recette: "Exécution et réception",
  facturation: "Prix, durée et paiement",
  reversibilite: "Fin du contrat et différends",
};

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function outline(
  template: WorkflowTemplate,
  request: ContractAssemblyRequest,
  selected: Map<AssemblySlotId, Clause>,
  values: Map<string, string>,
) {
  const title = escapeHtml(template.title);
  const html = template.wordFile
    ? []
    : [
        `<h1>${title}</h1>`,
        "<p><em>Trame de travail à compléter et à relire.</em></p>",
        "<h2>Fiche de préparation</h2>",
      ];
  for (const field of template.wordFile ? [] : template.fields) {
    html.push(`<p><strong>${escapeHtml(field.label)}</strong></p>`);
    const answer = request.answers[field.id]?.trim() || "[À COMPLÉTER]";
    html.push(`<p>${escapeHtml(answer).replace(/\r\n?|\n/g, "<br>")}</p>`);
  }

  const slotSections = new Map<AssemblySlotId, number>();
  for (const slot of assemblySlots)
    slotSections.set(
      slot.id,
      template.sections.findIndex(
        (section) => section.title === sectionForSlot[slot.id],
      ),
    );

  function appendSlot(slot: (typeof assemblySlots)[number]) {
    const clause = selected.get(slot.id);
    html.push(`<h3>${slot.label}</h3>`);
    if (!clause) {
      html.push("<p>[À COMPLÉTER] — Aucune clause sélectionnée.</p>");
      return;
    }
    const text = fillClause(clause.body, values, assemblyClauseLimit);
    const paragraphs = text
      .split(/\r\n?|\n/)
      .map((line) => `<p>${escapeHtml(line)}</p>`);
    html.push(
      `<div data-peritumia-clause="${clauseTag(clause)}">${paragraphs.join("")}</div>`,
    );
  }

  for (const [index, section] of template.sections.entries()) {
    html.push(`<h2>${index + 1}. ${escapeHtml(section.title)}</h2>`);
    if (section.instruction)
      html.push(`<p><em>${escapeHtml(section.instruction)}</em></p>`);
    const slots = assemblySlots.filter(
      (slot) => slotSections.get(slot.id) === index,
    );
    if (section.body || !slots.length) {
      const text = workflowSectionText(
        section,
        template.fields,
        request.answers,
      );
      for (const paragraph of text.split(/\r\n?|\n/))
        html.push(`<p>${escapeHtml(paragraph)}</p>`);
    }
    for (const slot of slots) appendSlot(slot);
  }
  // Cabinet models may rename or remove the base sections.
  const unplaced = assemblySlots.filter(
    (slot) => slotSections.get(slot.id) === -1,
  );
  if (unplaced.length) {
    html.push("<h2>Clauses de prestation</h2>");
    for (const slot of unplaced) appendSlot(slot);
  }
  return html.join("");
}

export async function assembleContract(input: unknown) {
  currentAccess(true);
  const request: ContractAssemblyRequest = requestSchema.parse(input);
  if (request.matterId && !get("matters", request.matterId))
    throw fail("Dossier introuvable.", 404);
  const template = findWorkflow(request.templateId, teamTemplates());
  if (!template || !supportsAssembly(template))
    throw fail("Modèle de prestation introuvable.", 404);
  if (
    Object.keys(request.answers).some(
      (id) => !template.fields.some((f) => f.id === id),
    )
  )
    throw fail("La fiche comporte un champ inconnu.");
  const missing = missingFields(template, request.answers);
  if (missing.length) throw fail(`Complétez la fiche : ${missing.join(", ")}.`);

  const selected = new Map<AssemblySlotId, Clause>();
  const clauseIds = new Set<string>();
  for (const { slot, id, revision } of request.selections) {
    if (selected.has(slot) || clauseIds.has(id))
      throw fail(
        "Chaque rubrique et chaque clause ne peuvent être sélectionnées qu’une fois.",
      );
    selected.set(slot, publishedClause(id, revision));
    clauseIds.add(id);
  }

  const requiredNames = new Set(
    [...selected.values()].flatMap((c) => clauseFields(c.body)),
  );
  const extraNames = new Set<string>();
  for (const { name } of request.fields) {
    if (
      !requiredNames.has(name) ||
      extraNames.has(name) ||
      template.fields.some((f) => f.label === name)
    )
      throw fail(
        "La préparation comporte un champ de clause inconnu ou en double.",
      );
    extraNames.add(name);
  }
  const values = assemblyFieldValues(template, request.answers, request.fields);
  for (const name of requiredNames) {
    if (!values.get(name))
      throw fail(`Renseignez le champ de clause « ${name} ».`);
  }

  const html = outline(template, request, selected, values);
  if (html.length > 1_000_000)
    throw fail("La trame dépasse la taille maximale d’un document.");
  const titles = new Map(
    [...selected.values()].map((c) => [clauseTag(c), c.title]),
  );
  if (
    invalidWordCharacter.test(html) ||
    [...titles.values()].some((title) => invalidWordCharacter.test(title))
  )
    throw fail(
      "La trame contient un caractère incompatible avec Word. Vérifiez le texte copié dans la fiche, le modèle et les clauses choisies.",
    );
  let buffer = await htmlToWord(html, titles);
  let preview = html;
  if (template.wordFile) {
    const original = getTemplateWordFile(template.id);
    if (!original)
      throw fail("Le fichier Word de cette version est introuvable.", 404);
    buffer = await renderWordTemplate(original, values, buffer);
    preview = await wordPreviewHtml(buffer);
  }
  currentAccess(true);
  if (request.matterId && !get("matters", request.matterId))
    throw fail("Dossier introuvable.", 404);
  const draft = {
    id: randomUUID(),
    matterId: request.matterId,
    title: `${template.title} — trame assemblée`,
    html: preview,
    updatedAt: new Date().toISOString(),
  };
  saveDraft(draft, buffer);
  return draft;
}
