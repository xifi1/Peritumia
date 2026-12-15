import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import {
  executionStatus,
  pointChange,
  remainingCents,
} from "../shared/litigation";

test("Conclusions successives et exécution : sources, isolation, versions, versements et justificatifs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-litigation-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { litigationState, saveLitigation } =
    await import("../server/litigation");
  const admin: Access = {
    userId: "admin",
    workspaceId: randomUUID(),
    sessionId: "session",
    role: "admin",
    validate: () => true,
  };
  const matter = randomUUID(),
    hidden = randomUUID(),
    pieceId = randomUUID(),
    second = randomUUID(),
    foreign = randomUUID();
  const post = (body: unknown) => saveLitigation(matter, body);
  const passage = {
    kind: "piece",
    pieceId,
    page: 1,
    offset: 4,
    quote: "paiement du solde",
  };
  const firstSet = {
    action: "start",
    id: randomUUID(),
    title: "Jeu 1",
    date: "2026-03-19",
    pieceId,
    previousId: null,
    expected: 0,
  };
  const item = {
    id: randomUUID(),
    title: "Solde",
    source: passage,
    status: "Répondu",
    reply: "Le paiement a été exécuté.",
    evidenceId: pieceId,
  };
  const point = { action: "point", id: firstSet.id, expected: 1, point: item };
  const obligation = {
    action: "obligation",
    id: randomUUID(),
    expected: 0,
    title: "Condamnation",
    source: passage,
    debtor: "Société",
    beneficiary: "Client",
    cents: 600000,
  };
  const entry = {
    id: randomUUID(),
    date: "2026-03-20",
    note: "Versement reçu",
    proofId: pieceId,
    cents: 200000,
    completed: false,
  };
  const payment = {
    action: "performance",
    id: obligation.id,
    expected: 1,
    performance: entry,
  };
  try {
    runWithAccess(admin, () => {
      store.put("matters", { id: matter, visibility: "team" } as any);
      store.put("matters", { id: hidden, visibility: "private" } as any);
      for (const [id, matterId, text] of [
        [pieceId, matter, "Le  paiement du solde"],
        [second, matter, "Le  paiement de la facture"],
        [foreign, hidden, "Autre décision"],
      ]) {
        store.put("pieces", {
          id,
          matterId,
          pages: [{ number: 1, text }],
        } as any);
      }
      assert.equal(post(firstSet).sets.length, 1);
      assert.equal(post(firstSet).sets.length, 1);
      assert.throws(
        () => post({ ...point, point: { ...item, evidenceId: foreign } }),
        { status: 404 },
      );
      assert.throws(
        () =>
          post({
            ...point,
            point: { ...item, source: { ...passage, offset: 0 } },
          }),
        { status: 409 },
      );
      assert.equal(post(point).sets[0].revision, 2);
      assert.equal(post(point).sets[0].revision, 2);
      assert.throws(
        () => post({ ...point, point: { ...item, title: "Écrase le point" } }),
        { status: 409 },
      );
      const next = {
        ...firstSet,
        id: randomUUID(),
        title: "Jeu 2",
        pieceId: second,
        previousId: firstSet.id,
        expected: 2,
      };
      assert.throws(() => post({ ...next, expected: 1 }), { status: 409 });
      const carried = post(next).sets[1].points[0];
      assert.equal(carried.reply, item.reply);
      assert.equal(carried.source, null);
      assert.equal(carried.status, "À traiter");
      assert.throws(() => post({ ...point, expected: 2 }), { status: 409 });
      const reviewed = {
        ...item,
        source: {
          ...passage,
          pieceId: second,
          quote: "paiement de la facture",
        },
      };
      const current = post({ ...point, id: next.id, point: reviewed }).sets;
      assert.equal(pointChange(current[1].points[0], current[0]), "Modifié");
      assert.equal(current[0].points[0].source?.quote, passage.quote);
      assert.deepEqual(
        post({
          action: "removePoint",
          id: next.id,
          expected: 2,
          pointId: item.id,
        }).sets[1].points,
        [],
      );
      assert.equal(post(obligation).obligations[0].revision, 1);
      const future = { ...entry, date: "2099-01-01" };
      assert.throws(() => post({ ...payment, performance: future }), {
        status: 400,
      });
      assert.throws(
        () => post({ ...payment, performance: { ...entry, proofId: foreign } }),
        { status: 404 },
      );
      const partial = post(payment).obligations[0];
      const legacy = { ...partial, performances: [future] };
      assert.equal(remainingCents(legacy), 600000);
      assert.equal(executionStatus(legacy), "En attente");
      assert.equal(
        executionStatus({
          ...legacy,
          cents: null,
          performances: [{ ...future, cents: null, completed: true }],
        }),
        "En attente",
      );
      assert.equal(remainingCents(partial), 400000);
      assert.equal(executionStatus(partial), "Partiellement réglée");
      assert.equal(post(payment).obligations[0].performances.length, 1);
      assert.throws(
        () =>
          post({
            ...payment,
            expected: 1,
            performance: { ...entry, note: "Correction concurrente" },
          }),
        { status: 409 },
      );
      assert.throws(() => post({ ...obligation, expected: 2, cents: 1500 }), {
        status: 400,
      });
      assert.throws(
        () =>
          post({
            ...payment,
            expected: 2,
            performance: { ...entry, id: randomUUID(), cents: 410000 },
          }),
        { status: 400 },
      );
      const full = post({
        ...payment,
        expected: 2,
        performance: { ...entry, id: randomUUID(), cents: 400000 },
      }).obligations[0];
      assert.equal(executionStatus(full), "Soldée");
      const doing = {
        ...obligation,
        id: randomUUID(),
        title: "Remettre un document",
        cents: null,
      };
      post(doing);
      assert.throws(() => post({ ...payment, id: doing.id }), { status: 400 });
      const action = {
        ...payment,
        id: doing.id,
        performance: { ...entry, cents: null, completed: true },
      };
      assert.equal(executionStatus(post(action).obligations[1]), "Exécutée");
      assert.equal(
        executionStatus(
          post({
            action: "removePerformance",
            id: doing.id,
            expected: 2,
            performanceId: entry.id,
          }).obligations[1],
        ),
        "En attente",
      );
      store.remove("pieces", pieceId);
      assert.equal(
        post({ ...obligation, expected: 3, title: "Condamnation principale" })
          .obligations[0].revision,
        4,
      );
    });
    runWithAccess({ ...admin, userId: "reader", role: "reader" }, () => {
      assert.equal(litigationState(matter).sets.length, 2);
      assert.throws(() => post(payment), { status: 403 });
      assert.throws(() => litigationState(hidden), { status: 404 });
    });
    runWithAccess({ ...admin, workspaceId: randomUUID() }, () => {
      assert.throws(() => litigationState(matter), { status: 404 });
      assert.throws(() => post(firstSet), { status: 404 });
    });
    runWithAccess(admin, () => {
      store.deleteMatter(matter);
      assert.equal(
        store.db.prepare("SELECT count(*) AS n FROM matter_litigation").get()
          ?.n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
