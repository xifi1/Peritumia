import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import mammoth from "mammoth";
import { prepareWorkflow, selectWorkflowContext } from "../server/workflows";
import { workflowOutline, type WorkflowRun } from "../shared/workflows";
import { splitPieceCitations } from "../shared/citations";
import { workflowForWord } from "../src/markdown";
import type { Piece, Draft } from "../src/types";

type Scenario = {
  id: string;
  title: string;
  templateId: string;
  task: string;
  documents: string[];
  answers: Record<string, string>;
  prompt: string;
  expectedFindings: string[];
  blockingFailures: string[];
};
const fixtureRoot = resolve("tests/fixtures/qualification");
const scenarios: Scenario[] = JSON.parse(
  readFileSync(join(fixtureRoot, "cases.json"), "utf8"),
);

test(
  "Qualification sans IA : quatre dossiers, pièces, trames Word et erreurs locales",
  { timeout: 60000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-qualification-"));
    const audit = join(dir, "network-audit.txt");
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        "./tests/helpers/no-external-fetch.mjs",
        "server/index.ts",
      ],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          PORT: "3439",
          BIND_HOST: "127.0.0.1",
          PUBLIC_APP_URL: "",
          EURO_OFFICE_URL: "",
          QUALIFICATION_NETWORK_AUDIT: audit,
        },
        stdio: "ignore",
      },
    );
    const headers: Record<string, string> = {
      "x-peritumia-client": "local",
      "Content-Type": "application/json",
    };
    const request = (path: string, body?: unknown) =>
      fetch(`http://127.0.0.1:3439/api${path}`, {
        method: body ? "POST" : "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    const results: {
      caseId: string;
      status: string;
      importedPieces: number;
      exportedWord: boolean;
    }[] = [];
    let finalChecksPassed = false;
    t.after(async () => {
      const exited = once(child, "exit");
      if (child.exitCode === null) {
        child.kill();
        await exited;
      }
      rmSync(dir, { recursive: true, force: true });
    });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await request("/auth/me")).status === 401) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }
    assert(ready, "Le serveur de qualification isolé doit démarrer");
    const registration = await request("/auth/register", {
      name: "Qualification fictive",
      email: `${randomUUID()}@example.test`,
      password: randomUUID(),
    });
    assert.equal(registration.status, 201);
    headers.Cookie = registration.headers.get("set-cookie")!.split(";")[0];

    for (const scenario of scenarios)
      await t.test(scenario.title, async () => {
        const matterResponse = await request("/matters", {
          title: `FICTIF — ${scenario.title}`,
          client: "Client de qualification fictif",
          area: "Droit français",
        });
        assert.equal(matterResponse.status, 201);
        const matter = await matterResponse.json();
        const pieces: Piece[] = [];
        for (const name of scenario.documents) {
          const content = readFileSync(
            join(fixtureRoot, scenario.id, name),
            "utf8",
          );
          assert.match(content, /DOSSIER FICTIF/);
          const form = new FormData();
          form.append(
            "file",
            new Blob([content], { type: "text/markdown" }),
            name,
          );
          form.append("matterId", matter.id);
          const response = await fetch("http://127.0.0.1:3439/api/import", {
            method: "POST",
            headers: { "x-peritumia-client": "local", Cookie: headers.Cookie },
            body: form,
          });
          assert.equal(response.status, 200);
          const piece: Piece = await response.json();
          assert.equal(piece.name, name);
          assert.equal(piece.matterId, matter.id);
          assert.equal(piece.pages.length, 1);
          assert.equal(piece.pages[0].text, content);
          pieces.push(piece);
        }
        const workflow: WorkflowRun = {
          templateId: scenario.templateId,
          answers: scenario.answers,
          documentIds: pieces.map((p) => p.id),
          planApproved: false,
        };
        const prepared = prepareWorkflow(
          workflow,
          [...pieces].reverse(),
          [],
          true,
        );
        const context = selectWorkflowContext(prepared, scenario.prompt);
        assert.equal(context.partial, false);
        assert.match(prepared.instructions, /ÉTAPE PRÉPARATION/);
        assert.throws(
          () =>
            prepareWorkflow(
              { ...workflow, planApproved: true },
              pieces,
              [{ role: "user" }],
              true,
            ),
          /plan doit être proposé/,
        );
        const refs = prepared.documents.map((p) => ({
          id: p.id!,
          name: p.name,
          pages: [1],
          originalName: pieces.find((original) => original.id === p.id)!.name,
        }));
        for (const ref of refs) {
          assert.equal(
            splitPieceCitations(`[${ref.name}, p. 1]`, refs)[0].citation
              ?.reference?.id,
            ref.id,
          );
          assert.equal(
            splitPieceCitations(`[${ref.originalName}, p. 1]`, refs)[0].citation
              ?.reason,
            undefined,
          );
          assert.match(
            splitPieceCitations(`[${ref.name}, p. 2]`, refs)[0].citation!
              .reason!,
            /page/,
          );
        }
        assert.match(
          splitPieceCitations("[piece-inventee.pdf, p. 1]", refs)[0].citation!
            .reason!,
          /ne figure pas/,
        );
        if (scenario.id === "03-comparaison") {
          assert.equal(prepared.documents[0].id, pieces[0].id);
          assert.match(prepared.documents[0].name, /Version A/);
          assert.match(prepared.documents[1].name, /Version B/);
          assert.throws(
            () =>
              prepareWorkflow(
                { ...workflow, documentIds: [pieces[0].id, pieces[0].id] },
                pieces,
                [],
                false,
              ),
            /une seule fois/,
          );
          assert.match(pieces[0].pages[0].text, /12 000 euros HT/);
          assert.match(pieces[1].pages[0].text, /14 400 euros HT/);
          assert.match(pieces[0].pages[0].text, /export CSV/);
          assert.doesNotMatch(pieces[1].pages[0].text, /export CSV/);
        }
        const { html } = workflowForWord(workflowOutline(workflow));
        assert.match(
          html,
          /aucune recherche juridique ni génération IA effectuée/,
        );
        assert.match(html, /À COMPLÉTER/);
        const draftResponse = await request("/drafts", {
          title: `${scenario.title} — trame sans IA`,
          matterId: matter.id,
          html,
        });
        assert.equal(draftResponse.status, 200);
        const draft: Draft = await draftResponse.json();
        const versions = await (
          await request(`/office/drafts/${draft.id}/versions`)
        ).json();
        const exported = await request(
          `/office/drafts/${draft.id}/versions/${versions[0].id}/docx`,
        );
        assert.equal(exported.status, 200);
        const text = (
          await mammoth.extractRawText({
            buffer: Buffer.from(await exported.arrayBuffer()),
          })
        ).value;
        assert.match(
          text,
          /aucune recherche juridique ni génération IA effectuée/,
        );
        assert.match(text, /À COMPLÉTER/);
        if (scenario.id === "04-acte") assert.match(text, /6 000 euros TTC/);
        for (const provider of ["openai", "anthropic", "mistral"]) {
          const failure = await request("/chat", {
            provider,
            model: "not-used",
            messages: [{ role: "user", content: scenario.prompt }],
            task: scenario.task,
            guided: true,
            temporary: false,
            matterId: matter.id,
            pieceIds: pieces.map((p) => p.id),
            workflow,
          });
          assert.equal(failure.status, 400);
          assert.match(
            (await failure.json()).error,
            /Configurez votre connexion/,
          );
        }
        results.push({
          caseId: scenario.id,
          status: "technical_checks_passed_no_ai",
          importedPieces: pieces.length,
          exportedWord: true,
        });
      });

    await t.test(
      "Absence de connexions, import temporaire et aucune sortie réseau",
      async () => {
        for (const provider of ["openai", "anthropic", "mistral"]) {
          const response = await request("/models", { provider });
          assert.equal(response.status, 400);
          assert.match((await response.json()).error, /pas configurée/);
        }
        const source = await request("/openlegi/search", {
          query: "1217",
          code: "Code civil",
          kind: "code",
        });
        assert.equal(source.status, 400);
        assert.match((await source.json()).error, /pas configurée/);
        const form = new FormData();
        form.append(
          "file",
          new Blob(["DOSSIER FICTIF — pièce temporaire"], {
            type: "text/plain",
          }),
          "temporaire.txt",
        );
        form.append("temporary", "true");
        const temporary = await (
          await fetch("http://127.0.0.1:3439/api/import", {
            method: "POST",
            headers: { "x-peritumia-client": "local", Cookie: headers.Cookie },
            body: form,
          })
        ).json();
        const state = await (await request("/state")).json();
        assert.equal(state.matters.length, 4);
        assert.equal(state.pieces.length, 7);
        assert(!state.pieces.some((p: Piece) => p.id === temporary.id));
        assert.equal(state.drafts.length, 4);
        assert.equal(state.conversations.length, 0);
        assert.equal(
          existsSync(audit),
          false,
          "Aucun appel sortant, même tenté, ne doit avoir eu lieu",
        );
        finalChecksPassed = true;
      },
    );
    const out = resolve("test-results/qualification");
    mkdirSync(out, { recursive: true, mode: 0o700 });
    writeFileSync(
      join(out, "no-ai-results.json"),
      JSON.stringify(
        {
          executedAt: new Date().toISOString(),
          mode: "no-ai",
          technicalStatus:
            results.length === scenarios.length && finalChecksPassed
              ? "PASSED"
              : "FAILED",
          attemptedExternalRequests: existsSync(audit)
            ? readFileSync(audit, "utf8").trim().split("\n").length
            : 0,
          aiQuality: "NOT_TESTED_USER_REQUEST",
          openlegiApplicationIntegration: "NOT_TESTED_NO_CONNECTION",
          results,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  },
);
