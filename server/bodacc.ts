import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  bodaccFamilies,
  bodaccHistorySize,
  bodaccMaxPage,
  bodaccPageSize,
  type BodaccBoard,
  type BodaccCheck,
  type BodaccFamily,
  type BodaccFilters,
  type BodaccItem,
  type BodaccNotice,
  type BodaccSummary,
} from "../shared/bodacc";
import { sirenSchema } from "../shared/company-search";
import { requireMatterCompany } from "./matter-companies";
import { auditMatter } from "./matter-policy";
import { db } from "./store";
import { limitedResponse } from "./response-limits";

db.exec(`
  CREATE TABLE IF NOT EXISTS bodacc_notices(
    matter_id TEXT NOT NULL, siren TEXT NOT NULL, id TEXT NOT NULL,
    info TEXT NOT NULL, published TEXT NOT NULL, family TEXT NOT NULL,
    first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, read_at TEXT, revision INTEGER NOT NULL,
    PRIMARY KEY (matter_id,siren,id),
    FOREIGN KEY(matter_id,siren) REFERENCES matter_companies(matter_id,siren) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS bodacc_published ON bodacc_notices(matter_id,siren,published DESC,id DESC);
  CREATE TABLE IF NOT EXISTS bodacc_checks(
    matter_id TEXT NOT NULL, siren TEXT NOT NULL, id TEXT NOT NULL,
    report TEXT NOT NULL, snapshots TEXT NOT NULL,
    PRIMARY KEY (matter_id,siren,id),
    FOREIGN KEY(matter_id,siren) REFERENCES matter_companies(matter_id,siren) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS bodacc_history ON bodacc_checks(matter_id,siren);
`);

const fail = (message: string, status = 409) =>
  new PublicError(message, status);
const noticeId = z.string().regex(/^[ABC]\d{9,16}$/);
const familyCode = z.enum(
  Object.keys(bodaccFamilies) as [BodaccFamily, ...BodaccFamily[]],
);
const remoteFilters = z
  .strictObject({
    family: familyCode.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(
    (f) => !f.from || !f.to || f.from <= f.to,
    "Vérifiez la période de publication.",
  );
const viewParams = z.strictObject({
  page: z.coerce.number().int().min(0).max(100000).default(0),
  historyPage: z.coerce.number().int().min(0).max(100000).default(0),
  unread: z.literal("1").optional(),
  family: familyCode.optional(),
  checkId: z.uuid().optional(),
});
const queryPage = z.number().int().min(0).max(bodaccMaxPage);
const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("check"),
    companyId: z.uuid(),
    consent: z.literal(true),
    filters: remoteFilters,
    page: queryPage,
  }),
  z.strictObject({
    action: z.literal("read"),
    companyId: z.uuid(),
    id: noticeId,
    revision: z.number().int().positive(),
    read: z.boolean(),
    view: viewParams.optional(),
  }),
]);
const invalid = () =>
  fail(
    "Le BODACC a renvoyé une réponse inexploitable. L’historique reste disponible.",
    502,
  );
const source =
  "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records";

function upstreamUrl(siren: string, filters: BodaccFilters, page: number) {
  const where = [
    '("' +
      siren +
      '" IN registre OR "' +
      siren.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3") +
      '" IN registre)',
  ];
  if (filters.family) where.push('familleavis="' + filters.family + '"');
  if (filters.from) where.push("dateparution>=date'" + filters.from + "'");
  if (filters.to) where.push("dateparution<=date'" + filters.to + "'");
  const url = new URL(source);
  url.search = new URLSearchParams({
    select: "id,dateparution,typeavis,familleavis,tribunal,registre,jugement",
    where: where.join(" AND "),
    order_by: "dateparution DESC,id DESC",
    limit: String(bodaccPageSize),
    offset: String(page * bodaccPageSize),
  }).toString();
  return url;
}

export type BodaccRequest = (url: URL, init: RequestInit) => Promise<Response>;
async function request(url: URL, send: BodaccRequest) {
  const signal = AbortSignal.timeout(15000);
  const timeout = () => fail("Le délai de réponse du BODACC est dépassé.", 504);
  let response: Response;
  try {
    response = await send(url, {
      method: "GET",
      signal,
      redirect: "error",
      credentials: "omit",
      headers: { accept: "application/json" },
    });
  } catch {
    if (signal.aborted) throw timeout();
    throw fail("La connexion au BODACC a échoué. Réessayez plus tard.", 502);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 429)
      throw fail("Le quota du BODACC est atteint. Réessayez plus tard.", 429);
    throw fail("Le BODACC est temporairement indisponible.", 502);
  }
  try {
    return (await limitedResponse(response, 2 * 1024 * 1024).json()) as unknown;
  } catch {
    if (signal.aborted) throw timeout();
    throw invalid();
  }
}

const record = z.object({
  id: noticeId,
  dateparution: z.iso.date(),
  typeavis: z.string().max(80),
  familleavis: z.string().regex(/^[a-z_]{1,60}$/),
  registre: z.array(z.string().max(80)).min(1).max(300),
  tribunal: z.string().max(400).nullish(),
  jugement: z.unknown().optional(),
});
const envelope = z.object({
  total_count: z.number().int().nonnegative(),
  results: z.array(z.unknown()).max(bodaccPageSize),
});
const typeNames: Record<string, string> = {
  annonce: "Avis initial",
  rectificatif: "Avis rectificatif",
  annulation: "Avis d’annulation",
};
function registration(raw: string) {
  const value = raw.trim();
  if (!/^(?:\d{9}|\d{3}[\s\u202f]\d{3}[\s\u202f]\d{3})$/.test(value)) return;
  return value.replace(/\s/g, "");
}
function judgment(raw: unknown) {
  try {
    const data = z
      .object({
        date: z.string().nullish(),
        nature: z.string().max(800).nullish(),
      })
      .parse(typeof raw === "string" ? JSON.parse(raw) : raw);
    const date = z.iso.date().safeParse(data.date);
    const words = (data.nature ?? "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/’/g, "'");
    // Store controlled wording only. Free text can include names and contact details.
    const categories: [RegExp, string][] = [
      [
        /^jugement d'ouverture (?:d'une procedure )?de liquidation judiciaire/,
        "ouverture de liquidation judiciaire",
      ],
      [
        /^jugement d'ouverture (?:d'une procedure )?de redressement judiciaire/,
        "ouverture de redressement judiciaire",
      ],
      [
        /^jugement d'ouverture (?:d'une procedure )?de sauvegarde/,
        "ouverture de sauvegarde",
      ],
      [
        /^jugement de conversion .*en liquidation judiciaire/,
        "conversion en liquidation judiciaire",
      ],
      [
        /^jugement de cloture pour insuffisance d'actif/,
        "clôture pour insuffisance d’actif",
      ],
      [/^depot de l'etat des creances/, "dépôt de l’état des créances"],
    ];
    return {
      eventDate: date.success ? date.data : undefined,
      category: categories.find(([pattern]) => pattern.test(words))?.[1],
    };
  } catch {
    return {};
  }
}
type SourceNotice = Omit<
  BodaccNotice,
  "firstSeen" | "lastSeen" | "readAt" | "revision"
>;
function matchedNotice(
  raw: unknown,
  siren: string,
  filters: BodaccFilters,
): SourceNotice | undefined {
  const result = record.safeParse(raw);
  if (!result.success) return;
  const entry = result.data;
  const registers = new Set(entry.registre.map(registration));
  if (!registers.has(siren)) return;
  const family = entry.familleavis;
  const published = entry.dateparution;
  if (
    (filters.family && filters.family !== family) ||
    (filters.from && published < filters.from) ||
    (filters.to && published > filters.to)
  )
    return;
  const label = Object.hasOwn(bodaccFamilies, family)
    ? bodaccFamilies[family as BodaccFamily]
    : "Annonce commerciale";
  const { category, eventDate } =
    family === "collective" ? judgment(entry.jugement) : {};
  return {
    id: entry.id,
    family,
    title: category ? label + " · " + category : label,
    type: Object.hasOwn(typeNames, entry.typeavis)
      ? typeNames[entry.typeavis]
      : "Nature d’avis à vérifier",
    published,
    eventDate,
    court:
      entry.tribunal
        ?.replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim() || undefined,
    url:
      "https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:" +
      entry.id,
    multiCompany: registers.size !== 1,
  };
}

function restored(r: Record<string, unknown>): BodaccNotice {
  return {
    ...JSON.parse(String(r.info)),
    firstSeen: String(r.first_seen),
    lastSeen: String(r.last_seen),
    readAt: r.read_at ? String(r.read_at) : null,
    revision: Number(r.revision),
  };
}
function overview(mid: string, siren: string) {
  const counts = db
    .prepare(
      "SELECT count(*) n,count(*)-count(read_at) unread FROM bodacc_notices WHERE matter_id=? AND siren=?",
    )
    .get(mid, siren)!;
  const last = db
    .prepare(
      "SELECT report FROM bodacc_checks WHERE matter_id=? AND siren=? ORDER BY rowid DESC LIMIT 1",
    )
    .get(mid, siren);
  return {
    count: Number(counts.n),
    unread: Number(counts.unread),
    last: last ? (JSON.parse(String(last.report)) as BodaccCheck) : undefined,
  };
}
export function bodaccSummary(mid: string, siren: string): BodaccSummary {
  requireMatterCompany(mid, siren);
  const { count, unread, last } = overview(mid, siren);
  const notices = db
    .prepare(
      "SELECT * FROM bodacc_notices WHERE matter_id=? AND siren=? ORDER BY published DESC,id DESC LIMIT 10",
    )
    .all(mid, siren)
    .map(restored);
  return { count, unread, lastCheckedAt: last?.checkedAt, notices };
}

export function bodaccBoard(
  mid: string,
  siren: string,
  params: unknown = {},
): BodaccBoard {
  const company = requireMatterCompany(mid, siren);
  const view = viewParams.parse(params);
  const key = [mid, siren];
  const info = overview(mid, siren);
  const checkCount = Number(
    db
      .prepare(
        "SELECT count(*) n FROM bodacc_checks WHERE matter_id=? AND siren=?",
      )
      .get(...key)?.n ?? 0,
  );
  const historyPage = Math.min(
    view.historyPage,
    Math.max(0, Math.ceil(checkCount / bodaccHistorySize) - 1),
  );
  const checks = db
    .prepare(
      "SELECT report FROM bodacc_checks WHERE matter_id=? AND siren=? ORDER BY rowid DESC LIMIT ? OFFSET ?",
    )
    .all(...key, bodaccHistorySize, historyPage * bodaccHistorySize)
    .map((r) => JSON.parse(String(r.report)) as BodaccCheck);
  const board: BodaccBoard = {
    companyId: company.id,
    ...info,
    checks,
    checkCount,
    historyPage,
    page: 0,
    unreadOnly: !!view.unread,
    filteredCount: 0,
    items: [],
  };
  if (view.checkId) {
    const row = db
      .prepare(
        "SELECT report,snapshots FROM bodacc_checks WHERE matter_id=? AND siren=? AND id=?",
      )
      .get(...key, view.checkId);
    if (!row)
      throw fail("Interrogation introuvable pour cette entreprise.", 404);
    board.selected = JSON.parse(String(row.report));
    const snapshots = JSON.parse(String(row.snapshots)) as BodaccItem[];
    const get = db.prepare(
      "SELECT read_at,revision FROM bodacc_notices WHERE matter_id=? AND siren=? AND id=?",
    );
    board.items = snapshots.map((item) => {
      const current = get.get(...key, item.id)!;
      const historical = item.revision !== Number(current.revision);
      return historical
        ? { ...item, historical }
        : { ...item, readAt: current.read_at ? String(current.read_at) : null };
    });
    board.filteredCount = board.items.length;
  } else {
    const from =
      " FROM bodacc_notices WHERE matter_id=? AND siren=?" +
      (view.unread ? " AND read_at IS NULL" : "") +
      (view.family ? " AND family=?" : "");
    const args = view.family ? [...key, view.family] : key;
    board.filteredCount = Number(
      db.prepare("SELECT count(*) n" + from).get(...args)?.n ?? 0,
    );
    board.page = Math.min(
      view.page,
      Math.max(0, Math.ceil(board.filteredCount / bodaccPageSize) - 1),
    );
    board.items = db
      .prepare(
        "SELECT *" + from + " ORDER BY published DESC,id DESC LIMIT ? OFFSET ?",
      )
      .all(...args, bodaccPageSize, board.page * bodaccPageSize)
      .map(restored);
  }
  return board;
}

function recordCheck(
  mid: string,
  siren: string,
  filters: BodaccFilters,
  page: number,
  payload: unknown,
) {
  const parsed = envelope.safeParse(payload);
  if (!parsed.success) throw invalid();
  const { total_count: total, results } = parsed.data;
  const remaining = Math.max(0, total - page * bodaccPageSize);
  if (results.length !== Math.min(bodaccPageSize, remaining)) throw invalid();
  const hits = new Map<string, SourceNotice>();
  const ambiguous = new Set<string>();
  for (const raw of results) {
    const item = matchedNotice(raw, siren, filters);
    if (!item) continue;
    const previous = hits.get(item.id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(item))
      ambiguous.add(item.id);
    hits.set(item.id, item);
  }
  for (const id of ambiguous) hits.delete(id);
  const checkedAt = new Date().toISOString();
  const report: BodaccCheck = {
    id: randomUUID(),
    checkedAt,
    filters,
    page,
    total,
    received: results.length,
    ignored: results.length - hits.size,
    added: 0,
    changed: 0,
    hasMore: (page + 1) * bodaccPageSize < total && page < bodaccMaxPage,
  };
  const snapshots: BodaccItem[] = [];
  const old = db.prepare(
    "SELECT * FROM bodacc_notices WHERE matter_id=? AND siren=? AND id=?",
  );
  const save =
    db.prepare(`INSERT INTO bodacc_notices(matter_id,siren,id,info,published,family,first_seen,last_seen,read_at,revision)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(matter_id,siren,id) DO UPDATE SET
    info=excluded.info,published=excluded.published,family=excluded.family,last_seen=excluded.last_seen,read_at=excluded.read_at,revision=excluded.revision`);
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const entry of hits.values()) {
      const info = JSON.stringify(entry);
      const prior = old.get(mid, siren, entry.id);
      const fresh = !prior;
      const changed = !!prior && prior.info !== info;
      const firstSeen = String(prior?.first_seen ?? checkedAt);
      const revision =
        Number(prior?.revision ?? 0) + (fresh || changed ? 1 : 0);
      const readAt = !changed && prior?.read_at ? String(prior.read_at) : null;
      save.run(
        mid,
        siren,
        entry.id,
        info,
        entry.published,
        entry.family,
        firstSeen,
        checkedAt,
        readAt,
        revision,
      );
      snapshots.push({
        ...entry,
        firstSeen,
        lastSeen: checkedAt,
        readAt,
        revision,
        fresh,
        changed,
      });
      if (fresh) report.added++;
      if (changed) report.changed++;
    }
    db.prepare("INSERT INTO bodacc_checks VALUES(?,?,?,?,?)").run(
      mid,
      siren,
      report.id,
      JSON.stringify(report),
      JSON.stringify(snapshots),
    );
    auditMatter(
      mid,
      "Consultation BODACC · nouvelles annonces détectées · " + report.added,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return report;
}

const ongoing = new Set<string>();
export async function changeBodacc(
  mid: string,
  siren: string,
  input: unknown,
  send: BodaccRequest = fetch,
): Promise<BodaccBoard> {
  sirenSchema.parse(siren);
  const data = command.parse(input);
  function assertAccess() {
    const company = requireMatterCompany(mid, siren, true);
    if (company.id !== data.companyId)
      throw fail(
        "Le rattachement de l’entreprise a changé. Actualisez la fiche.",
      );
  }
  assertAccess();
  if (data.action === "read") {
    const state = db
      .prepare(
        "UPDATE bodacc_notices SET read_at=? WHERE matter_id=? AND siren=? AND id=? AND revision=?",
      )
      .run(
        data.read ? new Date().toISOString() : null,
        mid,
        siren,
        data.id,
        data.revision,
      );
    if (!state.changes)
      throw fail(
        "L’annonce a changé ou n’est plus disponible. Actualisez la fiche.",
      );
    return bodaccBoard(mid, siren, data.view);
  }
  const key = mid + "/" + siren;
  if (ongoing.has(key))
    throw fail(
      "Une consultation du BODACC est déjà en cours pour cette entreprise.",
    );
  ongoing.add(key);
  try {
    const payload = await request(
      upstreamUrl(siren, data.filters, data.page),
      send,
    );
    assertAccess();
    const result = recordCheck(mid, siren, data.filters, data.page, payload);
    return bodaccBoard(mid, siren, { checkId: result.id });
  } finally {
    ongoing.delete(key);
  }
}

export const bodaccApi = Router();
bodaccApi.get("/:id/companies/:siren/bodacc", (req, res) =>
  res
    .set("Cache-Control", "private, no-store")
    .json(bodaccBoard(req.params.id, req.params.siren, req.query)),
);
bodaccApi.post("/:id/companies/:siren/bodacc", async (req, res) =>
  res
    .set("Cache-Control", "private, no-store")
    .json(await changeBodacc(req.params.id, req.params.siren, req.body)),
);
