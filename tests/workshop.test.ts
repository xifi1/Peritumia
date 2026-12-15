import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Access } from "../server/access";
import { selectedPassage, parseSuggestions } from "../shared/passage-revision";
import { maskExcerpt } from "../shared/cabinet-memory";
import {
  measured,
  feeForMinutes,
  idleLimit,
  serviceBudget,
} from "../shared/time-tracking";
import type { Matter } from "../src/types";

test("Une réponse ne choisit jamais sa destination dans le document", () => {
  const snapshot = [
    { index: 0, key: "A", text: "Durée du préavis" },
    { index: 1, key: "B", text: "Durée du contrat" },
  ];
  assert.equal(selectedPassage(snapshot, "Durée"), undefined);
  assert.equal(selectedPassage(snapshot, ""), undefined);
  const a = selectedPassage(snapshot, "préavis")!;
  const b = selectedPassage(snapshot, "du contrat")!;
  assert.equal(a.offset, 9);
  assert.equal(b.key, "B");
  const good = JSON.stringify([
    { id: 2, text: "modifié" },
    { id: 1, text: "corrigé" },
  ]);
  assert.equal(parseSuggestions(good, [a, b])?.get(0), "corrigé");
  assert.equal(parseSuggestions(good, [a]), undefined);
  for (const invalid of [
    "texte libre",
    "[]",
    '[{"id":1,"text":"a"},{"id":1,"text":"b"}]',
    '[{"id":1,"text":""}]',
    '[{"id":1,"text":"deux\\nlignes"}]',
  ]) {
    assert.equal(parseSuggestions(invalid, [a]), undefined);
  }
  assert.equal(
    maskExcerpt(
      "+33 6 00 00 00 00 · 0033 (0)1 00 00 00 00 · fr00 0000 0000 0000 0000 0000 000. Détail.",
      "",
      [],
    ),
    "[téléphone] · [téléphone] · [compte]. Détail.",
  );
  assert.equal(
    maskExcerpt(
      "Beta (SAS) · test@example.test · 06 40 20 09 22 · M. X",
      "Beta (SAS)",
      ["M. X"],
    ),
    "[client] · [courriel] · [téléphone] · [confidentiel]",
  );
});

test("Mémoire et temps respectent les habilitations, la version et les validations explicites", async () => {
  const dir = mkdtempSync(join(tmpdir(), "atelier-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  await import("../server/version-approvals");
  const memory = await import("../server/cabinet-memory");
  const timer = await import("../server/time-tracking");
  const { feeStatement } = await import("../server/matter-fees");
  const access: Access = {
    workspaceId: randomUUID(),
    userId: randomUUID(),
    role: "admin",
    sessionId: randomUUID(),
    validate: () => true,
  };
  const editor: Access = { ...access, userId: randomUUID(), role: "editor" };
  const reader: Access = { ...editor, role: "reader" };
  const outsider: Access = { ...access, workspaceId: randomUUID() };
  const matter: Matter = {
    id: randomUUID(),
    title: "Contrat",
    client: "Client Modèle",
    area: "Civil",
    reference: "C-26",
    visibility: "team",
    createdAt: "",
    updatedAt: "",
  };
  const db = store.db;
  try {
    db.exec(
      "CREATE TABLE users(id TEXT,name TEXT); CREATE TABLE memberships(workspace_id TEXT,user_id TEXT,role TEXT);",
    );
    for (const u of [access, editor]) {
      db.prepare("INSERT INTO users VALUES(?,?)").run(u.userId, u.role);
      db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
        u.workspaceId,
        u.userId,
        u.role,
      );
    }
    runWithAccess(access, () => {
      store.put("matters", matter);
      const draftId = randomUUID();
      const text =
        "Client Modèle dispose de trente jours pour remettre les pièces à Martin.";
      store.saveDraft({
        id: draftId,
        title: "Projet",
        matterId: matter.id,
        html: "<p>" + text + "</p>",
        updatedAt: new Date().toISOString(),
      });
      const versionId = store.draftVersions(draftId)[0].id;
      const raw = {
        draftId,
        versionId,
        title: "Délai · C-26",
        text,
        tags: "restitution",
        hide: ["Martin"],
      };
      assert.throws(() =>
        memory.previewExcerpt({ ...raw, text: "Autre passage absent." }),
      );
      const preview = memory.previewExcerpt(raw);
      assert.match(preview.text, /\[client\]/);
      assert.ok(!JSON.stringify(preview).includes("Martin"));
      const payload = { ...raw, preview, confirmed: true };
      assert.throws(() =>
        memory.publishExcerpt({ ...payload, preview: { ...preview, text } }),
      );
      assert.throws(() =>
        memory.publishExcerpt({ ...payload, confirmed: false }),
      );
      runWithAccess(editor, () =>
        assert.throws(() => memory.publishExcerpt(payload)),
      );
      const entry = memory.publishExcerpt(payload);
      const stored = db
        .prepare("SELECT content FROM cabinet_memory WHERE id=?")
        .get(entry.id);
      assert.doesNotMatch(String(stored?.content), /Client Modèle|Martin|C-26/);
      assert.equal(
        memory.searchMemory("restitution delai").entries[0].versionId,
        versionId,
      );
      runWithAccess(editor, () => {
        assert.equal(memory.reuseExcerpt(entry.id).text, preview.text);
        assert.throws(() => memory.withdrawExcerpt(entry.id));
      });
      runWithAccess(outsider, () => {
        assert.equal(memory.searchMemory("").entries.length, 0);
        assert.throws(() => memory.reuseExcerpt(entry.id));
        assert.throws(() =>
          timer.changeTimer({
            action: "start",
            matterId: matter.id,
            label: "Travail",
          }),
        );
      });
      const policy = store.policyFor(matter.id);
      const restrict = (changes: object) =>
        db
          .prepare("INSERT OR REPLACE INTO matter_policies VALUES(?,?)")
          .run(matter.id, JSON.stringify({ ...policy, ...changes }));
      restrict({ members: [access.userId] });
      runWithAccess(editor, () => {
        assert.equal(memory.searchMemory("").entries.length, 0);
        assert.throws(() => memory.reuseExcerpt(entry.id));
        assert.throws(() => timer.timeData(matter.id));
      });
      restrict({ doubleApproval: true });
      assert.equal(memory.searchMemory("").entries.length, 0);
      assert.throws(() => memory.reuseExcerpt(entry.id));
      restrict({ exporter: editor.userId });
      assert.equal(memory.searchMemory("").entries.length, 0);
      restrict({});
      memory.withdrawExcerpt(entry.id);
      assert.throws(() => memory.reuseExcerpt(entry.id));
      const setup = {
        revision: 0,
        budget: 10000,
        rates: [
          { userId: editor.userId, cents: 12000 },
          { userId: access.userId, cents: 24000 },
        ],
      };
      runWithAccess(editor, () =>
        assert.throws(() => timer.updateTimeSettings(matter.id, setup)),
      );
      timer.updateTimeSettings(matter.id, setup);
      assert.throws(() => timer.updateTimeSettings(matter.id, setup));
      const start = { action: "start", matterId: matter.id, label: "Étude" };
      runWithAccess(reader, () =>
        assert.throws(() => timer.changeTimer(start)),
      );
      const now = 1000;
      const active = timer.changeTimer(start, now).timer!;
      assert.throws(() => timer.changeTimer(start, now + 1));
      assert.equal(measured(active, now + 900000).elapsed, idleLimit);
      runWithAccess(editor, () => {
        assert.equal(timer.currentTimer(now), null);
        assert.equal(timer.timeData(matter.id).rates.length, 1);
        assert.throws(() =>
          timer.changeTimer(
            { action: "discard", id: active.id, revision: 0 },
            now,
          ),
        );
      });
      const pulse = timer.changeTimer(
        { action: "pulse", id: active.id, revision: 0 },
        now + 30000,
      ).timer!;
      const idle = timer.currentTimer(now + 800000)!;
      assert.equal(idle.idle, true);
      assert.equal(idle.elapsed, pulse.lastActivity - now + idleLimit);
      assert.equal(
        timer.changeTimer(
          { action: "pulse", id: active.id, revision: 0 },
          now + 800000,
        ).timer!.started,
        null,
      );
      assert.equal(feeStatement(matter.id).entries.length, 0);
      const validate = {
        id: active.id,
        revision: 0,
        action: "validate",
        date: "2026-10-10",
        minutes: 20,
        hourly: 24000,
        label: "Entretien",
        expected: 0,
        settingsRevision: 1,
      };
      assert.throws(() => timer.changeTimer({ ...validate, hourly: 1 }));
      assert.throws(() => timer.changeTimer({ ...validate, expected: 3 }));
      assert.equal(feeStatement(matter.id).entries.length, 0);
      timer.changeTimer(validate);
      assert.equal(timer.currentTimer(), null);
      assert.throws(() => timer.changeTimer(validate));
      const fees = feeStatement(matter.id);
      assert.equal(fees.entries.length, 1);
      assert.equal(fees.entries[0].cents, feeForMinutes(20, 24000));
      assert.equal(serviceBudget(fees, 10000).alert, "Seuil de 80 % atteint");
      assert.equal(serviceBudget(fees, 8000).alert, "Budget atteint");
      assert.equal(serviceBudget(fees, 7000).alert, "Budget dépassé");
      const cancel = timer.changeTimer(start).timer!;
      timer.changeTimer({ action: "discard", id: cancel.id, revision: 0 });
      assert.equal(feeStatement(matter.id).entries.length, 1);
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
