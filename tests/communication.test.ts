import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import mammoth from "mammoth";
import { runWithAccess, type Access } from "../server/access";
import type { Draft, Matter, Piece } from "../src/types";

test("Sorties et clôture d’un dossier de test", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-out-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  await import("../server/credentials");
  const { db, saveDraft, draftVersions, put, policyFor, get, deleteMatter } =
    await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { importFolderFile } = await import("../server/document-tools");
  const { postComment, openMentions } =
    await import("../server/document-threads");
  const { pieceRegister } = await import("../server/piece-register");
  const { deliverySources, saveHandover, teleArchive } =
    await import("../server/matter-delivery");
  const { hearingOptions } = await import("../server/hearing-bundle");
  const { requireDraftExport, requireMatterExport } =
    await import("../server/matter-policy");
  const {
    publishPortal,
    portalOverview,
    publicPortal,
    portalFile,
    inspectPortalDocument,
    signatures,
  } = await import("../server/client-portal");
  const { closureReview, changeClosure } =
    await import("../server/matter-closure");
  const { htmlToWord } = await import("../server/office");
  const { extractDocument } = await import("../server/document-processing");
  const ws = randomUUID();
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(ws, "Essai", "team");
  function member(name: string): Access {
    const id = randomUUID();
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      id,
      id + "@example.test",
      name,
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(id, ws, "admin");
    return {
      userId: id,
      workspaceId: ws,
      sessionId: "test",
      role: "admin",
      validate: () => true,
    };
  }
  const admin = member("Claire"),
    other = member("Lou");
  const now = new Date().toISOString();
  const matter: Matter = {
    id: randomUUID(),
    title: "Affaire témoin",
    client: "Client fictif",
    area: "Civil",
    reference: "TEST",
    visibility: "team",
    createdAt: now,
    updatedAt: now,
  };
  const id = matter.id;
  const draft: Draft = {
    id: randomUUID(),
    matterId: id,
    title: "Acte",
    updatedAt: now,
    html: "<p>Corps relu</p>",
  };
  const form = {
    id: randomUUID(),
    recipient: "Client fictif",
    kind: "client",
    date: "2026-10-10",
    paper: [],
  };
  const publish = (version: string, final = true, annotations?: unknown) =>
    publishPortal(id, {
      recipient: form.recipient,
      confirmed: true,
      days: 2,
      next: "",
      instruction: "",
      fees: null,
      requests: [],
      documents: [{ id: version, final, annotations }],
    });
  const raw = async (buffer: Buffer) =>
    (await mammoth.extractRawText({ buffer })).value;
  await runWithAccess(admin, async () => {
    put("matters", matter);
    await t.test(
      "Sans chemin, seul le libellé de la facture choisie figure sur le bordereau, le ZIP et son inventaire",
      async () => {
        async function add(name: string, content: string) {
          const bytes = Buffer.from(content);
          const selection =
            createHash("sha256").update(bytes).digest("hex") +
            ":Correspondances";
          return (
            await importFolderFile(id, name, bytes, { label: name, selection })
          ).piece;
        }
        const note = await add(
          "Consultation-interne.txt",
          "Consultation privée",
        );
        await add("Correspondance-officielle.txt", "Confidentiel");
        const source = await add("Secret-du-client.txt", "Facture fictive");
        assert.equal(source.folderImport?.sourcePath, undefined);
        assert.equal(source.communicationLabel, null);
        assert.deepEqual(deliverySources(id), []);
        assert.throws(() => pieceRegister(matter, [note]), { status: 409 });
        const selected: Piece = {
          ...source,
          communicationLabel: "Facture de juillet",
        };
        put("pieces", selected);
        const [file] = deliverySources(id);
        assert.equal(file.id, source.id);
        assert.deepEqual(
          hearingOptions(id).pieces.map((p) => p.id),
          [file.id],
        );
        const text = await raw(await pieceRegister(matter, [selected]));
        assert.match(
          text,
          /Projet à finaliser[\s\S]*cachet[\s\S]*Facture de juillet/,
        );
        assert.doesNotMatch(text, /Secret|Consultation|Correspondance/);
        const item = {
          id: file.id,
          revision: file.revision,
          label: source.name,
          number: 3,
        };
        const saved = await saveHandover(id, { ...form, items: [item] });
        assert.deepEqual(saved.files, ["001 Facture de juillet.txt"]);
        const bytes = db
          .prepare("SELECT archive FROM matter_handovers WHERE id=?")
          .get(form.id)!.archive;
        const zip = await JSZip.loadAsync(bytes as Uint8Array);
        assert.equal(
          await zip.file("Fichiers/" + saved.files[0])!.async("string"),
          "Facture fictive",
        );
        const inventory = await raw(
          await zip.file("Inventaire.docx")!.async("nodebuffer"),
        );
        assert.match(inventory, /001 Facture de juillet.txt/);
        assert.doesNotMatch(inventory, /Secret|Consultation|Correspondance/);
        assert.equal(get<Piece>("pieces", source.id)?.name, source.name);
        put("pieces", source);
        await assert.rejects(
          saveHandover(id, { ...form, id: randomUUID(), items: [item] }),
          { status: 409 },
        );
        await assert.rejects(teleArchive(id, [item]));
      },
    );
    await t.test(
      "Une note interne renommée ne peut être téléchargée, publiée ou incluse dans un lot",
      async () => {
        const note = { ...draft, id: randomUUID(), internalOnly: true };
        saveDraft(note);
        saveDraft({
          ...note,
          internalOnly: undefined,
          title: "Document définitif",
        });
        const version = draftVersions(note.id)[0].id;
        assert.deepEqual(deliverySources(id), []);
        assert.deepEqual(portalOverview(id).documents, []);
        assert.deepEqual(hearingOptions(id).versions, []);
        assert.throws(() => requireDraftExport(note.id), { status: 403 });
        assert.throws(() => requireMatterExport(id, version), { status: 403 });
        await assert.rejects(publish(version), { status: 409 });
        await assert.rejects(
          saveHandover(id, {
            ...form,
            id: randomUUID(),
            items: [
              { id: note.id, revision: version, label: "copie", number: 1 },
            ],
          }),
          { status: 409 },
        );
      },
    );
    await t.test(
      "Commentaire Word résolu et révision dans une version visée, exception motivée par une relecture externe et PDF sur copie propre",
      async () => {
        const clean = await htmlToWord(draft.html);
        const zip = await JSZip.loadAsync(clean);
        const xml = await zip.file("word/document.xml")!.async("string");
        zip.file(
          "word/document.xml",
          xml.replace(
            "</w:p>",
            '<w:del w:id="1"><w:r><w:delText>SecretEfface</w:delText></w:r></w:del></w:p>',
          ),
        );
        zip.file(
          "word/comments.xml",
          '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1"><w:p><w:r><w:t>SecretWord</w:t></w:r></w:p></w:comment></w:comments>',
        );
        zip.file(
          "word/commentsExtended.xml",
          '<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w15:commentEx w15:paraId="00000001" w15:done="1"/></w15:commentsEx>',
        );
        const native = await zip.generateAsync({ type: "nodebuffer" });
        saveDraft(draft, native);
        const version = draftVersions(draft.id)[0].id;
        postComment(draft.id, {
          action: "start",
          versionId: version,
          quote: "Corps relu",
          message: "SecretPeritumia",
        });
        const approve = (v: string) => {
          for (let n = 0; n < 2; n++)
            db.prepare(
              "INSERT INTO version_approvals(id,draftId,versionId,requesterId,requesterName,reviewerId,reviewerName,requestedAt,state) VALUES(?,?,?,?,?,?,?,?,?)",
            ).run(
              randomUUID(),
              draft.id,
              v,
              admin.userId,
              "Claire",
              randomUUID(),
              "Collaborateur",
              now,
              "approved",
            );
        };
        db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
          id,
          JSON.stringify({
            ...policyFor(id),
            doubleApproval: true,
            revision: 1,
          }),
        );
        approve(version);
        const inspection = await inspectPortalDocument(id, version);
        assert.equal(inspection.annotations.length, 2);
        assert.doesNotMatch(JSON.stringify(inspection), /Secret/);
        const decision = {
          sha256: inspection.sha256,
          recipient: form.recipient,
          confirmed: true,
        };
        await assert.rejects(publish(version), { status: 422 });
        await assert.rejects(publish(version, false), { status: 422 });
        await assert.rejects(publish(version, true, decision), { status: 409 });
        await assert.rejects(
          publish(version, false, { ...decision, recipient: "Autre" }),
          { status: 409 },
        );
        await assert.rejects(
          publish(version, false, { ...decision, sha256: "0".repeat(64) }),
          { status: 409 },
        );
        await assert.rejects(
          saveHandover(id, {
            ...form,
            id: randomUUID(),
            items: [
              { id: draft.id, revision: version, number: 1, label: "Acte" },
            ],
          }),
          { status: 422 },
        );
        const link = await publish(version, false, decision);
        const token = link.token + link.code;
        assert.deepEqual(await portalFile(token, version), native);
        assert.doesNotMatch(
          JSON.stringify(publicPortal(token)),
          /Secret|SHA-256/,
        );
        assert.ok(
          portalOverview(id).history[0].events.some(
            (e) =>
              e.kind === "annotations" && e.text.includes(inspection.sha256),
          ),
        );
        saveDraft(draft, clean);
        const copy = draftVersions(draft.id)[0].id;
        await assert.rejects(publish(copy), { status: 409 });
        approve(copy);
        postComment(draft.id, {
          action: "start",
          versionId: copy,
          quote: "Corps relu",
          message: "SecretPeritumia",
        });
        const final = await publish(copy);
        assert.deepEqual(
          await portalFile(final.token + final.code, copy),
          clean,
        );
        const { pdf } = await signatures.prepare(id, final.id, copy);
        const text = (await extractDocument(pdf, "copie.pdf"))
          .map((p) => p.text)
          .join(" ");
        assert.match(text, /Corps relu/);
        assert.doesNotMatch(text, /Secret/);
      },
    );
    await t.test(
      "Toute intervention invalide le bilan. Reporter une discussion exige un responsable et un motif",
      () => {
        const before = closureReview(id);
        const versionId = draftVersions(draft.id)[0].id;
        const [thread] = postComment(draft.id, {
          action: "start",
          versionId,
          quote: "Corps relu",
          message: "À suivre",
          mentions: [other.userId],
        }).threads;
        const close = (data: typeof before) => ({
          action: "close",
          snapshot: data.snapshot,
          assignments: Object.fromEntries(
            data.points.map((p) => [p.key, admin.userId]),
          ),
        });
        assert.throws(() => changeClosure(id, close(before)), { status: 409 });
        assert.equal(runWithAccess(other, openMentions).length, 1);
        const after = closureReview(id);
        assert.equal(after.points.filter((p) => p.kind === "thread").length, 3);
        postComment(draft.id, {
          action: "comment",
          id: thread.id,
          expected: 1,
          message: "Relancer",
        });
        assert.throws(() => changeClosure(id, close(after)), { status: 409 });
        const reviewed = closureReview(id);
        assert.throws(() => changeClosure(id, close(reviewed)), {
          status: 400,
        });
        const reasons = Object.fromEntries(
          reviewed.points
            .filter((p) => p.kind === "thread")
            .map((p) => [p.key, "Relancer le client le 12 mars"]),
        );
        changeClosure(id, { ...close(reviewed), reasons });
        assert.equal(
          closureReview(id).points.find((p) => p.kind === "thread")?.reason,
          "Relancer le client le 12 mars",
        );
        assert.doesNotMatch(
          JSON.stringify(closureReview(id)),
          /SecretPeritumia/,
        );
        assert.equal(runWithAccess(other, openMentions).length, 0);
      },
    );
    deleteMatter(id);
    assert.equal(
      db.prepare("SELECT count(*) n FROM client_portal_word_checks").get()!.n,
      0,
    );
  });
});
