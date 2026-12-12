import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Access } from "../server/access";
import type { Matter } from "../src/types";
import JSZip from "jszip";

test("Espace client · partage explicite et droits réévalués à chaque opération", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-client-portal-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  await import("../server/credentials");
  const { db, saveDraft, put, policyFor, deleteMatter } =
    await import("../server/store");
  const {
    portalOverview,
    publishPortal,
    publicPortal,
    sendPortalMessage,
    portalPreview,
    portalFile,
    revokePortal,
  } = await import("../server/client-portal");
  const { depositPortal, createDepositLink, receiveDeposit, cabinetDeposits } =
    await import("../server/client-deposits");
  const { saveRequest } = await import("../server/client-followup");
  const { saveFeeStatement } = await import("../server/matter-fees");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const user = randomUUID(),
    ws = randomUUID(),
    id = randomUUID(),
    other = randomUUID(),
    draft = randomUUID();
  const at = new Date().toISOString();
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(ws, "Cabinet", "team");
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    user,
    "admin@example.test",
    "Administrateur",
    "fictif",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(user, ws, "admin");
  const access: Access = {
    userId: user,
    workspaceId: ws,
    sessionId: "test",
    role: "admin",
    validate: () => true,
  };
  const as = <T>(fn: () => T, overrides: Partial<Access> = {}) =>
    runWithAccess({ ...access, ...overrides }, fn);
  const m: Matter = {
    title: "Objet privé",
    client: "Client masqué",
    area: "Civil",
    reference: "Interne",
    id,
    visibility: "private",
    createdAt: at,
    updatedAt: at,
  };
  const d = {
    id: draft,
    title: "Projet public",
    html: "<p>Corps public</p>",
    updatedAt: at,
    matterId: id,
  };
  as(() => {
    put("matters", m);
    const second = { ...m, id: other };
    put("matters", second);
    saveDraft(d);
    saveDraft({ ...d, id: randomUUID(), title: "Annexe privée" });
    saveDraft({ ...d, id: randomUUID(), matterId: other });
  });
  const add = (label: string) =>
    as(() =>
      saveRequest(id, {
        id: randomUUID(),
        expected: 0,
        label,
        provider: "Client",
        received: false,
        pieceId: null,
      }),
    );
  const first = add("Justificatif retenu");
  const secret = add("Justificatif privé");
  const fee = (expected: number, label: string) =>
    as(() =>
      saveFeeStatement(id, {
        expected,
        content: {
          terms: "Conditions privées",
          scope: "",
          convention: "",
          entries: [
            {
              id: randomUUID(),
              kind: "agreed",
              label,
              cents: 10000,
              date: "2026-03-04",
              approval: "Accord privé",
            },
          ],
        },
      }),
    );
  fee(0, "Travail publié");
  const overview = as(() => portalOverview(id));
  const version = overview.documents.find((v) => v.title === d.title)!.id;
  const hidden = overview.documents.find((v) => v.title !== d.title)!.id;
  const foreign = as(() => portalOverview(other)).documents[0].id;
  const publication = {
    recipient: "Destinataire privé",
    confirmed: true,
    days: 2,
    next: "Relire le projet",
    instruction: "Solliciter un renvoi",
    fees: 1,
    requests: [first],
    documents: [{ id: version, final: false }],
  };
  const publish = () => publishPortal(id, publication);
  assert.throws(() => as(publish, { role: "reader" }), { status: 403 });
  assert.throws(() => as(publish, { userId: "stranger" }), { status: 404 });
  assert.throws(() => as(publish, { workspaceId: "different" }), {
    status: 404,
  });
  assert.throws(
    () =>
      as(() =>
        publishPortal(id, {
          ...publication,
          documents: [{ id: foreign, final: true }],
        }),
      ),
    { status: 409 },
  );
  const plain = as(() =>
    createDepositLink(id, { days: 2, requests: [secret] }),
  );
  assert.throws(() => publicPortal(plain.token), { status: 404 });
  const key = as(publish),
    token = key.token + key.code;
  assert.throws(() => publicPortal(key.token), { status: 404 });
  assert.throws(() => publicPortal(key.token + "X".repeat(12)), {
    status: 404,
  });
  const dbInfo = JSON.stringify(
    db
      .prepare(
        "SELECT * FROM client_deposit_links l JOIN client_portals p ON p.link_id=l.id WHERE l.id=?",
      )
      .get(key.id),
  );
  assert.ok(!dbInfo.includes(key.token) && !dbInfo.includes(key.code));
  as(() => saveDraft({ ...d, html: "<p>Brouillon privé</p>" }));
  fee(1, "Travail privé");
  assert.throws(() => as(publish), { status: 409 });
  const portal = publicPortal(token);
  assert.deepEqual(portal.labels, ["Justificatif retenu"]);
  assert.equal(portal.documents.length, 1);
  assert.equal(portal.fees?.lines[0].label, "Travail publié");
  assert.doesNotMatch(
    JSON.stringify(portal),
    /privé|masqué|Interne|revisionKey/,
  );
  assert.equal(portalPreview(token, version).text.trim(), "Corps public");
  assert.throws(() => portalPreview(token, hidden), { status: 404 });
  await assert.rejects(portalFile(token, foreign), { status: 404 });
  const word = await JSZip.loadAsync(await portalFile(token, version));
  assert.match(
    await word.file("word/document.xml")!.async("string"),
    /Corps public/,
  );
  const comment = {
    nonce: randomUUID(),
    kind: "message",
    documentId: version,
    text: "Ma remarque",
  };
  assert.throws(
    () => sendPortalMessage(token, { ...comment, documentId: hidden }),
    { status: 404 },
  );
  sendPortalMessage(token, comment);
  sendPortalMessage(token, comment);
  assert.throws(
    () => sendPortalMessage(token, { ...comment, text: "Changé" }),
    { status: 409 },
  );
  for (let i = 0; i < 2; i++)
    sendPortalMessage(token, {
      nonce: randomUUID(),
      kind: "confirm",
      text: "",
    });
  assert.equal(publicPortal(token).messages.length, 2);
  const slot = depositPortal(token).items[0].id;
  await receiveDeposit(
    token,
    slot,
    randomUUID(),
    "recu.txt",
    Buffer.from("Copie"),
  );
  assert.equal(
    as(() => cabinetDeposits(id)).find((l) => l.id === key.id)?.items[0].state,
    "pending",
  );
  assert.deepEqual(
    as(() => portalOverview(id)).history[0].events.map((e) => e.kind),
    ["upload", "confirm", "message", "download", "open", "publish"],
  );
  const approval = (reviewer: string, state: string) =>
    db
      .prepare(
        "INSERT INTO version_approvals(id,draftId,versionId,requesterId,requesterName,reviewerId,reviewerName,requestedAt,state) VALUES(?,?,?,?,?,?,?,?,?)",
      )
      .run(
        randomUUID(),
        draft,
        version,
        user,
        "Demandeur",
        reviewer,
        "Relecteur",
        at,
        state,
      );
  approval("a", "pending");
  assert.equal(publicPortal(token).documents.length, 0);
  await assert.rejects(portalFile(token, version), { status: 404 });
  db.prepare("UPDATE version_approvals SET state='approved'").run();
  assert.throws(() => as(() => revokePortal(other, key.id)), { status: 404 });
  as(() => revokePortal(id, key.id));
  assert.throws(() => publicPortal(token), { status: 404 });
  assert.throws(() => depositPortal(token), { status: 404 });
  assert.throws(() => sendPortalMessage(token, comment), { status: 404 });
  const next = () =>
    as(() => publishPortal(id, { ...publication, fees: null, requests: [] }));
  const expired = next();
  db.prepare("UPDATE client_deposit_links SET expires_at=? WHERE id=?").run(
    "2000-01-01",
    expired.id,
  );
  assert.throws(() => publicPortal(expired.token + expired.code), {
    status: 404,
  });
  const changed = next();
  const policy = policyFor(id);
  const setPolicy = (value: typeof policy) =>
    db
      .prepare(
        "INSERT INTO matter_policies VALUES (?,?) ON CONFLICT(matter_id) DO UPDATE SET policy=excluded.policy",
      )
      .run(id, JSON.stringify(value));
  setPolicy({ ...policy, revision: 1, exporter: randomUUID() });
  assert.throws(() => publicPortal(changed.token + changed.code), {
    status: 404,
  });
  assert.throws(next, { status: 403 });
  setPolicy({ ...policy, revision: 2, doubleApproval: true });
  assert.throws(next, { status: 409 });
  approval("b", "approved");
  const allowed = next();
  assert.equal(publicPortal(allowed.token + allowed.code).documents.length, 1);
  db.prepare("UPDATE memberships SET role='reader'").run();
  assert.throws(() => publicPortal(allowed.token + allowed.code), {
    status: 404,
  });
  db.prepare("UPDATE memberships SET role='admin'").run();
  assert.throws(() => publicPortal(allowed.token + allowed.code), {
    status: 404,
  });
  const closing = next();
  as(() => {
    const closed = { ...m, closedAt: at };
    put("matters", closed);
    put("matters", m);
  });
  assert.throws(() => publicPortal(closing.token + closing.code), {
    status: 404,
  });
  as(() => deleteMatter(id));
  assert.equal(
    db.prepare("SELECT count(*) n FROM client_portal_events").get()?.n,
    0,
  );
});
