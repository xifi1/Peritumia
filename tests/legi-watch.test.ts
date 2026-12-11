import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { importLegi } from "../server/legi-import";
import { runWithAccess, type Role } from "../server/access";
import { legiCitation } from "../shared/legi";

test("Un nouvel export signale uniquement les citations touchées et lie la décision à la version du document", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-veille-"));
  const path = join(dir, "legi.sqlite"),
    fixture = resolve("tests/fixtures/legi");
  process.env.DATA_DIR = dir;
  process.env.LEGI_INDEX_PATH = path;
  const { db, saveDraft, put } = await import("../server/store");
  const { citationAlerts, watchComparison, decideCitation } =
    await import("../server/legi-watch");
  const { reviewsForVersion } = await import("../server/source-reviews");
  const { requireLegi } = await import("../server/legi-index");
  const user = randomUUID(),
    ws = randomUUID(),
    mid = randomUUID(),
    doc = randomUUID();
  const act = <T>(
    fn: () => T,
    userId = user,
    role: Role = "admin",
    workspaceId = ws,
  ) =>
    runWithAccess(
      { workspaceId, userId, role, sessionId: userId, validate: () => true },
      fn,
    );
  const old = "LEGIARTI000000000002",
    fresh = "LEGIARTI000000000003";
  const draft = {
    id: doc,
    title: "Consultation",
    matterId: mid,
    html: "<p>" + old + "</p>",
    updatedAt: new Date().toISOString(),
  };
  try {
    db.exec("CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT)");
    db.prepare("INSERT INTO users VALUES(?,?)").run(user, "Camille");
    act(() => {
      put("matters", {
        id: mid,
        title: "Dossier privé",
        visibility: "private",
      } as { id: string });
      saveDraft(draft);
    });
    await importLegi(fixture, path, () => {});
    assert.deepEqual(act(citationAlerts), []);
    const newRoot = join(dir, "nouveau");
    cpSync(fixture, newRoot, { recursive: true });
    const file = join(newRoot, "article", old + ".xml");
    const xml = readFileSync(file, "utf8");
    // Its predecessor doesn't list the successor. The new article's explicit
    // link is sufficient, including when a version changes number.
    writeFileSync(
      file,
      xml
        .replace("<ETAT>VIGUEUR</ETAT>", "<ETAT>MODIFIE</ETAT>")
        .replace("<DATE_FIN>2999-01-01", "<DATE_FIN>2026-09-01"),
    );
    writeFileSync(
      join(newRoot, "article", fresh + ".xml"),
      xml
        .replace("<ID>" + old, "<ID>" + fresh)
        .replace("<DATE_DEBUT>2020-01-01", "<DATE_DEBUT>2026-09-01")
        .replace("Deuxième paragraphe conservé.", "Rédaction suivante."),
    );
    await importLegi(newRoot, path, () => {}, "2026-08-01");
    assert.match(
      legiCitation(requireLegi().article(old)),
      /export du 1 août 2026/,
    );
    const alerts = act(citationAlerts);
    assert.equal(alerts.length, 1);
    const a = alerts[0];
    assert.equal(a.document, "Consultation");
    assert.equal(a.exportDate, "2026-08-01");
    assert.equal(a.previousDate, "2025-07-13");
    assert.deepEqual(act(citationAlerts, randomUUID()), []);
    assert.deepEqual(act(citationAlerts, user, "admin", randomUUID()), []);
    const args = [doc, a.versionId, a.changeId] as const;
    const comparison = act(() => watchComparison(...args));
    assert.equal(comparison.before.end, "2999-01-01");
    assert.equal(comparison.after?.end, "2026-09-01");
    assert.equal(comparison.successors[0].id, fresh);
    assert.equal(comparison.successors[0].start, "2026-09-01");
    const fields = {
      choice: "previous",
      corpusRevision: comparison.corpusRevision,
      applicableDate: "2020-07-04",
      reason: "Contrat signé avant la modification.",
    };
    assert.throws(
      () => act(() => decideCitation(...args, fields), user, "reader"),
      { status: 403 },
    );
    assert.throws(() => act(() => watchComparison(...args), randomUUID()), {
      status: 404,
    });
    assert.throws(
      () =>
        act(() =>
          decideCitation(...args, {
            ...fields,
            choice: "LEGIARTI000000000099",
          }),
        ),
      { status: 400 },
    );
    const decision = act(() => decideCitation(...args, fields));
    assert.equal(decision.reviewer, "Camille");
    assert.deepEqual(
      act(() => decideCitation(...args, fields)),
      decision,
    );
    assert.throws(
      () => act(() => decideCitation(...args, { ...fields, choice: fresh })),
      { status: 409 },
    );
    const reviewedAlerts = act(citationAlerts);
    const publishedIndex = readFileSync(path);
    await assert.rejects(
      importLegi(fixture, path, () => {}, "2025-07-13"),
      /2025-07-13.*antérieur.*2026-08-01.*LEGI_INDEX_PATH distinct/,
    );
    assert.deepEqual(readFileSync(path), publishedIndex);
    assert.deepEqual(act(citationAlerts), reviewedAlerts);
    await importLegi(
      fixture,
      join(dir, "archive.sqlite"),
      () => {},
      "2025-07-13",
    );
    assert.equal(requireLegi().status().exportDate, "2026-08-01");
    await importLegi(newRoot, path, () => {}, "2026-08-01");
    assert.deepEqual(act(citationAlerts), reviewedAlerts);
    await importLegi(newRoot, path, () => {}, "2026-09-02");
    assert.equal(act(citationAlerts).length, 1);
    assert.deepEqual(act(citationAlerts)[0].decision, decision);
    act(() => saveDraft({ ...draft, title: "Nouvelle version" }));
    assert.throws(() => act(() => decideCitation(...args, fields)), {
      status: 409,
    });
    const b = act(citationAlerts)[0];
    assert.notEqual(b.versionId, a.versionId);
    assert.equal(
      act(() => reviewsForVersion(doc, a.versionId))[0].article?.exportDate,
      "2025-07-13",
    );
    assert.match(
      act(() => reviewsForVersion(doc, a.versionId))[0].article!.content,
      /Deuxième paragraphe/,
    );
    assert.equal(b.decision, undefined);
    assert.throws(
      () =>
        act(() =>
          decideCitation(doc, b.versionId, b.changeId, {
            ...fields,
            choice: fresh,
          }),
        ),
      { status: 409 },
    );
    assert.equal(
      act(() =>
        decideCitation(doc, b.versionId, b.changeId, {
          ...fields,
          corpusRevision: watchComparison(doc, b.versionId, b.changeId)
            .corpusRevision,
          choice: fresh,
        }),
      ).choice,
      fresh,
    );
    rmSync(file);
    await importLegi(newRoot, path, () => {}, "2026-10-01");
    const absent = act(citationAlerts).find((a) => a.unavailable)!;
    assert.equal(absent.previousDate, "2026-09-02");
    assert.equal(
      act(() => watchComparison(doc, absent.versionId, absent.changeId)).after,
      null,
    );
    writeFileSync(file, xml);
    await importLegi(newRoot, path, () => {}, "2026-11-01");
    const returned = act(citationAlerts).find(
      (a) => a.exportDate === "2026-11-01",
    );
    assert.ok(returned && !returned.unavailable);
    assert.equal(returned.previousDate, "2026-09-02");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
