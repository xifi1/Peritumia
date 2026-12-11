import { test } from "node:test";
import assert from "node:assert/strict";
import {
  providerContent,
  reviewedBlocks,
  type ChatPreview,
} from "../shared/chat-review";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test(
  "Conversation complète: sauvegarde normale, aucune sauvegarde temporaire, clé absente en clair du disque",
  { timeout: 30000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-privacy-"));
    const port = 3399;
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        "./tests/mock-provider.ts",
        "server/index.ts",
      ],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          PORT: String(port),
          OPENLEGI_URL: "",
          OPENLEGI_TOKEN: "",
        },
        stdio: "ignore",
      },
    );
    const headers: Record<string, string> = {
      "x-peritumia-client": "local",
      "Content-Type": "application/json",
    };
    const request = async (path: string, body?: unknown) =>
      fetch(`http://127.0.0.1:${port}/api${path}`, {
        method: body ? "POST" : "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    try {
      let ready = false;
      for (let i = 0; i < 100; i++) {
        try {
          const r = await request("/auth/me");
          if (r.status === 401) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 60));
      }
      assert.ok(ready, "Isolated API starts");
      const registration = await request("/auth/register", {
        name: "Privacy",
        email: "privacy@example.test",
        password: "test-password-private-123",
      });
      headers.Cookie = registration.headers.get("set-cookie")!.split(";")[0];
      const fakeKey = "test-private-key-not-for-real-api";
      await request("/keys", {
        provider: "openai",
        scope: "personal",
        key: fakeKey,
      });
      const form = new FormData();
      form.append(
        "file",
        new Blob(["Pièce conservée pour tester les citations."], {
          type: "text/plain",
        }),
        "preuve.txt",
      );
      const piece = await (
        await fetch(`http://127.0.0.1:${port}/api/import`, {
          method: "POST",
          headers: { "x-peritumia-client": "local", Cookie: headers.Cookie },
          body: form,
        })
      ).json();
      const body = {
        provider: "openai",
        scope: "personal",
        model: "workflow-test",
        task: "Test",
        guided: true,
        matterId: "",
        pieceIds: [piece.id],
        temporaryPieces: [],
        messages: [{ role: "user", content: "QUESTION CONSERVEE" }],
        temporary: false,
        workflow: {
          templateId: "note-juridique",
          answers: {
            question: "Question de test",
            facts: "Faits de test conservés",
          },
          documentIds: [piece.id],
          planApproved: false,
        },
      };
      const reviewBody = {
        ...body,
        model: "privacy-review-test",
        temporary: true,
        messages: [
          { role: "user", content: "HISTORIQUE À SUPPRIMER" },
          { role: "assistant", content: "Pièce de Louis Dupuis" },
          { role: "user", content: "DOSSIER LOUIS DUPUIS" },
        ],
        workflow: {
          ...body.workflow,
          documentIds: [...body.workflow.documentIds],
          answers: { question: "Louis Dupuis", facts: "Mandat Louis Dupuis" },
        },
        temporaryPieces: [
          {
            id: crypto.randomUUID(),
            name: "Louis Dupuis.txt",
            pages: [{ number: 1, text: "Dossier de Louis Dupuis." }],
          },
        ],
        editorText: "Courrier pour Louis Dupuis",
      };
      reviewBody.workflow.documentIds.push(reviewBody.temporaryPieces[0].id);
      const reviewResponse = await request("/chat/preview", reviewBody);
      assert.equal(reviewResponse.status, 200);
      const preview: ChatPreview = await reviewResponse.json();
      assert.equal(JSON.stringify(preview).includes(fakeKey), false);
      assert.ok(
        preview.blocks.some(
          (b) =>
            b.id.startsWith("piece-") && b.text.includes("Louis Dupuis.txt"),
        ),
      );
      const review = {
        digest: preview.digest,
        edits: { "message-0": "" },
        aliases: [{ original: "Louis Dupuis", alias: "Client A" }],
        research: true,
      };
      const expected = providerContent(
        reviewedBlocks(preview.blocks, review),
        false,
      );
      assert.doesNotMatch(
        JSON.stringify(expected),
        /Louis Dupuis|HISTORIQUE À SUPPRIMER/i,
      );
      assert.doesNotMatch(
        expected.system,
        /Fiche \(JSON\)|⟦Client A⟧|preuve\.txt|Courrier pour/,
      );
      const contextMessage = JSON.parse(expected.history[0].content);
      assert.equal(expected.history[0].role, "user");
      assert.ok(
        contextMessage.documents_et_contexte.some((item: { contenu: string }) =>
          item.contenu.includes("Courrier pour ⟦Client A⟧"),
        ),
      );
      const oldPreview = await (
        await request("/chat/preview", reviewBody)
      ).json();
      await request("/keys", {
        provider: "openai",
        key: "replacement-fixture-key",
      });
      const rotated = await request("/chat", {
        ...reviewBody,
        review: { ...review, digest: oldPreview.digest },
      });
      assert.equal(rotated.status, 409);
      const renewed = await (await request("/chat/preview", reviewBody)).json();
      review.digest = renewed.digest;
      const outdated = await request("/chat", {
        ...reviewBody,
        editorText: "Une autre version",
        review,
      });
      assert.equal(outdated.status, 409);
      const protectedResponse = await request("/chat", {
        ...reviewBody,
        review,
      });
      assert.equal(protectedResponse.status, 200);
      const reply = (await protectedResponse.text())
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
        .at(-1);
      assert.equal(reply.type, "done");
      assert.deepEqual(reply.message.privateAliases, review.aliases);
      assert.deepEqual(
        JSON.parse(reply.message.content.split("\n\n")[0]),
        expected,
      );
      assert.equal(
        (await (await request("/state")).json()).conversations.length,
        0,
      );
      assert.equal((await request("/chat", body)).status, 428);
      async function sendReviewed(data: object) {
        const { digest } = await (await request("/chat/preview", data)).json();
        return request("/chat", {
          ...data,
          review: { digest, aliases: [], edits: {}, research: false },
        });
      }
      const saved = await sendReviewed(body);
      const events = (await saved.text())
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s));
      assert.equal(events.at(-1).type, "done");
      assert.ok(events.at(-1).conversationId);
      const state1 = await (await request("/state")).json();
      assert.equal(state1.conversations.length, 1);
      assert.equal(state1.conversations[0].messages.length, 2);
      assert.deepEqual(state1.conversations[0].workflow, body.workflow);
      assert.deepEqual(state1.conversations[0].pieceIds, [piece.id]);
      const newMatter = await request("/matters", {
        title: "Dossier partagé",
        client: "Société fictive",
        area: "Contrats",
        visibility: "team",
      });
      assert.equal(newMatter.status, 201);
      const teamMatter = await newMatter.json();
      const moved = {
        ...body,
        conversationId: events.at(-1).conversationId,
        matterId: teamMatter.id,
        pieceIds: [],
      };
      assert.equal((await request("/chat/preview", moved)).status, 409);
      assert.equal((await request("/chat", moved)).status, 409);
      const mixed = { ...body, matterId: teamMatter.id };
      assert.equal((await request("/chat/preview", mixed)).status, 403);
      assert.equal((await request("/chat", mixed)).status, 403);
      const inline = {
        ...mixed,
        workflow: undefined,
        pieceIds: [],
        temporaryPieces: [
          { id: piece.id, name: piece.name, pages: piece.pages },
        ],
      };
      assert.equal((await request("/chat/preview", inline)).status, 403);
      const retained = (await (await request("/state")).json())
        .conversations[0];
      assert.equal(retained.matterId, "");
      assert.equal(retained.id, events.at(-1).conversationId);
      const references = state1.conversations[0].messages[1].pieceReferences;
      assert.deepEqual(references, [
        { id: piece.id, name: "preuve.txt", pages: [1] },
      ]);
      const approved = await sendReviewed({
        ...body,
        conversationId: events.at(-1).conversationId,
        messages: [
          ...state1.conversations[0].messages,
          { role: "user", content: "Plan validé, rédigez la note." },
        ],
        workflow: { ...body.workflow, planApproved: true },
      });
      assert.equal(
        (await approved.text())
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line))
          .at(-1).type,
        "done",
      );
      const resumed = (await (await request("/state")).json()).conversations[0];
      assert.equal(resumed.workflow.planApproved, true);
      assert.equal(resumed.guided, true);
      assert.equal(resumed.messages.length, 4);
      assert.deepEqual(
        resumed.messages[1].pieceReferences,
        references,
        "Earlier answer citations survive subsequent turns",
      );
      const invalid = await request("/chat", {
        ...body,
        workflow: { ...body.workflow, answers: {} },
      });
      assert.equal(invalid.status, 400);
      assert.match((await invalid.json()).error, /Complétez/);
      const temp = await sendReviewed({
        ...body,
        temporary: true,
        workflow: {
          ...body.workflow,
          answers: { question: "SECRET TEMPORAIRE", facts: "FICHE TEMPORAIRE" },
        },
        messages: [{ role: "user", content: "SECRET TEMPORAIRE" }],
      });
      const tempEvents = (await temp.text())
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s));
      assert.equal(tempEvents.at(-1).type, "done");
      assert.equal(tempEvents.at(-1).conversationId, undefined);
      const state2 = await (await request("/state")).json();
      assert.equal(state2.conversations.length, 1);
      assert.ok(!JSON.stringify(state2).includes("SECRET TEMPORAIRE"));
      const disk = readFileSync(join(dir, "peritumia.sqlite"));
      assert.ok(!disk.includes(Buffer.from(fakeKey)));
      assert.ok(!disk.includes(Buffer.from("SECRET TEMPORAIRE")));
      assert.ok(!disk.includes(Buffer.from("FICHE TEMPORAIRE")));
    } finally {
      child.kill("SIGTERM");
      await new Promise<void>((r) => {
        if (child.exitCode !== null) r();
        else child.once("exit", () => r());
      });
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
