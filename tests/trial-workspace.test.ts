import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess } from "../server/access";
import type { Matter, Piece } from "../src/types";
import { amountHint, rulingCandidates } from "../shared/legal-review";

test("Le cabinet fictif est atomique, isolé, réutilisable et sans emprunt de données", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-trial-"));
  process.env.DATA_DIR = dir;
  const { db, list, get, draftVersions } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await import("../server/auth");
  await import("../server/credentials");
  const { openTrialWorkspace, eraseTrialWorkspace } =
    await import("../server/trial-workspace");
  const { isTrialWorkspace } = await import("../server/trial-status");
  const { billing } = await import("../server/prebilling");
  const { feeStatement } = await import("../server/matter-fees");
  const { matterNotes } = await import("../server/matter-notes");
  const { litigationState } = await import("../server/litigation");
  const { legalReport, changeLegalReview } =
    await import("../server/legal-review");
  function account() {
    const userId = randomUUID(),
      workspaceId = randomUUID();
    db.prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)").run(
      userId,
      "Essai",
      userId + "@example.test",
      "inutilisé",
    );
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      workspaceId,
      "Privé",
      "individual",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      userId,
      workspaceId,
      "admin",
    );
    return {
      userId,
      workspaceId,
      role: "admin" as const,
      validate: () => true,
      sessionId: randomUUID(),
    };
  }
  const owner = account(),
    other = account();
  assert.throws(
    () => runWithAccess({ ...owner, role: "reader" }, openTrialWorkspace),
    /lecture seule/,
  );
  db.exec(
    "CREATE TRIGGER trial_failure BEFORE INSERT ON matter_notes BEGIN SELECT RAISE(ABORT,'arrêt simulé'); END",
  );
  assert.throws(() => runWithAccess(owner, openTrialWorkspace), /arrêt simulé/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM workspaces").get()?.n, 2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM records").get()?.n, 0);
  db.exec("DROP TRIGGER trial_failure");
  const workspaceId = runWithAccess(owner, openTrialWorkspace);
  assert.notEqual(workspaceId, owner.workspaceId);
  assert.equal(runWithAccess(owner, openTrialWorkspace), workspaceId);
  assert.equal(runWithAccess(owner, () => list("matters")).length, 0);
  const mid = runWithAccess({ ...owner, workspaceId }, () => {
    const matters = list<Matter>("matters");
    assert.equal(matters.length, 2);
    assert.equal(list<Piece>("pieces").length, 5);
    const id = matters.find((m) => m.reference === "ESSAI-01")!.id;
    const versions = draftVersions(list<{ id: string }>("drafts")[0].id);
    assert.equal(versions.length, 1);
    const delivery = list<Piece>("pieces").find((p) =>
      p.name.startsWith("Bon du transporteur"),
    )!;
    const impact = legalReport(id, { kind: "impact", pieceId: delivery.id });
    assert.ok(
      impact.findings.some(
        (f) =>
          f.kind === "Argument" &&
          f.source?.quote.includes("16 novembre") &&
          f.related?.quote.includes("20 novembre"),
      ),
    );
    const report = legalReport(id, {
      kind: "challenge",
      versionId: versions[0].id,
    });
    assert.ok(
      report.findings.some(
        (f) =>
          f.kind === "Renvoi" &&
          f.title.includes("101") &&
          f.reasons.includes("Pièce introuvable"),
      ),
    );
    assert.equal(matterNotes(id).length, 1);
    assert.equal(litigationState(id).sets[0].points.length, 1);
    const point = litigationState(id).sets[0].points[0];
    const judgment = list<Piece>("pieces").find((p) =>
      p.name.startsWith("Jugement fictif"),
    )!;
    const ruling = rulingCandidates(judgment, point.source!.quote)[0].source;
    assert.match(
      ruling.quote,
      /^Par ces motifs, condamne .* et rejette le surplus de la demande\.$/,
    );
    assert.equal(amountHint(point.source!.quote), "6000");
    assert.equal(amountHint(ruling.quote), "4500");
    const line = {
      id: randomUUID(),
      revision: 0,
      request: point.source,
      ruling,
      judgmentId: judgment.id,
      nature: "Somme unique",
      verified: true,
      title: point.title,
      side: "Adversaire",
      asked: 600000,
      awarded: 450000,
      outcome: "Partiellement accueillie",
      note: "",
    };
    for (const outcome of ["Accueillie", "Rejetée"])
      assert.throws(
        () =>
          changeLegalReview(id, {
            action: "line",
            line: {
              ...line,
              outcome,
              awarded: outcome === "Rejetée" ? null : 600000,
            },
          }),
        /rejette le surplus/,
      );
    changeLegalReview(id, { action: "line", line });
    const letter = changeLegalReview(id, {
      action: "letter",
      lines: [{ id: line.id, revision: 1 }],
    }) as { text: string };
    assert.match(letter.text, /partiellement accueillie.*6\s000,00.*4\s500,00/);
    for (const m of matters) {
      const batch = billing(m.id, feeStatement(m.id)).batches[0];
      assert.equal(batch.invoice?.reference, "FAC-" + m.reference);
      assert.equal(batch.total, m.reference === "ESSAI-01" ? 36000 : 24000);
    }
    return id;
  });
  const secondId = runWithAccess(other, openTrialWorkspace);
  assert.equal(isTrialWorkspace(workspaceId), true);
  assert.equal(isTrialWorkspace(owner.workspaceId), false);
  assert.notEqual(secondId, workspaceId);
  assert.equal(
    runWithAccess({ ...other, workspaceId: secondId }, () =>
      get("matters", mid),
    ),
    undefined,
  );
  const trial = { ...owner, workspaceId };
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
    other.userId,
    workspaceId,
    "admin",
  );
  assert.throws(
    () => runWithAccess(owner, () => eraseTrialWorkspace(owner.workspaceId)),
    /créateur/,
  );
  assert.throws(
    () => runWithAccess(trial, () => eraseTrialWorkspace(secondId)),
    /Ouvrez/,
  );
  assert.throws(
    () =>
      runWithAccess({ ...other, workspaceId }, () =>
        eraseTrialWorkspace(workspaceId),
      ),
    /créateur/,
  );
  db.exec(
    "CREATE TRIGGER stop_trial BEFORE DELETE ON memberships BEGIN SELECT RAISE(ABORT,'arrêt simulé'); END",
  );
  assert.throws(
    () => runWithAccess(trial, () => eraseTrialWorkspace(workspaceId)),
    /arrêt simulé/,
  );
  assert.equal(runWithAccess(trial, () => list("pieces")).length, 5);
  db.exec("DROP TRIGGER stop_trial");
  assert.equal(
    runWithAccess(trial, () => eraseTrialWorkspace(workspaceId)),
    owner.workspaceId,
  );
  assert.equal(isTrialWorkspace(workspaceId), false);
  for (const table of ["memberships", "records", "intake_files", "onboarding"])
    assert.equal(
      db
        .prepare(`SELECT 1 FROM ${table} WHERE workspace_id=?`)
        .get(workspaceId),
      undefined,
    );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(
    runWithAccess({ ...other, workspaceId: secondId }, () => list("pieces"))
      .length,
    5,
  );
  assert.notEqual(runWithAccess(owner, openTrialWorkspace), workspaceId);
});
