import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { runWithAccess, type Access } from "../server/access";
import { contractSuggestions } from "../shared/contract-obligations";
import type { Matter } from "../src/types";

async function pdf(name: string, lines: string[]) {
  const doc = await PDFDocument.create();
  for (const line of lines) doc.addPage().drawText(line, { size: 10 });
  return { name, bytes: Buffer.from(await doc.save()) };
}
test("Le suivi extrait les passages sans créer de rappel et préserve le contrat signé, ses avenants et les preuves", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-obligations-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  await import("../server/auth");
  const { saveSignedContract } = await import("../server/signed-contracts");
  const {
    contractTracking,
    contractObligations,
    contractPages,
    chooseContractPassage,
    validateContractObligation,
    addContractAmendment,
    addContractPerformance,
  } = await import("../server/contract-obligations");
  t.after(() => {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const owner: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "admin",
    sessionId: "test",
    validate: () => true,
  };
  const editor: Access = { ...owner, userId: randomUUID(), role: "editor" };
  const reader: Access = { ...owner, userId: randomUUID(), role: "reader" };
  const mid = randomUUID(),
    cid = randomUUID(),
    aid = randomUUID(),
    other = randomUUID(),
    privateId = randomUUID();
  store.db
    .prepare("INSERT INTO workspaces VALUES(?,?,?)")
    .run(owner.workspaceId, "Cabinet", "team");
  for (const [access, name] of [
    [owner, "Camille"],
    [editor, "Lou"],
    [reader, "Claude"],
  ] as const) {
    store.db
      .prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)")
      .run(access.userId, name, name + "@example.test", "unused");
    store.db
      .prepare("INSERT INTO memberships VALUES(?,?,?)")
      .run(access.userId, owner.workspaceId, access.role);
  }
  const main = await pdf("Contrat.pdf", [
    "Un contrat fictif concernant la maintenance de la plateforme.",
    "Le prestataire doit livrer le rapport au plus tard le 15/09/2026.",
  ]);
  const amendment = await pdf("Avenant 1.pdf", [
    "Le prestataire fournira le rapport au plus tard le 20 octobre 2026.",
  ]);
  const proof = await pdf("Reception.pdf", [
    "Le client confirme la bonne reception du rapport.",
  ]);
  await runWithAccess(owner, async () => {
    for (const [id, visibility] of [
      [mid, "team"],
      [privateId, "private"],
      [other, "team"],
    ]) {
      store.put("matters", {
        id,
        title: id,
        reference: "",
        area: "Contrats",
        client: "Fictif",
        visibility,
        createdAt: "",
        updatedAt: "",
      } as Matter);
      await saveSignedContract(
        id,
        cid,
        0,
        {
          title: "Contrat de maintenance",
          owner: "Camille",
          clause: "",
          page: 1,
          noticeBy: "",
          renewalOn: "",
          decision: "pending",
          notifiedOn: "",
        },
        main,
      );
    }
    const pages = await contractPages(mid, cid, "signed");
    assert.equal(pages.length, 2);
    const [p] = contractSuggestions("signed", pages[1]);
    assert.equal(p.kind, "deliverable");
    assert.equal(p.dueDate, "2026-09-15");
    assert.equal(
      pages[1].text.slice(
        p.source.offset,
        p.source.offset + p.source.quote.length,
      ),
      p.source.quote,
    );
    assert.deepEqual(contractObligations(), []);
    const id = randomUUID();
    const form = {
      id,
      expected: 0,
      title: "Livrer le rapport",
      kind: p.kind,
      assigneeId: editor.userId,
      dueDate: p.dueDate,
      reminderDays: 7,
      source: p.source,
      replaces: null,
      confirmed: true,
    };
    for (const patch of [
      { confirmed: false },
      { dueDate: "2026-02-31" },
      { dueDate: null },
      { assigneeId: reader.userId },
      { assigneeId: randomUUID() },
      { source: { ...p.source, page: 1 } },
      { source: { ...p.source, quote: "Passage inventé" } },
    ])
      assert.throws(() =>
        validateContractObligation(mid, cid, { ...form, ...patch }),
      );
    assert.throws(() => validateContractObligation(other, cid, form));
    assert.deepEqual(contractObligations(), []);
    const first = validateContractObligation(mid, cid, form);
    const choice = {
      criterion: "duration",
      documents: ["signed"],
      expected: 0,
      source: p.source,
    };
    assert.throws(
      () =>
        runWithAccess(reader, () => chooseContractPassage(mid, cid, choice)),
      { status: 403 },
    );
    assert.throws(
      () =>
        chooseContractPassage(mid, cid, {
          ...choice,
          source: { ...p.source, quote: "Passage inventé" },
        }),
      { status: 409 },
    );
    assert.equal(chooseContractPassage(mid, cid, choice).revision, 1);
    assert.throws(() => chooseContractPassage(mid, cid, choice), {
      status: 409,
    });
    assert.equal(first.remindOn, "2026-09-08");
    assert.equal(first.assigneeName, "Lou");
    assert.equal(validateContractObligation(mid, cid, form).revision, 1);
    assert.throws(
      () => validateContractObligation(mid, cid, { ...form, id: randomUUID() }),
      { status: 409 },
    );
    assert.throws(
      () => validateContractObligation(mid, cid, { ...form, title: "Autre" }),
      { status: 409 },
    );
    const { id: amendmentId } = await addContractAmendment(
      mid,
      cid,
      aid,
      "2026-01-03",
      amendment,
    );
    assert.equal(amendmentId, aid);
    assert.throws(
      () => chooseContractPassage(mid, cid, { ...choice, expected: 1 }),
      { status: 409 },
    );
    assert.equal(
      (
        await addContractAmendment(
          mid,
          cid,
          randomUUID(),
          "2026-01-03",
          amendment,
        )
      ).id,
      aid,
    );
    await assert.rejects(
      addContractAmendment(mid, cid, randomUUID(), "2026-01-02", main),
      { status: 409 },
    );
    await assert.rejects(
      addContractAmendment(mid, cid, randomUUID(), "2026-01-02", {
        name: "x.pdf",
        bytes: Buffer.from("%PDF-invalide"),
      }),
    );
    const [nextPage] = await contractPages(mid, cid, aid);
    const [suggestion] = contractSuggestions(aid, nextPage);
    assert.equal(suggestion.dueDate, "2026-10-20");
    const replacement = {
      ...form,
      id: randomUUID(),
      title: "Remettre le rapport amendé",
      source: suggestion.source,
      dueDate: suggestion.dueDate,
      assigneeId: owner.userId,
      replaces: { id, revision: first.revision },
    };
    assert.throws(
      () =>
        validateContractObligation(mid, cid, {
          ...replacement,
          replaces: { id, revision: 22 },
        }),
      { status: 409 },
    );
    const second = validateContractObligation(mid, cid, replacement);
    const changed = { ...choice, expected: 1, documents: ["signed", aid] };
    assert.throws(() => chooseContractPassage(mid, cid, changed), {
      status: 409,
    });
    chooseContractPassage(mid, cid, { ...changed, source: suggestion.source });
    assert.deepEqual(
      contractTracking(mid, cid).interpretations?.map((i) => i.revision),
      [2, 1],
    );
    assert.equal(second.supersedes, id);
    assert.equal(
      contractObligations(mid).find((o) => o.id === id)?.status,
      "superseded",
    );
    const event = {
      id: randomUUID(),
      expected: 1,
      date: "2026-01-04",
      note: "Rapport accepté par le client.",
      completed: true,
    };
    await assert.rejects(addContractPerformance(mid, cid, id, event, proof), {
      status: 409,
    });
    await addContractPerformance(mid, cid, second.id, event, proof);
    await addContractPerformance(mid, cid, second.id, event, proof);
    await assert.rejects(
      addContractPerformance(
        mid,
        cid,
        second.id,
        { ...event, note: "Autre" },
        proof,
      ),
      { status: 409 },
    );
    const tracked = contractTracking(mid, cid);
    assert.equal(tracked.performances.length, 1);
    assert.equal(tracked.performances[0].proofName, "Reception.pdf");
    assert.equal(
      tracked.obligations.find((o) => o.id === second.id)?.status,
      "completed",
    );
    assert.equal(tracked.documents.length, 2);
    assert.equal(tracked.documents[0].id, "signed");
    assert.equal(
      tracked.obligations.find((o) => o.id === id)?.source.quote,
      p.source.quote,
    );
    const [privatePage] = await contractPages(privateId, cid, "signed").then(
      (p) => p.slice(1),
    );
    validateContractObligation(privateId, cid, {
      ...form,
      assigneeId: owner.userId,
      source: contractSuggestions("signed", privatePage)[0].source,
    });
  });
  await runWithAccess(editor, async () => {
    assert.equal(contractObligations().length, 2);
    assert.throws(() => contractTracking(privateId, cid), { status: 404 });
    await assert.rejects(contractPages(privateId, cid, "signed"), {
      status: 404,
    });
    assert.throws(() => contractTracking(mid, randomUUID()), { status: 404 });
  });
  await runWithAccess(reader, async () => {
    assert.equal(contractTracking(mid, cid).documents.length, 2);
    assert.throws(() => validateContractObligation(mid, cid, {}), {
      status: 403,
    });
    await assert.rejects(
      addContractAmendment(mid, cid, randomUUID(), "2026-01-01", proof),
      { status: 403 },
    );
    await assert.rejects(
      addContractPerformance(mid, cid, randomUUID(), {}, proof),
      { status: 403 },
    );
  });
});
test("Une date relative, une date impossible et une clause non détectée restent à vérifier", () => {
  const text =
    "Le client doit payer sous trente jours. Le prestataire doit livrer le 31/02/2026. Clause générale.";
  const matches = contractSuggestions("signed", { number: 1, text });
  assert.equal(matches.length, 2);
  assert.ok(matches.every((m) => m.dueDate === null));
});
