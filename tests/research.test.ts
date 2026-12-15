import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { runWithAccess, type Access } from "../server/access";
import {
  sampleStats,
  monetaryValue,
  findCell,
  presetColumns,
} from "../shared/research";
test("Comparatif · montants demandés, obtenus et limites du repérage", () => {
  const text =
    "La société demande 12 300,25 euros.\nCondamne le débiteur à payer 3.000 €.";
  assert.equal(findCell(text, presetColumns[1]).value, "12300,25");
  assert.equal(findCell(text, presetColumns[2]).value, "3000");
  assert.equal(monetaryValue("12300,25"), 1230025);
  assert.equal(monetaryValue("0"), 0);
  assert.equal(monetaryValue("1.234"), undefined);
  assert.equal(findCell("aucun montant", presetColumns[2]).value, "");
});
test("Recherches du cabinet · source canonique, relecture par version, retraits d’accès et minuteur simulé", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "research-"));
  process.env.DATA_DIR = dir;
  const { db, put, saveDraft, draftVersions } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await import("../server/auth");
  await import("../server/intake");
  const {
    researchAlerts,
    changeSchedule,
    researchTick,
    alertList,
    startResearchTimer,
  } = await import("../server/research-watch");
  const { changeSheet, sheetFor, researchExport } =
    await import("../server/research");
  const { citationReport, recordCitation } =
    await import("../server/research-citations");
  const { writeJudilibreCredential, credentialRevision } =
    await import("../server/credentials");
  const { rememberJudilibreDecision } =
    await import("../server/judilibre-sources");
  const { updateJudilibreWatch, judilibreWatchView } =
    await import("../server/judilibre-watch");
  startResearchTimer();
  const actor: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "admin",
    sessionId: randomUUID(),
    validate: () => true,
  };
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    actor.workspaceId,
    "Test",
    "team",
  );
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    actor.userId,
    "sample@example.test",
    "Test",
    "",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
    actor.userId,
    actor.workspaceId,
    "admin",
  );
  const mid = randomUUID(),
    did = randomUUID(),
    id = "a".repeat(24);
  const as = <T>(fn: () => T, overrides: Partial<Access> = {}) =>
    runWithAccess({ ...actor, ...overrides }, fn);
  const matter = {
    id: mid,
    title: "Exemple de dossier",
    visibility: "private",
    client: "Exemple",
  };
  as(() => put("matters", matter));
  const configure = () =>
    as(() =>
      writeJudilibreCredential({
        mode: "key",
        environment: "sandbox",
        keyId: "fake-judilibre-research",
      }),
    );
  configure();
  const quote = "La pièce ne comporte aucune mention.";
  const hit = {
    id,
    title: "Exemple fictif",
    date: "2025-01-02",
    environment: "sandbox" as const,
    number: "21-34.567",
    text: "Réponse de la Cour\n" + quote + "\nDemande 123,35 euros",
    url: "https://www.courdecassation.fr/decision/" + id,
  };
  const token = as(() =>
    rememberJudilibreDecision(hit, credentialRevision("judilibre")),
  );
  const add = { action: "add", id, token };
  assert.throws(() => as(() => changeSheet(mid, add), { role: "reader" }), {
    status: 403,
  });
  assert.throws(
    () => as(() => changeSheet(mid, add), { sessionId: randomUUID() }),
    { status: 409 },
  );
  const data = as(() => changeSheet(mid, add));
  assert.equal(data.rows[0].cells.asked.value, "123,35");
  assert.equal(sampleStats(data.rows, "asked"), "Aucun montant validé");
  assert.throws(() => as(() => sheetFor(mid), { userId: randomUUID() }), {
    status: 404,
  });
  assert.throws(() => as(() => changeSheet(mid, add)), { status: 409 });
  const edit = {
    ...add,
    action: "edit",
    column: "asked",
    environment: "sandbox",
    value: "0",
    quote: "Demande 123,35 euros",
    revision: 1,
  };
  assert.throws(
    () => as(() => changeSheet(mid, { ...edit, quote: "inventé" })),
    { status: 409 },
  );
  const result = as(() => changeSheet(mid, edit));
  assert.match(sampleStats(result.rows, "asked"), /1 sur 1/);
  assert.throws(() => as(() => changeSheet(mid, edit)), { status: 409 });
  for (const type of ["xlsx", "docx"] as const) {
    const zip = await JSZip.loadAsync(await researchExport(result, type));
    assert.match(
      await zip
        .file(
          type === "xlsx" ? "xl/worksheets/sheet2.xml" : "word/document.xml",
        )!
        .async("string"),
      /Demande 123,35 euros/,
    );
  }
  const save = (html: string) =>
    as(() =>
      saveDraft({
        id: did,
        matterId: mid,
        title: "Avis",
        updatedAt: new Date().toISOString(),
        html,
      }),
    );
  const content = "<p>Pourvoi 21-34.567 « " + quote + " »</p>";
  save(content);
  const v = as(() => draftVersions(did)[0]);
  const { entries } = as(() => citationReport(did, v.id));
  const check = {
    id: entries[0].id,
    expected: 0,
    state: "Portée limitée",
    note: "Vérifier le contexte",
    date: "2025-10-12",
    context: "Réponse de la juridiction",
    url: "",
    source: { id, token },
  };
  assert.throws(
    () =>
      as(() =>
        recordCitation(did, v.id, { ...check, state: "Appui confirmé" }),
      ),
    { status: 400 },
  );
  const reviewed = as(() => recordCitation(did, v.id, check));
  assert.equal(
    reviewed.entries[0].history[0].check?.status,
    "Concordance textuelle",
  );
  assert.throws(() => as(() => recordCitation(did, v.id, check)), {
    status: 409,
  });
  save("<p>Autre argument.</p>" + content);
  const head = as(() => citationReport(did, draftVersions(did)[0].id));
  assert.equal(head.entries[0].prior?.note, check.note);
  assert.equal(head.entries[0].changed, true);
  assert.equal(head.entries[0].history.length, 0);
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    requests++;
    if (requests === 2) {
      const current = as(() => judilibreWatchView(mid)).watches[0];
      await as(() =>
        updateJudilibreWatch(mid, {
          id: current.id,
          expected: current.revision,
          action: "read",
          environment: "sandbox",
          decisionId: id,
          read: true,
        }),
      );
    }
    assert.match(input.toString(), /sandbox-api.piste.gouv.fr/);
    return Response.json({
      page: 0,
      page_size: 20,
      next_page: null,
      total: 1,
      results: [
        { id, decision_date: hit.date, number: hit.number, jurisdiction: "cc" },
      ],
    });
  });
  const w = randomUUID();
  await as(() =>
    updateJudilibreWatch(mid, {
      id: w,
      expected: 0,
      action: "save",
      title: "Veille test",
      criteria: { query: "préavis" },
    }),
  );
  const option = as(() => researchAlerts(mid)).options[0];
  const sub = {
    action: "subscribe",
    days: 1,
    consent: true,
    key: option.key,
    fingerprint: option.fingerprint,
  };
  assert.throws(() =>
    as(() => changeSchedule(mid, { ...sub, consent: false })),
  );
  assert.throws(
    () => as(() => changeSchedule(mid, { ...sub, fingerprint: "invalide" })),
    { status: 409 },
  );
  as(() => changeSchedule(mid, sub));
  assert.equal(requests, 0);
  const now = Date.now() + 10;
  await researchTick(now);
  assert.equal(requests, 1);
  assert.equal(as(() => alertList()).length, 1);
  assert.equal(as(() => alertList(), { userId: randomUUID() }).length, 0);
  await researchTick(now + 6000);
  assert.equal(requests, 1);
  await researchTick(now + 86_400_000);
  assert.equal(requests, 2);
  assert.equal(as(() => alertList()).length, 1);
  const retry = as(() => researchAlerts(mid)).schedules[0];
  assert.equal(retry.state, "active");
  assert.match(retry.error, /différée/);
  await researchTick(now + 86_400_000 + 3_600_000);
  assert.equal(requests, 3);
  assert.equal(as(() => researchAlerts(mid)).schedules[0].error, "");
  const first = as(() => alertList())[0];
  as(() => changeSchedule(mid, { action: "read", id: first.id, read: true }));
  assert.equal(as(() => alertList()).length, 0);
  configure();
  await researchTick(now + 2 * 86_400_000 + 3_600_000);
  assert.equal(requests, 3);
  assert.equal(as(() => researchAlerts(mid)).schedules[0].state, "paused");
  const renewed = as(() => researchAlerts(mid));
  as(() =>
    changeSchedule(mid, { action: "remove", id: renewed.schedules[0].id }),
  );
  as(() =>
    changeSchedule(mid, {
      ...sub,
      fingerprint: renewed.options[0].fingerprint,
    }),
  );
  db.prepare("UPDATE memberships SET role='reader' WHERE user_id=?").run(
    actor.userId,
  );
  db.prepare("UPDATE memberships SET role='admin' WHERE user_id=?").run(
    actor.userId,
  );
  await researchTick(now + 3 * 86_400_000);
  assert.equal(requests, 3);
  assert.equal(as(() => researchAlerts(mid)).schedules[0].state, "paused");
  // A temporary loss of matter access revokes the subscription between ticks.
  const { changePolicy } = await import("../server/matter-policy");
  const { policyFor } = await import("../server/store");
  const editor = randomUUID();
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    editor,
    "editor@example.test",
    "Éditeur",
    "",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
    editor,
    actor.workspaceId,
    "editor",
  );
  const share = (visibility: "team" | "private") => {
    const updated = { ...matter, visibility };
    as(() => put("matters", updated));
  };
  const restrict = (members: string[] | null) =>
    as(() => changePolicy(mid, { ...policyFor(mid), members }));
  share("team");
  for (const reason of ["insert", "update", "private"]) {
    const previous = as(() => researchAlerts(mid)).schedules[0];
    as(() => changeSchedule(mid, { action: "remove", id: previous.id }));
    as(
      () =>
        changeSchedule(mid, {
          ...sub,
          fingerprint: renewed.options[0].fingerprint,
        }),
      { userId: editor, role: "editor" },
    );
    if (reason === "private") {
      share("private");
      share("team");
    } else {
      restrict([actor.userId]);
      restrict(null);
    }
    await researchTick(now + 3 * 86_400_000);
    assert.equal(requests, 3);
    assert.equal(as(() => researchAlerts(mid)).schedules[0].state, "paused");
  }
  const { mockBodacc } = await import("./helpers/mock-bodacc");
  const { mockInpi } = await import("./helpers/mock-inpi");
  const { writeInpiCredential } = await import("../server/credentials");
  const { saveOpening } = await import("../server/intake");
  const { searchCompanies } = await import("../server/company-search");
  const { initialParty } = await import("../shared/intake");
  const siren = "552100554";
  let active = true;
  const calls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | string, init: RequestInit) => {
      const u = new URL(input);
      calls.push(u.pathname);
      if (u.hostname === "bodacc-datadila.opendatasoft.com")
        return mockBodacc(u, init);
      if (u.hostname.endsWith(".inpi.fr")) return mockInpi(u, init);
      assert.equal(u.hostname, "recherche-entreprises.api.gouv.fr");
      return Response.json({
        page: 1,
        per_page: 5,
        total_pages: 1,
        total_results: 1,
        results: [
          {
            siren,
            nom_complet: "Sommet",
            statut_diffusion: "O",
            etat_administratif: active ? "A" : "C",
          },
        ],
      });
    },
  );
  const cid = randomUUID();
  await as(async () => {
    writeInpiCredential({
      username: "inpi@example.test",
      password: "secret-fictif-inpi",
      environment: "sandbox",
    });
    const company = (await searchCompanies({ query: siren })).results[0];
    saveOpening(
      {
        id: cid,
        reference: "N° 1",
        title: "Entreprise",
        client: company.name,
        area: "Civil",
        visibility: "private",
        createdAt: "",
        updatedAt: "",
      },
      { parties: [{ ...initialParty(company.name), company }] },
    );
    const options = researchAlerts(cid).options;
    assert.equal(options.length, 3);
    for (const o of options)
      changeSchedule(cid, { ...sub, key: o.key, fingerprint: o.fingerprint });
  });
  await researchTick(now + 4 * 86_400_000);
  const firstView = as(() => researchAlerts(cid));
  assert.ok(firstView.schedules.every((s) => s.last && !s.error));
  assert.equal(firstView.alerts.length, 1);
  assert.match(firstView.alerts[0].label, /BODACC/);
  active = false;
  await researchTick(now + 5 * 86_400_000);
  const next = as(() => researchAlerts(cid));
  assert.equal(next.alerts.length, 2);
  assert.match(next.alerts[0].label, /Annuaire/);
  assert.ok(calls.some((p) => p.endsWith("attachments")));
  assert.ok(!calls.some((p) => p.endsWith("download")));
  db.prepare("DELETE FROM matter_companies WHERE matter_id=?").run(cid);
  const detached = as(() => researchAlerts(cid));
  assert.equal(detached.alerts.length, 0);
  assert.equal(detached.schedules.length, 0);
});
