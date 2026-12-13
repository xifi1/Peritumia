import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { parseDocument, DomUtils } from "htmlparser2";
import { currentAccess } from "./access";
import { db, get, getDraftVersion, draftVersions } from "./store";
import { auditMatter } from "./matter-policy";
import type { Draft } from "../src/types";
import { auditReferences } from "../shared/citation-audit";
import {
  matchesDocket,
  compareJudilibreDecision,
} from "../shared/judilibre-watch";
import { judilibreIdSchema } from "../shared/judilibre";
import { retainedDecision } from "./judilibre-sources";
import { judilibreRevision } from "./judilibre";
import {
  reviewStates,
  type CitationReview,
  type CitationReport,
  type ResearchSheet,
} from "../shared/research";

db.exec(`CREATE TABLE IF NOT EXISTS research_citation_checks(
 version_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 ref TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(version_id,ref,seq)
)`);
const fail = (msg: string, status = 409) => new PublicError(msg, status);
export function versionCitationEntries(did: string, vid: string) {
  const version = getDraftVersion(z.uuid().parse(did), z.uuid().parse(vid));
  if (!version) throw fail("Version introuvable.", 404);
  const text = DomUtils.innerText(
    parseDocument(version.draft.html.replace(/<\/(p|h[1-6]|li|tr)>/gi, "$&\n"))
      .children,
  );
  const refs = auditReferences([{ number: 1, text }]);
  const reviews = new Map<string, CitationReview[]>();
  for (const row of db
    .prepare(
      "SELECT ref,data FROM research_citation_checks WHERE version_id=? ORDER BY seq DESC",
    )
    .all(vid)) {
    const key = String(row.ref);
    const list = reviews.get(key) ?? [];
    list.push(JSON.parse(String(row.data)));
    reviews.set(key, list);
  }
  return refs.map((ref) => {
    const id = createHash("sha256")
      .update(JSON.stringify([vid, ref]))
      .digest("hex");
    const excerpt = text.slice(
      Math.max(0, ref.offset - 160),
      ref.offset + ref.label.length + 160,
    );
    return { id, ref, excerpt, history: reviews.get(id) ?? [] };
  });
}
export function citationReport(did: string, vid: string): CitationReport {
  currentAccess();
  const parent = get<Draft>("drafts", z.uuid().parse(did));
  if (!parent) throw fail("Document introuvable.", 404);
  const versions = draftVersions(did);
  const index = versions.findIndex((v) => v.id === vid);
  if (index < 0) throw fail("Version introuvable.", 404);
  const previous = versions[index + 1];
  const before = previous ? versionCitationEntries(did, previous.id) : [];
  const { matterId } = parent;
  const saved = matterId
    ? db
        .prepare("SELECT data FROM research_sheets WHERE matter_id=?")
        .get(matterId)
    : undefined;
  const rows: ResearchSheet["rows"] = saved
    ? JSON.parse(String(saved.data)).rows
    : [];
  const items = versionCitationEntries(did, vid).map((e) => {
    const ref = e.ref;
    const prior = before.filter(
      (o) =>
        o.ref.kind === ref.kind &&
        o.ref.code === ref.code &&
        (ref.query ? o.ref.query === ref.query : o.ref.quote === ref.quote),
    );
    const same = prior.find(
      (o) => o.excerpt === e.excerpt && o.ref.quote === ref.quote,
    );
    const original = rows.find(
      (r) =>
        matchesDocket(ref.query, r.hit) && r.hit.environment === "production",
    );
    const date = original?.hit.date ?? e.history[0]?.decision?.date;
    const related = (
      ref.kind === "judicial" && ref.query
        ? rows.filter(
            (r) =>
              r.hit.environment === "production" &&
              (!date || r.hit.date > date) &&
              !matchesDocket(ref.query, r.hit) &&
              [
                r.hit.snippet,
                ...Object.values(r.cells).map((c) => c.quote),
              ].some((s) => s?.includes(ref.query)),
          )
        : []
    ).map((r) => r.hit);
    return {
      ...e,
      prior:
        same?.history[0] ??
        (prior.length === 1 ? prior[0].history[0] : undefined),
      changed: !!previous && !same,
      related,
    };
  });
  return {
    matterId,
    version: versions[index].number,
    count: items.length,
    entries: items,
  };
}
const submission = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/),
  expected: z.number().int().min(0),
  state: z.enum(reviewStates),
  note: z.string().trim().min(1).max(2000),
  date: z.iso.date(),
  url: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(1024)]),
  context: z.enum([
    "À préciser",
    "Moyen d’une partie",
    "Réponse de la juridiction",
    "Dispositif",
    "Article",
    "Autre extrait",
  ]),
  source: z.strictObject({ id: judilibreIdSchema, token: z.uuid() }).optional(),
});
export function recordCitation(did: string, vid: string, input: unknown) {
  const actor = currentAccess(true);
  const data = submission.parse(input);
  const report = citationReport(did, vid);
  const entry = report.entries.find((e) => e.id === data.id);
  if (!entry || entry.history.length !== data.expected)
    throw fail(
      "Contrôle modifié ou passage introuvable. Actualisez le rapport.",
    );
  const { state, note, date, context } = data;
  const review: CitationReview = {
    state,
    note,
    date,
    context,
    url: data.url,
    reviewer: String(
      db.prepare("SELECT name FROM users WHERE id=?").get(actor.userId)?.name ??
        "Membre de l’espace",
    ),
    at: new Date().toISOString(),
  };
  if (data.source) {
    const d = retainedDecision(
      data.source.id,
      data.source.token,
      judilibreRevision(),
    );
    const result = compareJudilibreDecision(entry.ref, d);
    if (!result) throw fail("Cette décision ne correspond pas à la référence.");
    const { text, sourceToken, ...hit } = d;
    review.decision = hit;
    review.check = result;
    review.url = hit.url;
  }
  if (
    state === "Appui confirmé" &&
    (!review.url ||
      context === "À préciser" ||
      review.decision?.environment === "sandbox")
  )
    throw fail(
      "Pour confirmer l’appui, précisez le passage et sélectionnez une source officielle hors bac à sable.",
      400,
    );
  db.prepare("INSERT INTO research_citation_checks VALUES(?,?,?,?)").run(
    vid,
    entry.id,
    data.expected + 1,
    JSON.stringify(review),
  );
  auditMatter(
    report.matterId,
    "Contrôle d’une citation sur la version " + report.version,
  );
  entry.history.unshift(review);
  return report;
}
export const versionResearch = Router();
const route = "/research/checks/:did/:vid";
versionResearch.get(route, (req, res) =>
  res.json(citationReport(req.params.did, req.params.vid)),
);
versionResearch.post(route, (req, res) =>
  res.json(recordCitation(req.params.did, req.params.vid, req.body)),
);
