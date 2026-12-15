import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { runWithAccess, type Access } from "../server/access";
import { signedPayload } from "../shared/signature";
import type { Matter } from "../src/types";

test("Signature détachée du PDF publié, vérification hors session et suivi", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-signature-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  await import("../server/credentials");
  const { db, saveDraft, put, remove, deleteMatter, policyFor } =
    await import("../server/store");
  const { changePolicy } = await import("../server/matter-policy");
  const {
    portalOverview,
    publishPortal,
    publicPortal,
    revokePortal,
    signatures,
  } = await import("../server/client-portal");
  const { verifySignature } = await import("../server/portal-signatures");
  const { htmlToWord } = await import("../server/office");
  const { requireContractExport } =
    await import("../server/contract-obligations");
  const { contractPortfolio } = await import("../server/signed-contracts");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const user = randomUUID(),
    ws = randomUUID(),
    id = randomUUID(),
    at = new Date().toISOString();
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
    title: "Objet",
    client: "Client",
    area: "Civil",
    reference: "Interne",
    id,
    visibility: "private",
    createdAt: at,
    updatedAt: at,
  };
  const d = {
    id: randomUUID(),
    title: "Contrat",
    html: "<p>Le préavis est de trois mois.</p><p>Le montant est de 500 €.</p>",
    updatedAt: at,
    matterId: id,
  };
  const nativeWord = await htmlToWord(d.html);
  as(() => {
    put("matters", m);
    saveDraft(d, nativeWord);
  });
  const version = as(() => portalOverview(id)).documents[0].id;
  const publish = (final = true) =>
    as(() =>
      publishPortal(id, {
        recipient: "Destinataire",
        confirmed: true,
        days: 2,
        next: "",
        instruction: "",
        fees: null,
        requests: [],
        documents: [{ id: version, final }],
      }),
    );
  const link = await publish(),
    token = link.token + link.code,
    project = await publish(false);
  await assert.rejects(
    as(() => signatures.prepare(id, project.id, version)),
    { status: 404 },
  );
  await assert.rejects(
    as(() => signatures.prepare(id, link.id, version), { role: "reader" }),
    { status: 403 },
  );
  as(() => saveDraft({ ...d, html: "<p>Autre version</p>" }));
  const { pdf, pdfHash } = await as(() =>
    signatures.prepare(id, link.id, version),
  );
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  await assert.rejects(
    as(() =>
      signatures.prepare(id, link.id, version, {
        pdfHash: "0".repeat(64),
        confirmed: true,
      }),
    ),
    { status: 409 },
  );
  await as(() =>
    signatures.prepare(id, link.id, version, { pdfHash, confirmed: true }),
  );
  const request = publicPortal(token).signatures![0];
  assert.equal(request.pdfHash, pdfHash);
  assert.equal(
    request.sourceHash,
    createHash("sha256").update(nativeWord).digest("hex"),
  );
  assert.equal(request.number, 1);
  const signer = "Éva Exemple";
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const payload = signedPayload(request, signer);
  const publicKey = Buffer.from(
    await crypto.subtle.exportKey("spki", pair.publicKey),
  ).toString("base64");
  const signature = Buffer.from(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      pair.privateKey,
      new TextEncoder().encode(payload),
    ),
  ).toString("base64");
  const input = {
    request: request.id,
    consent: true,
    signer,
    publicKey,
    signature,
  };
  assert.throws(() => signatures.respond(token, version, input), {
    status: 409,
  });
  await assert.rejects(
    signatures.publicFile(project.token + project.code, version, "pdf"),
    { status: 404 },
  );
  assert.deepEqual(await signatures.publicFile(token, version, "pdf"), pdf);
  assert.throws(
    () => signatures.respond(token, version, { ...input, signer: "Tiers" }),
    { status: 400 },
  );
  signatures.respond(token, version, input);
  assert.throws(() => signatures.respond(token, version, input), {
    status: 409,
  });
  const proofFile = await signatures.publicFile(token, version, "proof");
  const proof = JSON.parse(proofFile.toString());
  const archived = as(() => portalOverview(id)).history.find(
    (h) => h.id === link.id,
  )!.signatures![0];
  assert.equal(
    archived.proofHash,
    createHash("sha256").update(proofFile).digest("hex"),
  );
  assert.deepEqual(
    await as(() => signatures.cabinetFile(id, link.id, version, "proof")),
    proofFile,
  );
  assert.equal(verifySignature(pdf, proof), true);
  const incomplete = JSON.stringify({ pdfHash });
  const incompleteSignature = Buffer.from(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      pair.privateKey,
      new TextEncoder().encode(incomplete),
    ),
  ).toString("base64");
  assert.equal(
    verifySignature(pdf, {
      ...proof,
      payload: incomplete,
      signature: incompleteSignature,
    }),
    false,
  );
  db.exec("SAVEPOINT inconsistent_receipt");
  db.prepare("UPDATE portal_signatures SET signed_at=? WHERE id=?").run(
    "2020-01-01T00:00:00.000Z",
    request.id,
  );
  assert.equal(publicPortal(token).signatures![0].proofHash, undefined);
  await assert.rejects(signatures.publicFile(token, version, "proof"), {
    status: 409,
  });
  await assert.rejects(
    as(() => signatures.cabinetFile(id, link.id, version, "proof")),
    { status: 409 },
  );
  db.exec("ROLLBACK TO inconsistent_receipt; RELEASE inconsistent_receipt");
  assert.equal(
    verifySignature(Buffer.concat([pdf, Buffer.from("x")]), proof),
    false,
  );
  assert.equal(
    verifySignature(pdf, {
      ...proof,
      payload: payload.replace(signer, "Tiers"),
    }),
    false,
  );
  assert.equal(JSON.stringify(proof).includes(link.code), false);
  assert.equal(archived.signer, signer);
  as(() => revokePortal(id, link.id));
  await assert.rejects(signatures.publicFile(token, version, "pdf"), {
    status: 404,
  });
  assert.deepEqual(
    await as(() => signatures.cabinetFile(id, link.id, version, "pdf")),
    pdf,
  );
  await as(() => signatures.track(id, link.id, version));
  await as(() => signatures.track(id, link.id, version));
  assert.equal(as(() => contractPortfolio(id)).length, 1);
  const exportCopy = (overrides: Partial<Access> = {}) =>
    as(() => requireContractExport(id, request.id, "signed"), overrides);
  exportCopy();
  assert.throws(() => exportCopy({ role: "reader" }), { status: 403 });
  db.exec("SAVEPOINT visas");
  db.prepare(
    "INSERT INTO matter_policies VALUES (?,?) ON CONFLICT(matter_id) DO UPDATE SET policy=excluded.policy",
  ).run(id, JSON.stringify({ ...policyFor(id), doubleApproval: true }));
  assert.throws(() => exportCopy(), { status: 403 });
  db.exec("ROLLBACK TO visas; RELEASE visas");
  const refused = await publish(),
    refusalToken = refused.token + refused.code;
  await as(() =>
    signatures.prepare(id, refused.id, version, { pdfHash, confirmed: true }),
  );
  const refusal = publicPortal(refusalToken).signatures![0];
  assert.throws(() => signatures.respond(refusalToken, version, input), {
    status: 409,
  });
  signatures.respond(refusalToken, version, {
    refuse: true,
    request: refusal.id,
  });
  assert.ok(publicPortal(refusalToken).signatures![0].refusedAt);
  await assert.rejects(
    as(() => signatures.track(id, refused.id, version)),
    { status: 409 },
  );

  // The signed snapshot is older than today's head. A revoked link must
  // still let the firm recover both files from this matter after closure.
  const destination = randomUUID();
  as(() => {
    put("matters", { ...m, id: destination });
    assert.throws(() => remove("drafts", d.id), { status: 409 });
    assert.throws(() => remove("draftVersions", version), { status: 409 });
    assert.throws(() => saveDraft({ ...d, matterId: destination }), {
      status: 409,
    });
    saveDraft({ ...d, title: "Nouvelle version dans le même dossier" });
    const unsigned = { ...d, id: randomUUID() };
    saveDraft(unsigned);
    saveDraft({ ...unsigned, matterId: destination });
    remove("drafts", unsigned.id);
    put("matters", { ...m, closedAt: at } as Matter);
  });
  const closed = as(() => portalOverview(id));
  assert.equal(closed.publishable, false);
  assert.equal(closed.canExport, true);
  await assert.rejects(
    as(() => signatures.track(id, link.id, version)),
    { status: 404 },
  );
  const download = (kind: string, overrides: Partial<Access> = {}) =>
    as(() => signatures.cabinetFile(id, link.id, version, kind), overrides);
  assert.deepEqual(await download("pdf"), pdf);
  assert.deepEqual(await download("proof"), proofFile);
  assert.equal(
    as(() => portalOverview(id), { role: "reader" }).canExport,
    false,
  );
  await assert.rejects(download("proof", { role: "reader" }), { status: 403 });
  const editor = randomUUID();
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    editor,
    "editor@example.test",
    "Autre rédacteur",
    "fictif",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(editor, ws, "editor");
  const other = { userId: editor, role: "editor" as const };
  await assert.rejects(download("pdf", other), { status: 404 });
  as(() => {
    put("matters", { ...m, visibility: "team", closedAt: at } as Matter);
    changePolicy(id, { ...policyFor(id), exporter: editor });
  });
  assert.equal(as(() => portalOverview(id)).canExport, false);
  await assert.rejects(download("pdf"), { status: 403 });
  await assert.rejects(download("proof"), { status: 403 });
  assert.deepEqual(await download("proof", other), proofFile);
  as(() =>
    changePolicy(id, { ...policyFor(id), members: [user], exporter: user }),
  );
  await assert.rejects(download("proof", other), { status: 404 });
  as(() => deleteMatter(id));
  assert.equal(
    db
      .prepare("SELECT 1 FROM portal_signatures WHERE version_id=?")
      .get(version),
    undefined,
  );
});

test("Le rendu de signature refuse les actes complexes et les pertes de texte", async () => {
  const { signaturePdf } = await import("../server/signature-pdf");
  for (const html of [
    "<p>Prix {{prix}}</p>",
    "<table><tr><td>Somme</td></tr></table>",
    "<p>Annexe<img src='x'/></p>",
    "<p style='display:none'>Réservé</p>",
    "<p><del>Ancien</del> Nouveau</p>",
  ]) {
    await assert.rejects(signaturePdf(html, 1), { status: 422 });
  }
  await assert.rejects(signaturePdf("<p>Durée 6 mois</p>", 2, "Durée 3 mois"), {
    status: 422,
  });
});
