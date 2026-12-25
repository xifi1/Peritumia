import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { DomUtils, parseDocument } from "htmlparser2";
import { convertWordDocument, renderWordTemplate } from "./documents";
import { z } from "zod";
import {
  invalidWordCharacter,
  missingFields,
  workflowSectionText,
  type WorkflowTemplate,
} from "../shared/workflows";
import { currentAccess } from "./access";
import { inputDraftRevision, consumeInputDraft } from "./input-drafts";
import { htmlToWord } from "./office";
import { get, saveDraft, policyFor } from "./store";
import { mayExport, requireMatterExport } from "./matter-policy";
import { getTeamTemplate, getTemplateWordFile } from "./team-templates";
import { workflowSchema } from "./workflows";

const notFound = () => new PublicError("Modèle Word introuvable.", 404);
const requestSchema = z.object({
  inputDraft: inputDraftRevision.optional(),
  answers: workflowSchema.shape.answers,
  matterId: z.union([z.uuid(), z.literal("")]),
  temporary: z.boolean().optional(),
  contentHtml: z.string().max(1_000_000).optional(),
});

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export async function wordPreviewHtml(buffer: Buffer) {
  const value = await convertWordDocument(buffer, false);
  // The searchable preview contains body text; the editor and exports read the complete DOCX.
  const maxPreview = 140_000;
  const text = value.slice(0, maxPreview).trimEnd();
  const html = text
    .split(/(?:\r?\n){2}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
  return value.length > maxPreview
    ? html + "<p>[Aperçu du texte limité aux 140 000 premiers caractères.]</p>"
    : html;
}

export function sectionsHtml(
  template: WorkflowTemplate,
  answers: Record<string, string>,
) {
  const blocks: string[] = [];
  let length = 0;
  for (const [index, section] of template.sections.entries()) {
    const body = workflowSectionText(section, template.fields, answers);
    const paragraphs = body
      .split(/\r\n?|\n/)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("");
    const instruction =
      template.wordLayout !== "document" && section.instruction
        ? `<p><em>${escapeHtml(section.instruction)}</em></p>`
        : "";
    const block = `<h2>${index + 1}. ${escapeHtml(section.title)}</h2>${paragraphs}${instruction}`;
    length += block.length;
    if (length > 1_000_000)
      throw new Error(
        "Les rubriques dépassent la taille maximale d’un document.",
      );
    blocks.push(block);
  }
  return blocks.join("");
}

function assistantBody(html: string) {
  const { children } = parseDocument(html);
  const text = DomUtils.innerText(children);
  if (!text.trim())
    throw new Error("Le texte à insérer dans le modèle est vide.");
  if (invalidWordCharacter.test(html) || invalidWordCharacter.test(text))
    throw new Error(
      "Le texte à insérer contient un caractère incompatible avec Word.",
    );
  return html;
}

export async function renderTemplateWordBuffer(
  templateId: string,
  input: Record<string, string>,
  contentHtml?: string,
) {
  currentAccess(true);
  const template = getTeamTemplate(templateId);
  if (!template?.wordFile) throw notFound();
  const answers = workflowSchema.shape.answers.parse(input);
  if (
    Object.keys(answers).some(
      (key) => !template.fields.some((f) => f.id === key),
    )
  )
    throw new Error("La fiche comporte un champ inconnu.");
  if (Object.values(answers).some((value) => invalidWordCharacter.test(value)))
    throw new Error(
      "Une réponse contient un caractère incompatible avec Word.",
    );
  const missing = missingFields(template, answers);
  if (missing.length)
    throw new Error(`Complétez la fiche : ${missing.join(", ")}.`);
  const source = getTemplateWordFile(template.id);
  if (!source) throw notFound();
  const fields = new Map(
    template.fields.map((field) => [
      field.label.normalize("NFC"),
      answers[field.id]?.trim() || "[À COMPLÉTER]",
    ]),
  );
  const html =
    contentHtml === undefined
      ? sectionsHtml(template, answers)
      : assistantBody(
          requestSchema.shape.contentHtml.unwrap().parse(contentHtml),
        );
  const content = html ? await htmlToWord(html) : null;
  const result = await renderWordTemplate(source, fields, content);
  currentAccess(true);
  return result;
}

export async function createTemplateWordDraft(
  templateId: string,
  input: unknown,
) {
  currentAccess(true);
  const { answers, matterId, temporary, contentHtml, inputDraft } =
    requestSchema.parse(input);
  if (inputDraft && (temporary || contentHtml !== undefined))
    throw new PublicError(
      "Cette fiche ne correspond pas à une création de trame enregistrée.",
      400,
    );
  function checkMatter() {
    currentAccess(true);
    if (matterId && !get("matters", matterId))
      throw new PublicError("Dossier introuvable.", 404);
  }
  checkMatter();
  const template = getTeamTemplate(templateId);
  if (!template?.wordFile) throw notFound();
  const buffer = await renderTemplateWordBuffer(
    template.id,
    answers,
    contentHtml,
  );
  const html = await wordPreviewHtml(buffer);
  checkMatter();
  if (temporary) {
    // Office builds its own document from the source. Keep a text-only preview when the file may not leave.
    if (
      matterId &&
      (!mayExport(matterId) || policyFor(matterId).doubleApproval)
    )
      return { base64: "", html };
    requireMatterExport(matterId, "");
    return { base64: buffer.toString("base64"), html };
  }
  const draft = {
    id: randomUUID(),
    matterId,
    title:
      contentHtml === undefined ? `${template.title} — trame` : template.title,
    html,
    updatedAt: new Date().toISOString(),
  };
  saveDraft(
    draft,
    buffer,
    inputDraft
      ? () =>
          consumeInputDraft(
            "workflow:" + templateId,
            matterId,
            inputDraft.revision,
            inputDraft,
          )
      : undefined,
  );
  return draft;
}
