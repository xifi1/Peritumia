import { testDatabase } from "./store-db";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { Document, Header, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import mammoth from "mammoth";

test(
  "Euro-Office: Word natif, sauvegarde explicite, temporaire, JWT, SSRF et suppression",
  { timeout: 30000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-office-"));
    const clockPath = join(dir, "test-clock");
    writeFileSync(clockPath, "0");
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
    let cabinetWord: Buffer | undefined;
    let releaseSlow: (() => void) | undefined;
    let slowStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      slowStarted = resolve;
    });
    const documentServer = createServer((req, res) => {
      if (req.url?.endsWith("/slow.docx")) {
        releaseSlow = () => res.end(buffer);
        slowStarted?.();
        return;
      }
      if (req.url === "/healthcheck") return void res.end("true");
      if (req.url?.endsWith("/cabinet.docx") && cabinetWord)
        return void res.end(cabinetWord);
      if (req.url?.endsWith("/test.docx")) {
        downloads++;
        return void res.end(buffer);
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => documentServer.listen(3410, "127.0.0.1", r));
    writeFileSync(
      join(dir, "euro-office.json"),
      JSON.stringify({
        url: "http://127.0.0.1:3419",
        internalUrl: "http://127.0.0.1:3410",
        callbackBase: "http://127.0.0.1:3403",
        jwtSecret: secret,
      }),
    );
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        "./tests/mock-clock.ts",
        "server/index.ts",
      ],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          TEST_CLOCK: clockPath,
          PORT: "3403",
          OPENLEGI_URL: "",
          OPENLEGI_TOKEN: "",
        },
        stdio: "ignore",
      },
    );
    const base = "http://127.0.0.1:3403";
    let cookie = "";
    const request = (
      path: string,
      data?: unknown,
      method?: string,
      sessionCookie = cookie,
    ) =>
      fetch(base + "/api" + path, {
        method: method || (data ? "POST" : "GET"),
        headers: {
          Cookie: sessionCookie,
          "x-peritumia-client": "local",
          "Content-Type": "application/json",
        },
        body: data ? JSON.stringify(data) : undefined,
      });
    const state = async () => (await request("/state")).json();
    try {
      for (let i = 0; i < 100; i++) {
        try {
          if ((await request("/auth/me")).status === 401) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 70));
      }
      const registration = await request("/auth/register", {
        name: "Office",
        email: "office@example.test",
        password: "test-password-office-123",
      });
      cookie = registration.headers.get("set-cookie")!.split(";")[0];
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
      const translations = new URL(
        "translations/",
        doc.editorConfig.plugins.pluginsData[0],
      );
      await t.test(
        "L’extension Word charge son catalogue et son dictionnaire français dans la session",
        async () => {
          for (const [file, expected] of [
            ["langs.json", ["fr-FR"]],
            ["fr-FR.json", {}],
          ] as const) {
            const url = new URL(file, translations);
            const response = await fetch(url);
            assert.equal(response.status, 200, file);
            assert.match(
              response.headers.get("content-type") || "",
              /^application\/json\b/,
            );
            assert.equal(response.headers.get("cache-control"), "no-store");
            assert.equal(
              response.headers.get("access-control-allow-origin"),
              "http://127.0.0.1:3419",
            );
            assert.deepEqual(await response.json(), expected);
            assert.equal(
              (await fetch(url.href.replace(opened.channel, "invalid"))).status,
              403,
            );
          }
        },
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
      const saveFolder = opened.config.document.key + "_" + "19af".repeat(16);
      const saved = await (
        await request(`/office/sessions/${opened.sessionId}/save`, {
          draft: { ...draft, title: "Document Word" },
          url: `http://127.0.0.1:3410/cache/files/data/${saveFolder}/test.docx`,
        })
      ).json();
      assert.match(saved.html, /Texte réellement enregistré/);
      const exported = await request(`/office/sessions/${opened.sessionId}/export`, {
        url: `http://127.0.0.1:3419/cache/files/data/${saveFolder}/test.docx`,
        format: "docx",
      });
      assert.equal(exported.status, 200);
      assert.deepEqual(Buffer.from(await exported.arrayBuffer()), buffer);
      await request(`/office/sessions/${opened.sessionId}/save`, {
        draft: saved,
        url: `http://127.0.0.1:3419/cache/files/data/${opened.config.document.key}_1/test.docx`,
      });
      assert.equal(
        (await (await request(`/office/drafts/${draft.id}/versions`)).json())
          .length,
        2,
        "Unchanged saves do not create duplicate versions",
      );
      assert.equal(
        (await callback({ key: doc.document.key, status: 4 })).status,
        200,
      );
      assert.equal((await fetch(doc.document.url)).status, 410);
      assert.equal(
        (await fetch(new URL("fr-FR.json", translations))).status,
        410,
      );
      assert.equal(
        (await request(`/office/sessions/${opened.sessionId}/state`)).status,
        410,
      );
      // Office can repeat its signed terminal notification after losing the ACK.
      assert.equal(
        (await callback({ key: doc.document.key, status: 4 })).status,
        200,
      );
      assert.equal((await fetch(doc.document.url)).status, 410);
      const reopened = await (
        await request("/office/sessions", { draft: saved, origin: base })
      ).json();
      const actual = Buffer.from(
        await (await fetch(reopened.config.document.url)).arrayBuffer(),
      );
      assert.deepEqual(actual, buffer, "DOCX is preserved byte for byte");
      const versions = await (
        await request(`/office/drafts/${draft.id}/versions`)
      ).json();
      assert.equal(versions.length, 2);
      assert.equal(versions[0].number, 2);
      assert.equal(versions[0].base64, undefined);
      assert.equal(versions[0].draft, undefined);
      const oldVersion = versions[1];
      const versionDocx = Buffer.from(
        await (
          await request(
            `/office/drafts/${draft.id}/versions/${versions[0].id}/docx`,
          )
        ).arrayBuffer(),
      );
      assert.deepEqual(versionDocx, buffer);
      const preview = await (
        await request(`/office/drafts/${draft.id}/versions/${oldVersion.id}`)
      ).json();
      assert.match(preview.text, /Titre initial/);
      const saving = request(`/office/sessions/${reopened.sessionId}/save`, {
        draft: saved,
        url: `http://127.0.0.1:3410/cache/files/data/${reopened.config.document.key}_1/slow.docx`,
      });
      await started;
      const restoredResponse = await request(
        `/office/drafts/${draft.id}/versions/${oldVersion.id}/restore`,
        { expectedHead: versions[0].id },
      );
      assert.equal(restoredResponse.status, 200);
      const restored = await restoredResponse.json();
      releaseSlow?.();
      assert.equal(
        (await saving).status,
        410,
        "An in-flight old save cannot overwrite restored content",
      );
      assert.match(
        (await state()).drafts.find((d: any) => d.id === draft.id).html,
        /Titre initial/,
      );
      assert.equal((await fetch(reopened.config.document.url)).status, 410);
      const afterRestore = await (
        await request(`/office/drafts/${draft.id}/versions`)
      ).json();
      assert.equal(afterRestore.length, 3);
      assert.equal(afterRestore[0].restoredFrom, oldVersion.id);
      assert.equal(
        (
          await request(
            `/office/drafts/${draft.id}/versions/${versions[0].id}/restore`,
            { expectedHead: versions[0].id },
          )
        ).status,
        409,
      );
      const restoredSession = await (
        await request("/office/sessions", { draft: restored, origin: base })
      ).json();
      const restoredBinary = Buffer.from(
        await (await fetch(restoredSession.config.document.url)).arrayBuffer(),
      );
      assert.match(
        (await mammoth.extractRawText({ buffer: restoredBinary })).value,
        /Titre initial/,
      );
      const nativeRestored = await (
        await request(
          `/office/drafts/${draft.id}/versions/${versions[0].id}/restore`,
          { expectedHead: afterRestore[0].id },
        )
      ).json();
      const nativeSession = await (
        await request("/office/sessions", {
          draft: nativeRestored,
          origin: base,
        })
      ).json();
      assert.deepEqual(
        Buffer.from(
          await (await fetch(nativeSession.config.document.url)).arrayBuffer(),
        ),
        buffer,
        "Restoring a native Word version preserves its exact bytes",
      );
      const transient = { ...draft, id: randomUUID(), title: "Temporaire" };
      const temp = await (
        await request("/office/sessions", { draft: transient, origin: base })
      ).json();
      const data = {
        key: temp.config.document.key,
        status: 6,
        forcesavetype: 1,
        url: `http://127.0.0.1:3410/cache/files/data/${temp.config.document.key}_1/test.docx`,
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
      assert.equal(
        (await request(`/office/drafts/${transient.id}/versions`)).status,
        404,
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
      assert.equal(
        (
          await request(
            `/office/drafts/${transient.id}/versions/${versions[0].id}`,
          )
        ).status,
        404,
        "Cannot read a version through a different document",
      );
      const newMatter = await (
        await request("/matters", {
          title: "Dossier de déplacement",
          client: "Client test",
          area: "Droit civil",
        })
      ).json();
      const nativeVersions = await (
        await request(`/office/drafts/${draft.id}/versions`)
      ).json();
      await request(`/office/sessions/${nativeSession.sessionId}/save`, {
        draft: { ...nativeRestored, matterId: newMatter.id },
        url: `http://127.0.0.1:3410/cache/files/data/${nativeSession.config.document.key}_1/test.docx`,
      });
      const movedVersions = await (
        await request(`/office/drafts/${draft.id}/versions`)
      ).json();
      const restoredAfterMove = await (
        await request(
          `/office/drafts/${draft.id}/versions/${nativeVersions[0].id}/restore`,
          { expectedHead: movedVersions[0].id },
        )
      ).json();
      assert.equal(
        restoredAfterMove.matterId,
        newMatter.id,
        "Restoration preserves current matter association",
      );
      await request(`/drafts/${draft.id}`, undefined, "DELETE");
      const audit = testDatabase(join(dir, "peritumia.sqlite"), {
        readOnly: true,
      });
      assert.equal(
        audit
          .prepare(
            "SELECT count(*) AS n FROM records WHERE kind='draftVersions' AND json_extract(data, '$.draftId')=?",
          )
          .get(draft.id)?.n,
        0,
      );
      const associated = await (
        await request("/drafts", {
          title: "Document associé",
          html: "<p>Historique à supprimer avec son dossier</p>",
          matterId: newMatter.id,
        })
      ).json();
      await request(`/matters/${newMatter.id}`, undefined, "DELETE");
      assert.equal(
        audit
          .prepare(
            "SELECT count(*) AS n FROM records WHERE kind='draftVersions' AND json_extract(data, '$.draftId')=?",
          )
          .get(associated.id)?.n,
        0,
      );
      audit.close();
      assert.equal(
        (await request(`/office/drafts/${draft.id}/versions`)).status,
        404,
      );
      assert.equal(
        (await fetch(restoredSession.config.document.url)).status,
        410,
      );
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
      await t.test(
        "Une trame Word du cabinet reste native en session temporaire jusqu’à son enregistrement",
        async () => {
          const team = await request("/account/teams", {
            name: "Cabinet des Rives",
          });
          assert.ok(team.ok, await team.text());
          const original = await Packer.toBuffer(
            new Document({
              sections: [
                {
                  headers: {
                    default: new Header({
                      children: [
                        new Paragraph("Cabinet des Rives — Correspondance"),
                      ],
                    }),
                  },
                  children: [new Paragraph("Mission pour {{Client}}.")],
                },
              ],
            }),
          );
          const form = new FormData();
          form.append(
            "file",
            new Blob([Uint8Array.from(original)]),
            "Mission.docx",
          );
          form.append(
            "template",
            JSON.stringify({
              family: randomUUID(),
              baseId: null,
              title: "Mission",
              category: "Conseil",
              description: "Mission du cabinet",
              output: "Lettre",
              fields: [
                {
                  id: "client",
                  label: "Client",
                  placeholder: "",
                  required: true,
                },
              ],
              sections: [],
            }),
          );
          const publication = await fetch(base + "/api/team-templates", {
            method: "POST",
            headers: { Cookie: cookie, "x-peritumia-client": "local" },
            body: form,
          });
          const template = await publication.json();
          assert.ok(publication.ok, template.error);
          const working = {
            id: randomUUID(),
            title: "Lettre temporaire",
            matterId: "",
            html: "",
            updatedAt: new Date().toISOString(),
          };
          const sessionResponse = await request("/office/sessions", {
            draft: working,
            origin: base,
            templateSource: {
              templateId: template.id,
              answers: { client: "Atelier Boréal" },
            },
          });
          const session = await sessionResponse.json();
          assert.ok(sessionResponse.ok, session.error);
          const file = await fetch(session.config.document.url);
          assert.ok(file.ok);
          cabinetWord = Buffer.from(await file.arrayBuffer());
          assert.match(
            (await mammoth.extractRawText({ buffer: cabinetWord })).value,
            /Mission pour Atelier Boréal\./,
          );
          const zip = await JSZip.loadAsync(cabinetWord);
          const header = zip.file(/^word\/header\d+\.xml$/)[0];
          assert.ok(header);
          assert.match(
            await header.async("text"),
            /Cabinet des Rives — Correspondance/,
          );
          assert.equal((await state()).drafts.length, 0);
          assert.equal(
            (await request(`/office/drafts/${working.id}/versions`)).status,
            404,
          );
          const result = await request(
            `/office/sessions/${session.sessionId}/save`,
            {
              draft: working,
              url: `http://127.0.0.1:3410/cache/files/data/${session.config.document.key}_1/cabinet.docx`,
            },
          );
          assert.ok(result.ok, await result.text());
          const history = await (
            await request(`/office/drafts/${working.id}/versions`)
          ).json();
          assert.equal(history.length, 1);
          const savedFile = await request(
            `/office/drafts/${working.id}/versions/${history[0].id}/docx`,
          );
          assert.deepEqual(
            Buffer.from(await savedFile.arrayBuffer()),
            cabinetWord,
          );
        },
      );
      await t.test(
        "Les lectures refusées et les accusés de clôture ne prolongent pas une session Word",
        async () => {
          const open = async () =>
            (
              await request("/office/sessions", {
                draft: { ...draft, id: randomUUID() },
                origin: base,
              })
            ).json();
          const idle = await open();
          const knownRead = await open();
          const translated = await open();
          const badExport = await open();
          const delayed = await open();
          const sharedMatter = await (
            await request("/matters", {
              title: "Pièces communes",
              client: "Client fictif",
              area: "Civil",
              visibility: "team",
            })
          ).json();
          const sharedDraft = await (
            await request("/drafts", {
              ...draft,
              id: randomUUID(),
              matterId: sharedMatter.id,
            })
          ).json();
          const email = "lecteur-word@example.test";
          const invite = await (
            await request("/account/invitations", { email, role: "reader" })
          ).json();
          const signup = await request(
            "/auth/register",
            {
              email,
              password: "test-reader-office-123",
              name: "Lecteur Word",
              invitation: invite.token,
            },
            "POST",
            "",
          );
          const readerCookie = signup.headers.get("set-cookie")!.split(";")[0];
          const readerOffice = await (
            await request(
              "/office/sessions",
              { draft: sharedDraft, origin: base },
              "POST",
              readerCookie,
            )
          ).json();
          assert.equal(readerOffice.config.editorConfig.mode, "view");
          // HTTP acknowledges the headers before the JSON body is sent. A health
          // check on the same server gives the router time to enter its body parser.
          const admittedCallback = async (office: typeof idle) => {
            const body = JSON.stringify({
              token: jwt.sign(
                { key: office.config.document.key, status: 1 },
                secret,
              ),
            });
            let status!: (code: number) => void, failed!: (e: Error) => void;
            const result = new Promise<number>((resolve, reject) => {
              status = resolve;
              failed = reject;
            });
            const outgoing = httpRequest(
              office.config.editorConfig.callbackUrl,
              {
                method: "POST",
                headers: {
                  Expect: "100-continue",
                  "Content-Type": "application/json",
                  "Content-Length": Buffer.byteLength(body),
                },
              },
              (response) => {
                response.resume();
                status(response.statusCode!);
              },
            );
            outgoing.once("error", failed);
            const received = new Promise<void>((resolve, reject) => {
              outgoing.once("continue", resolve);
              outgoing.once("error", reject);
            });
            outgoing.flushHeaders();
            await received;
            assert.equal((await fetch(base + "/healthz")).status, 200);
            return () => {
              outgoing.end(body);
              return result;
            };
          };
          writeFileSync(clockPath, String(3 * 3600000));
          assert.equal((await request("/account/activity", {})).status, 200);
          const docUrl = idle.config.document.url;
          assert.equal(
            (await fetch(docUrl.replace(idle.channel, "invalid"))).status,
            403,
          );
          assert.equal((await fetch(new URL("absent", docUrl))).status, 404);
          assert.equal(
            (await fetch(new URL("translations/absent.json", docUrl))).status,
            404,
          );
          const dictionary = new URL(
            "translations/fr-FR.json",
            translated.config.editorConfig.plugins.pluginsData[0],
          );
          assert.equal((await fetch(dictionary)).status, 200);
          assert.equal(
            (await fetch(knownRead.config.document.url, { method: "HEAD" }))
              .status,
            200,
          );
          assert.equal(
            (
              await request(`/office/sessions/${badExport.sessionId}/export`, {
                url: "",
                format: "docx",
              })
            ).status,
            400,
          );
          assert.equal(
            (await request("/account/activity", {}, "POST", readerCookie))
              .status,
            200,
          );
          const forbidden = await fetch(
            readerOffice.config.editorConfig.callbackUrl,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                token: jwt.sign(
                  { key: readerOffice.config.document.key, status: 6 },
                  secret,
                ),
              }),
            },
          );
          assert.equal(forbidden.status, 403);
          const finishExpired = await admittedCallback(delayed);
          writeFileSync(clockPath, String(4 * 3600000 + 1000));
          assert.equal(await finishExpired(), 410);
          assert.equal((await fetch(delayed.config.document.url)).status, 410);
          assert.equal(
            (await fetch(knownRead.config.document.url)).status,
            200,
          );
          assert.equal(
            (await fetch(translated.config.document.url)).status,
            200,
          );
          assert.equal(
            (await fetch(readerOffice.config.document.url)).status,
            410,
          );
          assert.equal(
            (await fetch(badExport.config.document.url)).status,
            410,
          );
          assert.equal((await fetch(docUrl)).status, 410);

          const closing = await open();
          const confirm = () =>
            fetch(closing.config.editorConfig.callbackUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                token: jwt.sign(
                  { key: closing.config.document.key, status: 4 },
                  secret,
                ),
              }),
            });
          assert.equal((await confirm()).status, 200);
          writeFileSync(clockPath, String(4 * 3600000 + 20000));
          assert.equal((await confirm()).status, 200);
          writeFileSync(clockPath, String(4 * 3600000 + 33000));
          assert.equal((await confirm()).status, 410);
          const revoked = await open();
          const finishRevoked = await admittedCallback(revoked);
          assert.equal((await request("/auth/logout", {})).status, 200);
          assert.equal(await finishRevoked(), 410);
        },
      );
    } finally {
      child.kill();
      await new Promise<void>((r) => child.once("exit", () => r()));
      await new Promise<void>((r) => documentServer.close(() => r()));
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
