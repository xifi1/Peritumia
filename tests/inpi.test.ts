import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { PDFDocument } from "pdf-lib";
import { runWithAccess, type Access } from "../server/access";
import type {
  InpiSettings,
  InpiImportResult,
  InpiDocumentsResult,
} from "../shared/inpi";
import type { IntakeParty } from "../shared/intake";
import { mockInpi } from "./helpers/mock-inpi";

const siren = "552100554";
const credentials: InpiSettings = {
  environment: "production",
  username: "inpi@example.test",
  password: "secret-fictif-inpi",
};
const consent = { environment: "production", consent: true };
const select = { ...consent, id: "acte-public-1", kind: "act" };
const balance = { ...consent, id: "bilan-public-1", kind: "accounts" };

test("RNE INPI · accès, import et provenance sur registre simulé", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "inpi-test-"));
  process.env.DATA_DIR = dir;
  const { inpiApi } = await import("../server/inpi");
  const { inpiPieces } = await import("../server/inpi-pieces");
  const { syncMatterCompanies } = await import("../server/matter-companies");
  const { writeInpiCredential, credentialRevision } =
    await import("../server/credentials");
  const { db, put, remove, policyFor } = await import("../server/store");
  await import("../server/intake");
  const admin: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
  const editor: Access = { ...admin, userId: randomUUID(), role: "editor" };
  const reader: Access = { ...editor, role: "reader" };
  const outsider: Access = { ...admin, workspaceId: randomUUID() };
  const matterId = randomUUID();
  const linked: IntakeParty[] = [
    {
      role: "client",
      name: "Exemple",
      aliases: [],
      company: {
        siren,
        name: "Exemple",
        address: "Ville",
        leaders: [],
        retrievedAt: new Date().toISOString(),
        url: "https://annuaire-entreprises.data.gouv.fr/entreprise/" + siren,
      },
    },
  ];
  function relink() {
    syncMatterCompanies(matterId, [], linked, [siren]);
    syncMatterCompanies(matterId, linked);
  }
  const policy = (value: object) =>
    runWithAccess(admin, () => {
      db.prepare("INSERT OR REPLACE INTO matter_policies VALUES(?,?)").run(
        matterId,
        JSON.stringify({ ...policyFor(matterId), ...value }),
      );
    });
  runWithAccess(admin, () => {
    const matter = {
      id: matterId,
      visibility: "team",
      title: "Dossier local confidentiel",
    };
    put("matters", matter);
    db.prepare(
      "INSERT INTO intake_files(id,workspace_id,owner_id,matter_id,parties,revision,created_at) VALUES(?,?,?,?,?,1,?)",
    ).run(
      randomUUID(),
      admin.workspaceId,
      admin.userId,
      matterId,
      JSON.stringify(linked),
      new Date().toISOString(),
    );
    syncMatterCompanies(matterId, linked);
  });
  let identity = admin;
  const app = express();
  app.use(
    express.json(),
    (_req, _res, next) => runWithAccess(identity, next),
    inpiApi,
  );
  app.use(((error, _req, res, _next) =>
    res
      .status(error.status ?? 400)
      .json({ error: error.message })) as express.ErrorRequestHandler);
  const server = createServer(app);
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const base = "/matters/" + matterId + "/companies/" + siren + "/inpi";
  const loopback = globalThis.fetch;
  async function call(
    path: string,
    body?: unknown,
    status = 200,
    method = body ? "POST" : "GET",
  ) {
    const response = await loopback(origin + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status !== status)
      assert.fail(
        "Statut " +
          response.status +
          " au lieu de " +
          status +
          " · " +
          (await response.text()),
      );
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    if (response.headers.get("content-type")?.startsWith("application/pdf")) {
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      return Buffer.from(await response.arrayBuffer());
    }
    const data = await response.json();
    assert.doesNotMatch(
      JSON.stringify(data),
      /secret-fictif-inpi|inpi@example.test|inpi-fictif-/,
    );
    return data;
  }
  let respond = mockInpi;
  const calls: URL[] = [];
  const unsafe: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | string, init: RequestInit = {}) => {
      const url = new URL(input);
      calls.push(url);
      if (
        init.redirect !== "error" ||
        url.search ||
        url.protocol !== "https:" ||
        !init.signal ||
        !/^registre-national-entreprises(-pprod)?\.inpi\.fr$/.test(url.hostname)
      )
        unsafe.push("Origine ou redirection non admise");
      if (
        url.pathname !== "/api/sso/login" &&
        (init.body || init.method !== "GET")
      )
        unsafe.push("Corps inattendu");
      if (JSON.stringify([input, init]).includes(matterId))
        unsafe.push("Dossier transmis");
      return respond(url, init);
    },
  );

  await t.test(
    "Paramètres chiffrés par espace et test de connexion explicite",
    async () => {
      const initial = { configured: false, environment: "production" };
      assert.deepEqual(await call("/inpi/status"), initial);
      await call(base + "/documents", consent, 409);
      for (const role of [reader, editor]) {
        identity = role;
        await call("/inpi/settings", credentials, 403);
        await call("/inpi/test", {}, 403);
        await call("/inpi/settings", undefined, 403, "DELETE");
      }
      identity = admin;
      await call(
        "/inpi/settings",
        { ...credentials, url: "https://incorrect.invalid/" },
        400,
      );
      await call(
        "/inpi/settings",
        { ...credentials, environment: "autre" },
        400,
      );
      await call("/inpi/settings", { ...credentials, username: "usager" }, 400);
      await call("/inpi/settings", { ...credentials, password: " " }, 400);
      assert.deepEqual(await call("/inpi/settings", credentials), {
        ...initial,
        configured: true,
      });
      const sealed = JSON.stringify(
        db.prepare("SELECT * FROM credentials").all(),
      );
      assert.doesNotMatch(
        sealed,
        /secret-fictif-inpi|inpi@example.test|production/,
      );
      identity = outsider;
      assert.deepEqual(await call("/inpi/status"), initial);
      await call(base + "/documents", consent, 404);
      identity = admin;
      await call(
        base + "/documents",
        { ...consent, environment: "sandbox" },
        409,
      );
      await call(base + "/documents", { ...consent, consent: false }, 400);
      await call(base + "/import", { ...select, id: "../interdit" }, 400);
      await call(
        base + "/preview",
        { ...select, url: "https://incorrect.invalid" },
        400,
      );
      await call(base.replace(siren, "123456789") + "/documents", consent, 404);
      assert.equal(calls.length, 0);
      assert.deepEqual(await call("/inpi/test", {}), { ok: true });
      assert.equal(
        calls[0].href,
        "https://registre-national-entreprises.inpi.fr/api/sso/login",
      );
    },
  );
  await t.test(
    "Seuls les PDF explicitement publics et liés à ce SIREN sont consultables",
    async () => {
      identity = reader;
      const listing: InpiDocumentsResult = await call(
        base + "/documents",
        consent,
      );
      assert.deepEqual(
        listing.documents.map((d) => d.id),
        [balance.id, select.id],
      );
      assert.equal(listing.documents[0].closingDate, "2024-12-31");
      assert.equal(listing.documents[1].title, "Statuts mis à jour");
      const length = calls.length;
      await call(base + "/import", select, 403);
      policy({ members: [admin.userId] });
      await call(base + "/documents", consent, 404);
      await call(base + "/pieces", undefined, 404);
      policy({ members: null, exporter: admin.userId });
      await call(base + "/preview", select, 403);
      assert.equal(calls.length, length);
      policy({ exporter: null });
      identity = editor;
      for (const id of [
        "acte-retire",
        "acte-restreint",
        "externe",
        "saisi",
        balance.id,
      ]) {
        await call(base + "/import", { ...select, id }, 409);
        assert.ok(
          calls
            .at(-1)
            ?.pathname.endsWith("/companies/" + siren + "/attachments"),
        );
      }
      for (const patch of [
        { siren: "111111111" },
        { deleted: true },
        { deleted: undefined },
        { confidentiality: "Privé" },
        { codeConfidentialite: 1 },
        { id: "autre" },
        { dateDepot: "2026-03-16" },
      ]) {
        respond = async (url, init) => {
          const response = await mockInpi(url, init);
          if (!url.pathname.endsWith("/actes/" + select.id)) return response;
          return Response.json({ ...(await response.json()), ...patch });
        };
        await call(base + "/import", select, 409);
        assert.ok(calls.at(-1)?.pathname.endsWith("/actes/" + select.id));
      }
      respond = mockInpi;
      assert.deepEqual(await call(base + "/pieces"), []);
    },
  );
  await t.test(
    "Aperçu et import distinguent un bilan de plus de 150 pages d’un PDF illisible sans créer de pièce",
    async () => {
      identity = editor;
      const retained = db.prepare(`
        SELECT 1 FROM records WHERE kind='pieces'
        UNION ALL SELECT 1 FROM piece_originals
        UNION ALL SELECT 1 FROM inpi_piece_sources LIMIT 1
      `);
      const pdf = await PDFDocument.create();
      for (let i = 0; i < 150; i++) pdf.addPage();
      let bytes = Buffer.from(await pdf.save());
      respond = async (url, init) =>
        url.pathname.endsWith("/download")
          ? new Response(bytes)
          : mockInpi(url, init);
      try {
        assert.deepEqual(await call(base + "/preview", balance), bytes);
        pdf.addPage();
        for (const [body, message] of [
          [
            Buffer.from(await pdf.save()),
            "Ce PDF INPI dépasse la limite de 150 pages. Aucun fichier n’a été importé.",
          ],
          [
            Buffer.from("%PDF-1.6 sans pages " + credentials.password),
            "PDF INPI illisible ou chiffré. Aucun fichier n’a été importé.",
          ],
        ] as const) {
          bytes = body;
          for (const path of ["/preview", "/import"]) {
            assert.deepEqual(await call(base + path, balance, 422), {
              error: message,
            });
            assert.deepEqual(await call(base + "/pieces"), []);
            assert.equal(retained.get(), undefined);
          }
        }
      } finally {
        respond = mockInpi;
      }
    },
  );
  let imported: InpiImportResult;
  let original: Buffer;
  await t.test(
    "Lecture sans écriture, extraction locale, conservation des octets et numérotation unique",
    async () => {
      identity = reader;
      original = await call(base + "/preview", select);
      assert.equal(original.subarray(0, 5).toString(), "%PDF-");
      assert.deepEqual(await call(base + "/pieces"), []);
      assert.deepEqual(
        calls.slice(-3).map((u) => u.pathname),
        [
          "/api/companies/" + siren + "/attachments",
          "/api/actes/" + select.id,
          "/api/actes/" + select.id + "/download",
        ],
      );
      identity = editor;
      imported = await call(base + "/import", select);
      assert.equal(imported.duplicate, false);
      assert.equal(imported.piece.number, 1);
      assert.equal(imported.piece.matterId, matterId);
      assert.equal(
        imported.piece.contentHash,
        createHash("sha256").update(original).digest("hex"),
      );
      assert.match(imported.piece.pages[0].text, /Statuts mis à jour/);
      const duplicate = await call(base + "/import", select);
      assert.equal(duplicate.duplicate, true);
      assert.equal(duplicate.piece.id, imported.piece.id);
      respond = async (url, init) => {
        const response = await mockInpi(url, init);
        if (!url.pathname.endsWith("/download")) return response;
        return new Response(
          "data:application/pdf;base64," +
            Buffer.from(await response.arrayBuffer()).toString("base64"),
        );
      };
      const accounts = await call(base + "/import", balance);
      assert.equal(accounts.piece.number, 2);
      assert.match(accounts.piece.pages[0].text, /Comptes annuels/);
      respond = mockInpi;
      const retained = await call(base + "/pieces");
      assert.equal(retained.length, 2);
      assert.equal(retained[0].siren, siren);
      assert.equal(retained[0].environment, "production");
      assert.equal(retained[0].id, balance.id);
      assert.equal(retained[1].id, select.id);
      assert.equal(
        (await call(base + "/documents", consent)).documents[1].pieceId,
        imported.piece.id,
      );
      respond = async (url, init) => {
        const response = await mockInpi(url, init);
        if (!url.pathname.endsWith("/attachments")) return response;
        const next = await response.json();
        next.actes[0].updatedAt = "2026-03-19T13:00:00+01:00";
        return Response.json(next);
      };
      assert.equal(
        (await call(base + "/documents", consent)).documents[1].pieceId,
        undefined,
      );
      respond = mockInpi;
      identity = admin;
      await call("/inpi/settings", undefined, 200, "DELETE");
      const count = calls.length;
      const local = base + "/pieces/" + imported.piece.id;
      assert.deepEqual(await call(local), original);
      policy({ exporter: admin.userId });
      identity = editor;
      await call(local, undefined, 403);
      policy({ exporter: null });
      identity = outsider;
      await call(local, undefined, 404);
      identity = admin;
      assert.equal(calls.length, count);
      await call("/inpi/settings", credentials);
    },
  );
  await t.test(
    "Une révocation, une nouvelle association ou une rotation interrompent l’import",
    async () => {
      const count = calls.length;
      respond = async (url, init) => {
        if (url.pathname === "/api/sso/login")
          runWithAccess(admin, () => writeInpiCredential(credentials));
        return mockInpi(url, init);
      };
      await call(base + "/documents", consent, 409);
      assert.equal(calls.length, count + 1);
      const before = runWithAccess(admin, () => credentialRevision("inpi"));
      let authorized = true;
      identity = { ...editor, validate: () => authorized };
      respond = async (url, init) => {
        if (url.pathname.endsWith("/attachments")) authorized = false;
        return mockInpi(url, init);
      };
      await call(base + "/documents", consent, 401);
      identity = admin;
      for (const rotate of [true, false]) {
        respond = async (url, init) => {
          if (url.pathname.endsWith("/download")) {
            if (rotate)
              runWithAccess(admin, () => writeInpiCredential(credentials));
            else runWithAccess(admin, relink);
          }
          return mockInpi(url, init);
        };
        await call(base + "/import", select, 409);
      }
      assert.notEqual(
        before,
        runWithAccess(admin, () => credentialRevision("inpi")),
      );
      assert.equal((await call(base + "/pieces")).length, 2);
      assert.deepEqual(
        await call(base + "/pieces/" + imported.piece.id),
        original,
      );
    },
  );
  await t.test(
    "Environnement choisi, absence de repli, plafonds et secrets masqués",
    async () => {
      identity = admin;
      respond = mockInpi;
      await call("/inpi/settings", { ...credentials, environment: "sandbox" });
      const query = { ...select, environment: "sandbox" };
      const start = calls.length;
      const listing = await call(base + "/documents", {
        ...consent,
        environment: "sandbox",
      });
      assert.equal(listing.documents[1].pieceId, undefined);
      for (const status of [301, 401, 403, 429, 500]) {
        respond = async (url, init) =>
          url.pathname.endsWith("/attachments")
            ? new Response(credentials.password, {
                status,
                headers: { Location: "https://incorrect.invalid/" },
              })
            : mockInpi(url, init);
        await call(
          base + "/documents",
          { ...consent, environment: "sandbox" },
          status === 429 ? 429 : 502,
        );
      }
      respond = async () => {
        throw new Error(credentials.password);
      };
      await call(
        base + "/documents",
        { ...consent, environment: "sandbox" },
        502,
      );
      for (const [response, status] of [
        [new Response("<html>refus</html>"), 502],
        [new Response("data:application/pdf;base64,%%"), 502],
        [
          new Response("vide", {
            headers: { "Content-Length": String(28 * 1024 * 1024) },
          }),
          413,
        ],
        [new Response("%PDF-1.6 sans pages"), 422],
      ] as const) {
        respond = async (url, init) =>
          url.pathname.endsWith("/download") ? response : mockInpi(url, init);
        await call(base + "/import", query, status);
      }
      assert.ok(
        calls
          .slice(start)
          .every(
            (url) =>
              url.hostname === "registre-national-entreprises-pprod.inpi.fr",
          ),
      );
      assert.deepEqual(unsafe, []);
      assert.equal((await call(base + "/pieces")).length, 2);
    },
  );
  await t.test(
    "Les pièces survivent au détachement, leur suppression retire la provenance",
    async () => {
      runWithAccess(admin, () =>
        syncMatterCompanies(matterId, [], linked, [siren]),
      );
      await call(base + "/pieces", undefined, 404);
      runWithAccess(admin, () => {
        assert.equal(inpiPieces(matterId, siren).length, 2);
        remove("pieces", imported.piece.id);
        assert.equal(inpiPieces(matterId, siren).length, 1);
        assert.equal(
          db
            .prepare("SELECT 1 FROM piece_originals WHERE piece_id=?")
            .get(imported.piece.id),
          undefined,
        );
      });
    },
  );
});
