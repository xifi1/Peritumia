import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import type { ClosureReview } from "../shared/matter-closure";
import type { Matter } from "../src/types";

test("Clôture et reprise du suivi, concurrence, droits et réouverture", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-cloture-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  await import("../server/auth");
  const { changeClosure, closureReview } =
    await import("../server/matter-closure");
  const { saveInputDraft, readInputDrafts } =
    await import("../server/input-drafts");
  const { saveDeadline, listDeadlines } = await import("../server/deadlines");
  const { createDepositLink, depositPortal, receiveDeposit, reviewFile } =
    await import("../server/client-deposits");
  const { saveRequest } = await import("../server/client-followup");
  const { saveMatterNote } = await import("../server/matter-notes");
  const { saveHandover, attachReceipt } =
    await import("../server/matter-delivery");
  const workspaceId = randomUUID();
  const admin: Access = {
    workspaceId,
    userId: randomUUID(),
    sessionId: "test",
    validate: () => true,
    role: "admin",
  };
  const editor: Access = { ...admin, role: "editor", userId: randomUUID() };
  const reader: Access = { ...admin, role: "reader", userId: randomUUID() };
  const id = randomUUID();
  const privateId = randomUUID();
  const pieceId = randomUUID();
  const checkId = randomUUID();
  const check = {
    kind: "check",
    text: "Reçu à vérifier",
    category: "Justificatif manquant",
    resolved: false,
    source: null,
  };
  function close(data: ClosureReview, who = editor.userId) {
    return {
      action: "close",
      snapshot: data.snapshot,
      assignments: Object.fromEntries(
        data.points.map((point) => [point.key, who]),
      ),
    };
  }
  try {
    store.db
      .prepare("INSERT INTO workspaces VALUES(?,?,?)")
      .run(workspaceId, "Cabinet", "team");
    for (const [member, name] of [
      [admin, "A"],
      [editor, "B"],
      [reader, "C"],
    ] as const) {
      store.db
        .prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)")
        .run(member.userId, name, name + "@example.test", "unused");
      store.db
        .prepare("INSERT INTO memberships VALUES(?,?,?)")
        .run(member.userId, workspaceId, member.role);
    }
    await runWithAccess(admin, async () => {
      const matter = {
        id,
        title: "Demande",
        client: "Client",
        area: "Civil",
        visibility: "team",
        reference: "DOS-1",
        createdAt: "",
        updatedAt: "",
      } satisfies Matter;
      store.put("matters", matter);
      const other = { ...matter, id: privateId, visibility: "private" };
      store.put("matters", other);
      store.saveImportedPiece({
        id: pieceId,
        matterId: id,
        name: "Courrier",
        createdAt: "",
        size: 5,
        pages: [{ number: 1, text: "Texte" }],
      });
      const deadline = {
        title: "Contacter le greffe",
        dueDate: "2027-01-19",
        assigneeId: admin.userId,
        pieceId,
        page: 1,
        reminderDays: 2,
        completed: false,
      };
      saveDeadline(id, { id: randomUUID(), expected: 0, content: deadline });
      saveDeadline(id, {
        id: randomUUID(),
        expected: 0,
        content: { ...deadline, completed: true },
      });
      const missing = {
        id: randomUUID(),
        expected: 0,
        label: "Justificatif bancaire",
        provider: "Mme A",
        received: false,
        pieceId: null,
      };
      const requested = saveRequest(id, missing);
      saveRequest(id, {
        ...missing,
        id: randomUUID(),
        label: "Facture",
        received: true,
      });
      saveMatterNote(id, { id: checkId, expected: 0, content: check });
      const stale = closureReview(id);
      const handover = {
        id: randomUUID(),
        date: "2026-09-10",
        kind: "client",
        recipient: "Mme A",
        paper: ["Original"],
        items: [],
      };
      await saveHandover(id, handover);
      await saveHandover(id, {
        ...handover,
        id: randomUUID(),
        recipient: "Mme B",
      });
      attachReceipt(
        id,
        handover.id,
        "2026-09-11",
        "Reçu.pdf",
        Buffer.from("Reçu"),
      );
      assert.throws(() => changeClosure(id, close(stale)), { status: 409 });
      const link = createDepositLink(id, { days: 1, requests: [requested] });
      const beforeDeposit = closureReview(id);
      const identity = { userId: admin.userId, workspaceId };
      const previous = {
        ...identity,
        matterId: id,
        key: "matter-closure-" + beforeDeposit.snapshot,
      };
      const old = saveInputDraft({
        ...previous,
        revision: 0,
        values: { choices: close(beforeDeposit).assignments },
      });
      const slot = depositPortal(link.token).items[0].id;
      const receipt = randomUUID();
      const bytes = Buffer.from("Copie pour test");
      await receiveDeposit(link.token, slot, receipt, "copie.txt", bytes);
      assert.throws(
        () =>
          changeClosure(id, {
            ...close(beforeDeposit),
            inputDraft: { ...identity, revision: old.revision },
          }),
        {
          status: 409,
        },
      );
      assert.deepEqual(readInputDrafts(previous), old);
      const data = closureReview(id);
      assert.match(
        data.points.find((p) => p.kind === "request")!.label,
        /dépôt reçu à vérifier/,
      );
      assert.doesNotMatch(JSON.stringify(data), /copie.txt/);
      assert.equal(data.closed, false);
      assert.deepEqual(
        data.points.map((p) => p.kind),
        ["deadline", "request", "check", "receipt"],
      );
      assert.match(data.receipts[0], /Mme A/);
      assert.throws(
        () => changeClosure(id, { ...close(data), assignments: {} }),
        { status: 400 },
      );
      assert.throws(() => changeClosure(id, close(data, reader.userId)), {
        status: 400,
      });
      assert.throws(() => changeClosure(id, close(data, randomUUID())), {
        status: 400,
      });
      assert.equal(listDeadlines()[0].assigneeId, admin.userId);
      const scope = { ...previous, key: "matter-closure-" + data.snapshot };
      const draft = saveInputDraft({
        ...scope,
        revision: 0,
        values: { choices: close(data, admin.userId).assignments },
      });
      const current = saveInputDraft({
        ...scope,
        revision: draft.revision,
        values: { choices: close(data).assignments },
      });
      const inputDraft = { ...identity, revision: current.revision };
      const request = { ...close(data), inputDraft };
      for (const changed of [
        { userId: editor.userId },
        { workspaceId: randomUUID() },
      ]) {
        assert.throws(
          () =>
            changeClosure(id, {
              ...request,
              inputDraft: { ...inputDraft, ...changed },
            }),
          { status: 403 },
        );
      }
      assert.throws(
        () =>
          changeClosure(id, {
            ...request,
            inputDraft: { ...inputDraft, revision: draft.revision },
          }),
        { status: 409 },
      );
      assert.deepEqual(readInputDrafts(scope), current);
      assert.equal(closureReview(id).closed, false);
      assert.equal(closureReview(id).history.length, 0);
      assert.equal(listDeadlines()[0].assigneeId, admin.userId);
      assert.equal(depositPortal(link.token).items[0].state, "pending");
      const closed = changeClosure(id, request);
      assert.ok(closed.closedAt);
      assert.throws(() => depositPortal(link.token), { status: 404 });
      assert.deepEqual(reviewFile(id, slot, receipt).bytes, bytes);
      assert.equal(changeClosure(id, request).closedAt, closed.closedAt);
      assert.deepEqual(readInputDrafts(scope), {
        revision: current.revision + 1,
        values: null,
      });
      assert.deepEqual(readInputDrafts(previous), old);
      assert.throws(
        () =>
          changeClosure(id, {
            ...request,
            inputDraft: { ...inputDraft, userId: editor.userId },
          }),
        { status: 403 },
      );
      assert.throws(
        () =>
          changeClosure(id, {
            action: "reopen",
            assignments: {},
            snapshot: closureReview(id).snapshot,
            inputDraft,
          }),
        { status: 400 },
      );
      assert.deepEqual(readInputDrafts(previous), old);
      assert.equal(closureReview(id).history.length, 1);
      assert.throws(() => changeClosure(id, close(data, admin.userId)), {
        status: 409,
      });
      assert.equal(listDeadlines(undefined, "2027-01-18").length, 0);
    });
    runWithAccess(reader, () => {
      const data = closureReview(id);
      assert.equal(data.closed, true);
      assert.ok(data.points.every((p) => p.assigneeName === "B"));
      assert.throws(
        () =>
          changeClosure(id, {
            action: "reopen",
            assignments: {},
            snapshot: data.snapshot,
          }),
        { status: 403 },
      );
    });
    runWithAccess({ ...admin, workspaceId: randomUUID() }, () => {
      assert.throws(() => closureReview(id), { status: 404 });
    });
    runWithAccess(editor, () => {
      assert.throws(() => closureReview(privateId), { status: 404 });
      assert.equal(listDeadlines(undefined, "2027-01-18")[0].revision, 2);
      saveMatterNote(id, {
        id: checkId,
        expected: 1,
        content: { ...check, resolved: true },
      });
      const data = closureReview(id);
      assert.equal(data.points.length, 3);
      const request = {
        action: "reopen",
        assignments: {},
        snapshot: data.snapshot,
      };
      assert.equal(changeClosure(id, request).closedAt, null);
      assert.equal(changeClosure(id, request).closedAt, null);
      assert.equal(listDeadlines()[0].assigneeId, editor.userId);
      const reopened = closureReview(id);
      assert.equal(reopened.closed, false);
      assert.deepEqual(
        reopened.history.map((item) => item.author),
        ["B", "A"],
      );
      assert.equal(reopened.history[1].assignments.length, 4);
      assert.throws(() => changeClosure(id, close(data)), { status: 409 });
    });
    const privateCheck = randomUUID();
    const key = "check:" + privateCheck;
    runWithAccess(admin, () => {
      const draft = {
        id: randomUUID(),
        matterId: id,
        title: "Note de relecture",
        updatedAt: "",
        html: "<p>Réserve</p>",
      };
      store.saveDraft(draft);
      const source = {
        kind: "version",
        draftId: draft.id,
        versionId: store.draftVersions(draft.id)[0].id,
      };
      saveMatterNote(id, {
        id: privateCheck,
        expected: 0,
        content: { ...check, source, text: "Annexe confidentielle" },
      });
      const before = closureReview(id);
      assert.equal(
        before.points.find((point) => point.key === key)
          ?.restrictedToCurrentUser,
        false,
      );
      store.saveDraft({ ...draft, matterId: privateId });
      const after = closureReview(id);
      assert.equal(
        after.points.find((point) => point.key === key)
          ?.restrictedToCurrentUser,
        true,
      );
      assert.throws(() => changeClosure(id, close(before)), { status: 409 });
      assert.throws(() => changeClosure(id, close(after)), { status: 400 });
      const allowed = close(after);
      allowed.assignments[key] = admin.userId;
      changeClosure(id, allowed);
      assert.equal(
        closureReview(id).points.find((point) => point.key === key)?.assigneeId,
        admin.userId,
      );
    });
    runWithAccess(editor, () => {
      const visible = closureReview(id);
      assert.ok(!JSON.stringify(visible).includes(privateCheck));
      assert.ok(!JSON.stringify(visible).includes("Annexe confidentielle"));
      changeClosure(id, {
        action: "reopen",
        assignments: {},
        snapshot: visible.snapshot,
      });
      changeClosure(id, close(closureReview(id)));
      store.deleteMatter(id);
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM matter_closures").get()!.n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
