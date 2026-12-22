import { test } from "node:test";
import assert from "node:assert/strict";
import {
  providerContent,
  reviewedBlocks,
  type ChatPreview,
} from "../shared/chat-review";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { State } from "../src/types";
test(
  "Conversation complète: sauvegarde normale, aucune sauvegarde temporaire, clé absente en clair du disque",
  { timeout: 30000 },
  async (t) => {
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
        editorText: "Courrier pour Louis Dupuis, article 1353 du Code civil.",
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
      assert.ok(
        expected.system.startsWith(readFileSync("server/cabinet-prompt.md", "utf8").trim()),
      );
      assert.match(expected.system, /tableau JSON/);
      assert.match(expected.system, /chaque pseudonyme à l’identique/);
      assert.match(expected.system, /recherches complémentaires sont désactivées/);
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
      assert.match(
        reply.message.notices,
        /Recherche complémentaire désactivée/,
      );
      assert.deepEqual(JSON.parse(reply.message.content), expected);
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
      assert.equal(resumed.messages[1].documentStage, "plan");
      assert.equal(resumed.messages[3].documentStage, "draft");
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
      await t.test("Après validation du plan, le projet respecte la relecture des sources et la limite d’origine", async () => {
        const pdf = {
          id: crypto.randomUUID(),
          name: "Offre.pdf",
          pages: [{number: 1, text: "Toute prestation supplémentaire fera l’objet d’un accord écrit."}],
        };
        const data = {
          ...body, model: "service-draft-test", temporary: true,
          messages: [
            {role: "user", content: "Après validation, rédige en moins de 350 mots."},
            {role: "assistant", content: "Les parties conviennent d’une obligation de confidentialité."},
            {role: "user", content: "Je valide le plan."},
          ],
          pieceIds: [], temporaryPieces: [pdf],
          workflow: {
            templateId: "contrat-prestation", planApproved: true, documentIds: [pdf.id],
            answers: {
              parties: "Maison Pin et Studio Boréal", position: "Maison Pin",
              services: "Relevé de quatre locaux", commercial: "Forfait sur devis",
              constraints: "Les parties conviennent d’une obligation de confidentialité.",
            },
          },
        };
        async function send(model: string, edits: Record<string, string>) {
          const input = { ...data, model };
          const response = await request("/chat/preview", input);
          assert.equal(response.status, 200);
          const preview: ChatPreview = await response.json();
          const sheet = preview.blocks.find((block) => block.id === "workflow")!;
          assert.match(sheet.text, /Reprendre uniquement les engagements établis/);
          assert.doesNotMatch(sheet.text, /Proposer les clauses adaptées/);
          const sent = await request("/chat", {
            ...input, review: { digest: preview.digest, edits, aliases: [], research: false },
          });
          const stream = await sent.text();
          const done = JSON.parse(stream.trim().split("\n").at(-1)!);
          assert.equal(done.type, "done", stream);
          return done.message;
        }
        assert.equal((await send(data.model, {})).documentStage, "draft");
        const redacted = await send(data.model, { workflow: "", "piece-0": "La réception doit être écrite." });
        assert.equal(redacted.documentStage, "invalid");
        assert.match(redacted.notices, /confidentialité/);
        assert.match(redacted.notices, /accord écrit/);
        const long = await send("word-limit-test", {});
        assert.equal(long.documentStage, "invalid");
        assert.match(long.notices, /350 mots.*349/);
        assert.equal(long.content.split(" ").length, 350);
        assert.match(long.documentRetry, /349 mots/);
      });
      await t.test(
        "Lettre de mission en mode direct et après validation du plan",
        async () => {
          const letter = {
            ...body,
            model: "letter-draft",
            task: "Recherche juridique",
            guided: false,
            pieceIds: [],
            messages: [
              { role: "user", content: "Préparez la lettre de mission." },
            ],
            workflow: {
              templateId: "lettre-mission",
              answers: {
                recipient: "Société Azur fictive",
                date: "15 décembre 2026",
                subject: "Bail des locaux",
                scope: "Examen du projet de bail",
                deliverables: "Note de synthèse",
                fees: "À convenir",
                nextStep: "Transmettre le projet",
                signatory: "Me Exemple",
              },
              documentIds: [],
              planApproved: false,
            },
          };
          async function sendAndReload(input: object) {
            const response = await sendReviewed(input);
            const stream = await response.text();
            assert.equal(response.status, 200, stream);
            const done = JSON.parse(stream.trim().split("\n").at(-1)!);
            assert.equal(done.type, "done", stream);
            const state: State = await (await request("/state")).json();
            const saved = state.conversations.find(
              (c) => c.id === done.conversationId,
            );
            assert.ok(saved);
            assert.equal(saved.workflow?.templateId, "lettre-mission");
            assert.deepEqual(saved.messages.at(-1), done.message);
            return saved;
          }
          const document =
            "# Lettre de mission\n\nNous examinerons votre bail.";
          const direct = await sendAndReload(letter);
          const plan = await sendAndReload({
            ...letter,
            model: "letter-plan",
            guided: true,
          });
          assert.equal(plan.messages[1].documentStage, "plan");
          assert.equal(
            plan.messages[1].content,
            "Plan proposé — Mission, honoraires et calendrier.",
          );
          const guided = await sendAndReload({
            ...letter,
            guided: true,
            conversationId: plan.id,
            messages: [
              ...plan.messages,
              { role: "user", content: "Plan validé, rédigez la lettre." },
            ],
            workflow: { ...letter.workflow, planApproved: true },
          });
          assert.equal(guided.id, plan.id);
          assert.equal(guided.workflow?.planApproved, true);
          assert.deepEqual(guided.messages.slice(0, 2), plan.messages);
          for (const conversation of [direct, guided]) {
            const message = conversation.messages.at(-1)!;
            assert.equal(message.documentStage, "draft");
            assert.equal(message.content, document);
            assert.match(message.notices ?? "", /Vérifier la date\./);
            assert.match(message.notices ?? "", /Confirmer les honoraires\./);
          }
          for (const model of ["letter-unmarked", "letter-reference"]) {
            const invalid = await sendAndReload({ ...letter, model });
            const message = invalid.messages.at(-1)!;
            assert.equal(message.documentStage, "invalid");
            if (model === "letter-reference") {
              assert.equal(
                message.content,
                [
                  "Vérifier la date.",
                  "<<<DOCUMENT>>>",
                  document + " [contexte, bloc 1]",
                  "<<<FIN_DOCUMENT>>>",
                  "Confirmer les honoraires.",
                ].join("\n"),
              );
              assert.match(message.notices ?? "", /introuvable/);
            } else {
              assert.equal(message.content, document);
              assert.match(message.notices ?? "", /distinguer le projet/);
            }
          }
        },
      );
      await t.test(
        "Retirer le seul extrait d’une pièce exclut aussi son nom de l’envoi du modèle",
        async () => {
          const removed = {
            id: crypto.randomUUID(),
            name: "Annexe confidentielle.docx",
            pages: [{ number: 1, text: "Contenu réservé de l’annexe." }],
          };
          const input = {
            ...body,
            model: "privacy-review-test",
            temporary: true,
            temporaryPieces: [removed],
            workflow: {
              ...body.workflow,
              documentIds: [piece.id, removed.id],
            },
          };
          const response = await request("/chat/preview", input);
          assert.equal(response.status, 200);
          const preview: ChatPreview = await response.json();
          const excerpt = preview.blocks.find(
            (b) => b.fileName === removed.name,
          );
          const sheet = preview.blocks.find((b) => b.id === "workflow");
          assert.ok(excerpt && sheet);
          assert.ok(excerpt.text.includes(removed.pages[0].text));
          assert.ok(!sheet.text.includes(removed.name));
          const legacy = sheet.text.replace(
            "\nNe pas supposer",
            `\nDocuments dans l’ordre de travail : ${JSON.stringify([piece.name, removed.name])}.\nNe pas supposer`,
          );
          assert.equal(sheet.fingerprint, createHash("sha256")
            .update(JSON.stringify(["system", legacy])).digest("hex"));
          for (const masked of [false, true]) {
            const edits: Record<string, string> = { [excerpt.id]: "" };
            if (masked)
              edits.workflow = legacy.replace(
                body.workflow.answers.facts,
                "Chronologie rectifiée",
              );
            const review = {
              digest: preview.digest,
              edits,
              aliases: masked
                ? [{ original: removed.name, alias: "Annexe masquée" }]
                : [],
              research: false,
            };
            const sent = await request("/chat", { ...input, review });
            const stream = await sent.text();
            assert.equal(sent.status, 200, stream);
            const done = JSON.parse(stream.trim().split("\n").at(-1)!);
            assert.equal(done.type, "done", stream);
            const payload = JSON.parse(done.message.content);
            assert.deepEqual(
              payload,
              providerContent(reviewedBlocks(preview.blocks, review), false),
            );
            const actual = JSON.stringify(payload);
            assert.ok(!actual.includes(removed.name));
            assert.ok(!actual.includes(removed.pages[0].text));
            assert.doesNotMatch(actual, /Annexe masquée/);
            if (masked) assert.match(actual, /Chronologie rectifiée/);
            assert.ok(actual.includes(piece.name));
            assert.ok(actual.includes(piece.pages[0].text));
            assert.deepEqual(done.message.pieceReferences, references);
          }
        },
      );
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
