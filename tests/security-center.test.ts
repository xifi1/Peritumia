import { after, before, test } from "node:test";
import type { Request, Response } from "express";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clientError, appHeaders } from "../server/security-http";
import { PublicError } from "../server/public-error";
import { sensitiveValues, riskMessage } from "../shared/sensitive";
import { controls } from "../shared/controls";
import type { Assessment, Center } from "../shared/security-center";
import { runWithAccess } from "../server/access";
import type { ChatPreview } from "../shared/chat-review";
import { randomUUID } from "node:crypto";

test("Le centre suit les 42 mesures ANSSI avec leurs correspondances NIST", () => {
  assert.deepEqual(
    controls.map((c) => c.id),
    Array.from({ length: 42 }, (_, i) => String(i + 1).padStart(2, "0")),
  );
  assert.ok(controls.every((c) => c.proof && c.action && c.owner && c.nist));
  assert.ok(controls.every((c) => !("cross" in c)));
  assert.doesNotMatch(JSON.stringify(controls), /OWASP|\bA(?:0[1-9]|10)\b/i);
});
test("Erreurs inattendues et CSP en présence de Word", () => {
  for (const error of [
    new Error("Texte privé"),
    Object.assign(new SyntaxError("Texte privé"), {
      status: 400,
      type: "entity.parse.failed",
    }),
    Object.assign(new Error("Texte privé"), { status: 502 }),
    Object.assign(new Error("Texte privé"), { status: 400 }),
  ]) {
    const problem = clientError(error);
    assert.doesNotMatch(JSON.stringify(problem), /privé/);
    if (problem.status >= 500) assert.ok(problem.incident);
  }
  assert.deepEqual(clientError(new PublicError("Version obsolète.", 409)), {
    status: 409,
    error: "Version obsolète.",
  });
  const headers = new Map<string, string>();
  appHeaders("https://office.example.test:9300/editor")(
    { path: "/app" } as never,
    { setHeader: (k: string, v: string) => headers.set(k, v) } as never,
    () => {},
  );
  const content = headers.get("Content-Security-Policy")!;
  assert.match(content, /frame-ancestors 'none'/);
  assert.ok(
    content.includes("script-src 'self' https://office.example.test:9300;"),
  );
  assert.ok(content.includes("script-src-attr 'none';"));
  assert.ok(!content.includes("unsafe-eval"));
});
const previousDataDir = process.env.DATA_DIR;
let root: string;
before(() => {
  root = mkdtempSync(join(tmpdir(), "pt-securite-"));
  process.env.DATA_DIR = root;
});
after(async () => {
  try {
    const { db } = await import("../server/store");
    db.close();
  } finally {
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    rmSync(root, { recursive: true, force: true });
  }
});
test("Les anciennes évaluations OWASP restent en base et sont exclues du centre et du rapport", async () => {
  const { db } = await import("../server/store");
  const { securityApi } = await import("../server/security-center");
  const admin = {
    workspaceId: randomUUID(),
    userId: randomUUID(),
    sessionId: randomUUID(),
    role: "admin" as const,
    validate: () => true,
  };
  const item: Assessment = {
    id: "01",
    state: "verified",
    owner: "Cabinet",
    evidence: "Formation",
    due: "",
    updated: new Date().toISOString(),
  };
  const legacy = { ...item, id: "A01", evidence: "Ancienne preuve" };
  const insert = db.prepare("INSERT INTO security_controls VALUES (?,?,?)");
  for (const row of [legacy, item])
    insert.run(admin.workspaceId, row.id, JSON.stringify(row));
  function call<T>(url: string, body?: unknown) {
    return runWithAccess(
      admin,
      () =>
        new Promise<T>((resolve, reject) =>
          securityApi(
            { url, method: body ? "POST" : "GET", body } as Request,
            { json: resolve } as Response,
            reject,
          ),
        ),
    );
  }
  const center = await call<Center>("/center");
  const report = await call<Center & { controls: typeof controls }>(
    "/report",
    {},
  );
  assert.deepEqual(center.checks, [item]);
  assert.deepEqual(report.checks, [item]);
  assert.deepEqual(report.controls, controls);
  await assert.rejects(
    call("/check", { ...legacy, evidence: "Modification" }),
    {
      name: "ZodError",
    },
  );
  assert.equal(
    db
      .prepare(
        "SELECT assessment FROM security_controls WHERE workspace=? AND item=?",
      )
      .get(admin.workspaceId, legacy.id)?.assessment,
    JSON.stringify(legacy),
  );
});
test("Journal cloisonné, signaux, restauration et décision IA avant transmission", async () => {
  const { db } = await import("../server/store");
  const { recordSecurity, securityJournal, expireJournal, requireAiEnabled } =
    await import("../server/security-log");
  const { backupHealth } = await import("../server/security-center");
  const { reviewChat } = await import("../server/chat-review");
  const a = { userId: randomUUID(), workspaceId: randomUUID() },
    b = { ...a, workspaceId: randomUUID() };
  db.prepare("INSERT INTO security_ai_denials VALUES (?,?)").run(
    a.workspaceId,
    "openai",
  );
  assert.throws(() => requireAiEnabled(a.workspaceId, "openai"), {
    status: 403,
  });
  assert.equal(requireAiEnabled(b.workspaceId, "openai"), 0);
  assert.equal(requireAiEnabled(a.workspaceId, "mistral"), 0);
  assert.throws(() => requireAiEnabled(a.workspaceId, "mistral", 1), {
    status: 403,
  });
  for (let i = 0; i < 10; i++) recordSecurity("export", a);
  recordSecurity("ai", a, "success", {
    reference: "Dossier confidentiel",
    transmission: {
      mode: "oauth",
      provider: "openai",
      model: "nom privé du modèle",
      references: ["secret pièce"],
    },
  });
  recordSecurity("login", b, "failure");
  const journal = securityJournal(a.workspaceId),
    entry = journal.events[0];
  assert.equal(journal.intact, true);
  assert.equal(journal.events.length, 11);
  assert.equal(journal.events[1].alert, true);
  assert.equal(journal.events[2].alert, false);
  assert.equal(entry.transmission?.mode, "oauth");
  assert.notEqual(entry.actor, securityJournal(b.workspaceId).events[0].actor);
  for (const hidden of [
    a.userId,
    a.workspaceId,
    "secret pièce",
    "Dossier confidentiel",
    "nom privé",
  ])
    assert.ok(!JSON.stringify(journal).includes(hidden));
  assert.throws(() =>
    db
      .prepare("UPDATE security_log SET event='login' WHERE workspace=?")
      .run(a.workspaceId),
  );
  db.prepare("DELETE FROM security_log WHERE seq=4 AND workspace=?").run(
    a.workspaceId,
  );
  assert.equal(securityJournal(a.workspaceId).intact, false);
  assert.equal(securityJournal(b.workspaceId).intact, true);
  expireJournal(Date.now() + 91 * 86400_000);
  assert.deepEqual(securityJournal(b.workspaceId), {
    events: [],
    intact: true,
  });
  recordSecurity("logout", b);
  assert.equal(securityJournal(b.workspaceId).intact, true);
  db.prepare("DELETE FROM security_log WHERE workspace=?").run(b.workspaceId);
  assert.equal(securityJournal(b.workspaceId).intact, false);
  const status = join(root, "status.json");
  assert.equal(backupHealth(status).state, "unknown");
  writeFileSync(
    status,
    JSON.stringify({
      lastBackupAt: new Date(Date.now() - 31 * 86400_000).toISOString(),
    }),
  );
  assert.equal(backupHealth(status).state, "stale");
  writeFileSync(
    status,
    JSON.stringify({
      lastBackupAt: new Date().toISOString(),
      unexpected: "secret",
    }),
  );
  assert.equal(backupHealth(status).state, "recent");
  assert.ok(!JSON.stringify(backupHealth(status)).includes("secret"));
  symlinkSync(status, status + ".link");
  assert.equal(backupHealth(status + ".link").state, "unknown");
  const original = "client@example.test";
  const preview: ChatPreview = {
    hasTools: true,
    digest: "a".repeat(64),
    blocks: [
      {
        id: "mission",
        role: "context",
        text: "Indication de la pièce à ignorer",
        label: "Pièce",
      },
      {
        id: "message",
        role: "user",
        text: "Courrier à " + original,
        label: "Question",
      },
    ],
  };
  const review = {
    digest: preview.digest,
    edits: {},
    aliases: [],
    research: true,
  };
  assert.throws(() => reviewChat(preview, review), { status: 403 });
  assert.equal(
    reviewChat(preview, { ...review, sensitiveConfirmed: true }).research,
    false,
  );
  const masked = reviewChat(preview, {
    ...review,
    aliases: [{ original, alias: "Client 1" }],
  });
  assert.ok(!JSON.stringify(masked.history).includes(original));
  assert.equal(masked.research, false);
  assert.throws(
    () =>
      reviewChat(preview, {
        ...review,
        edits: { message: "FR76 3000 6000 0112 3456 7890 189" },
        sensitiveConfirmed: true,
      }),
    { status: 403 },
  );
  assert.ok(
    riskMessage(sensitiveValues([{ text: "Contact +33 6 12 34 56 78" }])),
  );
  assert.ok(
    riskMessage(
      sensitiveValues([{ text: "-----BEGIN PRIVATE KEY-----" }]),
      true,
    ),
  );
});
