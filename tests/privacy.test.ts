import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test(
  "Conversation complète: sauvegarde normale, aucune sauvegarde temporaire, clé absente du disque",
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
          const r = await request("/status");
          if (r.ok) {
            headers.Cookie = r.headers.get("set-cookie")!.split(";")[0];
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 60));
      }
      assert.ok(ready, "Isolated API starts");
      const fakeKey = "test-private-key-not-for-real-api";
      await request("/keys", {
        provider: "openai",
        scope: "personal",
        key: fakeKey,
      });
      const body = {
        provider: "openai",
        scope: "personal",
        model: "test-model",
        task: "Test",
        guided: false,
        matterId: "",
        pieceIds: [],
        temporaryPieces: [],
        messages: [{ role: "user", content: "QUESTION CONSERVEE" }],
        temporary: false,
      };
      const saved = await request("/chat", body);
      const events = (await saved.text())
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s));
      assert.equal(events.at(-1).type, "done");
      assert.ok(events.at(-1).conversationId);
      const state1 = await (await request("/state")).json();
      assert.equal(state1.conversations.length, 1);
      assert.equal(state1.conversations[0].messages.length, 2);
      const temp = await request("/chat", {
        ...body,
        temporary: true,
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
