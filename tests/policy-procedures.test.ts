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
  process.env.LEGI_INDEX_PATH = join(root, "legi.sqlite");
  const store = await import("../server/store");
  const { db } = store;
  await import("../server/auth");
  await import("../server/version-approvals");
  const { applyProcedure, procedureView } =
    await import("../server/procedures");
  const { requestedPieces, saveRequest } =
    await import("../server/client-followup");
  const { readInputDrafts, saveInputDraft } =
    await import("../server/input-drafts");
  const { changePolicy, aiPolicy, checkAdminTransfer } =
    await import("../server/matter-policy");
  const { reviewChat, authorizeChat, prepareChat } =
    await import("../server/chat-review");
  const { configureProvider } = await import("../server/credentials");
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
        aiPolicy(mid, "ollama", "http://127.0.0.1:11434", "mistral:latest")
          ?.client,
        matter.client,
      );
      for (const model of [
        undefined,
        "glm:cloud",
        "gpt-oss:120b-cloud",
        "example-CLOUD:latest",
      ]) {
        assert.throws(
          () => aiPolicy(mid, "ollama", "http://localhost:11434", model),
          { status: 403, message: /modèle local/ },
        );
      }
      assert.throws(
        () => aiPolicy(mid, "ollama", "https://example.test", "mistral"),
        { status: 403 },
      );
      assert.throws(() => aiPolicy(mid, "openai"), { status: 403 });
      configureProvider("ollama", { baseUrl: "http://localhost:11434" });
      const request = {
        provider: "ollama",
        model: "example:cloud",
        task: "Recherche",
        guided: false,
        temporary: true,
        matterId: mid,
        pieceIds: [],
        messages: [{ role: "user", content: "Question fictive" }],
      };
      assert.throws(() => prepareChat(request), {
        status: 403,
        message: /modèle local/,
      });
      assert.equal(
        prepareChat({ ...request, model: "mistral:latest" }).preview.localOnly,
        true,
      );
      assert.equal(
        prepareChat({ ...request, matterId: "" }).preview.ollamaCloud,
        true,
      );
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
      const original = "Élodie D’Œuvre";
      const variant = "Elodie  D'Oeuvre";
      const variantPreview = {
        ...preview,
        requiredMask: original,
        blocks: [{ ...preview.blocks[0], text: original + " et " + variant }],
      };
      const aliases = [{ original, alias: "A" }];
      assert.throws(
        () => reviewChat(variantPreview, { ...review, aliases }),
        /variante encore visible/,
      );
      const secured = reviewChat(variantPreview, {
        ...review,
        aliases: [...aliases, { original: variant, alias: "B" }],
      });
      assert.equal(secured.blocks[0].text, "⟦A⟧ et ⟦B⟧");
      const custom = {
        ...collectionPlan,
        id: randomUUID(),
        title: "Procédure test",
        revision: 0,
        steps: collectionPlan.steps.map((step) =>
          step.kind === "piece"
            ? { ...step, title: "Facture impayée · {{reference}}" }
            : step,
        ),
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
      assert.equal(req.label, "Facture impayée · DOS-001");
      assert.throws(() => act("prepare"), { status: 409 });

      // Removing a client request must leave the step recoverable, without
      // implicitly treating a new request as approved or received.
      const removeRequest = db.prepare(
        "DELETE FROM client_piece_requests WHERE matter_id=? AND id=?",
      );
      removeRequest.run(mid, req.id);
      assert.equal(active().requestId, undefined);
      assert.equal(active().received, undefined);
      assert.throws(() => act(), { status: 409 });
      act("prepare");
      const replacement = requestedPieces(mid)[0];
      assert.notEqual(replacement.id, req.id);
      assert.equal(active().requestId, replacement.id);
      assert.equal(active().received, false);
      assert.equal(active().point, 1);
      saveRequest(mid, {
        ...replacement,
        received: true,
        expected: replacement.revision,
      });
      assert.equal(active().received, true);
      removeRequest.run(mid, replacement.id);
      const recreated = saveRequest(mid, {
        ...req,
        id: randomUUID(),
        label: req.label.toUpperCase().normalize("NFD"),
        received: true,
        expected: 0,
      });
      assert.equal(active().requestId, undefined);
      assert.throws(() => act(), { status: 409 });
      act("prepare");
      assert.deepEqual(requestedPieces(mid), [recreated]);
      assert.equal(active().requestId, recreated.id);
      assert.equal(active().received, true);

      // Editing a received request keeps its id. A different document must
      // neither validate the step nor be overwritten when preparing it again.
      const beforeRename = active();
      const contract = saveRequest(mid, {
        ...recreated,
        expected: recreated.revision,
        label: "Contrat signé",
        pieceId: piece,
      });
      assert.throws(() => act(), { status: 409 });
      assert.equal(active().requestId, undefined);
      assert.equal(active().received, undefined);
      assert.equal(active().revision, beforeRename.revision);
      act("prepare");
      const requests = requestedPieces(mid);
      assert.equal(requests.length, 2);
      assert.deepEqual(requests[0], contract);
      const invoice = requests[1];
      assert.equal(invoice.label, req.label);
      assert.equal(active().requestId, invoice.id);
      assert.equal(active().received, false);
      assert.deepEqual(active().assignments, beforeRename.assignments);
      assert.throws(() => act(), { status: 409 });
      saveRequest(mid, {
        ...invoice,
        expected: invoice.revision,
        label: recreated.label,
        received: true,
      });
      assert.equal(active().received, true);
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
      const identity = { userId: uid, workspaceId };
      const noteScope = () => ({
        ...identity,
        matterId: mid,
        key: `procedure-note-${active().id}-${active().revision}`,
      });
      // Validation wins the race against the first autosave in another tab.
      const empty = { ...identity, revision: 0 };
      const finished = noteScope();
      act("validate", { inputDraft: empty });
      assert.throws(
        () =>
          saveInputDraft({
            ...finished,
            revision: 0,
            values: { note: "Note retardée" },
          }),
        { status: 409 },
      );
      assert.deepEqual(readInputDrafts(finished), {
        revision: 1,
        values: null,
      });

      // If the first autosave wins, a tab opened on an empty note cannot
      // advance or stop the procedure behind the writer's back.
      const choice = active();
      const scope = noteScope();
      const saved = saveInputDraft({
        ...scope,
        revision: 0,
        values: { note: "En attente" },
      });
      assert.throws(
        () => act("validate", { answer: true, inputDraft: empty }),
        {
          status: 409,
        },
      );
      assert.throws(() => act("cancel", { inputDraft: empty }), {
        status: 409,
      });
      assert.deepEqual(active(), choice);
      assert.deepEqual(readInputDrafts(scope), saved);
      const updated = saveInputDraft({
        ...scope,
        revision: 1,
        values: { note: "Reçu" },
      });
      const inputDraft = { ...identity, revision: updated.revision };
      assert.throws(
        () =>
          act("validate", {
            answer: true,
            note: "En attente",
            inputDraft: { ...identity, revision: 1 },
          }),
        { status: 409 },
      );
      // Missing choice rolls back the note consumption in the same transaction.
      assert.throws(() => act("validate", { inputDraft }), { status: 400 });
      assert.deepEqual(active(), choice);
      assert.deepEqual(readInputDrafts(scope), updated);
      assert.equal(nextStep(active().plan, active().point, false), 6);
      act("validate", { answer: true, note: "Reçu", inputDraft });
      assert.deepEqual(readInputDrafts(scope), { revision: 3, values: null });
      assert.equal(active().point, custom.steps.length);
      assert.equal(active().cancelled, false);
      assert.equal(active().log.at(-1)?.note, "Reçu");
      assert.throws(() => act(), { status: 409 });

      const stopped = randomUUID();
      applyProcedure(mid, {
        action: "start",
        id: stopped,
        template: collectionPlan.id,
        revision: collectionPlan.revision,
        assignments: collectionPlan.steps.map(() => uid),
      });
      const pending = active();
      const stopScope = noteScope();
      const unsent = saveInputDraft({
        ...stopScope,
        revision: 0,
        values: { note: "Note privée" },
      });
      const cancel = {
        action: "cancel",
        id: stopped,
        revision: pending.revision,
      };
      const personal = { ...identity, revision: unsent.revision };
      for (const mismatch of [
        { userId: randomUUID() },
        { workspaceId: randomUUID() },
      ]) {
        assert.throws(
          () =>
            applyProcedure(mid, {
              ...cancel,
              inputDraft: { ...personal, ...mismatch },
            }),
          { status: 403 },
        );
      }
      assert.throws(() => applyProcedure(mid, { ...cancel, inputDraft }), {
        status: 409,
      });
      // An administrator can stop an unassigned step without consuming a note.
      db.exec("SAVEPOINT other_assignee");
      try {
        db.prepare(
          "UPDATE matter_runs SET run=json_set(run,'$.assignments[0]',?) WHERE matter_id=? AND id=?",
        ).run(randomUUID(), mid, stopped);
        assert.throws(
          () => applyProcedure(mid, { ...cancel, inputDraft: personal }),
          { status: 403 },
        );
        applyProcedure(mid, cancel);
        assert.equal(active().cancelled, true);
        assert.deepEqual(readInputDrafts(stopScope), unsent);
      } finally {
        db.exec("ROLLBACK TO other_assignee; RELEASE other_assignee");
      }
      assert.deepEqual(active(), pending);
      assert.deepEqual(readInputDrafts(stopScope), unsent);
      applyProcedure(mid, { ...cancel, inputDraft: personal });
      assert.deepEqual(readInputDrafts(stopScope), {
        revision: 2,
        values: null,
      });
      assert.equal(active().log.at(-1)?.note, undefined);
      assert.equal(active().cancelled, true);
      assert.equal(active().point, collectionPlan.steps.length);
      assert.equal(active().log.at(-1)?.action, "Arrêt de la procédure");
      assert.equal(
        db
          .prepare(
            "SELECT json_extract(run,'$.cancelled') AS stopped FROM matter_runs WHERE matter_id=? AND id=?",
          )
          .get(mid, stopped)?.stopped,
        1,
      );
      // Existing records stored only the terminal point and the log.
      db.prepare(
        "UPDATE matter_runs SET run=json_remove(run,'$.cancelled') WHERE matter_id=?",
      ).run(mid);
      const legacy = procedureView(mid).runs;
      assert.equal(legacy.find((r) => r.id === stopped)?.cancelled, true);
      assert.equal(legacy.find((r) => r.id === id)?.cancelled, false);
      // A legacy task with the same title still carries its validation note.
      db.prepare(
        "UPDATE matter_runs SET run=json_set(run,'$.log[#-1].action',?,'$.log[#-1].note','') WHERE matter_id=? AND id=?",
      ).run("Arrêt de la procédure", mid, id);
      assert.equal(
        procedureView(mid).runs.find((r) => r.id === id)?.cancelled,
        false,
      );
    });
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
