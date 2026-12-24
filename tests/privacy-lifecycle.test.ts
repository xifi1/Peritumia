import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Request, Response } from "express";
import { runWithAccess } from "../server/access";
import { initialParty } from "../shared/intake";

test("Conservation et révocation des accès hors dossier", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-expiry-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  await import("../server/client-portal");
  const { setupCalendar } = await import("../server/calendar");
  setupCalendar();
  const { db } = await import("../server/store");
  const { securityApi } = await import("../server/security-center");
  const { newContact, recordDecision } = await import("../server/intake");
  const q = await import("../server/questionnaires");
  const { updateDepositNotice } = await import("../server/client-deposits");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const userId = randomUUID();
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    userId,
    "fictif@example.test",
    "Test",
    "fictif",
  );
  const create = (kind: string) => {
    const workspaceId = randomUUID();
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      workspaceId,
      "Test",
      kind,
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      userId,
      workspaceId,
      "admin",
    );
    const actor = {
      workspaceId,
      userId,
      sessionId: randomUUID(),
      role: "admin" as const,
      validate: () => true,
    };
    const as = <T>(fn: () => T) => runWithAccess(actor, fn);
    const file = as(() =>
      newContact({
        id: randomUUID(),
        parties: [initialParty("Client fictif")],
      }),
    );
    const clear = () =>
      as(() =>
        recordDecision(file.id, {
          id: randomUUID(),
          expected: file.revision,
          outcome: "cleared",
          note: "Vérifié",
        }),
      );
    clear();
    const issue = () => {
      const link = as(() =>
        q.publishContact(file.id, {
          expected: file.revision,
          template: { kind: "unpaid" },
          days: 2,
          confirmed: true,
        }),
      );
      const token = link.token + link.code;
      q.updateQuestionnaire(token, {
        kind: "draft",
        expected: 0,
        sealed: "A".repeat(88),
      });
      return { id: link.id, token };
    };
    return { file, workspaceId, as, issue, clear };
  };
  const practice = create("team"),
    other = create("individual");
  const read = (id: string) =>
    db
      .prepare(
        "SELECT revoked,sealed,answers FROM client_questionnaires WHERE id=?",
      )
      .get(id)!;
  const notice = {
    controllerName: "Cabinet fictif",
    contact: "test@example.test",
    retention: "Durée du mandat",
    processing: "Mandat",
    recipients: "Équipe",
    rights: "Écrire au secrétariat",
    policyUrl: "",
  };
  other.as(() =>
    updateDepositNotice(other.workspaceId, { expected: 0, notice }),
  );
  const privateLink = other.issue();
  assert.deepEqual(q.contactPortal(privateLink.token)?.privacyNotice, notice);
  const expired = practice.issue(),
    active = practice.issue(),
    submitted = practice.issue();
  assert.equal(q.contactPortal(active.token)?.privacyNotice, null);
  db.prepare(
    "UPDATE client_questionnaires SET sealed=NULL,answers=?,submitted_at=? WHERE id=?",
  ).run('{"amount":"100"}', new Date().toISOString(), submitted.id);
  db.prepare(
    "UPDATE client_questionnaires SET expires_at=? WHERE id IN (?,?)",
  ).run(new Date(0).toISOString(), expired.id, submitted.id);
  assert.equal(q.expireQuestionnaireDrafts(), 1);
  assert.equal(q.expireQuestionnaireDrafts(), 0);
  assert.equal(read(expired.id).sealed, null);
  assert.ok(read(active.id).sealed);
  const referral = randomUUID();
  db.prepare(
    "INSERT INTO intake_referrals(id,file_id,revision,requester,recipient,source_key,name) VALUES(?,?,?,?,?,?,?)",
  ).run(
    referral,
    practice.file.id,
    practice.file.revision,
    userId,
    randomUUID(),
    "exemple",
    "Test",
  );
  db.prepare("UPDATE intake_referrals SET outcome='discuss' WHERE id=?").run(
    referral,
  );
  assert.equal(q.contactPortal(active.token), undefined);
  assert.equal(read(active.id).sealed, null);
  assert.throws(practice.issue, { status: 409 });
  practice.clear();
  assert.equal(q.contactPortal(active.token), undefined);
  const replacement = practice.issue();
  const respond = (action: string, revision: number) =>
    practice.as(
      () =>
        new Promise<void>((resolve, reject) =>
          securityApi(
            {
              url: "/respond",
              method: "POST",
              body: { action, revision, confirmed: true },
            } as Request,
            { json: () => resolve() } as Response,
            reject,
          ),
        ),
    );
  await respond("pause", 0);
  assert.ok(q.contactPortal(replacement.token));
  await respond("incident", 1);
  await respond("resume", 2);
  assert.equal(q.contactPortal(replacement.token), undefined);
  assert.equal(read(replacement.id).sealed, null);
  assert.equal(read(submitted.id).answers, '{"amount":"100"}');
  assert.ok(q.contactPortal(privateLink.token)?.progress?.sealed);
  for (const ws of [practice.workspaceId, other.workspaceId]) {
    db.prepare(
      "INSERT INTO invitations(id,workspace_id,email,role,token_hash,expires,issued_by) VALUES(?,?,?,?,?,?,?)",
    ).run(
      randomUUID(),
      ws,
      "invite@example.test",
      "editor",
      randomUUID(),
      Date.now() + 60000,
      userId,
    );
  }
  const change = db.prepare(
    "UPDATE memberships SET role=? WHERE workspace_id=? AND user_id=?",
  );
  change.run("editor", practice.workspaceId, userId);
  change.run("admin", practice.workspaceId, userId);
  assert.deepEqual(
    db
      .prepare("SELECT workspace_id FROM invitations")
      .all()
      .map((row) => row.workspace_id),
    [other.workspaceId],
  );
});
