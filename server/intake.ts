import { PublicError } from "./public-error";
import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { db, get, put } from "./store";
import { currentAccess } from "./access";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import { protectedCompanyName } from "../shared/matter-companies";
import { syncMatterCompanies } from "./matter-companies";
import { resolveCompanyHit } from "./company-search";
import type { Matter } from "../src/types";
import {
  initialParty,
  partyRoles,
  type IntakeParty,
  type IntakeSummary,
  type IntakeMatch,
  type IntakeDetails,
  type IntakeRegistry,
  type DecisionKind,
} from "../shared/intake";

db.exec(`
CREATE TABLE IF NOT EXISTS intake_files (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, owner_id TEXT NOT NULL,
  matter_id TEXT UNIQUE REFERENCES records(id) ON DELETE CASCADE,
  parties TEXT NOT NULL, revision INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS intake_workspace ON intake_files(workspace_id);
CREATE TABLE IF NOT EXISTS intake_decisions (
  id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES intake_files(id) ON DELETE CASCADE,
  author TEXT NOT NULL, revision INTEGER NOT NULL, outcome TEXT NOT NULL, note TEXT NOT NULL, source_key TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS intake_decision_file ON intake_decisions(file_id);
CREATE TABLE IF NOT EXISTS intake_referrals (
  id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES intake_files(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, requester TEXT NOT NULL, recipient TEXT NOT NULL, source_key TEXT NOT NULL,
  name TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT '',
  UNIQUE(file_id, revision, requester, recipient, source_key, name)
);
CREATE TABLE IF NOT EXISTS intake_referral_queries (
  referral_id TEXT PRIMARY KEY REFERENCES intake_referrals(id) ON DELETE CASCADE, name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS intake_decision_matches (
  decision_id TEXT PRIMARY KEY REFERENCES intake_decisions(id) ON DELETE CASCADE, label TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS intake_referral_recipient ON intake_referrals(recipient, outcome);
CREATE TABLE IF NOT EXISTS intake_review_holds (
  decision_id TEXT PRIMARY KEY REFERENCES intake_decisions(id) ON DELETE CASCADE
);
-- Les réponses anciennes ne sont pas horodatées. À la seule installation
-- du déclencheur, reprendre tout contrôle potentiellement antérieur à l’alerte.
INSERT OR IGNORE INTO intake_review_holds
SELECT d.id FROM intake_decisions d JOIN intake_referrals r
ON r.file_id=d.file_id AND r.revision=d.revision AND r.requester=d.author
WHERE r.outcome='discuss' AND NOT EXISTS
  (SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='intake_private_review');
CREATE TRIGGER IF NOT EXISTS intake_private_review AFTER UPDATE OF outcome ON intake_referrals
WHEN NEW.outcome='discuss' AND OLD.outcome<>NEW.outcome BEGIN
  INSERT OR IGNORE INTO intake_review_holds
  SELECT id FROM intake_decisions WHERE file_id=NEW.file_id
    AND revision=NEW.revision AND author=NEW.requester;
END;
`);
const name = z.string().trim().min(1).max(200);
const partiesSchema = z
  .array(
    z.object({
      name,
      role: z.enum(partyRoles),
      aliases: z.array(name).max(12),
      company: z
        .object({
          siren: z.string().regex(/^\d{9}$/),
          sourceToken: z.uuid().optional(),
        })
        .optional(),
    }),
  )
  .min(1)
  .max(30);
const changes = z.object({
  inputDraft: inputDraftRevision.optional(),
  removedCompanies: z
    .array(z.string().regex(/^\d{9}$/))
    .max(30)
    .default([]),
  parties: partiesSchema,
  expected: z.number().int().nonnegative(),
});
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const missing = () => fail("Fiche introuvable.", 404);

type DraftRevision = z.infer<typeof inputDraftRevision>;
function consumeDraft(
  draft: DraftRevision | undefined,
  key: string,
  matterId?: string | null,
) {
  if (draft) consumeInputDraft(key, matterId ?? "", draft.revision, draft);
}

function verifiedParties(
  input: z.infer<typeof partiesSchema>,
  previous?: IntakeSummary,
): IntakeParty[] {
  const linked = new Set<string>();
  return input.map(({ company, ...party }) => {
    if (!company) return party;
    if (linked.has(company.siren))
      throw fail(
        "Une entreprise ne peut être rattachée qu’une fois à la même fiche.",
      );
    linked.add(company.siren);
    if (company.sourceToken) {
      const { sourceToken: _, ...snapshot } = resolveCompanyHit(
        company.siren,
        company.sourceToken,
      );
      return { ...party, company: snapshot };
    }
    const saved = previous?.parties.find(
      (p) => p.company?.siren === company.siren,
    )?.company;
    if (!saved)
      throw fail("Recherchez l’entreprise et sélectionnez-la à nouveau.", 409);
    return { ...party, company: saved };
  });
}
function transaction<T>(work: () => T) {
  if (db.isTransaction) return work();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
type Source = {
  key: string;
  title: string;
  parties: IntakeParty[];
  owner: string;
  shared: boolean;
};
type SqlRow = Record<string, unknown>;
function summary(row: SqlRow): IntakeSummary {
  return {
    id: String(row.id),
    matterId: row.matter_id ? String(row.matter_id) : null,
    parties: JSON.parse(String(row.parties)),
    revision: Number(row.revision),
    createdAt: String(row.created_at),
  };
}
function matterRow(id: string) {
  const matter = get<Matter>("matters", id);
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}
function findFile(id: string) {
  const a = currentAccess();
  const r = db
    .prepare("SELECT * FROM intake_files WHERE id=? AND workspace_id=?")
    .get(id, a.workspaceId);
  if (
    !r ||
    (r.matter_id
      ? !get("matters", String(r.matter_id))
      : r.owner_id !== a.userId)
  )
    throw missing();
  return r;
}
function sources(): Source[] {
  const a = currentAccess();
  const matters = db
    .prepare(
      `SELECT r.id,r.owner_id,r.data,f.parties FROM records r
    LEFT JOIN intake_files f ON f.matter_id=r.id AND f.workspace_id=r.workspace_id
    WHERE r.workspace_id=? AND r.kind='matters'`,
    )
    .all(a.workspaceId);
  const contacts = db
    .prepare(
      "SELECT * FROM intake_files WHERE workspace_id=? AND matter_id IS NULL",
    )
    .all(a.workspaceId);
  return [
    ...matters.map((r) => {
      const m: Matter = JSON.parse(String(r.data));
      return {
        key: "matter/" + r.id,
        title: m.title,
        parties: r.parties
          ? (JSON.parse(String(r.parties)) as IntakeParty[])
          : [initialParty(m.client)],
        owner: String(r.owner_id),
        shared: m.visibility === "team" && !!get("matters", m.id),
      };
    }),
    ...contacts.map((r) => {
      const f = summary(r);
      return {
        key: "contact/" + f.id,
        title: "Premier contact · " + f.parties[0].name,
        parties: f.parties,
        owner: String(r.owner_id),
        shared: false,
      };
    }),
  ];
}
// Handle accents, punctuation and reversed surname/given name. Exact normalized names or
// explicit aliases are required, so a private referral cannot be triggered with a prefix.
function normalized(name: string) {
  return (
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/\p{M}/gu, "")
      .replace(/œ/g, "oe")
      .replace(/æ/g, "ae")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
    .sort()
    .join(" ");
}
function partyNames(p: IntakeParty) {
  return [p.name, ...p.aliases, p.company?.name ?? ""]
    .filter((name) => !p.company || name !== protectedCompanyName)
    .map(normalized)
    .filter(Boolean);
}
function findMatches(
  parties: IntakeParty[],
  exclude?: string,
  candidates: Source[] = sources(),
) {
  const queries = parties.map((p) => ({
    p,
    keys: new Set(partyNames(p)),
  }));
  const result: {
    source: Source;
    party: IntakeParty;
    query: IntakeParty;
    key: string;
  }[] = [];
  for (const source of candidates) {
    if (source.key === exclude) continue;
    for (const party of source.parties) {
      const names = partyNames(party);
      for (const { p: query, keys } of queries) {
        const sameSiren =
          party.company && party.company.siren === query.company?.siren;
        if (!sameSiren && !names.some((n) => keys.has(n))) continue;
        const pair = createHash("sha256")
          .update(
            JSON.stringify([
              party.name,
              party.role,
              query.name,
              query.role,
              ...(party.company || query.company
                ? [party.company?.siren, query.company?.siren]
                : []),
            ]),
          )
          .digest("hex");
        result.push({ source, party, query, key: source.key + "#" + pair });
      }
    }
  }
  return result;
}
type Found = ReturnType<typeof findMatches>;
function visibleMatches(found: Found): IntakeMatch[] {
  const a = currentAccess();
  const matches = new Map<string, IntakeMatch>();
  for (const { source, party, query, key } of found) {
    if (source.shared || source.owner === a.userId)
      matches.set(key, {
        key,
        source: source.title,
        party: party.name,
        role: party.role,
        query: query.name,
        ...(party.company && party.company.siren === query.company?.siren
          ? { siren: party.company.siren }
          : {}),
      });
  }
  return [...matches.values()];
}
function ownKey(file: IntakeSummary) {
  return file.matterId ? "matter/" + file.matterId : "contact/" + file.id;
}
function routePrivate(file: IntakeSummary) {
  const a = currentAccess(true);
  for (const { source, party, query, key } of findMatches(
    file.parties,
    ownKey(file),
  )) {
    if (source.shared || source.owner === a.userId) continue;
    const id = randomUUID();
    const inserted = db
      .prepare(
        `INSERT OR IGNORE INTO intake_referrals(id,file_id,revision,requester,recipient,source_key,name)
      VALUES(?,?,?,?,?,?,?)`,
      )
      .run(id, file.id, file.revision, a.userId, source.owner, key, party.name);
    if (inserted.changes)
      db.prepare("INSERT INTO intake_referral_queries VALUES(?,?)").run(
        id,
        query.name,
      );
  }
}
function createFile(
  id: string,
  parties: IntakeParty[],
  matterId: string | null,
  contactDraft?: DraftRevision,
) {
  const a = currentAccess(true);
  // Avoid duplicate contacts on a retry with the same client-generated ID.
  const existing = db.prepare("SELECT * FROM intake_files WHERE id=?").get(id);
  if (existing) {
    if (
      existing.workspace_id !== a.workspaceId ||
      existing.owner_id !== a.userId ||
      existing.matter_id !== matterId ||
      existing.parties !== JSON.stringify(parties)
    )
      throw fail("La fiche a déjà été enregistrée.", 409);
    return summary(existing);
  }
  consumeDraft(contactDraft, "intake:contact::");
  db.prepare("INSERT INTO intake_files VALUES(?,?,?,?,?,1,?)").run(
    id,
    a.workspaceId,
    a.userId,
    matterId,
    JSON.stringify(parties),
    new Date().toISOString(),
  );
  const file = summary(findFile(id));
  if (matterId) syncMatterCompanies(matterId, parties);
  routePrivate(file);
  return file;
}
function ensureClient(parties: IntakeParty[], client: string) {
  if (!parties.some((p) => p.role === "client" && p.name === client))
    throw fail("Le client du dossier doit figurer parmi les parties.");
  return parties;
}
export function saveOpening(
  matter: Matter,
  intake: unknown,
  attach?: () => void,
) {
  const options = z
    .object({
      parties: partiesSchema.optional(),
      contactId: z.uuid().optional(),
      reviewed: z.array(z.string().max(150)).optional(),
      expected: z.number().int().positive().optional(),
      inputDraft: inputDraftRevision.optional(),
    })
    .parse(intake ?? {});
  return transaction(() => {
    const a = currentAccess(true);
    const parties = ensureClient(
      options.parties
        ? verifiedParties(
            options.parties,
            options.contactId
              ? summary(findFile(options.contactId))
              : undefined,
          )
        : [initialParty(matter.client)],
      matter.client,
    );
    if (options.reviewed) {
      const matches = visibleMatches(
        findMatches(
          parties,
          options.contactId ? "contact/" + options.contactId : undefined,
        ),
      );
      if (
        JSON.stringify(matches.map((m) => m.key).sort()) !==
        JSON.stringify([...options.reviewed].sort())
      )
        throw fail(
          "Les rapprochements ont changé. Vérifiez de nouveau les noms avant de créer le dossier.",
          409,
        );
    }
    consumeDraft(
      options.inputDraft,
      `intake:matter:${options.contactId ?? ""}:${options.expected ?? ""}`,
    );
    if (options.contactId) {
      const old = findFile(options.contactId);
      if (
        old.owner_id !== a.userId ||
        old.matter_id ||
        old.revision !== options.expected
      )
        throw fail("Cette fiche a évolué. Rouvrez le premier contact.", 409);
      put("matters", matter);
      db.prepare(
        "UPDATE intake_files SET matter_id=?, parties=?, revision=revision+? WHERE id=?",
      ).run(
        matter.id,
        JSON.stringify(parties),
        Number(old.parties !== JSON.stringify(parties)),
        old.id,
      );
      // A pending request stays with the holder when a consultation becomes a private matter.
      const prefix = "contact/" + old.id + "#";
      db.prepare(
        `UPDATE intake_referrals SET source_key=? || substr(source_key,?)
        WHERE substr(source_key,1,?)=? AND recipient=? AND outcome=''`,
      ).run(
        "matter/" + matter.id + "#",
        prefix.length + 1,
        prefix.length,
        prefix,
        a.userId,
      );
      syncMatterCompanies(matter.id, parties);
      routePrivate(summary(findFile(String(old.id))));
    } else {
      put("matters", matter);
      createFile(randomUUID(), parties, matter.id);
    }
    attach?.();
    return matter;
  });
}
export function newContact(input: unknown) {
  const b = z
    .object({
      id: z.uuid(),
      parties: partiesSchema,
      inputDraft: inputDraftRevision.optional(),
    })
    .parse(input);
  return transaction(() =>
    createFile(b.id, verifiedParties(b.parties), null, b.inputDraft),
  );
}
export function previewIntake(input: unknown) {
  currentAccess(true);
  const b = z
    .object({
      parties: partiesSchema,
      fileId: z.uuid().optional(),
      matterId: z.uuid().optional(),
    })
    .parse(input);
  let exclude: string | undefined;
  const current = b.fileId ? summary(findFile(b.fileId)) : undefined;
  if (current) exclude = ownKey(current);
  else if (b.matterId) exclude = "matter/" + matterRow(b.matterId).id;
  return visibleMatches(
    findMatches(verifiedParties(b.parties, current), exclude),
  );
}
export function saveParties(id: string, input: unknown) {
  const b = changes.parse(input);
  return transaction(() => {
    currentAccess(true);
    const old = summary(findFile(id));
    const parties = verifiedParties(b.parties, old);
    if (old.matterId) ensureClient(parties, matterRow(old.matterId).client);
    if (b.expected !== old.revision)
      throw fail("La fiche a changé. Rechargez-la.", 409);
    consumeDraft(
      b.inputDraft,
      `intake:parties:${id}:${b.expected}`,
      old.matterId,
    );
    if (JSON.stringify(old.parties) !== JSON.stringify(parties))
      db.prepare(
        "UPDATE intake_files SET parties=?, revision=revision+1 WHERE id=?",
      ).run(JSON.stringify(parties), id);
    if (old.matterId)
      syncMatterCompanies(
        old.matterId,
        parties,
        old.parties,
        b.removedCompanies,
      );
    const file = summary(findFile(id));
    routePrivate(file);
    return file;
  });
}
function displayName(id: string) {
  return String(
    db.prepare("SELECT name FROM users WHERE id=?").get(id)?.name || "Confrère",
  );
}
function replies(fileId?: string): IntakeRegistry["replies"] {
  const a = currentAccess(true);
  const rows = db
    .prepare(
      `SELECT r.*, f.matter_id, f.parties, q.name AS requested_name FROM intake_referrals r JOIN intake_files f ON f.id=r.file_id LEFT JOIN intake_referral_queries q ON q.referral_id=r.id
    WHERE f.workspace_id=? AND f.revision=r.revision AND r.requester=? AND r.outcome<>'' AND (? IS NULL OR r.file_id=?) ORDER BY r.rowid DESC`,
    )
    .all(a.workspaceId, a.userId, fileId ?? null, fileId ?? null);
  return rows
    .filter((r) => !r.matter_id || get("matters", String(r.matter_id)))
    .map((r) => ({
      id: String(r.id),
      fileId: String(r.file_id),
      matterId: r.matter_id ? String(r.matter_id) : null,
      label: String(
        r.requested_name ||
          (JSON.parse(String(r.parties)) as IntakeParty[])[0].name,
      ),
      colleague: displayName(String(r.recipient)),
      outcome: r.outcome as "clear" | "discuss",
    }));
}
export function intakeDetails(id: string): IntakeDetails {
  const actor = currentAccess(true);
  const file = summary(findFile(id));
  const matches = visibleMatches(findMatches(file.parties, ownKey(file)));
  const visible = new Set(matches.map((m) => m.key));
  const entries = db
    .prepare(
      "SELECT d.*, m.label, h.decision_id AS held FROM intake_decisions d LEFT JOIN intake_decision_matches m ON m.decision_id=d.id LEFT JOIN intake_review_holds h ON h.decision_id=d.id WHERE d.file_id=? AND d.author=? ORDER BY d.rowid DESC",
    )
    .all(id, actor.userId)
    .map((r) => ({
      id: String(r.id),
      at: String(r.at),
      outcome: r.outcome as DecisionKind,
      note: String(r.note),
      source:
        r.source_key && !visible.has(String(r.source_key))
          ? "Rapprochement indisponible"
          : String(r.label || ""),
      stale: !!r.held || (r.outcome === "cleared" && !!r.source_key),
      revision: Number(r.revision),
    }));
  // Ne jamais réactiver un accord plus ancien en écartant la dernière décision.
  const split = entries.findIndex((entry) => entry.stale);
  // Les réponses et rapprochements visibles peuvent changer sans révision des parties.
  const answers = replies(id);
  const reviewStamp = createHash("sha256")
    .update(
      JSON.stringify([
        actor.userId,
        file.id,
        file.revision,
        file.matterId,
        [...matches].sort((a, b) => a.key.localeCompare(b.key)),
        answers,
        entries.map(({ id, stale }) => [id, stale]),
      ]),
    )
    .digest("hex");
  return {
    ...file,
    reviewStamp,
    matches,
    decisions: split < 0 ? entries : entries.slice(0, split),
    history: split < 0 ? [] : entries.slice(split),
    replies: answers,
  };
}
export function matterIntake(id: string) {
  currentAccess(true);
  const m = matterRow(id);
  const row = db
    .prepare("SELECT id FROM intake_files WHERE matter_id=?")
    .get(m.id);
  return row ? intakeDetails(String(row.id)) : null;
}
export function reviewLegacy(id: string, input: unknown) {
  const b = changes.parse(input);
  return transaction(() => {
    currentAccess(true);
    const m = matterRow(id);
    if (
      b.expected !== 0 ||
      db.prepare("SELECT id FROM intake_files WHERE matter_id=?").get(id)
    )
      throw fail("Cette fiche existe déjà. Rechargez-la.", 409);
    const parties = ensureClient(verifiedParties(b.parties), m.client);
    consumeDraft(b.inputDraft, "intake:parties::", id);
    return createFile(randomUUID(), parties, id);
  });
}
export function recordDecision(id: string, input: unknown) {
  return transaction(() => recordDecisionInTransaction(id, input));
}
export function recordDecisionInTransaction(id: string, input: unknown) {
  const b = z
    .object({
      id: z.uuid(),
      expected: z.number().int().positive(),
      outcome: z.enum(["homonym", "cleared", "discuss", "declined"]),
      source: z.string().max(150).default(""),
      note: z.string().trim().max(1200),
      reviewStamp: z.string().max(128).optional(),
      inputDraft: inputDraftRevision.optional(),
    })
    .parse(input);
  const a = currentAccess(true);
  const file = summary(findFile(id));
  if (file.revision !== b.expected)
    throw fail("Les parties ont changé. Reprenez le contrôle.", 409);
  if (b.inputDraft && !b.reviewStamp)
    throw fail("Rouvrez le contrôle avant de confirmer la décision.", 409);
  const old = db.prepare("SELECT * FROM intake_decisions WHERE id=?").get(b.id);
  if (
    old &&
    old.file_id === id &&
    old.author === a.userId &&
    old.revision === file.revision &&
    old.outcome === b.outcome &&
    old.source_key === b.source &&
    old.note === b.note
  )
    return intakeDetails(id);
  const review =
    b.reviewStamp !== undefined || b.source ? intakeDetails(id) : undefined;
  if (b.reviewStamp !== undefined && b.reviewStamp !== review?.reviewStamp)
    throw fail(
      "Le contrôle a changé. Rouvrez-le et vérifiez les rapprochements, les réponses et les décisions.",
      409,
    );
  const match = b.source
    ? review?.matches.find((m) => m.key === b.source)
    : undefined;
  if (b.source && !match) throw fail("Rapprochement introuvable.", 404);
  if (b.outcome === "cleared" && b.source)
    throw fail("La levée du doute doit porter sur l’ensemble du contrôle.");
  if (b.outcome === "homonym" && !b.source)
    throw fail("Choisissez le rapprochement concerné.");
  if (old) throw fail("Cette décision a déjà été enregistrée.", 409);
  consumeDraft(
    b.inputDraft,
    `intake-decision:${id}:${file.revision}`,
    file.matterId,
  );
  db.prepare("INSERT INTO intake_decisions VALUES(?,?,?,?,?,?,?,?)").run(
    b.id,
    id,
    a.userId,
    file.revision,
    b.outcome,
    b.note,
    b.source,
    new Date().toISOString(),
  );
  if (match)
    db.prepare("INSERT INTO intake_decision_matches VALUES(?,?)").run(
      b.id,
      match.query + " / " + match.party + " · " + match.source,
    );
  return intakeDetails(id);
}
function pendingRequests() {
  const a = currentAccess(true);
  const rows = db
    .prepare(
      `SELECT r.*, f.matter_id FROM intake_referrals r JOIN intake_files f ON f.id=r.file_id AND f.revision=r.revision
    WHERE f.workspace_id=? AND r.recipient=? AND r.outcome='' ORDER BY r.rowid DESC`,
    )
    .all(a.workspaceId, a.userId);
  if (!rows.length) return [];
  const byKey = new Map(sources().map((s) => [s.key, s]));
  const matches = new Map<string, Map<string, string>>();
  return rows.flatMap((r) => {
    const source = byKey.get(String(r.source_key).split("#")[0]);
    if (!source || source.shared || source.owner !== a.userId) return [];
    const query = byKey.get(
      r.matter_id ? "matter/" + r.matter_id : "contact/" + r.file_id,
    );
    if (!query || query === source) return [];
    // Un alias peut disparaître chez le destinataire sans modifier la fiche demandeuse.
    const pair = query.key + ":" + source.key;
    let names = matches.get(pair);
    if (!names) {
      names = new Map(
        findMatches(query.parties, undefined, [source]).map((m) => [
          m.key,
          m.party.name,
        ]),
      );
      matches.set(pair, names);
    }
    if (names.get(String(r.source_key)) !== r.name) return [];
    return [
      {
        id: String(r.id),
        source: source.title,
        name: String(r.name),
        requester: displayName(String(r.requester)),
      },
    ];
  });
}
export function intakeRegistry(): IntakeRegistry {
  const a = currentAccess(true);
  return {
    contacts: db
      .prepare(
        "SELECT * FROM intake_files WHERE workspace_id=? AND owner_id=? AND matter_id IS NULL ORDER BY rowid DESC",
      )
      .all(a.workspaceId, a.userId)
      .map(summary),
    requests: pendingRequests(),
    replies: replies(),
  };
}
export function replyToReferral(id: string, input: unknown) {
  const { outcome } = z
    .object({ outcome: z.enum(["clear", "discuss"]) })
    .parse(input);
  return transaction(() => {
    if (!pendingRequests().some((r) => r.id === id)) throw missing();
    db.prepare("UPDATE intake_referrals SET outcome=? WHERE id=?").run(
      outcome,
      id,
    );
    return intakeRegistry();
  });
}

export const intakeApi = Router();
intakeApi.get("/pending", (_req, res) =>
  res.json({ count: pendingRequests().length }),
);
intakeApi.get("/", (_req, res) => res.json(intakeRegistry()));
intakeApi.post("/preview", (req, res) => res.json(previewIntake(req.body)));
intakeApi.post("/contacts", (req, res) =>
  res.status(201).json(newContact(req.body)),
);
intakeApi.get("/files/:id", (req, res) =>
  res.json(intakeDetails(req.params.id)),
);
intakeApi.post("/files/:id/parties", (req, res) =>
  res.json(saveParties(req.params.id, req.body)),
);
intakeApi.post("/files/:id/decisions", (req, res) =>
  res.json(recordDecision(req.params.id, req.body)),
);
intakeApi.get("/matters/:id", (req, res) =>
  res.json(matterIntake(req.params.id)),
);
intakeApi.post("/matters/:id", (req, res) =>
  res.json(reviewLegacy(req.params.id, req.body)),
);
intakeApi.post("/requests/:id", (req, res) =>
  res.json(replyToReferral(req.params.id, req.body)),
);
