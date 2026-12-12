import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import { collectionPlan, nextStep } from "../shared/procedures";
test("Procédures, accès, pseudonymes imposés et isolation des pièces", async () => {
  const root = mkdtempSync(join(tmpdir(), "peritumia-procedures-"));
  process.env.DATA_DIR = root;
  const store = await import("../server/store");
  const { db } = store;
  await import("../server/auth");
  await import("../server/version-approvals");
  const { applyProcedure, procedureView } =
    await import("../server/procedures");
  const { requestedPieces, saveRequest } =
    await import("../server/client-followup");
  const { changePolicy, aiPolicy, checkAdminTransfer } =
    await import("../server/matter-policy");
  const { reviewChat, authorizeChat } = await import("../server/chat-review");
  const uid = randomUUID(),
    mid = randomUUID(),
    workspaceId = randomUUID(),
    piece = randomUUID();
  const user: Access = {
    userId: uid,
    workspaceId,
    role: "admin",
    sessionId: "test",
    validate: () => true,
  };
  try {
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      workspaceId,
      "Cabinet",
      "team",
    );
    db.prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)").run(
      uid,
      "Alice",
      "alice@example.test",
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      uid,
      workspaceId,
      user.role,
    );
    runWithAccess(user, () => {
      const matter = {
        id: mid,
        title: "Essai",
        client: "Durand <test>",
        area: "Droit civil",
        visibility: "team",
        reference: "DOS-001",
        createdAt: "",
        updatedAt: "",
      };
      store.put("matters", matter);
      store.saveImportedPiece({
        id: piece,
        matterId: mid,
        name: "Texte",
        pages: [{ number: 1, text: "Fictif" }],
        createdAt: "",
        size: 5,
      });
      const policy = changePolicy(mid, {
        ...store.policyFor(mid),
        ai: "local",
        maskClient: true,
        members: [uid],
      }).policy;
      assert.throws(() => checkAdminTransfer(workspaceId, uid), {
        status: 409,
      });
      assert.equal(
        aiPolicy(mid, "ollama", "http://127.0.0.1:11434")?.client,
        matter.client,
      );
      assert.throws(() => aiPolicy(mid, "ollama", "https://example.test"), {
        status: 403,
      });
      assert.throws(() => aiPolicy(mid, "openai"), { status: 403 });
      assert.throws(
        () => changePolicy(mid, { ...policy, doubleApproval: true }),
        { status: 400 },
      );
      assert.throws(
        () =>
          authorizeChat({
            pieceIds: [piece],
            temporary: true,
            matterId: "",
          } as Parameters<typeof authorizeChat>[0]),
        { status: 403 },
      );
      const preview = {
        digest: "a".repeat(64),
        blocks: [
          {
            id: "user",
            role: "user" as const,
            label: "Demande",
            text: "Courrier DURAND <test>",
          },
        ],
        requiredMask: matter.client,
        hasTools: true,
      };
      const review = {
        digest: preview.digest,
        edits: {},
        research: true,
        aliases: [],
      };
      assert.throws(() => reviewChat(preview, review), { status: 403 });
      const masked = reviewChat(preview, {
        ...review,
        aliases: [{ original: matter.client, alias: "X" }],
      });
      assert.equal(masked.research, false);
      assert.equal(masked.blocks[0].text, "Courrier ⟦X⟧");
      const custom = {
        ...collectionPlan,
        id: randomUUID(),
        title: "Procédure test",
        revision: 0,
      };
      assert.throws(
        () =>
          applyProcedure(mid, {
            action: "save",
            plan: {
              ...custom,
              steps: [
                { id: "loop", kind: "choice", title: "Boucle ?", yes: "loop" },
              ],
            },
          }),
        { status: 400 },
      );
      applyProcedure(mid, { action: "save", plan: custom });
      assert.throws(
        () => applyProcedure(mid, { action: "save", plan: custom }),
        { status: 409 },
      );
      const id = randomUUID();
      const active = () => procedureView(mid).runs[0];
      function act(action = "validate", opts: object = {}) {
        return applyProcedure(mid, {
          action,
          id,
          revision: active().revision,
          ...opts,
        });
      }
      applyProcedure(mid, {
        action: "start",
        id,
        template: custom.id,
        revision: 1,
        assignments: custom.steps.map(() => uid),
      });
      applyProcedure(mid, {
        action: "save",
        plan: { ...custom, title: "Révisée", revision: 1 },
      });
      assert.equal(active().plan.title, custom.title);
      act();
      act("prepare");
      assert.throws(() => act(), { status: 409 });
      const req = requestedPieces(mid)[0];
      saveRequest(mid, { ...req, received: true, expected: req.revision });
      act();
      act();
      const draft = active().draftId!;
      const first = active().version!.id;
      assert.match(
        store.get<{ html: string }>("drafts", draft)!.html,
        /Durand &lt;test&gt;/,
      );
      store.saveDraft({
        id: draft,
        matterId: mid,
        title: "Nouveau projet",
        html: "<p>Corrigé</p>",
        updatedAt: "",
      });
      assert.throws(() => act("validate", { version: first }), { status: 409 });
      act("validate", { version: active().version!.id });
      act();
      assert.throws(() => act(), { status: 400 });
      assert.equal(nextStep(active().plan, active().point, false), 6);
      act("validate", { answer: true, note: "Reçu" });
      assert.equal(active().point, custom.steps.length);
      assert.equal(active().log.at(-1)?.note, "Reçu");
      assert.throws(() => act(), { status: 409 });
    });
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
