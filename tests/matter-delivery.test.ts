import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import mammoth from "mammoth";
import { runWithAccess, type Access } from "../server/access";
import {
  teleIssues,
  teleName,
  teleFileLimit,
  type DeliverySource,
} from "../shared/matter-delivery";
import type { Matter, Piece } from "../src/types";

test("Le dépôt conserve les numéros de l’inventaire et signale les copies à corriger", () => {
  const sources: DeliverySource[] = [1, 2].map((n) => ({
    id: String(n),
    number: n,
    name: "Fichier.pdf",
    label: "Échéancier",
    revision: "test",
    size: 123,
    state: "attached",
    kind: "piece",
  }));
  const items = sources.map((s) => ({
    id: s.id,
    number: s.number!,
    revision: s.revision,
    label: s.label,
  }));
  assert.equal(
    teleName(12, "Échéancier / révisé & daté.pdf", "Fichier.pdf").name,
    "012 Echeancier revise date.pdf",
  );
  assert.deepEqual(teleIssues(items, sources), []);
  assert.match(
    teleIssues([{ ...items[0], label: "?!" }], sources).join(" "),
    /explicite/,
  );
  assert.match(
    teleIssues([{ ...items[0], label: "A".repeat(90) }], sources).join(" "),
    /80 caractères/,
  );
  assert.match(
    teleIssues([items[0], { ...items[1], number: 1 }], sources).join(" "),
    /plusieurs fois/,
  );
  assert.match(
    teleIssues([items[0], { ...items[1], number: 3 }], sources).join(" "),
    /continue/,
  );
  assert.match(
    teleIssues(items, [
      { ...sources[0], size: teleFileLimit + 1 },
      { ...sources[1], name: "archive.zip" },
    ]).join(" "),
    /32 Mo.*format non accepté/,
  );
});

test("Remise figée au destinataire, accusé et dépôt avec originaux du seul dossier autorisé", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-delivery-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const delivery = await import("../server/matter-delivery");
  const exhibits = await import("../server/exhibit-api");
  const a: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: "test",
    role: "admin",
    validate: () => true,
  };
  const matterId = randomUUID();
  function newPiece(name: string, bytes: Buffer): Piece {
    return {
      id: randomUUID(),
      matterId,
      name,
      size: bytes.length,
      pages: [],
      createdAt: new Date().toISOString(),
      contentHash: createHash("sha256").update(bytes).digest("hex"),
    };
  }
  try {
    await runWithAccess(a, async () => {
      const record: Matter = {
        id: matterId,
        title: "Recours Dupont",
        reference: "DOS-1",
        area: "Public",
        client: "Mme Dupont",
        visibility: "private",
        createdAt: "",
        updatedAt: "",
      };
      store.put("matters", record);
      const pdf = Buffer.from("%PDF original numérisé");
      const piece = store.saveImportedPiece(newPiece("Reçu.PDF", pdf));
      const legacy = { ...newPiece("Ancien.pdf", pdf), contentHash: undefined };
      store.saveImportedPiece(legacy);
      assert.throws(
        () => delivery.attachOriginal(matterId, legacy.id, pdf),
        /ancienne pièce/,
      );
      assert.throws(
        () =>
          delivery.attachOriginal(
            matterId,
            piece.id,
            Buffer.from("copie modifiée"),
          ),
        /empreinte/,
      );
      assert.equal(
        delivery.deliverySources(matterId).find((f) => f.id === piece.id)
          ?.state,
        "missing",
      );
      delivery.attachOriginal(matterId, piece.id, pdf);
      delivery.attachOriginal(matterId, piece.id, pdf);
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM piece_originals").get()?.n,
        1,
      );
      const archive = await exhibits.inspectBarreauZip(
        await new JSZip()
          .file("Corps du message.pdf", "courrier")
          .file("Acte.odt", "octets acte")
          .file("Non retenue.rtf", "lettre confidentielle")
          .generateAsync({ type: "nodebuffer" }),
        "Export.zip",
      );
      const [acte] = await exhibits.importBarreauZip(matterId, archive, [
        "Acte.odt",
      ]);
      const draft = {
        id: randomUUID(),
        matterId,
        title: "Conclusions",
        html: "<p>Version relue</p>",
        updatedAt: "2026-01-01",
      };
      store.saveDraft(draft);
      const available = delivery.deliverySources(matterId);
      assert.equal(available.find((f) => f.id === acte.id)?.state, "barreau");
      const items = available
        .filter((f) => f.state !== "legacy")
        .map((f) => ({
          id: f.id,
          number: f.number || 1,
          revision: f.revision,
          label: f.label,
        }));
      const form = {
        id: randomUUID(),
        items,
        date: "2026-02-01",
        recipient: "Me Martin",
        kind: "successor",
        paper: ["Décision signée"],
      };
      const [first, retry] = await Promise.all([
        delivery.saveHandover(matterId, form),
        delivery.saveHandover(matterId, form),
      ]);
      assert.deepEqual(retry, first);
      assert.equal(delivery.handoverHistory(matterId).length, 1);
      await assert.rejects(
        delivery.saveHandover(matterId, { ...form, recipient: "B" }),
        /autre sélection/,
      );
      const stored = store.db
        .prepare("SELECT archive FROM matter_handovers WHERE id=?")
        .get(form.id)!;
      const zip = await JSZip.loadAsync(stored.archive as Uint8Array);
      assert.deepEqual(
        await zip.file("Fichiers/001 Pièce 1.PDF")!.async("nodebuffer"),
        pdf,
      );
      assert.equal(
        await zip.file("Fichiers/002 Pièce 3.odt")!.async("string"),
        "octets acte",
      );
      assert.equal(
        Object.keys(zip.files).some((p) => p.includes("Non retenue")),
        false,
      );
      const text = async (name: string) =>
        (
          await mammoth.extractRawText({
            buffer: await zip.file(name)!.async("nodebuffer"),
          })
        ).value;
      assert.match(
        await text("Fichiers/003 Conclusions.docx"),
        /Version relue/,
      );
      assert.match(
        await text("Inventaire.docx"),
        /Confrère successeur · Me Martin[\s\S]*01\/02\/2026[\s\S]*Décision signée/,
      );
      assert.throws(
        () =>
          delivery.attachReceipt(
            matterId,
            form.id,
            "2026-01-31",
            "accuse.pdf",
            pdf,
          ),
        /précède/,
      );
      assert.equal(
        delivery.attachReceipt(
          matterId,
          form.id,
          "2026-02-02",
          "accusé.pdf",
          pdf,
        ).receipt?.name,
        "accusé.pdf",
      );
      assert.equal(
        delivery.attachReceipt(
          matterId,
          form.id,
          "2026-02-02",
          "accusé.pdf",
          pdf,
        ).receipt?.date,
        "2026-02-02",
      );
      assert.throws(
        () =>
          delivery.attachReceipt(
            matterId,
            form.id,
            "2026-02-03",
            "autre.pdf",
            pdf,
          ),
        /déjà/,
      );
      const filing = items
        .filter((i) => i.id !== draft.id)
        .map((i, n) => ({ ...i, number: n + 1 }));
      const batch = await JSZip.loadAsync(
        await delivery.teleArchive(matterId, filing),
      );
      assert.deepEqual(
        await batch.file("Fichiers/001 Piece 1.pdf")!.async("nodebuffer"),
        pdf,
      );
      assert.equal(
        await batch.file("Fichiers/002 Piece 3.odt")!.async("string"),
        "octets acte",
      );
      for (const identity of [
        { ...a, workspaceId: randomUUID() },
        { ...a, userId: randomUUID() },
      ]) {
        assert.throws(
          () =>
            runWithAccess(identity, () => delivery.deliverySources(matterId)),
          /introuvable/,
        );
        await assert.rejects(
          runWithAccess(identity, () => delivery.teleArchive(matterId, filing)),
          /introuvable/,
        );
        assert.throws(
          () =>
            runWithAccess(identity, () => delivery.handoverHistory(matterId)),
          /introuvable/,
        );
      }
      const read = { ...a, role: "reader" as const };
      await assert.rejects(
        runWithAccess(read, () => delivery.saveHandover(matterId, form)),
        /lecture seule/,
      );
      assert.throws(
        () =>
          runWithAccess(read, () =>
            delivery.attachOriginal(matterId, piece.id, pdf),
          ),
        /lecture seule/,
      );
      assert.throws(
        () =>
          runWithAccess(read, () =>
            delivery.attachReceipt(matterId, form.id, "2026-02-03", "a", pdf),
          ),
        /lecture seule/,
      );
      store.saveDraft({
        ...draft,
        html: "<p>Modifié</p>",
        updatedAt: "2026-02-02",
      });
      await assert.rejects(
        delivery.saveHandover(matterId, { ...form, id: randomUUID() }),
        /changé/,
      );
      store.put("pieces", { ...piece, label: "Quittance" } as Piece);
      await assert.rejects(
        delivery.teleArchive(matterId, filing),
        /sélection a changé/,
      );
      exhibits.removeBarreauMessage(matterId, archive.id);
      store.remove("pieces", piece.id);
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM piece_originals").get()?.n,
        0,
      );
      assert.equal(delivery.handoverHistory(matterId)[0].files.length, 3);
      store.deleteMatter(matterId);
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM matter_handovers").get()?.n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
