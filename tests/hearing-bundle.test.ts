import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { runWithAccess, type Access } from "../server/access";
import type { Matter, Piece } from "../src/types";

test("Dossier de plaidoirie d’un cabinet", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "peritumia-audience-"));
  process.env.DATA_DIR = temp;
  const store = await import("../server/store");
  t.after(() => {
    store.db.close();
    rmSync(temp, { recursive: true, force: true });
  });
  const { hearingOptions, hearingArchive } =
    await import("../server/hearing-bundle");
  const { deliverySources, attachOriginal } =
    await import("../server/matter-delivery");
  const editor: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "editor",
    sessionId: "test",
    validate: () => true,
  };
  const reader: Access = { ...editor, userId: randomUUID(), role: "reader" };
  const date = "2026-03-03";
  function matter(title: string) {
    const record: Matter = {
      id: randomUUID(),
      title,
      reference: "",
      client: "Client fictif",
      area: "Civil",
      visibility: "team",
      createdAt: date,
      updatedAt: date,
    };
    store.put("matters", record);
    return record.id;
  }
  function exhibit(
    matterId: string,
    name: string,
    bytes: Buffer,
    opponentNumber?: number,
  ) {
    return store.saveImportedPiece({
      id: randomUUID(),
      matterId,
      name,
      size: bytes.length,
      contentHash: createHash("sha256").update(bytes).digest("hex"),
      pages: [],
      createdAt: date,
      opponentNumber,
    });
  }
  function selection(piece: Piece) {
    const source = deliverySources(piece.matterId).find(
      (s) => s.id === piece.id,
    )!;
    return { id: source.id, revision: source.revision };
  }

  await runWithAccess(editor, async () => {
    const matterId = matter("Audience fictive");
    const draftId = randomUUID();
    store.saveDraft({
      id: draftId,
      matterId,
      title: "Conclusions",
      html: "<p>Défense du cabinet</p>",
      updatedAt: date,
    });
    const [version] = store.draftVersions(draftId);
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    const field = pdf.getForm().createTextField("Référence");
    field.setText("DOS-127");
    field.addToPage(page);
    const original = Buffer.from(await pdf.save());
    const formPiece = exhibit(matterId, "Formulaire.pdf", original);
    attachOriginal(matterId, formPiece.id, original);
    const input = {
      court: "Tribunal judiciaire",
      rg: "26/0001",
      toque: "A24",
      confirmed: true,
      combined: false,
      draftId,
      versionId: version.id,
      pieces: [selection(formPiece)],
    };

    await t.test(
      "le lecteur doit disposer d’une version visée, et un visa en attente ou demandant des corrections bloque l’export",
      async () => {
        await assert.rejects(
          runWithAccess(reader, () => hearingArchive(matterId, input)),
          {
            status: 403,
            message: /version visée/,
          },
        );
        const approvalId = randomUUID();
        store.db
          .prepare(
            `INSERT INTO version_approvals
        (id,draftId,versionId,requesterId,requesterName,reviewerId,reviewerName,requestedAt,state)
        VALUES(?,?,?,?,?,?,?,?,?)`,
          )
          .run(
            approvalId,
            draftId,
            version.id,
            editor.userId,
            "Rédacteur",
            randomUUID(),
            "Relecteur",
            date,
            "pending",
          );
        await assert.rejects(hearingArchive(matterId, input), {
          status: 409,
          message: /visa/,
        });
        store.db
          .prepare(
            "UPDATE version_approvals SET state='corrections' WHERE id=?",
          )
          .run(approvalId);
        await assert.rejects(hearingArchive(matterId, input), {
          status: 409,
          message: /visa/,
        });
        store.db
          .prepare("UPDATE version_approvals SET state='approved' WHERE id=?")
          .run(approvalId);
        const accepted = await runWithAccess(reader, () =>
          hearingArchive(matterId, input),
        );
        assert.ok(
          (await JSZip.loadAsync(accepted)).file(
            "03 - Pièces/0000000 - Bordereau.pdf",
          ),
        );
      },
    );

    await t.test(
      "le serveur vérifie la provenance et la révision des pièces proposées, ainsi que l’original",
      async () => {
        const other = exhibit(matter("Autre audience"), "Autre.pdf", original);
        attachOriginal(other.matterId, other.id, original);
        const opponent = exhibit(matterId, "Adverse.pdf", original, 32);
        attachOriginal(matterId, opponent.id, original);
        const obsolete = exhibit(matterId, "Annexe.pdf", original);
        attachOriginal(matterId, obsolete.id, original);
        const previous = selection(obsolete);
        store.put("pieces", { ...obsolete, label: "Nouveau libellé" } as Piece);
        const missing = exhibit(
          matterId,
          "Original attendu.pdf",
          Buffer.from("Pièce différente"),
        );
        assert.ok(
          !hearingOptions(matterId).pieces.some(
            (p) => p.id === opponent.id || p.id === other.id,
          ),
        );
        for (const piece of [selection(other), selection(opponent), previous]) {
          await assert.rejects(
            hearingArchive(matterId, { ...input, pieces: [piece] }),
            {
              status: 409,
              message: /liste des pièces a changé/,
            },
          );
        }
        await assert.rejects(
          hearingArchive(matterId, { ...input, pieces: [selection(missing)] }),
          {
            status: 409,
            message: /Original à rattacher/,
          },
        );
      },
    );

    await t.test(
      "un formulaire AcroForm reste utilisable et identique dans l’export en fichiers séparés",
      async () => {
        await assert.rejects(
          hearingArchive(matterId, { ...input, combined: true }),
          {
            status: 400,
            message: /formulaire.*fichiers séparés/i,
          },
        );
        const zip = await JSZip.loadAsync(
          await hearingArchive(matterId, input),
        );
        const entry = zip.file("03 - Pièces/0000001 - Formulaire.pdf");
        assert.ok(entry);
        const retained = await entry.async("nodebuffer");
        assert.deepEqual(retained, original);
        assert.equal(
          (await PDFDocument.load(retained))
            .getForm()
            .getTextField("Référence")
            .getText(),
          "DOS-127",
        );
      },
    );
  });
});
