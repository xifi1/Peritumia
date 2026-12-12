import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { Matter } from "../src/types";
import type {
  JudilibreQuery,
  JudilibreResults,
  JudilibreStatus,
} from "../shared/judilibre";
import {
  docketPattern,
  watchCriteriaKeys,
  watchLocalPageSize,
  watchRemotePageSize,
  type CaseWatch,
  type WatchCriteria,
  type WatchEnvironment,
  type WatchRun,
  type WatchView,
} from "../shared/judilibre-watch";
import { currentAccess } from "./access";
import { db, get } from "./store";
import { auditMatter } from "./matter-policy";
import { judilibreQuerySchema, judilibreIdSchema } from "../shared/judilibre";
import {
  judilibreRevision,
  judilibreStatus,
  searchJudilibre,
} from "./judilibre";

// The query, its successive runs, and the set of decisions already seen all
// belong to a matter. Decision bodies are never copied into this history.
db.exec(`
  CREATE TABLE IF NOT EXISTS judilibre_watches(
    matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    id TEXT NOT NULL, revision INTEGER NOT NULL, title TEXT NOT NULL,
    criteria TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(matter_id,id)
  );
  CREATE TABLE IF NOT EXISTS judilibre_watch_runs(
    matter_id TEXT NOT NULL, watch_id TEXT NOT NULL, id TEXT NOT NULL,
    report TEXT NOT NULL, decisions TEXT NOT NULL,
    PRIMARY KEY(matter_id,watch_id,id),
    FOREIGN KEY(matter_id,watch_id) REFERENCES judilibre_watches(matter_id,id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS judilibre_run_history ON judilibre_watch_runs(matter_id,watch_id);
  CREATE TABLE IF NOT EXISTS judilibre_watch_items(
    matter_id TEXT NOT NULL, watch_id TEXT NOT NULL, environment TEXT NOT NULL,
    decision_id TEXT NOT NULL, summary TEXT NOT NULL, first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL, read_at TEXT, first_run TEXT NOT NULL,
    PRIMARY KEY(matter_id,watch_id,environment,decision_id),
    FOREIGN KEY(matter_id,watch_id) REFERENCES judilibre_watches(matter_id,id) ON DELETE CASCADE
  );
`);
const fail = (message: string, status = 409): never => {
  throw new PublicError(message, status);
};
function authorized(mid: string, write = false) {
  const access = currentAccess(write);
  if (!get<Matter>("matters", z.uuid().parse(mid)))
    fail("Dossier introuvable.", 404);
  return access;
}
type WatchSource = {
  status: () => Pick<JudilibreStatus, "configured" | "environment">;
  revision: () => number | string | undefined;
  search: (query: JudilibreQuery) => Promise<JudilibreResults>;
};
const provider: WatchSource = {
  status: judilibreStatus,
  revision: judilibreRevision,
  search: searchJudilibre,
};
const environment = z.enum(["production", "sandbox"]);
const referenceInput = z.strictObject({
  reference: z.string().regex(docketPattern),
  consent: z.literal(true),
});
function checkedSource(source: WatchSource, expected?: WatchEnvironment) {
  const status = source.status();
  if (!status.configured)
    fail("Configurez Judilibre dans les connexions de cet espace.", 400);
  if (expected && expected !== status.environment)
    fail("L’environnement Judilibre a changé. Actualisez le dossier.");
  return { revision: source.revision(), environment: status.environment };
}
function stillCurrent(
  source: WatchSource,
  previous: ReturnType<typeof checkedSource>,
  response: JudilibreResults,
) {
  const next = checkedSource(source, previous.environment);
  if (
    previous.revision !== next.revision ||
    response.results.some(
      (hit) => hit.environment && hit.environment !== previous.environment,
    )
  )
    fail("La connexion Judilibre a changé. Relancez la recherche.");
}
export async function lookupJudilibreReference(
  mid: string,
  body: unknown,
  source: WatchSource = provider,
) {
  authorized(mid);
  const { reference } = referenceInput.parse(body);
  const before = checkedSource(source);
  const found = await source.search({ query: reference });
  authorized(mid);
  stillCurrent(source, before, found);
  auditMatter(mid, "Consultation explicite d’une référence Judilibre");
  return { ...found, environment: before.environment };
}

const paging = z.coerce.number().int().min(0).max(100000);
const viewInput = z.object({
  watchId: z.uuid().optional(),
  runId: z.uuid().optional(),
  unread: z.literal("1").optional(),
  page: paging.default(0),
  historyPage: paging.default(0),
});
export function judilibreWatchView(
  mid: string,
  input: unknown = {},
  source: WatchSource = provider,
): WatchView {
  const { role } = authorized(mid);
  const { configured, environment } = source.status();
  const { watchId, runId, unread, page, historyPage } = viewInput.parse(input);
  const watches: CaseWatch[] = db
    .prepare(
      `
    SELECT w.*,
      (SELECT count(*) FROM judilibre_watch_items i WHERE i.matter_id=w.matter_id AND i.watch_id=w.id AND read_at IS NULL) unread,
      (SELECT count(*) FROM judilibre_watch_items i WHERE i.matter_id=w.matter_id AND i.watch_id=w.id) count,
      (SELECT report FROM judilibre_watch_runs r WHERE r.matter_id=w.matter_id AND r.watch_id=w.id ORDER BY rowid DESC LIMIT 1) latest
    FROM judilibre_watches w WHERE w.matter_id=? ORDER BY archived,w.rowid DESC
  `,
    )
    .all(mid)
    .map((r) => ({
      id: String(r.id),
      revision: Number(r.revision),
      title: String(r.title),
      archived: Boolean(r.archived),
      criteria: JSON.parse(String(r.criteria)),
      count: Number(r.count),
      unread: Number(r.unread),
      latest: r.latest ? JSON.parse(String(r.latest)) : undefined,
    }));
  const view: WatchView = {
    configured,
    environment,
    readOnly: role === "reader",
    watches,
  };
  const watch = watchId ? watches.find((w) => w.id === watchId) : watches[0];
  if (!watch) {
    if (watchId || runId) fail("Veille introuvable.", 404);
    return view;
  }
  const key = [mid, watch.id];
  const row = runId
    ? db
        .prepare(
          "SELECT report, decisions FROM judilibre_watch_runs WHERE matter_id=? AND watch_id=? AND id=?",
        )
        .get(...key, runId)
    : undefined;
  if (runId && !row) fail("Interrogation introuvable.", 404);
  const run: WatchRun | undefined = row
    ? JSON.parse(String(row.report))
    : undefined;
  const filter =
    " FROM judilibre_watch_items WHERE matter_id=? AND watch_id=?" +
    (unread ? " AND read_at IS NULL" : "") +
    (run
      ? " AND environment=? AND decision_id IN (SELECT value FROM json_each(?))"
      : "");
  const args = run ? [...key, run.environment, String(row!.decisions)] : key;
  const total = Number(
    db.prepare("SELECT count(*) n" + filter).get(...args)?.n ?? 0,
  );
  const selectedPage = Math.min(
    page,
    Math.max(0, Math.ceil(total / watchLocalPageSize) - 1),
  );
  const items = db
    .prepare(
      "SELECT *" +
        filter +
        " ORDER BY first_seen DESC,rowid ASC LIMIT ? OFFSET ?",
    )
    .all(...args, watchLocalPageSize, selectedPage * watchLocalPageSize)
    .map((item) => ({
      decision: JSON.parse(String(item.summary)),
      environment: item.environment as WatchEnvironment,
      firstSeen: String(item.first_seen),
      lastSeen: String(item.last_seen),
      readAt: item.read_at ? String(item.read_at) : null,
      firstRun: String(item.first_run),
    }));
  const history = db
    .prepare(
      "SELECT report FROM judilibre_watch_runs WHERE matter_id=? AND watch_id=? ORDER BY rowid DESC LIMIT ? OFFSET ?",
    )
    .all(...key, watchLocalPageSize, historyPage * watchLocalPageSize)
    .map((r) => JSON.parse(String(r.report)));
  const historyCount = Number(
    db
      .prepare(
        "SELECT count(*) n FROM judilibre_watch_runs WHERE matter_id=? AND watch_id=?",
      )
      .get(...key)?.n ?? 0,
  );
  return {
    ...view,
    selected: {
      id: watch.id,
      items,
      page: selectedPage,
      total,
      unreadOnly: !!unread,
      history,
      historyPage,
      historyCount,
      run,
    },
  };
}

const criteriaInput = z.strictObject({
  query: z.string(),
  jurisdiction: z.string().optional(),
  chamber: z.string().optional(),
  solution: z.string().optional(),
  dateStart: z.string().optional(),
  dateEnd: z.string().optional(),
});
function normalizeCriteria(criteria: WatchCriteria) {
  const valid = judilibreQuerySchema.parse(criteria);
  const saved: WatchCriteria = { query: valid.query };
  for (const key of watchCriteriaKeys) if (valid[key]) saved[key] = valid[key]!;
  return saved;
}
const version = { id: z.uuid(), expected: z.number().int().nonnegative() };
const command = z.discriminatedUnion("action", [
  z.strictObject({
    ...version,
    action: z.literal("save"),
    title: z.string().trim().min(1).max(120),
    criteria: criteriaInput,
  }),
  z.strictObject({
    ...version,
    action: z.literal("archive"),
    archived: z.boolean(),
  }),
  z.strictObject({
    ...version,
    action: z.literal("run"),
    environment,
    consent: z.literal(true),
    page: z.number().int().min(0).max(9999),
    criteria: criteriaInput,
  }),
  z.strictObject({
    ...version,
    action: z.literal("read"),
    environment,
    decisionId: judilibreIdSchema,
    read: z.boolean(),
  }),
]);
function loadWatch(mid: string, id: string, expected: number) {
  const row = db
    .prepare("SELECT * FROM judilibre_watches WHERE matter_id=? AND id=?")
    .get(mid, id);
  if (!row && expected) fail("Veille introuvable.", 404);
  if (row && Number(row.revision) !== expected)
    fail("La veille a changé. Actualisez-la avant de continuer.");
  return row;
}
const inFlight = new Set<string>();
export async function updateJudilibreWatch(
  mid: string,
  body: unknown,
  source: WatchSource = provider,
): Promise<WatchView> {
  authorized(mid, true);
  const change = command.parse(body);
  const { id, expected } = change;
  const previous = loadWatch(mid, id, expected);
  if (change.action !== "save" && !previous) fail("Veille introuvable.", 404);
  if (previous?.archived && change.action !== "archive")
    fail("Réactivez la veille pour la modifier.");
  if (change.action === "save") {
    const criteria = normalizeCriteria(change.criteria);
    db.prepare(
      `INSERT INTO judilibre_watches(matter_id,id,revision,title,criteria) VALUES(?,?,1,?,?)
       ON CONFLICT(matter_id,id) DO UPDATE SET revision=revision+1,title=excluded.title,criteria=excluded.criteria`,
    ).run(mid, id, change.title, JSON.stringify(criteria));
    auditMatter(
      mid,
      previous
        ? "Critères de veille Judilibre modifiés"
        : "Veille Judilibre créée",
    );
  } else if (change.action === "archive") {
    db.prepare(
      "UPDATE judilibre_watches SET archived=?,revision=revision+1 WHERE matter_id=? AND id=?",
    ).run(Number(change.archived), mid, id);
    auditMatter(
      mid,
      change.archived
        ? "Veille Judilibre archivée"
        : "Veille Judilibre réactivée",
    );
  } else if (change.action === "read") {
    const updated = db
      .prepare(
        `UPDATE judilibre_watch_items SET read_at=?
        WHERE matter_id=? AND watch_id=? AND environment=? AND decision_id=?`,
      )
      .run(
        change.read ? new Date().toISOString() : null,
        mid,
        id,
        change.environment,
        change.decisionId,
      );
    if (!updated.changes) fail("Décision absente de cette veille.", 404);
    db.prepare(
      "UPDATE judilibre_watches SET revision=revision+1 WHERE matter_id=? AND id=?",
    ).run(mid, id);
  } else {
    const criteria = normalizeCriteria(change.criteria);
    if (JSON.stringify(criteria) !== previous?.criteria)
      fail("Les critères ont changé. Vérifiez la recherche avant l’envoi.");
    const before = checkedSource(source, change.environment);
    const key = mid + "/" + id;
    if (inFlight.has(key))
      fail("Une interrogation de cette veille est déjà en cours.");
    inFlight.add(key);
    try {
      const response = await source.search(
        judilibreQuerySchema.parse({
          ...criteria,
          page: change.page,
          pageSize: watchRemotePageSize,
          sort: "date",
          order: "desc",
        }),
      );
      authorized(mid, true);
      stillCurrent(source, before, response);
      loadWatch(mid, id, expected);
      const hits = new Map(response.results.map((hit) => [hit.id, hit]));
      const report: WatchRun = {
        id: randomUUID(),
        at: new Date().toISOString(),
        criteria,
        environment: before.environment,
        page: response.page,
        total: response.total,
        returned: hits.size,
        hasMore: response.hasMore,
        added: 0,
      };
      const insert = db.prepare(`INSERT INTO judilibre_watch_items
        (matter_id,watch_id,environment,decision_id,summary,first_seen,last_seen,first_run)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`);
      const refresh = db.prepare(
        `UPDATE judilibre_watch_items SET summary=?,last_seen=? WHERE matter_id=? AND watch_id=? AND environment=? AND decision_id=?`,
      );
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const hit of hits.values()) {
          const item = [mid, id, before.environment, hit.id];
          const summary = JSON.stringify(hit, [
            "id",
            "number",
            "title",
            "date",
            "ecli",
            "jurisdiction",
            "chamber",
            "solution",
            "url",
            "snippet",
          ]);
          if (
            insert.run(...item, summary, report.at, report.at, report.id)
              .changes
          )
            report.added++;
          else refresh.run(summary, report.at, ...item);
        }
        db.prepare("INSERT INTO judilibre_watch_runs VALUES (?,?,?,?,?)").run(
          mid,
          id,
          report.id,
          JSON.stringify(report),
          JSON.stringify([...hits.keys()]),
        );
        db.prepare(
          "UPDATE judilibre_watches SET revision=revision+1 WHERE matter_id=? AND id=?",
        ).run(mid, id);
        auditMatter(
          mid,
          "Veille Judilibre consultée · " + report.added + " nouveauté(s)",
        );
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      inFlight.delete(key);
    }
  }
  return judilibreWatchView(mid, { watchId: id }, source);
}

export const judilibreWatchApi = Router();
judilibreWatchApi.get("/:id/judilibre/watches", (req, res) =>
  res.json(judilibreWatchView(req.params.id, req.query)),
);
judilibreWatchApi.post("/:id/judilibre/watches", async (req, res) => {
  const view = await updateJudilibreWatch(req.params.id, req.body);
  res.json(
    req.body.action === "read"
      ? judilibreWatchView(req.params.id, {
          ...req.query,
          watchId: req.body.id,
        })
      : view,
  );
});
judilibreWatchApi.post("/:id/judilibre/reference", async (req, res) =>
  res.json(await lookupJudilibreReference(req.params.id, req.body)),
);
