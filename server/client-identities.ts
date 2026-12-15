import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Matter } from "../src/types";
import { requireAdmin } from "./access";
import { db, get } from "./store";
import { auditMatter } from "./matter-policy";
import { PublicError } from "./public-error";

// Only a deliberate, reversible match can join two files. A separate random
// key avoids exposing the id of a matter that subsequently becomes private.
db.exec(`CREATE TABLE IF NOT EXISTS verified_clients (
  matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL, verified_name TEXT NOT NULL,
  verified_at TEXT NOT NULL, verified_by TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS clear_stale_client_identity AFTER UPDATE OF data ON records
WHEN NEW.kind='matters' AND (
  json_extract(OLD.data,'$.client') IS NOT json_extract(NEW.data,'$.client')
  OR json_extract(OLD.data,'$.contacts') IS NOT json_extract(NEW.data,'$.contacts')
)
BEGIN DELETE FROM verified_clients WHERE matter_id=NEW.id; END;`);
export function clientId(m: Pick<Matter, "id" | "client">): string | null {
  const match = db
    .prepare(
      "SELECT client_id FROM verified_clients WHERE matter_id=? AND verified_name=?",
    )
    .get(m.id, m.client || "");
  return match ? String(match.client_id) : null;
}

const match = z.strictObject({
  id: z.uuid(),
  clientId: z.uuid().nullable(),
  client: z.string(),
  contacts: z.string(),
});
const operation = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("link"),
    source: match,
    target: match,
    confirmed: z.literal(true),
  }),
  z.strictObject({
    kind: z.literal("unlink"),
    source: match,
    confirmed: z.literal(true),
  }),
]);
function checked(input: z.infer<typeof match>) {
  const matter = get<Matter>("matters", input.id);
  if (!matter) throw new PublicError("Dossier introuvable.", 404);
  if (
    !matter.client?.trim() ||
    matter.client !== input.client ||
    (matter.contacts || "") !== input.contacts ||
    clientId(matter) !== input.clientId
  )
    throw new PublicError(
      "La fiche a changé. Actualisez et contrôlez à nouveau les identités.",
      409,
    );
  return matter;
}

export function changeClientIdentity(input: unknown) {
  const { userId } = requireAdmin();
  const action = operation.parse(input);
  db.exec("SAVEPOINT verify_client");
  try {
    const source = checked(action.source);
    if (action.kind === "unlink") {
      if (!action.source.clientId)
        throw new PublicError("Ce dossier est déjà séparé.", 409);
      db.prepare("DELETE FROM verified_clients WHERE matter_id=?").run(
        source.id,
      );
      auditMatter(source.id, "Dossier séparé de la fiche client");
    } else {
      const target = checked(action.target);
      if (source.id === target.id || action.target.clientId)
        throw new PublicError(
          "Choisissez un autre dossier ou séparez-le de sa fiche actuelle.",
          409,
        );
      const key = action.source.clientId ?? randomUUID();
      const insert = db.prepare(
        "INSERT OR REPLACE INTO verified_clients VALUES(?,?,?,?,?)",
      );
      for (const m of [source, target]) {
        insert.run(m.id, key, m.client, new Date().toISOString(), userId);
        auditMatter(m.id, "Rattachement à une fiche client après vérification");
      }
    }
    db.exec("RELEASE verify_client");
  } catch (e) {
    db.exec("ROLLBACK TO verify_client; RELEASE verify_client");
    throw e;
  }
}
