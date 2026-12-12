import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import {
  docketPattern,
  matchesDocket,
  compareJudilibreDecision,
} from "../shared/judilibre-watch";
import type {
  JudilibreQuery,
  JudilibreHit,
  JudilibreEnvironment,
} from "../shared/judilibre";
import { auditReferences } from "../shared/citation-audit";

const number = "21-34.567";
const ecli = "ECLI:FR:CCASS:2024:C100012";
const sample = (digit: string): JudilibreHit => ({
  id: digit.repeat(24),
  title: "Décision fictive",
  url: "",
  date: "2024-01-03",
  number,
  ecli,
});
test("Judilibre · les identifiants sont comparés aux métadonnées des décisions", () => {
  const refs = auditReferences([
    { number: 2, text: "Cass., n° 21-34567 et " + ecli + "." },
  ]);
  assert.deepEqual(
    refs.map((r) => r.query),
    [number, ecli],
  );
  assert.ok(refs.every((r) => docketPattern.test(r.query)));
  assert.equal(matchesDocket(number, { number: "19-45.555, 21-34567" }), true);
  assert.equal(matchesDocket(ecli, sample("1")), true);
  assert.equal(matchesDocket(ecli, { number }), false);
  assert.equal(matchesDocket(number, { number: "21-34.568" }), false);
  assert.equal(docketPattern.test(number + " Société privée"), false);
  const quote = "Ceci est une citation intégralement fictive.";
  for (const dash of ["‐", "‑", "‒", "–", "—", "−", "﹣", "－"]) {
    const raw = "21 " + dash + " 34.567";
    const [found] = auditReferences([
      { number: 1, text: "Cass., " + raw + " « " + quote + " »" },
    ]);
    assert.equal(found.query, number);
    assert.equal(found.label, raw);
    assert.equal(
      compareJudilibreDecision(found, {
        ...sample("1"),
        number: raw,
        text: quote,
      })?.status,
      "Concordance textuelle",
    );
  }
  const cited = { ...refs[0], quote };
  assert.equal(
    compareJudilibreDecision(cited, {
      ...sample("1"),
      number: "22-55.654",
      text: number + " " + quote,
    }),
    undefined,
  );
  assert.equal(
    compareJudilibreDecision(
      { ...cited, query: ecli },
      {
        ...sample("1"),
        ecli: "ECLI:FR:CCASS:2024:C100013",
        text: ecli + " " + quote,
      },
    ),
    undefined,
  );
  assert.equal(
    compareJudilibreDecision(cited, {
      ...sample("1"),
      snippet: quote,
      text: "Autre texte intégral.",
    })?.status,
    "Divergence",
  );
});

test("Veille Judilibre · critères explicites, historique, lectures, nouvelles décisions, droits et rotation en cours", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-judilibre-watch-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { judilibreWatchView, lookupJudilibreReference, updateJudilibreWatch } =
    await import("../server/judilibre-watch");
  const admin: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: "session",
    role: "admin",
    validate: () => true,
  };
  const reader: Access = { ...admin, userId: randomUUID(), role: "reader" };
  const mid = randomUUID(),
    other = randomUUID(),
    id = randomUUID();
  const criteria = {
    query: "responsabilité contractuelle",
    jurisdiction: "cc",
    chamber: "civ2",
    dateStart: "2020-01-01",
  };
  const save = {
    action: "save",
    title: "Dossier de Mme Confidentielle",
    id,
    expected: 0,
    criteria,
  };
  const run = {
    action: "run",
    id,
    expected: 1,
    environment: "sandbox",
    consent: true,
    criteria,
    page: 0,
  };
  const read = {
    action: "read",
    id,
    expected: 2,
    environment: "sandbox",
    decisionId: sample("1").id,
    read: true,
  };
  const outbound: JudilibreQuery[] = [];
  let edition = 1,
    environment: JudilibreEnvironment = "sandbox";
  let hits = [sample("1"), sample("2")];
  const source = {
    status: () => ({ configured: true, environment }),
    revision: () => edition,
    search: async (query: JudilibreQuery) => {
      outbound.push(query);
      return {
        page: query.page ?? 0,
        pageSize: query.pageSize ?? 10,
        total: 50,
        results: hits,
        hasMore: true,
      };
    },
  };
  const submit = (body: unknown) =>
    runWithAccess(admin, () => updateJudilibreWatch(mid, body, source));
  const view = (filter: unknown = {}) =>
    runWithAccess(admin, () => judilibreWatchView(mid, filter, source));
  try {
    runWithAccess(admin, () => {
      for (const matterId of [mid, other])
        store.put("matters", {
          id: matterId,
          title: "Confidentiel",
          client: "Mme Confidentielle",
          visibility: "team",
        } as any);
    });
    const check = (body: unknown) =>
      runWithAccess(admin, () => lookupJudilibreReference(mid, body, source));
    await assert.rejects(check({ reference: number, consent: false }));
    await assert.rejects(
      check({ reference: number, consent: true, client: "Mme Confidentielle" }),
    );
    await assert.rejects(check({ reference: "Nom du client", consent: true }));
    await assert.rejects(
      submit({ ...save, criteria: { query: "", unwanted: true } }),
    );
    await assert.rejects(
      submit({ ...save, criteria: { ...criteria, dateEnd: "1985-01-01" } }),
    );
    assert.equal((await submit(save)).watches[0].revision, 1);
    assert.equal(view().selected?.historyCount, 0);
    await assert.rejects(
      runWithAccess(reader, () => updateJudilibreWatch(mid, run, source)),
      /lecture seule/,
    );
    await assert.rejects(submit({ ...run, consent: false }));
    await assert.rejects(
      submit({
        ...run,
        criteria: { ...criteria, query: "recherche différente" },
      }),
      /critères ont changé/,
    );
    await assert.rejects(
      submit({ ...run, environment: "production" }),
      /environnement/,
    );
    assert.equal(outbound.length, 0);

    for (const reference of [number, ecli])
      await check({ reference, consent: true });
    assert.deepEqual(outbound, [{ query: number }, { query: ecli }]);
    const initial = await submit(run);
    assert.deepEqual(outbound.at(-1), {
      ...criteria,
      sort: "date",
      order: "desc",
      page: 0,
      pageSize: 20,
    });
    const first = initial.watches[0].latest!;
    assert.equal(first.added, 2);
    assert.equal(first.hasMore, true);
    assert.equal(first.total, 50);
    assert.equal(first.returned, 2);
    assert.equal(initial.watches[0].unread, 2);
    assert.ok(Date.parse(first.at) > 0);
    await assert.rejects(submit(run), /veille a changé/);
    await assert.rejects(
      submit({ ...read, decisionId: sample("3").id }),
      /absente/,
    );
    await assert.rejects(
      runWithAccess(reader, () => updateJudilibreWatch(mid, read, source)),
      /lecture seule/,
    );
    assert.equal((await submit(read)).watches[0].unread, 1);

    hits = [sample("1"), sample("3")];
    const second = await submit({ ...run, expected: 3, page: 1 });
    assert.equal(second.watches[0].latest?.added, 1);
    assert.equal(second.watches[0].count, 3);
    assert.equal(second.watches[0].unread, 2);
    assert.ok(
      second.selected?.items.find((i) => i.decision.id === sample("1").id)
        ?.readAt,
    );
    assert.equal(view({ watchId: id, runId: first.id }).selected?.total, 2);
    assert.equal(
      view({ watchId: id, runId: first.id, unread: "1" }).selected?.total,
      1,
    );
    assert.throws(
      () =>
        runWithAccess(admin, () =>
          judilibreWatchView(other, { watchId: id }, source),
        ),
      /introuvable/,
    );
    assert.equal(
      runWithAccess(reader, () => judilibreWatchView(mid, {}, source)).readOnly,
      true,
    );
    assert.throws(
      () =>
        runWithAccess({ ...admin, workspaceId: randomUUID() }, () =>
          judilibreWatchView(mid, {}, source),
        ),
      /introuvable/,
    );
    const changed = { ...criteria, query: "garantie légale" };
    await submit({ ...save, criteria: changed, expected: 4 });
    assert.equal(view().selected?.history[0].criteria.query, criteria.query);
    const search = { ...run, criteria: changed, expected: 5 };
    const rotated = {
      ...source,
      search: async (q: JudilibreQuery) => {
        edition++;
        return source.search(q);
      },
    };
    await assert.rejects(
      runWithAccess(admin, () => updateJudilibreWatch(mid, search, rotated)),
      /connexion Judilibre a changé/,
    );
    await assert.rejects(
      runWithAccess(admin, () =>
        lookupJudilibreReference(
          mid,
          { reference: number, consent: true },
          rotated,
        ),
      ),
      /connexion Judilibre a changé/,
    );
    assert.equal(view().selected?.historyCount, 2);
    let active = true;
    const revoked = runWithAccess({ ...admin, validate: () => active }, () =>
      updateJudilibreWatch(mid, search, source),
    );
    active = false;
    await assert.rejects(revoked, /droits ont changé/);
    assert.equal(view().selected?.historyCount, 2);
    hits = [{ ...sample("1"), environment: "production" }];
    await assert.rejects(submit(search), /connexion Judilibre a changé/);
    const embedded = {
      ...sample("1"),
      text: "Texte intégral non conservé",
      sourceToken: "jeton temporaire",
    };
    hits = [embedded, sample("3")];
    environment = "production";
    const production = await submit({ ...search, environment });
    assert.ok(!JSON.stringify(production).includes("Texte intégral"));
    assert.ok(!JSON.stringify(production).includes("jeton temporaire"));
    assert.equal(production.watches[0].latest?.added, 2);
    assert.equal(production.watches[0].count, 5);
    const pending = submit({ ...search, expected: 6, environment });
    await submit({ action: "archive", id, expected: 6, archived: true });
    await assert.rejects(pending, /veille a changé/);
    assert.equal(view().selected?.historyCount, 3);
    await assert.rejects(
      submit({ ...search, expected: 7, environment }),
      /Réactivez/,
    );
    runWithAccess(admin, () =>
      store.db
        .prepare("INSERT INTO matter_policies VALUES (?,?)")
        .run(
          mid,
          JSON.stringify({ ...store.policyFor(mid), members: [admin.userId] }),
        ),
    );
    assert.throws(
      () => runWithAccess(reader, () => judilibreWatchView(mid, {}, source)),
      /Dossier introuvable/,
    );
    await assert.rejects(
      runWithAccess(reader, () =>
        lookupJudilibreReference(
          mid,
          { reference: number, consent: true },
          source,
        ),
      ),
      /Dossier introuvable/,
    );
    runWithAccess(admin, () => store.deleteMatter(mid));
    assert.ok(
      [
        "judilibre_watches",
        "judilibre_watch_runs",
        "judilibre_watch_items",
      ].every((table) => !store.db.prepare("SELECT 1 FROM " + table).get()),
    );
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
