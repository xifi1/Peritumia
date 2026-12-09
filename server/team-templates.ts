import { z } from "zod";
import { db } from "./store";
import { currentAccess, requireAdmin } from "./access";
import { findWorkflow, type TeamTemplate } from "../shared/workflows";

db.exec(`CREATE TABLE IF NOT EXISTS team_templates (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  family TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY(workspace_id,family,revision)
)`);

export function teamTemplates(): TeamTemplate[] {
  return db
    .prepare(
      "SELECT data FROM team_templates WHERE workspace_id=? ORDER BY family,revision DESC",
    )
    .all(currentAccess().workspaceId)
    .map((row) => JSON.parse(String(row.data)));
}

const text = (max: number) => z.string().trim().min(1).max(max);
const schema = z.object({
  family: z.uuid(),
  baseId: text(80),
  previousId: text(80).optional(),
  title: text(180),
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
    .min(1)
    .max(15),
  sections: z
    .array(z.object({ title: text(180), instruction: text(1500) }))
    .min(1)
    .max(30),
});
export function publishTemplate(input: unknown) {
  requireAdmin();
  const ws = currentAccess().workspaceId;
  if (
    db.prepare("SELECT kind FROM workspaces WHERE id=?").get(ws)?.kind !==
    "team"
  )
    throw Object.assign(new Error("Choisissez un espace de cabinet."), {
      status: 403,
    });
  const data = schema.parse(input);
  const base = findWorkflow(data.baseId);
  if (
    !base ||
    base.kind !== "draft" ||
    new Set(data.fields.map((f) => f.id)).size !== data.fields.length ||
    new Set(
      data.fields.map((f) => f.label.normalize("NFC").toLocaleLowerCase("fr")),
    ).size !== data.fields.length
  )
    throw new Error(
      "Choisissez une trame de rédaction et donnez à chaque champ un libellé et un identifiant distincts.",
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const versions = teamTemplates();
    const previous = versions.find((t) => t.id === data.previousId);
    if (data.previousId && (!previous || previous.baseId !== base.id))
      throw Object.assign(new Error("Modèle du cabinet introuvable."), {
        status: 404,
      });
    if (previous && previous.family !== data.family)
      throw Object.assign(new Error("Modèle du cabinet introuvable."), {
        status: 404,
      });
    const family = data.family;
    const revision = (previous?.revision ?? 0) + 1;
    const template: TeamTemplate = {
      ...base,
      title: data.title,
      fields: data.fields,
      sections: data.sections,
      id: family + "." + revision,
      family,
      revision,
      baseId: base.id,
    };
    const published = versions.find((t) => t.id === template.id);
    if (published) {
      if (JSON.stringify(published) !== JSON.stringify(template))
        throw Object.assign(
          new Error("Une autre version a été publiée. Rechargez les modèles."),
          { status: 409 },
        );
      db.exec("COMMIT");
      return published;
    }
    db.prepare("INSERT INTO team_templates VALUES(?,?,?,?)").run(
      ws,
      family,
      revision,
      JSON.stringify(template),
    );
    db.exec("COMMIT");
    return template;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
