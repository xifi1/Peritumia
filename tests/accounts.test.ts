import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, randomBytes, scryptSync } from "node:crypto";
import { createServer } from "node:http";
import { Document, Packer, Paragraph } from "docx";
import { testDatabase } from "./store-db";
import { mockCustomAI } from "./helpers/mock-custom-ai";
import { mockOpenlegi } from "./helpers/mock-openlegi";
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
test(
  "Comptes et cabinets : isolation, invitations, rôles, connexions partagées, révocation et persistance",
  { timeout: 45000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-accounts-"));
    const port = 3408,
      base = `http://127.0.0.1:${port}`;
    const pass = "accounts-test-password-123";
    const clockPath = join(dir, "test-clock");
    const openaiTrace = join(dir, "openai-test-trace");
    writeFileSync(clockPath, "0");
    const mock = await mockOpenlegi();
    const customAI = await mockCustomAI();
    mock.labels.set("personal-test-token", "Individuel");
    mock.labels.set("cabinet-test-token", "Cabinet");
    const word = await Packer.toBuffer(
      new Document({
        sections: [{ children: [new Paragraph("Document de test")] }],
      }),
    );
    let downloads = 0;
    const office = createServer((req, res) => {
      if (req.url === "/healthcheck") res.end("true");
      else {
        downloads++;
        res.end(word);
      }
    });
    await new Promise<void>((r) => office.listen(0, "127.0.0.1", r));
    writeFileSync(
      join(dir, "euro-office.json"),
      JSON.stringify({
        url: `http://127.0.0.1:${(office.address() as any).port}`,
        callbackBase: base,
        jwtSecret: "account-office-test-secret",
      }),
    );
    // Existing pilot data must migrate to the first user's personal space, not their cabinet.
    const legacyId = randomUUID();
    const seed = testDatabase(join(dir, "peritumia.sqlite"));
    seed.exec(
      "CREATE TABLE records(kind TEXT NOT NULL,id TEXT PRIMARY KEY,data TEXT NOT NULL)",
    );
    seed.prepare("INSERT INTO records VALUES(?,?,?)").run(
      "drafts",
      legacyId,
      JSON.stringify({
        id: legacyId,
        title: "Legacy confidential",
        html: "<p>Legacy</p>",
        matterId: "",
        updatedAt: new Date().toISOString(),
      }),
    );
    const legacyMatter = randomUUID();
    const legacyPiece = randomUUID();
    const insertLegacy = seed.prepare("INSERT INTO records VALUES(?,?,?)");
    insertLegacy.run(
      "matters",
      legacyMatter,
      JSON.stringify({
        id: legacyMatter,
        title: "Dossier pilote",
        visibility: "private",
      }),
    );
    insertLegacy.run(
      "pieces",
      legacyPiece,
      JSON.stringify({
        id: legacyPiece,
        matterId: legacyMatter,
        name: "ancienne.txt",
        pages: [{ number: 1, text: "Ancien contenu" }],
      }),
    );
    seed.close();
    let child: ChildProcess;
    type Client = { cookie?: string };
    const a: Client = {},
      b: Client = {},
      reader: Client = {},
      outside: Client = {};
    async function request(
      c: Client,
      path: string,
      body?: unknown,
      method = body === undefined ? "GET" : "POST",
    ) {
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers: {
          "x-peritumia-client": "local",
          "Content-Type": "application/json",
          ...(c.cookie ? { Cookie: c.cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const cookie = response.headers.get("set-cookie");
      if (cookie) c.cookie = cookie.split(";")[0];
      const text = await response.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
      return { status: response.status, data, text };
    }
    async function start() {
      child = spawn(
        process.execPath,
        [
          "--import",
          "tsx",
          "--import",
          "./tests/mock-provider.ts",
          "--import",
          "./tests/mock-clock.ts",
          "--import",
          "./tests/hold-async.ts",
          "server/index.ts",
        ],
        {
          env: {
            ...process.env,
            DATA_DIR: dir,
            TEST_CLOCK: clockPath,
            TEST_OPENAI_TRACE: openaiTrace,
            PORT: String(port),
          },
          stdio: "ignore",
        },
      );
      // Importing a large local corpus can contend for disk during API restarts.
      // Poll readiness for up to 30 seconds, without delaying a healthy start.
      for (let i = 0; i < 600; i++) {
        try {
          if ((await request({}, "/auth/me")).status === 401) return;
        } catch {}
        await delay(50);
      }
      throw Error("API not ready");
    }
    async function stop() {
      if (child?.exitCode === null) {
        child.kill();
        await new Promise((r) => child.once("exit", r));
      }
    }
    const signup = async (c: Client, email: string, extra = {}) => {
      const r = await request(c, "/auth/register", {
        name: email.split("@")[0],
        email,
        password: pass,
        ...extra,
      });
      assert.equal(r.status, 201, r.text);
      return r.data;
    };
    async function paused(kind: string) {
      for (let i = 0; i < 200; i++) {
        if (existsSync(join(dir, `paused-${kind}`))) return;
        await delay(10);
      }
      assert.fail(`Async ${kind} not paused`);
    }
    const state = async (c: Client) => (await request(c, "/state")).data;
    const switchTo = async (c: Client, id: string) => {
      const r = await request(c, "/account/workspace", { workspaceId: id });
      assert.equal(r.status, 200, r.text);
      return r.data;
    };
    try {
      await start();
      const claimPath = join(dir, "legacy-claim.key");
      assert.equal(statSync(claimPath).mode & 0o777, 0o600);
      assert.equal(
        (await request({}, "/auth/me")).data.legacyClaimRequired,
        true,
      );
      const registration = {
        name: "Essai",
        email: "premier@example.test",
        password: pass,
      };
      for (const weak of [
        "x".repeat(14),
        "MotDePasse123456",
        "1234567890123456789",
      ]) {
        const blocked = await request({}, "/auth/register", {
          ...registration,
          password: weak,
          setupToken: readFileSync(claimPath, "utf8").trim(),
        });
        assert.equal(blocked.status, 400);
      }
      for (const setupToken of ["", "incorrect"]) {
        assert.equal(
          (await request({}, "/auth/register", { ...registration, setupToken }))
            .status,
          403,
        );
      }
      const audit = testDatabase(join(dir, "peritumia.sqlite"), {
        readOnly: true,
      });
      assert.equal(
        audit
          .prepare("SELECT count(*) n FROM records WHERE workspace_id IS NULL")
          .get()!.n,
        3,
      );
      assert.equal(audit.prepare("SELECT count(*) n FROM users").get()!.n, 0);
      const claim = readFileSync(claimPath, "utf8").trim();
      assert.equal((await request({}, "/state")).status, 401);
      assert.equal(
        (await request({}, "/keys", { provider: "openai", key: "bad" })).status,
        401,
      );
      let admin = await signup(a, "admin@example.test", {
        kind: "team",
        workspaceName: "Cabinet A",
        setupToken: claim,
      });
      assert.equal(existsSync(claimPath), false);
      assert.equal(
        (
          await request({}, "/auth/register", {
            ...registration,
            setupToken: claim,
          })
        ).status,
        409,
      );
      assert.equal(
        audit
          .prepare("SELECT count(*) n FROM records WHERE workspace_id IS NULL")
          .get()!.n,
        0,
      );
      const team = admin.workspace.id,
        personal = admin.workspaces.find(
          (w: any) => w.kind === "individual",
        ).id;
      assert.equal((await request({}, "/account/onboarding")).status, 401);
      assert.deepEqual((await request(a, "/account/onboarding")).data, {
        step: 0,
        status: "active",
      });
      assert.equal(
        (
          await request(a, "/account/onboarding", {
            step: 3,
            status: "deferred",
          })
        ).status,
        200,
      );
      assert.equal(
        (await request(a, "/account/onboarding", { step: 8, status: "active" }))
          .status,
        400,
      );
      assert.equal(
        (
          await request(a, "/account/onboarding", {
            step: 1,
            status: "active",
            workspaceId: personal,
          })
        ).status,
        400,
      );
      assert.equal((await state(a)).drafts.length, 0);
      const pilotCopy = readdirSync(dir).find((n) =>
        n.startsWith("before-accounts-"),
      );
      assert.ok(pilotCopy);
      const encryptedCopy = readFileSync(join(dir, pilotCopy));
      assert.ok(encryptedCopy.length > 0);
      assert.equal(encryptedCopy.includes("SQLite format 3"), false);
      assert.equal(encryptedCopy.includes("Legacy confidential"), false);
      await switchTo(a, personal);
      assert.deepEqual((await request(a, "/account/onboarding")).data, {
        step: 0,
        status: "active",
      });
      assert.equal((await state(a)).drafts[0].id, legacyId);
      assert.equal(
        (await state(a)).pieces.find(
          (p: { id: string }) => p.id === legacyPiece,
        ).number,
        1,
      );
      await request(a, "/keys", {
        provider: "openai",
        key: "personal-test-key",
        scope: "team",
      });
      assert.equal(
        (await request(a, "/status")).data.keys.openai.personal,
        true,
      );
      await request(a, "/openlegi/config", {
        url: mock.url,
        token: "personal-test-token",
      });
      await request(a, "/keys", { provider: "ollama", baseUrl: customAI.url });
      assert.equal(
        (await request(a, "/status")).data.keys.ollama.personal,
        true,
      );
      await switchTo(a, team);
      assert.equal(
        (await request(a, "/models", { provider: "ollama" })).status,
        400,
        "No personal Ollama fallback",
      );
      assert.equal((await request(a, "/status")).data.keys.openai.team, false);
      assert.equal(
        (await request(a, "/status")).data.openlegi.configured,
        false,
      );
      assert.equal(
        (await request(a, "/models", { provider: "openai", scope: "personal" }))
          .status,
        400,
        "No fallback to personal key",
      );
      let inv = await request(a, "/account/invitations", {
        email: "editor@example.test",
        role: "editor",
      });
      assert.equal(inv.status, 201);
      const token = inv.data.token;
      const bob = await signup(b, "editor@example.test", { invitation: token });
      assert.equal(
        audit
          .prepare("SELECT email_verified_at FROM users WHERE id=?")
          .get(bob.user.id)!.email_verified_at,
        null,
      );
      audit.close();
      assert.equal(bob.workspace.id, team);
      assert.equal(
        (await request(b, "/account/invitations/accept", { token })).status,
        404,
        "Single use invitation",
      );
      inv = await request(a, "/account/invitations", {
        email: "reader@example.test",
        role: "reader",
      });
      const viewer = await signup(reader, "reader@example.test", {
        invitation: inv.data.token,
      });
      assert.equal(
        (
          await request(reader, "/account/onboarding", {
            step: 4,
            status: "completed",
          })
        ).status,
        200,
      );
      assert.deepEqual((await request(a, "/account/onboarding")).data, {
        step: 3,
        status: "deferred",
      });
      assert.deepEqual((await request(b, "/account/onboarding")).data, {
        step: 0,
        status: "active",
      });
      const other = await signup(outside, "outsider@example.test");
      inv = await request(a, "/account/invitations", {
        email: "not-you@example.test",
        role: "editor",
      });
      assert.equal(
        (
          await request(outside, "/account/invitations/accept", {
            token: inv.data.token,
          })
        ).status,
        403,
      );
      await request(
        a,
        `/account/invitations/${inv.data.id}`,
        undefined,
        "DELETE",
      );
      assert.equal(
        (await request({}, `/auth/invitation/${inv.data.token}`)).status,
        404,
      );
      inv = await request(a, "/account/invitations", {
        email: "expired@example.test",
        role: "editor",
      });
      const direct = testDatabase(join(dir, "peritumia.sqlite"));
      direct
        .prepare("UPDATE invitations SET expires=0 WHERE id=?")
        .run(inv.data.id);
      direct.close();
      assert.equal(
        (await request({}, `/auth/invitation/${inv.data.token}`)).status,
        404,
      );
      for (const c of [b, reader]) {
        assert.equal(
          (
            await request(c, "/keys", {
              provider: "openai",
              key: "overwritten",
              scope: "personal",
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await request(c, "/openlegi/config", {
              url: mock.url,
              token: "personal-test-token",
            })
          ).status,
          403,
        );
        assert.equal(
          (await request(c, "/openlegi/config", undefined, "DELETE")).status,
          403,
        );
        assert.equal(
          (
            await request(c, "/account/invitations", {
              email: "x@example.test",
              role: "admin",
            })
          ).status,
          403,
        );
      }
      await request(a, "/keys", {
        provider: "openai",
        key: "cabinet-test-key",
      });
      await request(a, "/openlegi/config", {
        url: mock.url,
        token: "cabinet-test-token",
      });
      for (const provider of ["ollama", "openwebui"] as const) {
        const config = {
          provider,
          baseUrl: customAI.url,
          ...(provider === "openwebui"
            ? { key: "cabinet-webui-fake-key" }
            : {}),
        };
        if (provider === "openwebui")
          assert.equal(
            (await request(a, "/keys", { provider, baseUrl: customAI.url }))
              .status,
            400,
          );
        assert.equal((await request(a, "/keys", config)).status, 200);
        for (const member of [b, reader]) {
          assert.equal((await request(member, "/keys", config)).status, 403);
          assert.equal(
            (await request(member, "/keys", { provider, remove: true })).status,
            403,
          );
          const info = await request(member, "/status");
          assert.equal(info.data.keys[provider].team, true);
          assert.deepEqual(info.data.connections, {});
          assert.ok(!info.text.includes("cabinet-webui-fake-key"));
          assert.equal(
            (
              await request(member, "/models", {
                provider,
                baseUrl: "https://ignored.example",
              })
            ).data.models[0].id,
            "local-test-model",
          );
          assert.equal(
            customAI.requests.at(-1)?.authorization,
            provider === "ollama" ? undefined : "Bearer cabinet-webui-fake-key",
          );
        }
        assert.equal(
          (await request(outside, "/models", { provider })).status,
          400,
        );
      }
      assert.equal(
        (
          await request(a, "/keys", {
            provider: "openwebui",
            baseUrl: customAI.url + "/changed",
          })
        ).status,
        400,
        "Existing secret must not follow a changed URL",
      );
      assert.equal(
        (
          await request(a, "/keys", {
            provider: "openwebui",
            baseUrl: customAI.url,
          })
        ).status,
        200,
      );
      assert.equal(
        (await request(a, "/status")).data.connections.openwebui.hasKey,
        true,
      );
      for (const c of [a, b, reader]) {
        const status = (await request(c, "/status")).data;
        assert.equal(status.credentialScope, "team");
        assert.equal(status.keys.openai.team, true);
        assert.equal(status.keys.openai.personal, false);
        assert.equal(
          (
            await request(c, "/models", {
              provider: "openai",
              scope: "personal",
            })
          ).data.models[0].id,
          "test-cabinet-model",
        );
        assert.match(
          (await request(c, "/openlegi/search", { query: "contrat" })).text,
          /Cabinet/,
        );
        assert.ok(!JSON.stringify(status).includes("cabinet-test-token"));
      }
      assert.equal(
        (await request(outside, "/status")).data.openlegi.configured,
        false,
      );
      async function sendReviewed(client: Client, body: object) {
        const p = await request(client, "/chat/preview", body);
        assert.equal(p.status, 200);
        return request(client, "/chat", {
          ...body,
          review: {
            digest: p.data.digest,
            aliases: [],
            edits: {},
            research: true,
          },
        });
      }
      const chat = {
        provider: "openai",
        scope: "personal",
        model: "personal-openlegi-test",
        task: "Recherche",
        guided: false,
        matterId: "",
        pieceIds: [],
        temporaryPieces: [],
        messages: [{ role: "user", content: "question" }],
        temporary: false,
      };
      // The editor can use their personal ChatGPT plan and the cabinet's API key
      // for the same conversation model. Exercise the real session, callback,
      // approval and inference routes together; only OpenAI is mocked.
      async function connectPlan() {
        const start = await fetch(base + "/api/openai/oauth/start", {
          method: "POST",
          headers: { "x-peritumia-client": "local", Cookie: b.cookie! },
        });
        assert.equal(start.status, 200);
        const authorization = new URL((await start.json()).url);
        const callback = new URL(
          authorization.searchParams.get("redirect_uri")!,
        );
        assert.equal(callback.origin, base);
        callback.search = new URLSearchParams({
          state: authorization.searchParams.get("state")!,
          client_id: "oaiapp_mock",
          // The simulated issuer signs this nonce in its ID token.
          code: authorization.searchParams.get("nonce")!,
        }).toString();
        const callbackCookie = start.headers
          .getSetCookie()
          .find((value) => value.startsWith("pt_openai_"));
        assert.ok(callbackCookie);
        const response = await fetch(callback, {
          headers: { Cookie: callbackCookie.split(";")[0] },
        });
        assert.equal(response.status, 200, await response.text());
      }
      await connectPlan();
      const billing = { ...chat, model: "billing-test", temporary: true };
      const plan = { ...billing, openaiAuthMode: "oauth" };
      const subscription = (await request(b, "/status")).data;
      assert.equal(subscription.openaiOAuth.connected, true);
      assert.equal(subscription.keys.openai.team, true);
      for (const [member, status] of [
        [a, 400],
        [reader, 403],
      ] as const) {
        assert.equal(
          (await request(member, "/status")).data.openaiOAuth.connected,
          false,
        );
        assert.equal((await request(member, "/models", plan)).status, status);
        assert.equal((await request(member, "/chat", plan)).status, status);
      }
      writeFileSync(openaiTrace, "");
      assert.equal(
        (await request(b, "/models", plan)).data.models[0].id,
        "model-for-subscriber",
      );
      assert.equal(
        (await request(b, "/models", billing)).data.models[0].id,
        "test-cabinet-model",
      );
      assert.match((await sendReviewed(b, plan)).text, /Réponse du forfait/);
      assert.match(
        (await sendReviewed(b, billing)).text,
        /Réponse de la clé cabinet/,
      );
      const limited = await sendReviewed(b, {
        ...plan,
        model: "limited-plan-test",
      });
      assert.match(limited.text, /limite d’usage ChatGPT/);
      assert.doesNotMatch(limited.text, /"type":"done"/);
      const { digest } = (await request(b, "/chat/preview", plan)).data;
      const confirmed = { digest, aliases: [], edits: {}, research: false };
      assert.equal(
        (await request(b, "/chat", { ...billing, review: confirmed })).status,
        409,
      );
      await connectPlan();
      assert.equal(
        (await request(b, "/chat", { ...plan, review: confirmed })).status,
        409,
      );
      const staleTab = {
        ...plan,
        openaiAccountId: subscription.openaiOAuth.accountId,
      };
      for (const path of ["/models", "/chat/preview", "/chat"]) {
        assert.equal((await request(b, path, staleTab)).status, 409);
      }
      assert.deepEqual(readFileSync(openaiTrace, "utf8").trim().split("\n"), [
        "models forfait",
        "models cabinet",
        "responses forfait",
        "responses cabinet",
        "responses forfait",
      ]);
      for (const path of ["/chat/preview", "/chat"]) {
        assert.equal(
          (await request(reader, path, { ...chat, temporary: true })).status,
          403,
        );
      }
      assert.match(
        (await sendReviewed(b, chat)).text,
        /Source simulée du Cabinet/,
        "Forged personal scope still uses cabinet MCP",
      );
      for (const provider of ["ollama", "openwebui"] as const) {
        const result = await sendReviewed(b, {
          ...chat,
          provider,
          model: "local-test-model",
          temporary: true,
        });
        assert.match(result.text, /Réponse IA simulée/);
        assert.equal(
          customAI.requests.at(-1)?.path,
          provider === "ollama"
            ? "/v1/chat/completions"
            : "/api/chat/completions",
        );
      }
      const shared = (
        await request(a, "/matters", {
          title: "Partagé",
          client: "Client",
          area: "Civil",
          visibility: "team",
        })
      ).data;
      const privateMatter = (
        await request(a, "/matters", {
          title: "Privé",
          client: "Client",
          area: "Civil",
          visibility: "private",
        })
      ).data;
      assert.deepEqual(
        (await state(b)).matters.map((m: any) => m.id),
        [shared.id],
      );
      assert.equal((await state(outside)).matters.length, 0);
      // A shared matter must remain accessible to its readers without
      // sending them the assistant's saved history via the initial state.
      assert.equal(
        (await sendReviewed(b, { ...chat, matterId: shared.id })).status,
        200,
      );
      for (const member of [a, b, reader]) {
        const snapshot = await state(member);
        assert.ok(
          snapshot.matters.some((m: { id: string }) => m.id === shared.id),
        );
        assert.equal(
          snapshot.conversations.some(
            (c: { matterId: string }) => c.matterId === shared.id,
          ),
          member !== reader,
          "Les échanges IA sont réservés aux membres autorisés à utiliser l’assistant",
        );
      }
      const original = (
        await request(a, "/drafts", {
          title: "Projet privé",
          html: "<p>Réserve interne</p>",
          matterId: privateMatter.id,
        })
      ).data;
      const versionsPath = `/office/drafts/${original.id}/versions`;
      const oldId = (await request(a, versionsPath)).data[0].id;
      await request(a, "/drafts", {
        ...original,
        html: "<p>Version relue</p>",
      });
      const head = (await request(a, versionsPath)).data[0].id;
      const note = {
        id: randomUUID(),
        source: {
          kind: "other",
          reference: "Référence",
          url: "https://example.test/avis",
        },
        applicableDate: "2026-01-01",
        officialCheckDate: "",
        conclusion: "Note de relecture privée",
      };
      assert.equal(
        (await request(a, `${versionsPath}/${head}/reviews`, note)).status,
        200,
      );
      assert.equal(
        (
          await request(a, "/drafts", {
            ...original,
            html: "<p>Version relue</p>",
            matterId: shared.id,
          })
        ).status,
        409,
      );
      const sharing = `/office/drafts/${original.id}/sharing`;
      const options = (await request(a, sharing + "?matterId=" + shared.id))
        .data;
      assert.equal(options.versions.length, 2);
      const copy = {
        requestId: randomUUID(),
        action: "copy",
        matterId: shared.id,
        expectedHead: head,
        expectedCount: 2,
        versionId: head,
      };
      assert.equal((await request(reader, sharing, copy)).status, 403);
      const copied = (await request(a, sharing, copy)).data;
      assert.ok(copied.id && copied.id !== original.id);
      assert.equal((await request(a, sharing, copy)).data.id, copied.id);
      // Reconstruct a document already moved on an earlier installation. Old
      // snapshots have their original matter but no explicit publication.
      const historical = (
        await request(a, "/drafts", {
          title: "Ancien projet",
          matterId: privateMatter.id,
          html: "<p>Extrait privé</p>",
        })
      ).data;
      const pastVersions = `/office/drafts/${historical.id}/versions`;
      const privateVersion = (await request(a, pastVersions)).data[0].id;
      const point = {
        id: randomUUID(),
        expected: 0,
        content: {
          clause: "Note privée",
          request: "",
          response: "",
          mandate: "Réserve privée",
          decision: "",
          status: "open",
          versionId: privateVersion,
          referenceId: "",
          excerpt: "Extrait privé",
        },
      };
      const negotiationPath = `/drafts/${historical.id}/negotiations`;
      assert.equal((await request(a, negotiationPath, point)).status, 200);
      const legacyDatabase = testDatabase(join(dir, "peritumia.sqlite"));
      legacyDatabase
        .prepare(
          "UPDATE records SET data=json_set(data,'$.matterId',?) WHERE id=?",
        )
        .run(shared.id, historical.id);
      legacyDatabase.close();
      const delivery = `/matters/${shared.id}/delivery`;
      const readerSources = (await request(reader, delivery)).data.sources;
      const currentDelivery = readerSources.find(
        (item: any) => item.id === historical.id,
      );
      assert.equal(currentDelivery.revision, "legacy-" + historical.updatedAt);
      assert.ok(!JSON.stringify(readerSources).includes(privateVersion));
      assert.equal(
        (
          await request(
            reader,
            delivery +
              "/files/" +
              historical.id +
              "?revision=" +
              currentDelivery.revision,
          )
        ).status,
        200,
      );
      const notePath = `/matters/${shared.id}/notes`;
      const reserve = {
        id: randomUUID(),
        expected: 0,
        content: {
          kind: "check",
          category: "Réserve de relecture",
          text: "Réserve confidentielle",
          resolved: false,
          source: {
            kind: "version",
            draftId: historical.id,
            versionId: privateVersion,
          },
        },
      };
      assert.equal((await request(a, notePath, reserve)).status, 200);
      assert.equal((await request(a, notePath)).data.length, 1);
      assert.deepEqual((await request(reader, notePath)).data, []);
      assert.equal(
        (
          await request(b, notePath, {
            ...reserve,
            expected: 1,
            content: { ...reserve.content, source: null },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await request(a, "/drafts", {
            ...historical,
            matterId: shared.id,
            html: "<p>Texte partageable</p>",
          })
        ).status,
        200,
      );
      assert.equal((await request(reader, pastVersions)).data.length, 1);
      assert.equal(
        (await request(reader, pastVersions + "/" + privateVersion + "/docx"))
          .status,
        404,
      );
      assert.deepEqual((await request(reader, negotiationPath)).data, []);
      assert.deepEqual(
        (await request(reader, negotiationPath + "/" + point.id + "/history"))
          .data,
        [],
      );
      assert.equal((await request(a, negotiationPath)).data.length, 1);
      await request(a, "/drafts/" + historical.id, undefined, "DELETE");
      const publicVersions = `/office/drafts/${copied.id}/versions`;
      const publishedVersions = (await request(reader, publicVersions)).data;
      assert.equal(publishedVersions.length, 1);
      const preview = (
        await request(reader, publicVersions + "/" + publishedVersions[0].id)
      ).data;
      assert.match(preview.text, /Version relue/);
      assert.deepEqual(preview.reviews, []);
      for (const path of [
        versionsPath,
        versionsPath + "/" + head,
        versionsPath + "/" + oldId + "/docx",
        publicVersions + "/" + oldId + "/docx",
      ])
        assert.equal((await request(reader, path)).status, 404);
      assert.equal(
        (
          await request(a, sharing, {
            ...copy,
            requestId: randomUUID(),
            action: "history",
            expectedCount: 1,
          })
        ).status,
        409,
      );
      const oldEditor = (
        await request(a, "/office/sessions", { draft: original, origin: base })
      ).data;
      assert.ok(oldEditor.sessionId);
      const move = { ...copy, requestId: randomUUID(), action: "history" };
      const moved = (await request(a, sharing, move)).data;
      assert.equal(moved.id, original.id);
      assert.equal(
        (await request(a, "/office/sessions/" + oldEditor.sessionId + "/state"))
          .status,
        410,
      );
      const newEditor = (
        await request(b, "/office/sessions", { draft: moved, origin: base })
      ).data;
      assert.ok(newEditor.sessionId);
      assert.equal((await request(a, sharing, move)).data.id, original.id);
      assert.equal(
        (await request(b, "/office/sessions/" + newEditor.sessionId + "/state"))
          .status,
        200,
      );
      assert.match(
        (await request(reader, versionsPath + "/" + oldId)).data.text,
        /Réserve interne/,
      );
      assert.equal(
        (await request(reader, versionsPath + "/" + head)).data.reviews[0]
          .conclusion,
        note.conclusion,
      );
      await request(a, "/drafts/" + original.id, undefined, "DELETE");
      await request(a, "/drafts/" + copied.id, undefined, "DELETE");
      const draft = (
        await request(b, "/drafts", {
          title: "Cabinet document",
          html: "<p>Shared text</p>",
          matterId: shared.id,
        })
      ).data;
      const loose = (
        await request(b, "/drafts", {
          title: "Personal work within team",
          html: "<p>Private</p>",
          matterId: "",
        })
      ).data;
      const form = new FormData();
      form.append("file", new Blob(["Test piece"]), "proof.txt");
      form.append("matterId", shared.id);
      const piece = await (
        await fetch(`${base}/api/import`, {
          method: "POST",
          headers: { "x-peritumia-client": "local", Cookie: b.cookie! },
          body: form,
        })
      ).json();
      assert.ok(piece.id);
      assert.equal(piece.number, 1);
      const registerPath = `/matters/${shared.id}/piece-register.docx`;
      const register = {
        items: [{ id: piece.id, label: "Pièce 1", number: 1, date: "" }],
      };
      assert.equal((await request(reader, registerPath, register)).status, 200);
      assert.equal(
        (await request(reader, registerPath, { items: [] })).status,
        400,
      );
      assert.equal(
        (await request(outside, registerPath, register)).status,
        404,
      );
      const editPiece = {
        label: "Justificatif",
        date: "",
        expected: { label: piece.name, date: "" },
      };
      for (const [client, status] of [
        [reader, 403],
        [outside, 404],
        [b, 200],
        [b, 409],
      ] as const) {
        assert.equal(
          (await request(client, `/pieces/${piece.id}`, editPiece, "PATCH"))
            .status,
          status,
        );
      }
      assert.equal((await state(reader)).drafts[0].id, draft.id);
      assert.equal(
        (await state(a)).drafts.some((d: any) => d.id === loose.id),
        false,
      );
      assert.equal(
        (
          await request(b, "/drafts", {
            title: "Forbidden",
            html: "",
            matterId: privateMatter.id,
          })
        ).status,
        404,
      );
      const versions = (
        await request(reader, `/office/drafts/${draft.id}/versions`)
      ).data;
      assert.equal(versions.length, 1);
      const reviewPath = `/office/drafts/${draft.id}/versions/${versions[0].id}`;
      const review = {
        id: randomUUID(),
        source: {
          kind: "other",
          reference: "Arrêt fictif",
          url: "https://example.test/decision/1",
        },
        applicableDate: "2022-01-01",
        officialCheckDate: "",
        conclusion: "Portée à préciser.",
      };
      for (const [client, status] of [
        [reader, 403],
        [outside, 404],
        [b, 200],
        [b, 200],
      ] as const) {
        assert.equal(
          (await request(client, reviewPath + "/reviews", review)).status,
          status,
        );
      }
      const viewed = (await request(reader, reviewPath)).data;
      assert.equal(viewed.reviews.length, 1);
      assert.equal(viewed.reviews[0].conclusion, review.conclusion);
      assert.equal(viewed.reviews[0].reviewerId, bob.user.id);
      for (const client of [reader, b])
        assert.equal(
          (await request(client, "/team-templates", {})).status,
          403,
        );
      const download = await request(
        reader,
        `/office/drafts/${draft.id}/versions/${versions[0].id}/docx`,
      );
      assert.equal(download.status, 200);
      for (const path of [
        `/office/drafts/${draft.id}/versions`,
        `/office/drafts/${draft.id}/versions/${versions[0].id}`,
        `/office/drafts/${draft.id}/versions/${versions[0].id}/docx`,
      ])
        assert.equal((await request(outside, path)).status, 404, path);
      assert.equal(
        (await request(outside, "/drafts", { ...draft, html: "hijacked" }))
          .status,
        404,
      );
      assert.equal(
        (await request(outside, `/drafts/${draft.id}`, undefined, "DELETE"))
          .status,
        404,
      );
      assert.equal(
        (await request(outside, `/matters/${shared.id}`, undefined, "DELETE"))
          .status,
        404,
      );
      assert.equal(
        (await request(outside, "/chat", { ...chat, pieceIds: [piece.id] }))
          .status,
        404,
      );
      for (const [path, body, method] of [
        ["/drafts", { ...draft, html: "forbidden" }, "POST"],
        [
          "/matters",
          { title: "Forbidden", client: "Client", area: "Civil" },
          "POST",
        ],
        [`/drafts/${draft.id}`, undefined, "DELETE"],
        [`/pieces/${piece.id}`, undefined, "DELETE"],
        [`/matters/${shared.id}`, undefined, "DELETE"],
        [
          `/office/drafts/${draft.id}/versions/${versions[0].id}/restore`,
          { expectedHead: versions[0].id },
          "POST",
        ],
      ] as const)
        assert.equal(
          (await request(reader, path, body, method)).status,
          403,
          path,
        );
      // A membership revocation during HTML-to-DOCX conversion must suppress the response.
      writeFileSync(join(dir, "hold-docx"), "1");
      const inFlightVersion = request(
        reader,
        `/office/drafts/${draft.id}/versions/${versions[0].id}/docx`,
      );
      await paused("docx");
      await request(
        a,
        `/account/members/${viewer.user.id}`,
        { role: "editor" },
        "PATCH",
      );
      writeFileSync(join(dir, "release-docx"), "1");
      assert.equal(
        (await inFlightVersion).status,
        401,
        "Recheck permissions before returning converted document",
      );
      await request(
        a,
        `/account/members/${viewer.user.id}`,
        { role: "reader" },
        "PATCH",
      );
      const editorSession = (
        await request(b, "/office/sessions", { draft, origin: base })
      ).data;
      assert.ok(editorSession.sessionId);
      assert.equal(editorSession.config.editorConfig.mode, "edit");
      const viewSession = (
        await request(reader, "/office/sessions", { draft, origin: base })
      ).data;
      assert.equal(viewSession.config.editorConfig.mode, "view");
      assert.equal(viewSession.config.document.permissions.edit, false);
      assert.equal(
        (
          await request(
            reader,
            `/office/sessions/${viewSession.sessionId}/save`,
            { draft, url: "http://example.test" },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            outside,
            `/office/sessions/${editorSession.sessionId}/state`,
          )
        ).status,
        404,
      );
      assert.equal(
        (await request(outside, "/office/sessions", { draft, origin: base }))
          .status,
        404,
      );
      assert.equal(
        (await fetch(editorSession.config.document.url)).status,
        200,
      );
      const ownDraft = (
        await request(outside, "/drafts", {
          title: "Other space",
          matterId: "",
          html: "<p>Own text</p>",
        })
      ).data;
      const ownOffice = (
        await request(outside, "/office/sessions", {
          draft: ownDraft,
          origin: base,
        })
      ).data;
      const cacheBase = `http://127.0.0.1:${(office.address() as any).port}/cache/files/data/`;
      const before = downloads;
      for (const suffix of [
        editorSession.config.document.key + "_1/test.docx",
        ownOffice.config.document.key + "X/test.docx",
        ownOffice.config.document.key + "_1/%2f..%2fother/test.docx",
        ownOffice.config.document.key + "_1/%252e%252e/test.docx",
      ]) {
        assert.equal(
          (
            await request(
              outside,
              `/office/sessions/${ownOffice.sessionId}/export`,
              { url: cacheBase + suffix, format: "docx" },
            )
          ).status,
          403,
          "Export only the authorized session cache",
        );
      }
      assert.equal(
        (
          await request(
            outside,
            `/office/sessions/${ownOffice.sessionId}/save`,
            {
              draft: ownDraft,
              url:
                cacheBase + editorSession.config.document.key + "_1/test.docx",
            },
          )
        ).status,
        403,
      );
      assert.equal(
        downloads,
        before,
        "Foreign cache URLs rejected before network access",
      );
      assert.equal(
        (
          await request(
            outside,
            `/office/sessions/${ownOffice.sessionId}/export`,
            {
              url: cacheBase + ownOffice.config.document.key + "_1/test.docx",
              format: "docx",
            },
          )
        ).status,
        200,
      );
      // Same document, distinct sessions: an old editor cannot overwrite a newer save.
      const competing = (
        await request(a, "/office/sessions", { draft, origin: base })
      ).data;
      assert.equal(
        (
          await request(b, `/office/sessions/${editorSession.sessionId}/save`, {
            draft,
            url: cacheBase + editorSession.config.document.key + "_1/test.docx",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await request(a, `/office/sessions/${competing.sessionId}/save`, {
            draft,
            url: cacheBase + competing.config.document.key + "_1/test.docx",
          })
        ).status,
        409,
      );
      await request(
        a,
        `/account/members/${bob.user.id}`,
        { role: "reader" },
        "PATCH",
      );
      assert.equal(
        (await request(b, "/status")).data.openaiOAuth.connected,
        false,
      );
      assert.equal((await request(b, "/models", plan)).status, 403);
      await request(
        a,
        `/account/members/${bob.user.id}`,
        { role: "editor" },
        "PATCH",
      );
      assert.equal(
        (await request(b, "/status")).data.openaiOAuth.connected,
        false,
      );
      assert.equal((await request(b, "/models", plan)).status, 400);
      assert.equal(
        (await fetch(editorSession.config.document.url)).status,
        410,
        "Role change revokes office capability",
      );
      await request(
        a,
        `/account/members/${bob.user.id}`,
        { role: "reader" },
        "PATCH",
      );
      const downgraded = (
        await request(b, "/office/sessions", { draft, origin: base })
      ).data;
      assert.equal(downgraded.config.editorConfig.mode, "view");
      assert.notEqual(downgraded.sessionId, editorSession.sessionId);
      // Only attributable grants in this workspace are retired. Older simple
      // links are explicitly left for review, never assigned to a guessed owner.
      {
        const departure = testDatabase(join(dir, "peritumia.sqlite"));
        const linkRecord = departure.prepare(
          "INSERT INTO client_deposit_links(id,matter_id,token_hash,provider,expires_at,issued_by) VALUES(?,?,?,?,?,?)",
        );
        const future = Date.now() + 86400000;
        linkRecord.run(
          "by-bob",
          shared.id,
          randomUUID(),
          "Fictif",
          new Date(future).toISOString(),
          bob.user.id,
        );
        linkRecord.run(
          "by-admin",
          shared.id,
          randomUUID(),
          "Fictif",
          new Date(future).toISOString(),
          admin.user.id,
        );
        linkRecord.run(
          "legacy",
          shared.id,
          randomUUID(),
          "Fictif",
          new Date(future).toISOString(),
          null,
        );
        departure
          .prepare("INSERT INTO calendar_links VALUES(?,?,?,?)")
          .run(team, bob.user.id, randomUUID(), future);
        departure
          .prepare(
            "INSERT INTO invitations(id,workspace_id,email,role,token_hash,expires,issued_by) VALUES(?,?,?,?,?,?,?)",
          )
          .run(
            "by-bob",
            team,
            "future@example.test",
            "editor",
            randomUUID(),
            future,
            bob.user.id,
          );
        const review = `/account/members/${bob.user.id}/departure`;
        assert.equal((await request(b, review)).status, 403);
        assert.equal((await request(outside, review)).status, 404);
        const preview = (await request(a, review)).data;
        assert.deepEqual(preview, {
          links: 1,
          calendars: 1,
          invitations: 1,
          documents: 2,
        });
        assert.equal(
          (
            await request(
              a,
              `/account/members/${bob.user.id}`,
              undefined,
              "DELETE",
            )
          ).status,
          200,
        );
        assert.equal((await request(a, review)).status, 404);
        assert.equal(
          departure
            .prepare(
              "SELECT count(*) n FROM calendar_links WHERE workspace_id=? AND user_id=?",
            )
            .get(team, bob.user.id)!.n,
          0,
        );
        assert.equal(
          departure
            .prepare("SELECT count(*) n FROM invitations WHERE id='by-bob'")
            .get()!.n,
          0,
        );
        assert.deepEqual(
          departure
            .prepare(
              "SELECT id FROM client_deposit_links WHERE revoked=1 AND matter_id=?",
            )
            .all(shared.id)
            .map((r) => r.id),
          ["by-bob"],
        );
        assert.equal(
          departure
            .prepare("SELECT count(*) n FROM records WHERE id IN (?,?,?)")
            .get(piece.id, draft.id, loose.id)!.n,
          3,
        );
        departure.close();
      }
      assert.equal((await request(b, "/state")).status, 401);
      assert.equal((await fetch(downgraded.config.document.url)).status, 410);
      assert.equal(
        (
          await request(
            a,
            `/account/members/${admin.user.id}`,
            { role: "reader" },
            "PATCH",
          )
        ).status,
        400,
        "Last admin preserved",
      );
      assert.equal(
        (
          await request(
            a,
            `/account/members/${admin.user.id}`,
            undefined,
            "DELETE",
          )
        ).status,
        400,
      );
      const second: Client = {};
      assert.equal(
        (
          await request(second, "/auth/login", {
            email: "admin@example.test",
            password: pass,
          })
        ).status,
        200,
      );
      const replay = { cookie: second.cookie };
      await request(second, "/auth/logout", {});
      assert.equal((await request(replay, "/state")).status, 401);
      await request(second, "/auth/login", {
        email: "admin@example.test",
        password: pass,
      });
      writeFileSync(join(dir, "hold-kdf"), "1");
      const racingLogin = request({}, "/auth/login", {
        email: "admin@example.test",
        password: pass,
      });
      await paused("kdf");
      await request(a, "/account/password", {
        currentPassword: pass,
        password: pass + "-new",
      });
      writeFileSync(join(dir, "release-kdf"), "1");
      assert.equal(
        (await racingLogin).status,
        401,
        "Old password cannot create a new session after a password change",
      );
      assert.equal((await request(second, "/state")).status, 401);
      assert.equal(
        (
          await request({}, "/auth/login", {
            email: "admin@example.test",
            password: pass,
          })
        ).status,
        401,
      );
      // Disconnect while validation is pending must not resurrect credentials.
      mock.holdNextList();
      const pending = request(a, "/openlegi/config", {
        url: mock.url,
        token: "personal-test-token",
      });
      for (let i = 0; i < 100 && !mock.heldCount(); i++) await delay(10);
      assert.ok(
        mock.heldCount(),
        !mock.heldCount() ? (await pending).text : "",
      );
      await request(a, "/openlegi/config", undefined, "DELETE");
      mock.release();
      assert.equal((await pending).status, 409);
      assert.equal(
        (await request(a, "/status")).data.openlegi.configured,
        false,
      );
      await request(a, "/openlegi/config", {
        url: mock.url,
        token: "cabinet-test-token",
      });
      await stop();
      // Simulate a pre-upgrade account. Successful login must migrate it without
      // asking for a reset, and without altering passwords on failed attempts.
      const migrationSeed = testDatabase(join(dir, "peritumia.sqlite"));
      const salt = randomBytes(16).toString("hex");
      const legacy =
        salt +
        ":" +
        scryptSync(pass + "-new", salt, 64, {
          N: 32768,
          r: 8,
          p: 1,
          maxmem: 64 * 1024 * 1024,
        }).toString("hex");
      migrationSeed
        .prepare("UPDATE users SET password=? WHERE email=?")
        .run(legacy, "admin@example.test");
      migrationSeed.close();
      await start();
      assert.equal(
        (await request(a, "/state")).status,
        401,
        "Restart revokes sessions",
      );
      assert.equal(
        (
          await request(a, "/auth/login", {
            email: "admin@example.test",
            password: pass + "-new",
          })
        ).status,
        200,
      );
      const migrated = testDatabase(join(dir, "peritumia.sqlite"), {
        readOnly: true,
      });
      const encoded = String(
        migrated
          .prepare("SELECT password FROM users WHERE email=?")
          .get("admin@example.test")?.password,
      );
      migrated.close();
      assert.match(encoded, /^scrypt-v2:32768:8:3:[a-f0-9]{32}:[a-f0-9]{128}$/);
      assert.notEqual(encoded, legacy);
      assert.equal((await request(a, "/status")).data.keys.openai.team, true);
      assert.equal((await request(a, "/status")).data.keys.ollama.team, true);
      assert.equal(
        (await request(a, "/models", { provider: "openwebui" })).status,
        200,
      );
      assert.equal(
        customAI.requests.at(-1)?.authorization,
        "Bearer cabinet-webui-fake-key",
      );
      assert.equal(
        (await request(a, "/keys", { provider: "openwebui", remove: true }))
          .status,
        200,
      );
      assert.equal(
        (await request(a, "/models", { provider: "openwebui" })).status,
        400,
      );
      assert.deepEqual((await request(a, "/account/onboarding")).data, {
        step: 3,
        status: "deferred",
      });
      assert.match(
        (await request(a, "/openlegi/search", { query: "contrat" })).text,
        /Cabinet/,
        "Encrypted MCP survives restart",
      );
      await switchTo(a, personal);
      assert.equal((await state(a)).drafts[0].id, legacyId);
      assert.match(
        (await request(a, "/openlegi/search", { query: "contrat" })).text,
        /Individuel/,
      );
      assert.equal(
        (
          await request(outside, "/auth/login", {
            email: "outsider@example.test",
            password: pass,
          })
        ).status,
        200,
      );
      assert.equal(
        (await request(outside, "/account/workspace", { workspaceId: team }))
          .status,
        404,
      );
      const origin = (await request(outside, "/auth/me")).data;
      const teamDraft = {
        userId: origin.user.id,
        workspaceId: origin.workspace.id,
        matterId: "",
        key: "account-new-team",
      };
      const proposed = await request(outside, "/input-drafts", {
        ...teamDraft,
        revision: 0,
        values: { teamName: "Cabinet fictif" },
      });
      assert.equal(proposed.status, 200);
      const createTeam = (revision: number) =>
        request(outside, "/account/teams", {
          name: "Cabinet fictif",
          inputDraft: { ...teamDraft, revision },
        });
      assert.equal((await createTeam(0)).status, 409);
      const newCabinet = await createTeam(proposed.data.revision);
      assert.equal(newCabinet.status, 200, newCabinet.text);
      assert.equal(
        newCabinet.data.workspaces.length,
        origin.workspaces.length + 1,
      );
      await switchTo(outside, origin.workspace.id);
      const consumed = await request(
        outside,
        "/input-drafts?" + new URLSearchParams(teamDraft),
      );
      assert.deepEqual(consumed.data, {
        revision: proposed.data.revision + 1,
        values: null,
      });
      writeFileSync(clockPath, String(3 * 3600000));
      assert.equal((await request(a, "/auth/me")).status, 200);
      assert.equal((await request(a, "/state")).status, 200);
      assert.equal(
        (await request(outside, "/account/activity", {})).status,
        200,
      );
      writeFileSync(clockPath, String(4 * 3600000 + 1));
      assert.equal(
        (await request(a, "/state")).status,
        401,
        "Inactivity expires session",
      );
      assert.equal((await request(outside, "/auth/me")).status, 200);
      for (const hours of [6, 9, 11]) {
        writeFileSync(clockPath, String(hours * 3600000));
        assert.equal(
          (await request(outside, "/account/activity", {})).status,
          200,
        );
      }
      writeFileSync(clockPath, String(12 * 3600000 + 1));
      assert.equal(
        (await request(outside, "/account/activity", {})).status,
        401,
      );
      writeFileSync(clockPath, "0");
      const sql = testDatabase(join(dir, "peritumia.sqlite"));
      const user = sql.prepare("SELECT password FROM users LIMIT 1").get();
      assert.ok(user && !String(user.password).includes(pass));
      sql.close();
      for (const name of readdirSync(dir)) {
        const bytes = readFileSync(join(dir, name));
        for (const value of [
          pass,
          "personal-test-key",
          "cabinet-test-key",
          "fake-chatgpt-access",
          "mock-refresh-token",
          "cabinet-webui-fake-key",
          "personal-test-token",
          "cabinet-test-token",
        ])
          assert.ok(
            !bytes.includes(Buffer.from(value)),
            `${name} contains plaintext credential`,
          );
      }
    } finally {
      mock.release();
      await stop();
      await mock.close();
      await customAI.close();
      await new Promise<void>((r) => office.close(() => r()));
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
