import { Document, Paragraph, Packer } from "docx";
import JSZip from "jszip";
import { test } from "node:test";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runWithAccess, type Access } from "../server/access";

test("Collecte ciblée, dépôt privé, contrôle par le cabinet et révocation", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-depot-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, put, list } = await import("../server/store");
  const { pendingActions } = await import("../server/pending-actions");
  const { saveRequest, removeRequest, clientFollowup } =
    await import("../server/client-followup");
  const {
    createDepositLink,
    depositPortal,
    depositNoticeSettings,
    updateDepositNotice,
    receiveDeposit,
    reviewFile,
    requestDepositCopy,
    acceptDeposit,
    cabinetDeposits,
    revokeDepositLink,
  } = await import("../server/client-deposits");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const ws = randomUUID(),
    other = randomUUID(),
    matter = randomUUID();
  const access: Access = {
    userId: "owner",
    role: "editor",
    workspaceId: ws,
    sessionId: "test",
    validate: () => true,
  };
  for (const id of [ws, other])
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      id,
      "Cabinet",
      "team",
    );
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    access.userId,
    "owner@example.test",
    "Rédacteur",
    "fictif",
  );
  for (const id of [ws, other])
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      access.userId,
      id,
      access.role,
    );
  const run = <T>(fn: () => T) => runWithAccess(access, fn);
  run(() =>
    put("matters", {
      id: matter,
      visibility: "private",
      title: "Dossier confidentiel",
    } as any),
  );
  const [a, b, c] = run(() =>
    ["Contrat", "Décompte", "Note personnelle"].map((label, i) =>
      saveRequest(matter, {
        id: randomUUID(),
        expected: 0,
        label,
        provider: i === 2 ? "Tiers" : "Client",
        received: false,
        pieceId: null,
      }),
    ),
  );
  assert.throws(
    () => run(() => createDepositLink(matter, { days: 7, requests: [a, c] })),
    /destinataire/,
  );
  const link = run(() =>
    createDepositLink(matter, { days: 7, requests: [a, b] }),
  );
  assert.throws(
    () =>
      runWithAccess({ ...access, role: "reader" }, () =>
        createDepositLink(matter, { days: 7, requests: [a] }),
      ),
    /lecture seule/,
  );
  assert.throws(
    () =>
      runWithAccess({ ...access, workspaceId: other }, () =>
        cabinetDeposits(matter),
      ),
    /introuvable/,
  );
  const portal = depositPortal(link.token);
  assert.equal(portal.privacyNotice, null);
  await t.test(
    "Notice publiée par le cabinet et disponible sur les liens déjà émis",
    () => {
      const asAdmin = <T>(workspaceId: string, fn: () => T) =>
        runWithAccess({ ...access, workspaceId, role: "admin" }, fn);
      const notice = {
        controllerName: "Cabinet de la Prairie",
        contact: "Écrire au secrétariat, 10 rue des Exemples",
        retention: "Les pièces sont conservées suivant la durée du mandat.",
        policyUrl: "https://prairie.example.test/politique",
      };
      const initial = { expected: 0, notice };
      assert.deepEqual(
        run(() => depositNoticeSettings(ws)),
        { revision: 0, notice: null },
      );
      for (const role of ["reader", "editor"] as const) {
        assert.throws(
          () =>
            runWithAccess({ ...access, role }, () =>
              updateDepositNotice(ws, initial),
            ),
          /administrateur/,
        );
      }
      assert.throws(
        () => asAdmin(other, () => updateDepositNotice(ws, initial)),
        /introuvable/,
      );
      assert.throws(
        () => asAdmin(other, () => depositNoticeSettings(ws)),
        /introuvable/,
      );
      for (const invalidNotice of [
        { ...notice, policyUrl: "/interne" },
        { ...notice, policyUrl: "mailto:contact@example.test" },
        { ...notice, policyUrl: "https://compte@prairie.example.test" },
        { ...notice, contact: " " },
        { ...notice, retention: " " },
        { ...notice, controllerName: " " },
      ]) {
        assert.throws(() =>
          asAdmin(ws, () =>
            updateDepositNotice(ws, { ...initial, notice: invalidNotice }),
          ),
        );
      }
      const save = () => asAdmin(ws, () => updateDepositNotice(ws, initial));
      assert.deepEqual(save(), { revision: 1, notice });
      assert.deepEqual(save(), { revision: 1, notice });
      assert.deepEqual(depositPortal(link.token).privacyNotice, notice);
      assert.throws(() => depositPortal("invalide"), /indisponible/);
      const otherMatter = randomUUID();
      const otherLink = asAdmin(other, () => {
        put("matters", {
          id: otherMatter,
          title: "Dossier distinct",
          visibility: "private",
        } as any);
        const request = saveRequest(otherMatter, {
          id: randomUUID(),
          expected: 0,
          label: "Autre demande",
          provider: "Client",
          received: false,
          pieceId: null,
        });
        return createDepositLink(otherMatter, { days: 7, requests: [request] });
      });
      assert.equal(depositPortal(otherLink.token).privacyNotice, null);
      const otherNotice = {
        ...notice,
        controllerName: "Cabinet du Parc",
        policyUrl: "",
      };
      asAdmin(other, () =>
        updateDepositNotice(other, { expected: 0, notice: otherNotice }),
      );
      assert.deepEqual(
        depositPortal(otherLink.token).privacyNotice,
        otherNotice,
      );
      assert.deepEqual(depositPortal(link.token).privacyNotice, notice);
      assert.throws(
        () =>
          asAdmin(ws, () =>
            updateDepositNotice(ws, { expected: 0, notice: null }),
          ),
        { status: 409 },
      );
      assert.deepEqual(
        asAdmin(ws, () =>
          updateDepositNotice(ws, { expected: 1, notice: null }),
        ),
        { revision: 2, notice: null },
      );
      assert.equal(depositPortal(link.token).privacyNotice, null);
      assert.deepEqual(
        depositPortal(otherLink.token).privacyNotice,
        otherNotice,
      );
    },
  );
  assert.deepEqual(
    portal.items.map((r) => r.label),
    [a.label, b.label],
  );
  assert.doesNotMatch(
    JSON.stringify(portal),
    /Dossier confidentiel|Note personnelle|owner/,
  );
  assert.notEqual(
    db.prepare("SELECT token_hash FROM client_deposit_links").get()!.token_hash,
    link.token,
  );
  const [slot1, slot2] = portal.items;
  const r1 = randomUUID(),
    r2 = randomUUID(),
    r3 = randomUUID();
  const bytes = Buffer.from("Le décompte du mois de mai.", "utf8");
  await receiveDeposit(
    link.token,
    slot1.id,
    r1,
    "copie.txt",
    Buffer.from("Copie incomplète."),
  );
  await receiveDeposit(link.token, slot2.id, r2, "décompte.txt", bytes);
  await receiveDeposit(link.token, slot2.id, r2, "décompte.txt", bytes);
  await t.test(
    "Un dépôt à vérifier empêche de marquer le justificatif reçu ou de le retirer",
    () => {
      assert.deepEqual(
        run(() => saveRequest(matter, { ...b, expected: 0 })),
        b,
      );
      assert.throws(
        () =>
          run(() =>
            saveRequest(matter, { ...b, expected: b.revision, received: true }),
          ),
        { status: 409, message: /Dépôts clients/ },
      );
      assert.throws(() => run(() => removeRequest(matter, b.id, b.revision)), {
        status: 409,
        message: /Dépôts clients/,
      });
      assert.deepEqual(
        run(() => clientFollowup(matter)).requests.find((r) => r.id === b.id),
        b,
      );
      assert.deepEqual(
        run(() => reviewFile(matter, slot2.id, r2)).bytes,
        bytes,
      );
    },
  );
  await t.test(
    "L’accueil respecte l’accès au dossier et reconnaît les dépôts sans date",
    () => {
      const actions = run(pendingActions);
      assert.equal(actions.length, 2);
      assert.ok(
        actions.every((row) => row.kind === "deposit" && row.receivedAt),
      );
      for (const scope of [
        { ...access, role: "reader" as const },
        { ...access, userId: "colleague" },
        { ...access, workspaceId: other },
      ])
        assert.deepEqual(runWithAccess(scope, pendingActions), []);
      db.prepare(
        "UPDATE client_deposit_items SET received_at=NULL WHERE id=?",
      ).run(slot1.id);
      const legacy = run(pendingActions).find(
        (row) => row.kind === "deposit" && row.id === slot1.id,
      );
      assert.ok(legacy?.kind === "deposit" && legacy.receivedAt === null);
    },
  );
  assert.equal(run(() => list("pieces")).length, 0);
  assert.deepEqual(run(() => reviewFile(matter, slot2.id, r2)).bytes, bytes);
  assert.throws(
    () =>
      runWithAccess({ ...access, userId: "outsider" }, () =>
        reviewFile(matter, slot2.id, r2),
      ),
    /introuvable/,
  );
  run(() =>
    requestDepositCopy(matter, slot1.id, r1, "Merci de joindre la page 2."),
  );
  assert.equal(
    depositPortal(link.token).items[0].message,
    "Merci de joindre la page 2.",
  );
  assert.equal(depositPortal(link.token).items[1].state, "pending");
  assert.equal(run(pendingActions).length, 1);
  await receiveDeposit(
    link.token,
    slot1.id,
    r3,
    "contrat.txt",
    Buffer.from("Pages 1 et 2."),
    r1,
  );
  await assert.rejects(
    run(() => acceptDeposit(matter, slot1.id, r1)),
    /changé/,
  );
  const child = t.mock.method(childProcess, "fork");
  syncBuiltinESMExports();
  try {
    await run(() =>
      Promise.all([
        acceptDeposit(matter, slot2.id, r2),
        acceptDeposit(matter, slot2.id, r2),
      ]),
    );
    assert.equal(
      child.mock.callCount(),
      1,
      "Une seule extraction pour la même réception",
    );
  } finally {
    child.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(run(() => list("pieces")).length, 1);
  const accepted = run(() => clientFollowup(matter)).requests.find(
    (r) => r.id === b.id,
  )!;
  assert.ok(accepted.received && accepted.pieceId);
  assert.deepEqual(
    Buffer.from(
      db
        .prepare("SELECT bytes FROM piece_originals WHERE piece_id=?")
        .get(accepted.pieceId)!.bytes as Uint8Array,
    ),
    bytes,
  );
  assert.equal(depositPortal(link.token).items[1].state, "accepted");
  run(() => revokeDepositLink(matter, link.id));
  assert.throws(() => depositPortal(link.token), /indisponible/);
  await run(() => acceptDeposit(matter, slot1.id, r3));
  assert.deepEqual(run(pendingActions), []);
  assert.equal(run(() => list("pieces")).length, 2);
  const link2 = run(() =>
    createDepositLink(matter, { days: 1, requests: [c] }),
  );
  const s = depositPortal(link2.token).items[0];
  const arbitrary = new JSZip();
  arbitrary.file("fichier.txt", "Autre document");
  await assert.rejects(
    receiveDeposit(
      link2.token,
      s.id,
      randomUUID(),
      "copie.docx",
      await arbitrary.generateAsync({ type: "nodebuffer" }),
    ),
    /Word/,
  );
  const priorReceipt = randomUUID();
  const doc = await Packer.toBuffer(
    new Document({
      sections: [{ children: [new Paragraph("Copie de la convention")] }],
    }),
  );
  await receiveDeposit(link2.token, s.id, priorReceipt, "convention.docx", doc);
  assert.deepEqual(
    run(() => reviewFile(matter, s.id, priorReceipt)).bytes,
    doc,
  );
  const changeProvider = () =>
    run(() =>
      saveRequest(matter, {
        ...c,
        expected: c.revision,
        provider: "Madame Martin",
      }),
    );
  assert.throws(changeProvider, { status: 409, message: /Dépôts clients/ });
  assert.equal(depositPortal(link2.token).items[0].state, "pending");
  assert.deepEqual(
    run(() => reviewFile(matter, s.id, priorReceipt)).bytes,
    doc,
  );
  run(() =>
    requestDepositCopy(matter, s.id, priorReceipt, "Document incomplet."),
  );
  const updated = changeProvider();
  assert.equal(depositPortal(link2.token).items[0].state, "closed");
  assert.equal(
    db.prepare("SELECT bytes FROM client_deposit_items WHERE id=?").get(s.id)!
      .bytes,
    null,
  );
  assert.throws(
    () => run(() => reviewFile(matter, s.id, priorReceipt)),
    /changé/,
  );
  await assert.rejects(
    receiveDeposit(link2.token, s.id, randomUUID(), "note.txt", bytes),
    /changé/,
  );
  assert.throws(() => run(() => removeRequest(matter, c.id, c.revision)), {
    status: 409,
  });
  run(() => removeRequest(matter, updated.id, updated.revision));
  assert.ok(
    !run(() => clientFollowup(matter)).requests.some((r) => r.id === c.id),
  );
  db.prepare(
    "UPDATE client_deposit_links SET expires_at='2001-02-01' WHERE id=?",
  ).run(link2.id);
  assert.throws(() => depositPortal(link2.token), /expiré/);
});
