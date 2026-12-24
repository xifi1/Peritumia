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
  type AssemblySlot,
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
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import { publishedClause } from "./clauses";
import { htmlToWord } from "./office";
import { db, get, writeDraft } from "./store";
import { checkAssemblyGuide } from "./clause-guide";
import { getTemplateWordFile, teamTemplates } from "./team-templates";
import { renderWordTemplate } from "./documents";
import { wordPreviewHtml } from "./team-template-render";

const requestSchema = z.strictObject({
  inputDraft: inputDraftRevision.optional(),
  workflowDraft: inputDraftRevision.optional(),
  templateId: z.string().min(1).max(80),
  guideRevision: z.int().nonnegative().optional(),
  matterId: z.union([z.uuid(), z.literal("")]),
  answers: z
    .record(z.string().max(80), z.string().max(assemblyAnswerLimit))
    .refine((answers) => Object.keys(answers).length <= 15),
  selections: z
    .array(
      z.strictObject({
        slot: z.string().min(1).max(40),
        id: z.uuid(),
        revision: z.int().positive(),
      }),
    )
    .min(1)
    .max(34),
  fields: z.array(
    z.strictObject({
      name: z.string().trim().min(1).max(60),
      value: z.string().max(assemblyFieldLimit).trim().min(1),
    }),
  ),
});
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function outline(
  template: WorkflowTemplate,
  request: ContractAssemblyRequest,
  slots: AssemblySlot[],
  selected: Map<string, Clause>,
  values: Map<string, string>,
) {
  const title = escapeHtml(template.title);
  const html = template.wordFile ? [] : [`<h1>${title}</h1>`];
  if (!template.wordFile && template.wordLayout !== "document") {
    html.push(
      "<p><em>Trame de travail à compléter et à relire.</em></p>",
      "<h2>Fiche de préparation</h2>",
    );
    for (const field of template.fields) {
      html.push(`<p><strong>${escapeHtml(field.label)}</strong></p>`);
      const answer = request.answers[field.id]?.trim() || "[À COMPLÉTER]";
      html.push(`<p>${escapeHtml(answer).replace(/\r\n?|\n/g, "<br>")}</p>`);
    }
  }

  function appendSlot(slot: AssemblySlot) {
    const clause = selected.get(slot.id);
    if (!clause && !slot.placeholder) return;
    if (slot.subheading) html.push(`<h3>${escapeHtml(slot.label)}</h3>`);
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
    if (template.wordLayout !== "document" && section.instruction)
      html.push(`<p><em>${escapeHtml(section.instruction)}</em></p>`);
    const destinations = slots.filter((slot) => slot.sectionIndex === index);
    if (
      section.body ||
      !destinations.some((s) => selected.has(s.id) || s.placeholder)
    ) {
      const text = workflowSectionText(
        section,
        template.fields,
        request.answers,
      );
      for (const paragraph of text.split(/\r\n?|\n/))
        html.push(`<p>${escapeHtml(paragraph)}</p>`);
    }
    for (const slot of destinations) appendSlot(slot);
  }
  // Cabinet models may rename or remove the base sections.
  const unplaced = slots.filter(
    (slot) =>
      slot.sectionIndex === -1 && (slot.placeholder || selected.has(slot.id)),
  );
  if (unplaced.length) {
    html.push(
      unplaced.some((s) => s.placeholder)
        ? "<h2>Clauses de prestation</h2>"
        : "<h2>Clauses complémentaires</h2>",
    );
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
    throw fail("Modèle de rédaction de contrat introuvable.", 404);
  if (
    Object.keys(request.answers).some(
      (id) => !template.fields.some((f) => f.id === id),
    )
  )
    throw fail("La fiche comporte un champ inconnu.");
  const missing = missingFields(template, request.answers);
  if (missing.length) throw fail(`Complétez la fiche : ${missing.join(", ")}.`);

  const slots = assemblySlots(
    template,
    request.selections.map((s) => s.slot),
  );
  const selected = new Map<string, Clause>();
  const clauseIds = new Set<string>();
  for (const { slot, id, revision } of request.selections) {
    if (!slots.some((s) => s.id === slot))
      throw fail(
        "Cette rubrique ne fait pas partie de cette version du modèle.",
      );
    if (selected.has(slot) || clauseIds.has(id))
      throw fail(
        "Chaque rubrique et chaque clause ne peuvent être sélectionnées qu’une fois.",
      );
    selected.set(slot, publishedClause(id, revision));
    clauseIds.add(id);
  }

  const guideRevision = checkAssemblyGuide(
    template,
    request.selections,
    request.guideRevision,
  );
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

  const html = outline(template, request, slots, selected, values);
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
    // Imported Word fields use normalized Unicode labels, including in headers.
    const wordValues = new Map(
      template.fields.map((field) => [
        field.label.normalize("NFC"),
        values.get(field.label) ?? "",
      ]),
    );
    buffer = await renderWordTemplate(original, wordValues, buffer);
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
  db.exec("BEGIN IMMEDIATE");
  try {
    checkAssemblyGuide(template, request.selections, guideRevision);
    // Both forms contribute to the same Word file. Recheck their revisions
    // after rendering so a concurrent edit cannot be lost or filed by mistake.
    for (const [prefix, draft] of [
      ["assembly", request.inputDraft],
      ["workflow", request.workflowDraft],
    ] as const) {
      if (draft)
        consumeInputDraft(
          prefix + ":" + request.templateId,
          request.matterId,
          draft.revision,
          draft,
        );
    }
    writeDraft(draft, buffer.toString("base64"));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return draft;
}
