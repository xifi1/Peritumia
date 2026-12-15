import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runWithAccess, type Access } from "../server/access";
import { importIssue, suggestCategory } from "../shared/folder-import";
import type { Draft, Matter } from "../src/types";

test("Le classement privilégie le fichier puis remonte les répertoires", () => {
  assert.equal(
    suggestCategory("Martin/Contrats/Facture 1.PDF"),
    "Factures et paiements",
  );
  assert.equal(suggestCategory("Contrats/Écritures/scan.txt"), "Écritures");
  assert.equal(suggestCategory("Divers/scan.docx"), "À classer");
  for (const path of [
    "../secret.txt",
    "C:/secret.txt",
    "/local/doc.pdf",
    "dir//test.txt",
    "fichier.zip",
    "dir/.temp.txt",
    "Nul\u0000.txt",
    "dir/~$doc.docx",
  ])
    assert.ok(importIssue(path, 100), path);
  assert.ok(importIssue("vide.md", 0));
  assert.ok(importIssue("dossier/f.pdf", 20 * 1024 * 1024 + 1));
  assert.equal(importIssue("2026/Contrats/Exemple signé.DOCX", 200), "");
});

test("Reprise et commentaires internes dans un cabinet fictif", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-document-tools-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, saveDraft, get, put, list, remove } =
    await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { importFolderFile } = await import("../server/document-tools");
  const { discussion, openMentions, postComment } =
    await import("../server/document-threads");
  const workspaceId = randomUUID();
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    workspaceId,
    "Test",
    "team",
  );
  function member(name: string, role: Access["role"]): Access {
    const userId = randomUUID();
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      userId,
      userId + "@example.test",
      name,
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      userId,
      workspaceId,
      role,
    );
    return {
      userId,
      workspaceId,
      role,
      sessionId: "test",
      validate: () => true,
    };
  }
  const admin = member("Claire", "admin"),
    editor = member("Julien", "editor"),
    reader = member("Lisa", "reader");
  const now = new Date().toISOString();
  const matter: Matter = {
    id: randomUUID(),
    title: "École fictive",
    reference: "PT",
    client: "Client fictif",
    area: "Civil",
    visibility: "team",
    createdAt: now,
    updatedAt: now,
  };
  const draft: Draft = {
    id: randomUUID(),
    title: "Projet",
    html: "<p>Prix &amp; frais</p><p>Un jour, un jour</p>",
    updatedAt: now,
    matterId: matter.id,
  };
  runWithAccess(admin, () => {
    put("matters", matter);
    saveDraft(draft);
  });
  const bytes = Buffer.from("Première facture fictive");
  const selection =
    createHash("sha256").update(bytes).digest("hex") + ":Justificatifs";
  const fields = {
    selection,
    label: "Première facture",
    path: "2026/Contrat/facture.txt",
  };
  const upload = () =>
    importFolderFile(matter.id, "facture.txt", bytes, fields);
  await t.test(
    "Classement modifié, original joint, doublons simultanés et empreintes",
    async () => {
      await assert.rejects(runWithAccess(reader, upload), { status: 403 });
      await assert.rejects(
        runWithAccess({ ...admin, workspaceId: randomUUID() }, upload),
        { status: 404 },
      );
      await runWithAccess(admin, async () => {
        await assert.rejects(
          importFolderFile(
            matter.id,
            "facture.txt",
            Buffer.from("Modifié"),
            fields,
          ),
          { status: 409 },
        );
        await assert.rejects(
          importFolderFile(matter.id, "facture.txt", bytes, {
            ...fields,
            path: "../facture.txt",
          }),
        );
        const results = await Promise.all([upload(), upload()]);
        assert.deepEqual(results.map((r) => r.duplicate).sort(), [false, true]);
        const piece = results[0].piece;
        assert.equal(piece.number, 1);
        assert.equal(piece.label, fields.label);
        assert.equal(piece.folderImport?.sourcePath, fields.path);
        assert.equal(piece.folderImport?.category, "Justificatifs");
        assert.deepEqual(
          Buffer.from(
            db
              .prepare("SELECT bytes FROM piece_originals WHERE piece_id=?")
              .get(piece.id)!.bytes as Uint8Array,
          ),
          bytes,
        );
        assert.equal(
          (
            await importFolderFile(matter.id, "renommée.txt", bytes, {
              ...fields,
              path: "renommée.txt",
            })
          ).piece.id,
          piece.id,
        );
        assert.equal(list("pieces").length, 1);
      });
    },
  );
  const versionId = runWithAccess(admin, () => discussion(draft.id).head!.id);
  const input = {
    action: "start",
    versionId,
    quote: "Prix & frais",
    message: "Quelle base retenir ?",
    mentions: [editor.userId],
  };
  await t.test(
    "Passage exact de la dernière version, accès nominatifs et mention",
    () => {
      assert.throws(
        () => runWithAccess(reader, () => postComment(draft.id, input)),
        { status: 403 },
      );
      assert.throws(
        () =>
          runWithAccess({ ...admin, workspaceId: randomUUID() }, () =>
            discussion(draft.id),
          ),
        { status: 404 },
      );
      runWithAccess(admin, () => {
        assert.deepEqual(discussion(draft.id).candidates, [
          { id: editor.userId, name: "Julien" },
        ]);
        for (const quote of ["jour", "passage absent"])
          assert.throws(() => postComment(draft.id, { ...input, quote }), {
            status: 409,
          });
        for (const id of [reader.userId, randomUUID(), admin.userId])
          assert.throws(
            () => postComment(draft.id, { ...input, mentions: [id] }),
            { status: 403 },
          );
        const [thread] = postComment(draft.id, input).threads;
        assert.equal(thread.events[0].author, "Claire");
        assert.equal(get<Draft>("drafts", draft.id)?.html, draft.html);
        assert.equal(thread.mentionsMe, false);
        saveDraft({ ...draft, html: "<p>Autre version</p>" });
        assert.throws(() => postComment(draft.id, input), { status: 409 });
        assert.equal(discussion(draft.id).threads[0].versionId, versionId);
      });
      runWithAccess(editor, () => {
        const [row] = openMentions();
        assert.equal(row.draftId, draft.id);
        assert.equal(row.openCount, 1);
        assert.equal(discussion(draft.id).threads[0].mentionsMe, true);
      });
    },
  );
  await t.test(
    "Un transfert ne divulgue pas les échanges du dossier d’origine, même avec accès à la version",
    () => {
      const target = {
        ...matter,
        id: randomUUID(),
        title: "Autre dossier partagé",
      };
      const thread = runWithAccess(admin, () => {
        const [row] = discussion(draft.id).threads;
        put("matters", target);
        saveDraft({ ...draft, matterId: target.id });
        return row;
      });
      runWithAccess(editor, () => {
        assert.deepEqual(openMentions(), []);
        assert.deepEqual(discussion(draft.id).threads, []);
        assert.throws(
          () =>
            postComment(draft.id, {
              id: thread.id,
              expected: 1,
              action: "resolve",
            }),
          { status: 404 },
        );
        assert.throws(() => postComment(draft.id, { ...input, mentions: [] }), {
          status: 409,
        });
      });
      runWithAccess(admin, () => saveDraft(draft));
      runWithAccess(editor, () =>
        assert.equal(openMentions()[0].draftId, draft.id),
      );
    },
  );
  await t.test(
    "Réponse concurrente, résolution, réouverture et retrait d’accès",
    () => {
      const id = runWithAccess(admin, () => discussion(draft.id).threads[0].id);
      runWithAccess(editor, () => {
        const reply = {
          id,
          action: "comment",
          expected: 1,
          message: "Le montant HT.",
        };
        postComment(draft.id, reply);
        assert.throws(() => postComment(draft.id, reply), { status: 409 });
        const [thread] = postComment(draft.id, {
          id,
          action: "resolve",
          expected: 2,
        }).threads;
        assert.equal(thread.resolved, true);
        assert.equal(thread.events[1].author, "Julien");
        assert.equal(thread.events[1].message, reply.message);
        assert.deepEqual(openMentions(), []);
        assert.throws(() => postComment(draft.id, { ...reply, expected: 3 }), {
          status: 409,
        });
        postComment(draft.id, { id, action: "reopen", expected: 3 });
        assert.equal(openMentions().length, 1);
      });
      db.prepare("INSERT INTO matter_policies VALUES (?,?)").run(
        matter.id,
        JSON.stringify({ members: [admin.userId] }),
      );
      runWithAccess(editor, () => {
        assert.deepEqual(openMentions(), []);
        assert.throws(() => discussion(draft.id), { status: 404 });
      });
      runWithAccess(admin, () => {
        assert.throws(
          () =>
            postComment(draft.id, {
              id,
              action: "comment",
              expected: 4,
              message: "Relire.",
              mentions: [editor.userId],
            }),
          { status: 403 },
        );
        remove("drafts", draft.id);
        for (const table of ["document_threads", "document_mentions"])
          assert.equal(
            db.prepare("SELECT COUNT(*) AS n FROM " + table).get()!.n,
            0,
          );
      });
    },
  );
});
