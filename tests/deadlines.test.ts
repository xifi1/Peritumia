import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import type { DeadlineInput } from "../shared/deadlines";

test("Échéances confirmées : source, responsable, rappels, droits par dossier et concurrence", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-echeances-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  await import("../server/auth");
  const { deadlineMembers, listDeadlines, saveDeadline } =
    await import("../server/deadlines");
  const { readInputDrafts, saveInputDraft } =
    await import("../server/input-drafts");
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
  const as = <T>(a: Access, work: () => T) => runWithAccess(a, work);
  const matter = randomUUID(),
    other = randomUUID(),
    pieceId = randomUUID(),
    privatePiece = randomUUID(),
    id = randomUUID();
  const content: DeadlineInput = {
    title: "Relecture de la décision",
    dueDate: "2028-03-01",
    assigneeId: editor.userId,
    pieceId,
    page: 1,
    reminderDays: 1,
    completed: false,
  };
  const post = (expected: number, patch: Partial<DeadlineInput> = {}) =>
    saveDeadline(matter, { id, expected, content: { ...content, ...patch } });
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
    as(admin, () => {
      for (const [key, visibility, source] of [
        [matter, "team", pieceId],
        [other, "private", privatePiece],
      ]) {
        store.put("matters", { id: key, title: visibility, visibility } as any);
        store.saveImportedPiece({
          id: source,
          matterId: key,
          name: "Décision",
          pages: [{ number: 1, text: "Texte" }],
          createdAt: "",
          size: 12,
        });
      }
      const pendingId = randomUUID();
      const scope = {
        userId: admin.userId,
        workspaceId,
        matterId: matter,
        key: "deadline-new",
      };
      const saveForm = (revision: number, title: string) =>
        saveInputDraft({
          ...scope,
          revision,
          values: { id: pendingId, title },
        });
      const first = saveForm(0, "Premier texte");
      const second = saveForm(first.revision, content.title);
      const submission = (revision: number) => ({
        id: pendingId,
        expected: 0,
        content,
        inputDraft: {
          userId: admin.userId,
          workspaceId,
          key: scope.key,
          revision,
        },
      });
      assert.throws(() => saveDeadline(matter, submission(first.revision)), {
        status: 409,
      });
      assert.throws(
        () =>
          as(editor, () => saveDeadline(matter, submission(second.revision))),
        { status: 403 },
      );
      assert.deepEqual(listDeadlines(matter), []);
      assert.throws(
        () =>
          saveDeadline(matter, {
            ...submission(second.revision),
            content: { ...content, assigneeId: reader.userId },
          }),
        { status: 400 },
      );
      assert.deepEqual(readInputDrafts(scope), {
        revision: second.revision,
        values: { id: pendingId, title: content.title },
      });
      const fromDraft = saveDeadline(matter, submission(second.revision));
      assert.equal(fromDraft.revision, 1);
      assert.deepEqual(readInputDrafts(scope), {
        revision: second.revision + 1,
        values: null,
      });
      const third = saveForm(second.revision + 1, "Autre échéance");
      assert.deepEqual(
        saveDeadline(matter, submission(second.revision)),
        fromDraft,
      );
      assert.throws(
        () =>
          saveDeadline(matter, {
            ...submission(second.revision),
            id: randomUUID(),
          }),
        { status: 409 },
      );
      assert.equal(listDeadlines(matter).length, 1);
      assert.deepEqual(readInputDrafts(scope), {
        revision: third.revision,
        values: { id: pendingId, title: "Autre échéance" },
      });

      const editKey = { ...scope, key: "deadline-" + pendingId };
      saveInputDraft({
        ...editKey,
        revision: 0,
        values: { id: pendingId, title: "Révision" },
      });
      const edit = {
        id: pendingId,
        expected: 1,
        content: { ...content, title: "Révision" },
        inputDraft: { ...submission(1).inputDraft, key: editKey.key },
      };
      assert.equal(saveDeadline(matter, edit).revision, 2);
      assert.equal(saveDeadline(matter, edit).revision, 2);
      assert.equal(
        saveDeadline(matter, submission(second.revision)).revision,
        2,
      );
      assert.equal(listDeadlines(matter)[0].title, "Révision");
      store.db
        .prepare("DELETE FROM matter_deadlines WHERE matter_id=? AND id=?")
        .run(matter, pendingId);
      assert.equal(deadlineMembers(matter).members.length, 2);
      assert.deepEqual(
        deadlineMembers(other).members.map((m) => m.id),
        [admin.userId],
      );
      assert.throws(() => post(0, { pieceId: privatePiece }), { status: 404 });
      assert.throws(() => post(0, { page: 2 }), { status: 400 });
      assert.throws(() => post(0, { assigneeId: reader.userId }), {
        status: 400,
      });
      assert.throws(() => post(0, { dueDate: "2028-02-31" }));
      const saved = post(0);
      assert.equal(saved.remindOn, "2028-02-29");
      assert.equal(saved.sourceLabel, "Pièce n° 1 · Décision");
      assert.equal(post(0).revision, 1);
      const privateInput = { ...content, pieceId: privatePiece };
      assert.throws(
        () => saveDeadline(other, { id, expected: 0, content: privateInput }),
        { status: 400 },
      );
      saveDeadline(other, {
        id,
        expected: 0,
        content: { ...privateInput, assigneeId: admin.userId },
      });
      assert.equal(listDeadlines(undefined, "2028-03-01")[0].matterId, other);
    });
    as(editor, () => {
      assert.equal(listDeadlines().length, 1);
      assert.equal(listDeadlines(undefined, "2028-02-28").length, 0);
      assert.equal(listDeadlines(undefined, "2028-02-29")[0].id, id);
      assert.throws(() => listDeadlines(other), { status: 404 });
      post(1, { reminderDays: null });
      assert.equal(listDeadlines(undefined, "2028-03-04").length, 0);
      assert.throws(() => post(1), { status: 409 });
      store.remove("pieces", pieceId);
      assert.equal(
        post(2, { completed: true }).sourceLabel,
        "Pièce n° 1 · Décision",
      );
      assert.equal(listDeadlines().length, 0);
      assert.equal(listDeadlines(matter)[0].completed, true);
      assert.equal(listDeadlines(undefined, "2028-03-04").length, 0);
    });
    as(reader, () => {
      assert.throws(() => post(3), { status: 403 });
      assert.equal(listDeadlines(matter).length, 1);
    });
    as({ ...admin, workspaceId: randomUUID() }, () => {
      assert.throws(() => post(3), { status: 404 });
      assert.equal(listDeadlines().length, 0);
    });
    as(admin, () => {
      store.deleteMatter(matter);
      assert.equal(
        store.db
          .prepare("SELECT count(*) n FROM matter_deadlines WHERE matter_id=?")
          .get(matter)!.n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
