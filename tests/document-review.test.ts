import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { runWithAccess, type Access } from "../server/access";
import { extractCells } from "../server/review-extraction";
import { exportReview } from "../server/review-export";
import {
  exampleRule,
  initialColumns,
  needsApproval,
  ruleMatch,
  type ReviewData,
} from "../shared/document-review";
import { checkQuality } from "../shared/act-quality";
import type { Matter, Piece } from "../src/types";

const piece = (matterId: string, text: string): Piece => ({
  id: randomUUID(),
  matterId,
  name: "Contrat.md",
  createdAt: "",
  size: text.length,
  pages: [{ number: 2, text }],
});

test("Lecture par terme littéral, typage et vérification des extraits", () => {
  const source = piece(
    randomUUID(),
    "Prix : 8 000,00 €\r\nDate de signature : 4 mai 2026\nPRÉAVIS\n6 mois\nArticle responsabilité : illimitée\nA*B : dépôt",
  );
  const cols = [
    ...initialColumns,
    {
      id: "fee",
      title: "Honoraires",
      terms: "Prix, tarif",
      mode: "money" as const,
    },
    {
      id: "signed",
      title: "Signature",
      terms: "date de signature",
      mode: "date" as const,
    },
    { id: "star", title: "Dépôt", terms: "a*b", mode: "excerpt" as const },
  ];
  const row = extractCells(source, cols);
  assert.equal(row.read, 1);
  assert.equal(row.total, 1);
  assert.equal(row.results.fee.answer, "8 000,00 €");
  assert.equal(row.results.signed.answer, "4 mai 2026");
  assert.equal(row.results.star.answer, "A*B : dépôt");
  assert.equal(row.results.notice.answer, "6 mois");
  assert.equal(ruleMatch(exampleRule, row.results.notice), "fallback");
  assert.ok(!row.results.duration.findings.length);
  for (const cell of Object.values(row.results))
    for (const f of cell.findings) {
      assert.equal(f.pieceId, source.id);
      assert.equal(f.page, 2);
      assert.equal(
        source.pages[0].text.slice(f.offset, f.offset + f.quote.length),
        f.quote,
      );
    }
  const conflict = extractCells(
    piece(source.matterId, "Préavis de 3 mois.\nPréavis de 5 mois."),
    cols,
  );
  assert.equal(needsApproval(exampleRule, conflict.results.notice), true);
  assert.equal(
    needsApproval(exampleRule, { ...row.results.notice, answer: "3 mois" }),
    true,
  );
  assert.equal(needsApproval(exampleRule, row.results.duration), true);
  const partial = extractCells(
    { ...source, pages: [{ number: 1, text: "" }, ...source.pages] },
    cols,
  );
  assert.equal(ruleMatch(exampleRule, partial.results.notice), "unknown");
  const sameLine = extractCells(
    piece(source.matterId, "Préavis de 3 mois. Autre préavis de 6 mois."),
    cols,
  );
  assert.equal(sameLine.results.notice.findings.length, 2);
  assert.ok(needsApproval(exampleRule, sameLine.results.notice));
  assert.equal(
    extractCells(piece(source.matterId, "Résiliation sans préavis."), cols)
      .results.notice.answer,
    "sans préavis",
  );
});

test("Contrôle local des noms, définitions, calendriers, montants en lettres et annexes", () => {
  const text = [
    "Client : SAS Verger.",
    "Client : SARL Verger.",
    "« Bordereau » désigne l’inventaire. Le « Partenaire » intervient.",
    "Date d’effet : 1er août 2027. Fin : 30/07/2027. Échéance : 29/02/2027.",
    "Prix : 1 050 € (mille cinq cents euros).",
    "Préavis de 30 jours.",
  ].join("\n");
  const actual = checkQuality(text, [
    { name: "Annexe 3", pages: [{ number: 2, text: "Préavis de 60 jours." }] },
  ]);
  assert.equal(actual.length, 7);
  const reasons = actual.map((x) => x.reason).join(" ");
  for (const expected of [
    "divergentes",
    "sans autre occurrence",
    "sans définition",
    "impossible",
    "antérieure",
    "lettres",
    "annexe",
  ])
    assert.ok(reasons.includes(expected));
  for (const issue of actual) {
    assert.equal(text.split("\n")[issue.paragraphIndex], issue.paragraph);
    assert.equal(
      issue.paragraph.slice(
        issue.offset,
        issue.offset + issue.reference.length,
      ),
      issue.reference,
    );
  }
  assert.equal(actual.at(-1)?.related, "Annexe 3 · p. 2 · Préavis de 60 jours");
  assert.equal(checkQuality("mille cinq cents euros (1 200 €)").length, 1);
  assert.deepEqual(
    checkQuality(
      "Le 29/02/2028. 1 500 € (mille cinq cents euros). Quatre-vingt-dix-neuf euros (99 €). Paiement de 1,70 €.",
    ),
    [],
  );
});

test("Revue persistante, variantes publiées, droits, relance partielle et invalidation des sources", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-revue-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  await import("../server/auth");
  const { changeClause } = await import("../server/clauses");
  const { reviewData, changeReview } = await import("../server/beta-review");
  const workspaceId = randomUUID();
  const member = (role: Access["role"]): Access => ({
    userId: randomUUID(),
    sessionId: "test",
    workspaceId,
    role,
    validate: () => true,
  });
  const [admin, editor, reader] = [
    member("admin"),
    member("editor"),
    member("reader"),
  ];
  const id = randomUUID();
  const matter = {
    id,
    title: "Affaire",
    reference: "C-01",
    client: "Client",
    area: "Civil",
    visibility: "team",
    createdAt: "",
    updatedAt: "",
  } satisfies Matter;
  const secret = {
    ...matter,
    id: randomUUID(),
    visibility: "private" as const,
  };
  const first = piece(id, "Durée de 12 mois.\nPréavis de 2 mois.");
  const second = piece(id, "Durée de 18 mois.\nPréavis de 3 mois.");
  const other = piece(secret.id, "Confidentiel");
  const firstRule = {
    ...exampleRule,
    id: randomUUID(),
    clause: { id: randomUUID(), revision: 1 },
  };
  const start = {
    action: "run",
    columns: initialColumns,
    pieceIds: [first.id, second.id],
  };
  const base = { columnId: firstRule.id, pieceId: first.id };
  const publish = { action: "rules", rules: [firstRule] };
  let data: ReviewData;
  function apply(input: object) {
    data = changeReview(id, {
      policy: data.policy.revision,
      expected: data.sheet.revision,
      ...input,
    });
  }
  const results = () =>
    data.sheet.rows.find((row) => row.pieceId === first.id)!.results;
  try {
    store.db
      .prepare("INSERT INTO workspaces VALUES(?,?,?)")
      .run(workspaceId, "Cabinet", "team");
    for (const a of [admin, editor, reader]) {
      store.db
        .prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)")
        .run(a.userId, a.role, a.role + "@example.test", "unused");
      store.db
        .prepare("INSERT INTO memberships VALUES(?,?,?)")
        .run(a.userId, workspaceId, a.role);
    }
    runWithAccess(admin, () => {
      store.put("matters", matter);
      store.put("matters", secret);
      for (const p of [first, second, other]) store.saveImportedPiece(p);
      data = reviewData(id);
      const draft = changeClause(
        {
          id: firstRule.clause.id,
          expected: null,
          content: {
            title: "Résiliation",
            family: "Délais",
            contract: "Mission",
            party: "Client",
            guidance: "Choisir la durée.",
            body: "Préavis de {{durée}}.",
          },
        },
        false,
      );
      assert.throws(() => apply(publish), { status: 404 });
      changeClause({ id: firstRule.clause.id, expected: draft.stamp }, true);
      apply(publish);
      assert.equal(data.policy.rules[0].clause?.revision, 1);
    });
    runWithAccess(reader, () => {
      assert.throws(() => reviewData(secret.id), { status: 404 });
      assert.throws(() => apply(start), { status: 403 });
    });
    runWithAccess(editor, () => {
      assert.throws(() => apply(publish), { status: 403 });
      assert.throws(() => apply({ ...start, pieceIds: [first.id, other.id] }), {
        status: 404,
      });
      assert.equal(reviewData(id).sheet.rows.length, 0);
      apply(start);
      assert.equal(data.sheet.rows.length, 2);
      assert.equal(results()[firstRule.id].answer, "2 mois");
      assert.throws(
        () => apply({ ...base, action: "verify", answer: "3 mois" }),
        { status: 403 },
      );
      assert.throws(() => apply({ ...base, action: "request" }), {
        status: 400,
      });
      apply({ ...base, action: "request", note: "Négociation en cours" });
      assert.throws(
        () => apply({ ...base, action: "approve", note: "Accord" }),
        { status: 403 },
      );
      assert.throws(() => apply({ ...base, action: "rerun" }), { status: 409 });
      assert.throws(() => apply({ ...start, expected: 0 }), { status: 409 });
      apply({ ...base, action: "verify", columnId: "notice" });
      apply({ ...base, action: "save", columnId: "duration", answer: "=1+1" });
      apply({ ...start, retry: true });
      assert.equal(results()[firstRule.id].state, "pending");
      assert.equal(results().notice.state, "verified");
      assert.equal(results().duration.answer, "=1+1");
      assert.throws(() => apply({ ...start, pieceIds: [first.id] }), {
        status: 409,
      });
    });
    await runWithAccess(admin, async () => {
      assert.throws(() => apply({ ...base, action: "approve" }), {
        status: 400,
      });
      apply({ ...base, action: "approve", note: "Dérogation documentée." });
      const cell = results()[firstRule.id];
      assert.equal(cell.state, "approved");
      assert.equal(cell.request?.userId, editor.userId);
      assert.equal(cell.decision?.userId, admin.userId);
      const xlsx = await JSZip.loadAsync(
        await exportReview(matter, data.sheet, "xlsx"),
      );
      const sheet = await xlsx
        .file("xl/worksheets/sheet1.xml")!
        .async("string");
      assert.match(sheet, /=1\+1/);
      assert.doesNotMatch(sheet, /<f>/);
      const details = await xlsx
        .file("xl/worksheets/sheet2.xml")!
        .async("string");
      assert.match(details, /Dérogation documentée/);
      assert.match(details, /p. 2 · Préavis/);
      apply({ ...publish, rules: [{ ...firstRule, preferred: "2 mois" }] });
      assert.throws(() => apply({ ...base, action: "reopen" }), {
        status: 409,
      });
      assert.throws(() => apply(start), { status: 409 });
      apply({ ...start, confirmReplace: true });
      assert.equal(results()[firstRule.id].state, "open");
      assert.equal(results().notice.state, "verified");
      apply({ ...base, action: "verify" });
      const revision = data.sheet.revision;
      const updated = {
        ...first,
        pages: [{ number: 1, text: "Nouveau texte." }],
      };
      store.put("pieces", updated);
      data = reviewData(id);
      assert.ok(data.sheet.revision > revision);
      assert.deepEqual(
        data.sheet.rows.map((row) => row.pieceId),
        [second.id],
      );
      store.deleteMatter(id);
      assert.equal(
        store.db.prepare("SELECT COUNT(*) n FROM document_review_rows").get()!
          .n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
