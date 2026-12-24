import { PublicError } from "./public-error";
import { z } from "zod";
import { createHash } from "node:crypto";
import { db } from "./store";
import { currentAccess, requireAdmin } from "./access";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import { inspectUploadedTemplate } from "./documents";
import {
  findWorkflow,
  invalidWordCharacter,
  workflowSectionError,
  type TeamTemplate,
} from "../shared/workflows";

db.exec(`CREATE TABLE IF NOT EXISTS team_templates (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  family TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY(workspace_id,family,revision)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS team_word_files (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  digest TEXT NOT NULL, content BLOB NOT NULL,
  PRIMARY KEY(workspace_id,digest)
);
CREATE TABLE IF NOT EXISTS team_template_files (
  workspace_id TEXT NOT NULL, family TEXT NOT NULL, revision INTEGER NOT NULL,
  digest TEXT NOT NULL, PRIMARY KEY(workspace_id,family,revision),
  FOREIGN KEY(workspace_id,family,revision) REFERENCES team_templates(workspace_id,family,revision) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id,digest) REFERENCES team_word_files(workspace_id,digest) ON DELETE CASCADE
)`);

function revisionKey(id: string) {
  const [family, revision] = id.split(".");
  return [currentAccess().workspaceId, family, Number(revision)] as const;
}

export function getTeamTemplate(id: string): TeamTemplate | undefined {
  const row = db
    .prepare(
      "SELECT data FROM team_templates WHERE workspace_id=? AND family=? AND revision=?",
    )
    .get(...revisionKey(id));
  if (!row) return;
  const template = JSON.parse(String(row.data)) as TeamTemplate;
  return template.id === id ? template : undefined;
}

export function getTemplateWordFile(id: string): Buffer | undefined {
  if (!getTeamTemplate(id)?.wordFile) return;
  const row = db
    .prepare(
      `SELECT content FROM team_template_files
    JOIN team_word_files USING(workspace_id,digest)
    WHERE workspace_id=? AND family=? AND revision=?`,
    )
    .get(...revisionKey(id));
  if (!row)
    throw new PublicError(
      "Le fichier Word de cette publication est indisponible.",
    );
  return Buffer.from(row.content as Uint8Array);
}

export const maxTemplateBytes = 10 * 1024 * 1024;
export async function inspectTemplateUpload(
  name: string,
  buffer: Buffer,
  signal?: AbortSignal,
) {
  requireAdmin();
  if (
    !/\.(docx|dotx)$/i.test(name) ||
    /[\x00-\x1f/\\]/.test(name) ||
    name.length > 255
  )
    throw new PublicError(
      "Choisissez un fichier Word .docx ou .dotx avec un nom valide.",
    );
  if (buffer.length > maxTemplateBytes)
    throw new PublicError("Le modèle Word dépasse 10 Mo.");
  const inspected = await inspectUploadedTemplate(buffer, signal);
  signal?.throwIfAborted();
  requireAdmin();
  if (
    inspected.fields.length > 15 ||
    inspected.fields.some((f) => f.length > 180)
  )
    throw new PublicError(
      "Le fichier Word peut référencer jusqu’à 15 champs de 180 caractères chacun.",
    );
  if (
    new Set(
      inspected.fields.map((f) => f.normalize("NFC").toLocaleLowerCase("fr")),
    ).size !== inspected.fields.length
  )
    throw new PublicError(
      "Utilisez la même casse pour chaque occurrence d’un champ dans le fichier Word.",
    );
  return {
    meta: { name, ...inspected },
    buffer,
    digest: createHash("sha256").update(buffer).digest("hex"),
  };
}

export function teamTemplates(): TeamTemplate[] {
  return db
    .prepare(
      "SELECT data FROM team_templates WHERE workspace_id=? ORDER BY family,revision DESC",
    )
    .all(currentAccess().workspaceId)
    .map((row) => JSON.parse(String(row.data)));
}

const text = (max: number) => z.string().trim().min(1).max(max);
const customTasks = {
  Contentieux: "procedure",
  Contrats: "contract",
  Conseil: "research",
};
const schema = z.object({
  inputDraft: inputDraftRevision.optional(),
  family: z.uuid(),
  baseId: text(80).nullable(),
  previousId: text(80).optional(),
  title: text(180),
  category: z.enum(["Contentieux", "Contrats", "Conseil"]).optional(),
  description: text(800).optional(),
  output: text(300).optional(),
  removeWordFile: z.boolean().optional(),
  expectedPieces: z.array(text(180)).max(100).optional(),
  fields: z
    .array(
      z.object({
        id: z
          .string()
          .regex(/^[a-zA-Z][\w-]{0,79}$/)
          .refine(
            (id) => !Object.hasOwn(Object.prototype, id) && id !== "prototype",
          ),
        label: text(180),
        placeholder: z.string().trim().max(800),
        required: z.boolean().optional(),
        multiline: z.boolean().optional(),
      }),
    )
    .max(15),
  sections: z
    .array(
      z.object({
        title: text(180),
        instruction: z.string().trim().max(1500),
        body: z.string().trim().max(6000).optional(),
      }),
    )
    .max(30),
});
export function publishTemplate(
  input: unknown,
  upload?: Awaited<ReturnType<typeof inspectTemplateUpload>>,
) {
  const { workspaceId } = requireAdmin();
  const data = schema.parse(input);
  if (upload && data.removeWordFile)
    throw new PublicError(
      "Choisissez de remplacer ou de retirer le fichier Word.",
    );
  if (
    [data.title, ...data.fields.map((field) => field.label)].some((value) =>
      invalidWordCharacter.test(value),
    )
  )
    throw new PublicError(
      "Un titre ou un libellé du modèle contient un caractère incompatible avec Word.",
    );
  const base = data.baseId === null ? undefined : findWorkflow(data.baseId);
  if (data.baseId !== null && base?.kind !== "draft")
    throw new PublicError("Choisissez une trame de rédaction existante.");
  if (
    new Set(data.fields.map((f) => f.id)).size !== data.fields.length ||
    new Set(
      data.fields.map((f) => f.label.normalize("NFC").toLocaleLowerCase("fr")),
    ).size !== data.fields.length
  )
    throw new PublicError(
      "Donnez à chaque champ un libellé et un identifiant distincts.",
    );
  for (const [index, section] of data.sections.entries()) {
    if (
      invalidWordCharacter.test(
        section.title + section.instruction + (section.body ?? ""),
      )
    )
      throw new PublicError(
        `Rubrique ${index + 1} : le texte contient un caractère incompatible avec Word.`,
      );
    if (!section.body && !section.instruction)
      throw new PublicError(
        `Rubrique ${index + 1} : indiquez une consigne ou un texte type.`,
      );
    const error = workflowSectionError(section, data.fields);
    if (error) throw new PublicError(`Rubrique ${index + 1} : ${error}`);
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    const previous = data.previousId
      ? getTeamTemplate(data.previousId)
      : undefined;
    if (
      data.previousId &&
      (!previous ||
        previous.baseId !== data.baseId ||
        previous.family !== data.family)
    )
      throw new PublicError("Modèle introuvable dans cet espace.", 404);
    const family = data.family;
    const revision = (previous?.revision ?? 0) + 1;
    const wordFile =
      upload?.meta ?? (data.removeWordFile ? undefined : previous?.wordFile);
    if (!wordFile && (!data.fields.length || !data.sections.length))
      throw new PublicError(
        "Ajoutez au moins un champ et une rubrique au modèle sans fichier Word.",
      );
    if (wordFile) {
      const labels = new Set(data.fields.map((f) => f.label.normalize("NFC")));
      const missing = wordFile.fields.filter(
        (name) => !labels.has(name.normalize("NFC")),
      );
      if (missing.length)
        throw new PublicError(
          `La fiche doit contenir les champs du fichier Word : ${missing.join(", ")}.`,
        );
      if (labels.has("Contenu"))
        throw new PublicError(
          "Le nom « Contenu » est réservé aux rubriques du document Word.",
        );
    }
    const source = previous ?? base;
    const category = data.category ?? source?.category;
    const description = data.description ?? source?.description;
    const output = data.output ?? source?.output;
    if (!category || !description || !output)
      throw new PublicError(
        "Renseignez la catégorie, la description et le livrable du modèle.",
      );
    const template: TeamTemplate = {
      ...source,
      category,
      kind: "draft",
      taskId: base?.taskId ?? customTasks[category],
      minDocuments: base?.minDocuments ?? 0,
      description,
      output,
      title: data.title,
      fields: data.fields,
      sections: data.sections,
      id: family + "." + revision,
      family,
      revision,
      baseId: data.baseId,
    };
    if (data.expectedPieces) {
      const keys = new Set(
        data.expectedPieces.map((label) =>
          label.normalize("NFC").toLocaleLowerCase("fr"),
        ),
      );
      if (keys.size !== data.expectedPieces.length)
        throw new PublicError(
          "Chaque pièce attendue doit avoir un libellé distinct.",
        );
      if (data.expectedPieces.length)
        template.expectedPieces = data.expectedPieces;
      else delete template.expectedPieces;
    }
    if (wordFile) template.wordFile = wordFile;
    else delete template.wordFile;
    const digestFor = (id: string) =>
      db
        .prepare(
          "SELECT digest FROM team_template_files WHERE workspace_id=? AND family=? AND revision=?",
        )
        .get(...revisionKey(id))?.digest as string | undefined;
    const digest =
      upload?.digest ??
      (wordFile && previous ? digestFor(previous.id) : undefined);
    if (wordFile && !digest)
      throw new PublicError(
        "Le fichier Word de cette publication est indisponible.",
      );
    const published = getTeamTemplate(template.id);
    if (published) {
      if (
        JSON.stringify(published) !== JSON.stringify(template) ||
        digestFor(published.id) !== digest
      )
        throw new PublicError(
          "Une autre version a été publiée. Rechargez les modèles.",
          409,
        );
      db.exec("COMMIT");
      return published;
    }
    // A replay of an already committed publication must leave the next draft intact.
    if (data.inputDraft) {
      consumeInputDraft(
        previous || base ? "template-editor:manage" : "template-editor:create",
        "",
        data.inputDraft.revision,
        data.inputDraft,
      );
    }
    db.prepare("INSERT INTO team_templates VALUES(?,?,?,?)").run(
      workspaceId,
      family,
      revision,
      JSON.stringify(template),
    );
    if (upload)
      db.prepare("INSERT OR IGNORE INTO team_word_files VALUES(?,?,?)").run(
        workspaceId,
        upload.digest,
        upload.buffer,
      );
    if (digest)
      db.prepare("INSERT INTO team_template_files VALUES(?,?,?,?)").run(
        workspaceId,
        family,
        revision,
        digest,
      );
    db.exec("COMMIT");
    return template;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
