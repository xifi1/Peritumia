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
