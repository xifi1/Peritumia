import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runWithAccess, type Access } from "../server/access";

test("Pilotage du cabinet, dossiers visibles uniquement, activité, affectations et temps validé", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-pilotage-"));
  process.env.DATA_DIR = dir;
  const {
    db,
    put: storeRecord,
    deleteMatter,
  } = await import("../server/store");
  const put = <T extends { id: string }>(kind: string, data: T) =>
    storeRecord(kind, data);
  await import("../server/auth");
  await import("../server/credentials");
  await import("../server/litigation");
  const { practiceDashboard, initActivity } =
    await import("../server/practice-dashboard");
  const { changeTimer, currentTimer } = await import("../server/time-tracking");
  const { feeStatement, saveFeeStatement } =
    await import("../server/matter-fees");
  const { saveDeadline } = await import("../server/deadlines");
  initActivity();
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const owner: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
  const editor: Access = { ...owner, userId: randomUUID(), role: "editor" };
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    owner.workspaceId,
    "Cabinet",
    "team",
  );
  for (const u of [owner, editor]) {
    db.prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)").run(
      u.userId,
      u.role,
      u.userId + "@example.test",
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      u.userId,
      u.workspaceId,
      u.role,
    );
  }
  const past = "2020-03-01T10:00:00.000Z";
  const matter = {
    id: randomUUID(),
    title: "Ouvert",
    createdAt: past,
    updatedAt: past,
    visibility: "team",
  };
  runWithAccess(editor, () => {
    assert.throws(() => practiceDashboard(), { status: 403 });
    put("matters", {
      ...matter,
      id: randomUUID(),
      title: "Privé",
      visibility: "private",
    });
    const limited = randomUUID();
    put("matters", { ...matter, id: limited, title: "Limité" });
    db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
      limited,
      JSON.stringify({ members: [editor.userId] }),
    );
  });
  runWithAccess(owner, () => {
    put("matters", matter);
    put("matters", {
      ...matter,
      id: randomUUID(),
      title: "Clos",
      closedAt: past,
    });
    const visible = practiceDashboard();
    assert.deepEqual(
      visible.matters.map((m) => m.title),
      ["Ouvert"],
    );
    assert.equal(visible.matters[0].lastActivity, past);
    db.prepare(
      "INSERT INTO matter_events(matter_id,at,who,event) VALUES(?,?,?,?)",
    ).run(
      matter.id,
      new Date().toISOString(),
      owner.userId,
      "Passage de la veille programmée",
    );
    assert.equal(practiceDashboard().matters[0].lastActivity, past);
    db.prepare("INSERT INTO matter_litigation VALUES (?,?,?,?,?)").run(
      matter.id,
      "obligation",
      randomUUID(),
      1,
      "{}",
    );
    assert.ok(practiceDashboard().matters[0].lastActivity > past);
    const pieceId = randomUUID();
    put("pieces", {
      id: pieceId,
      matterId: matter.id,
      name: "Source",
      pages: [{ number: 1, text: "Document fictif" }],
    });
    const deadline = {
      id: randomUUID(),
      expected: 0,
      content: {
        pieceId,
        title: "Conclusions",
        assigneeId: editor.userId,
        dueDate: "2020-06-02",
        page: 1,
        reminderDays: 3,
        completed: false,
      },
    };
    saveDeadline(matter.id, deadline);
    const updated = practiceDashboard();
    assert.ok(updated.matters[0].lastActivity > past);
    assert.equal(updated.actions.length, 1);
    assert.equal(updated.actions[0].assigneeName, "editor");
    db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
      matter.id,
      JSON.stringify({ members: [owner.userId] }),
    );
    const restricted = practiceDashboard().actions[0];
    assert.equal(restricted.assigneeId, "");
    assert.equal(restricted.assigneeName, "À réattribuer");
    db.prepare("DELETE FROM matter_policies WHERE matter_id=?").run(matter.id);
    saveDeadline(matter.id, {
      ...deadline,
      expected: 1,
      content: { ...deadline.content, completed: true },
    });
    assert.equal(practiceDashboard().actions.length, 0);
    db.prepare("INSERT INTO time_settings VALUES(?,?)").run(
      matter.id,
      JSON.stringify({ revision: 1, budget: 7000, rates: [] }),
    );
    const timer = changeTimer({
      action: "start",
      matterId: matter.id,
      label: "Travail",
    }).timer!;
    assert.equal(practiceDashboard().matters[0].minutes, 0);
    changeTimer({ action: "pause", id: timer.id, revision: 0 });
    changeTimer({
      action: "validate",
      id: timer.id,
      revision: 1,
      minutes: 20,
      hourly: 24000,
      label: "Étude",
      date: "2026-04-04",
      expected: 0,
      settingsRevision: 1,
    });
    const dashboard = practiceDashboard().matters[0];
    assert.equal(dashboard.minutes, 20);
    assert.equal(dashboard.spent, 8000);
    assert.equal(dashboard.alert, "Budget dépassé");
    const { revision, ...content } = feeStatement(matter.id);
    saveFeeStatement(matter.id, {
      expected: revision,
      content: { ...content, entries: [] },
    });
    assert.equal(practiceDashboard().matters[0].minutes, 0);
    const second = { ...matter, id: randomUUID(), title: "Autre dossier" };
    put("matters", second);
    const prior = runWithAccess(
      editor,
      () =>
        changeTimer(
          {
            action: "start",
            matterId: matter.id,
            label: "Travail à conserver",
          },
          100,
        ).timer!,
    );
    db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
      matter.id,
      JSON.stringify({ members: [owner.userId] }),
    );
    runWithAccess(editor, () => {
      assert.equal(currentTimer(), null);
      const next = changeTimer(
        { action: "start", matterId: second.id, label: "Deuxième tâche" },
        6100,
      ).timer!;
      changeTimer({ action: "discard", id: next.id, revision: 0 });
      assert.equal(currentTimer(), null);
    });
    db.prepare("DELETE FROM matter_policies WHERE matter_id=?").run(matter.id);
    runWithAccess(editor, () => {
      const recovered = currentTimer()!;
      assert.equal(recovered.id, prior.id);
      assert.equal(recovered.elapsed, 6000);
      assert.equal(recovered.started, null);
      changeTimer({
        action: "discard",
        id: prior.id,
        revision: recovered.revision,
      });
      assert.equal(currentTimer(), null);
    });
    deleteMatter(second.id);
    deleteMatter(matter.id);
    assert.deepEqual(practiceDashboard().matters, []);
  });
});
