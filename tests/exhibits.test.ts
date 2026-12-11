import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import JSZip from "jszip";
import { checkExhibits } from "../shared/exhibits";
import { runWithAccess, type Access } from "../server/access";

test("contrôle des citations isolées, listes et plages dans deux bordereaux distincts", () => {
  const results = checkExhibits(
    "Voir pièce n° 7. Puis pièce 7.\nPièces adverses n° 5 à 7, 9 et 11.\nPièce n° 5 (partie adverse).",
    [
      { number: 7, name: "Facture" },
      { number: 9, opponentNumber: 5, name: "Réponse" },
    ],
  );
  assert.equal(results.length, 6);
  assert.deepEqual(results[0].names, ["Facture"]);
  assert.deepEqual(
    results[0].occurrences.map((o) => o.offset),
    [5, 22],
  );
  assert.deepEqual(results[1].names, ["Réponse"]);
  assert.equal(results[1].occurrences.length, 2);
  assert.deepEqual(
    results.slice(2).map((f) => [f.number, f.names]),
    [
      [6, []],
      [7, []],
      [9, []],
      [11, []],
    ],
  );
});

test("l’archive conserve le message, tous les originaux et la sélection sans doublons", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-exhibits-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const {
    inspectBarreauZip,
    importBarreauZip,
    storedBarreauMessages,
    removeBarreauMessage,
  } = await import("../server/exhibit-api");
  const zip = new JSZip();
  zip.file("courrier/Corps du message.pdf", Buffer.from("%PDF-test-message"));
  zip.file("courrier/annexes/preuve.txt", "Facture fictive");
  zip.file("courrier/image.png", Buffer.from([1, 2, 3]));
  const originalZip = await zip.generateAsync({ type: "nodebuffer" });
  const archive = await inspectBarreauZip(originalZip, "Export 1.zip");
  assert.equal(archive.files.length, 3);
  assert.equal(archive.files.filter((f) => f.body).length, 1);
  const mid = randomUUID();
  const a: Access = {
    sessionId: "test",
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
  try {
    await runWithAccess(a, async () => {
      store.put("matters", { id: mid });
      const [piece] = await importBarreauZip(mid, archive, [
        "courrier/annexes/preuve.txt",
      ]);
      assert.equal(
        store.db
          .prepare(
            "SELECT sha256 FROM barreau_archives WHERE matter_id=? AND message_id=?",
          )
          .get(mid, archive.id)!.sha256,
        createHash("sha256").update(originalZip).digest("hex"),
      );
      assert.equal(piece.number, 1);
      assert.equal(piece.pages[0].text, "Facture fictive");
      assert.deepEqual(
        (
          await importBarreauZip(mid, archive, ["courrier/annexes/preuve.txt"])
        ).map((p) => p.id),
        [piece.id],
      );
      assert.equal(storedBarreauMessages(mid).length, 1);
      assert.equal(
        storedBarreauMessages(mid)[0].files.find((f) => f.name === "image.png")
          ?.pieceId,
        undefined,
      );
      assert.deepEqual(
        Buffer.from(
          store.db
            .prepare("SELECT bytes FROM barreau_files WHERE hash=?")
            .get(archive.files.find((f) => f.name === "image.png")!.hash)!
            .bytes as Uint8Array,
        ),
        Buffer.from([1, 2, 3]),
      );
      const [image] = await importBarreauZip(mid, archive, [
        "courrier/image.png",
      ]);
      assert.equal(image.number, 2);
      await assert.rejects(importBarreauZip(mid, archive, ["absent.txt"]));
      assert.throws(
        () =>
          runWithAccess({ ...a, userId: randomUUID() }, () =>
            storedBarreauMessages(mid),
          ),
        /introuvable/,
      );
      await assert.rejects(
        runWithAccess({ ...a, role: "reader" }, () =>
          importBarreauZip(mid, archive, []),
        ),
        /lecture seule/,
      );
      const secondZip = new JSZip();
      secondZip
        .file("Corps du message.pdf", "second message")
        .file("copie.txt", "Facture fictive");
      const secondArchive = await inspectBarreauZip(
        await secondZip.generateAsync({ type: "nodebuffer" }),
        "Nouvel envoi.zip",
      );
      await importBarreauZip(mid, secondArchive, ["copie.txt"]);
      assert.throws(
        () =>
          runWithAccess({ ...a, role: "reader" }, () =>
            removeBarreauMessage(mid, archive.id),
          ),
        /lecture seule/,
      );
      assert.throws(
        () =>
          runWithAccess({ ...a, userId: randomUUID() }, () =>
            removeBarreauMessage(mid, archive.id),
          ),
        /introuvable/,
      );
      removeBarreauMessage(mid, archive.id);
      removeBarreauMessage(mid, archive.id);
      assert.equal(storedBarreauMessages(mid).length, 1);
      const sharedFile = storedBarreauMessages(mid)[0].files.find(
        (f) => f.name === "copie.txt",
      )!;
      assert.equal(sharedFile.pieceId, piece.id);
      assert.equal(
        Buffer.from(
          store.db
            .prepare("SELECT bytes FROM barreau_files WHERE hash=?")
            .get(sharedFile.hash)!.bytes as Uint8Array,
        ).toString(),
        "Facture fictive",
      );
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM barreau_files").get()!.n,
        2,
      );
      assert.equal(store.list("pieces").length, 2);
      store.deleteMatter(mid);
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM barreau_files").get()!.n,
        0,
      );
    });
    const invalid = new JSZip().file("preuve.txt", "Pièce");
    await assert.rejects(
      inspectBarreauZip(
        await invalid.generateAsync({ type: "nodebuffer" }),
        "bad.zip",
      ),
      /Corps du message/,
    );
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ZIP Windows : noms DOS accentués, séparateurs et copies dans une même archive", async () => {
  // The ZIP fixture uses an unflagged OEM filename, as produced by legacy archivers.
  const source = new JSZip();
  source.file("Export\\Corps du message.pdf", "Corps du message");
  source.file("Export\\R@ponse.txt", "Contenu unique");
  source.file("Export\\copie.txt", "Contenu unique");
  const buffer = await source.generateAsync({ type: "nodebuffer" });
  for (let i = 0; i < buffer.length; i++)
    if (buffer.subarray(i, i + 6).equals(Buffer.from("R@pons")))
      buffer[i + 1] = 0x82;
  const { inspectBarreauZip } = await import("../server/exhibit-api");
  const found = await inspectBarreauZip(buffer, "export.zip");
  assert.deepEqual(
    found.files.map((f) => f.path),
    ["Export/Corps du message.pdf", "Export/Réponse.txt", "Export/copie.txt"],
  );
  assert.equal(found.files[2].duplicatePath, "Export/Réponse.txt");
});

test("l’éditeur sélectionne la deuxième citation identique dans le bon paragraphe", async () => {
  const { readFile } = await import("node:fs/promises");
  const { runInNewContext } = await import("node:vm");
  const code = await readFile(
    new URL("../server/office-plugin.js", import.meta.url),
    "utf8",
  );
  const paras = ["Autre pièce 7.", "Voir pièce 7, puis pièce 7."];
  let selected: number[] | undefined;
  let callback!: (e: unknown) => void;
  let result: unknown;
  const top = {
    postMessage: (r: { value: unknown }) => {
      result = r.value;
    },
  };
  const Asc = {
    scope: {},
    plugin: {
      callCommand: (
        f: () => unknown,
        _close: boolean,
        _recalc: boolean,
        reply: (v: unknown) => void,
      ) => reply(f()),
    },
  };
  const window = {
    top,
    Asc,
    location: { origin: "https://cabinet.test" },
    addEventListener: (_name: string, cb: typeof callback) => {
      callback = cb;
    },
  };
  runInNewContext(code, {
    document: { body: { dataset: { channel: "test" } } },
    window,
    Asc,
    Api: {
      GetDocument: () => ({
        GetAllParagraphs: () =>
          paras.map((str, idx) => ({
            GetText: () => str + "\r\n",
            GetRange: (start: number, end: number) => ({
              GetText: () => str.slice(start, end),
              Select: () => {
                selected = [idx, start, end];
              },
            }),
          })),
      }),
    },
  });
  const send = (command: string, occurrence?: unknown) =>
    callback({
      source: top,
      origin: window.location.origin,
      data: { id: "call", channel: "test", command, occurrence },
    });
  send("exhibitText");
  const occurrence = checkExhibits(String(result), [])[0].occurrences[2];
  assert.equal(occurrence.paragraphIndex, 1);
  send("locateExhibit", occurrence);
  assert.equal(result, true);
  assert.deepEqual(selected, [1, 19, 26]);
});
