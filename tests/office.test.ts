import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { Document, Packer, Paragraph } from "docx";
import mammoth from "mammoth";

test(
  "Euro-Office: Word natif, sauvegarde explicite, temporaire, JWT, SSRF et suppression",
  { timeout: 30000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-office-"));
    const secret = "test-only-secret-for-isolated-office-integration";
    const buffer = await Packer.toBuffer(
      new Document({
        sections: [
          {
            children: [new Paragraph("Texte réellement enregistré dans Word.")],
          },
        ],
      }),
    );
    let downloads = 0;
    const documentServer = createServer((req, res) => {
      if (req.url === "/healthcheck") return void res.end("true");
      if (req.url === "/cache/files/test.docx") {
        downloads++;
        return void res.end(buffer);
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => documentServer.listen(3410, "127.0.0.1", r));
    writeFileSync(
      join(dir, "euro-office.json"),
      JSON.stringify({
        url: "http://127.0.0.1:3410",
        callbackBase: "http://127.0.0.1:3403",
        jwtSecret: secret,
      }),
    );
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "server/index.ts"],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          PORT: "3403",
          OPENLEGI_URL: "",
          OPENLEGI_TOKEN: "",
        },
        stdio: "ignore",
      },
    );
    const base = "http://127.0.0.1:3403";
    const request = (path: string, data?: unknown, method?: string) =>
      fetch(base + "/api" + path, {
        method: method || (data ? "POST" : "GET"),
        headers: {
          "x-peritumia-client": "local",
          "Content-Type": "application/json",
        },
        body: data ? JSON.stringify(data) : undefined,
      });
    const state = async () => (await request("/state")).json();
    try {
      for (let i = 0; i < 100; i++) {
        try {
          if ((await request("/status")).ok) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 70));
      }
      const draft = await (
        await request("/drafts", {
          title: "Migration",
          matterId: "",
          html: "<h1>Titre initial</h1><p>Du <strong>gras</strong> et une liste.</p><ul><li>Élément conservé</li></ul>",
        })
      ).json();
      const opened = await (
        await request("/office/sessions", { draft, origin: base })
      ).json();
      assert.ok(opened.config?.token);
      assert.equal(opened.jwtSecret, undefined);
      const doc = jwt.verify(opened.config.token, secret, {
        algorithms: ["HS256"],
      }) as any;
      const migrated = Buffer.from(
        await (await fetch(doc.document.url)).arrayBuffer(),
      );
      assert.match(
        (await mammoth.extractRawText({ buffer: migrated })).value,
        /Élément conservé/,
      );
      assert.equal(
        (await fetch(doc.document.url.replace(opened.channel, "invalid")))
          .status,
        403,
      );
      const callback = (payload: any, token = jwt.sign(payload, secret)) =>
        fetch(doc.editorConfig.callbackUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, token }),
        });
      assert.equal(
        (await callback({ key: doc.document.key, status: 1 }, "forged")).status,
        400,
      );
      const bad = await request(`/office/sessions/${opened.sessionId}/save`, {
        draft,
        url: "http://127.0.0.1:3410/private",
      });
      assert.equal(bad.status, 400);
      assert.equal(downloads, 0);
      const saved = await (
        await request(`/office/sessions/${opened.sessionId}/save`, {
          draft: { ...draft, title: "Document Word" },
          url: "http://127.0.0.1:3410/cache/files/test.docx",
        })
      ).json();
      assert.match(saved.html, /Texte réellement enregistré/);
      await callback({ key: doc.document.key, status: 4 });
      const reopened = await (
        await request("/office/sessions", { draft: saved, origin: base })
      ).json();
      const actual = Buffer.from(
        await (await fetch(reopened.config.document.url)).arrayBuffer(),
      );
      assert.deepEqual(actual, buffer, "DOCX is preserved byte for byte");
      const transient = { ...draft, id: randomUUID(), title: "Temporaire" };
      const temp = await (
        await request("/office/sessions", { draft: transient, origin: base })
      ).json();
      const data = {
        key: temp.config.document.key,
        status: 6,
        forcesavetype: 1,
        url: "http://127.0.0.1:3410/cache/files/test.docx",
      };
      const cb = await fetch(temp.config.editorConfig.callbackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          token: jwt.sign({ payload: data }, secret),
        }),
      });
      assert.equal(cb.status, 200);
      assert.equal(
        (await state()).drafts.some((d: any) => d.id === transient.id),
        false,
        "Native save keeps temporary documents out of the database",
      );
      const explicit = await request(
        `/office/sessions/${temp.sessionId}/save`,
        { draft: transient, url: data.url },
      );
      assert.equal(explicit.status, 200);
      assert.equal(
        (await state()).drafts.some((d: any) => d.id === transient.id),
        true,
      );
      await request(`/drafts/${draft.id}`, undefined, "DELETE");
      assert.equal((await fetch(reopened.config.document.url)).status, 410);
      assert.equal(
        (
          await request(`/office/sessions/${reopened.sessionId}/save`, {
            draft: saved,
            url: data.url,
          })
        ).status,
        410,
      );
    } finally {
      child.kill();
      await new Promise<void>((r) => child.once("exit", () => r()));
      await new Promise<void>((r) => documentServer.close(() => r()));
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
