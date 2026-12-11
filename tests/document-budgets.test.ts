import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { setTimeout as wait } from "node:timers/promises";
import type { Request, Response } from "express";
import JSZip from "jszip";
import { Document, Packer, Paragraph } from "docx";
import { chargeOcrPixels, textBudget } from "../server/document-processing";
import { DocumentQueue } from "../server/document-queue";
import {
  documentRequestSignal,
  receiveImportedDocument,
  uploadAdmission,
} from "../server/document-upload";
import {
  archiveZipLimits,
  inspectZipDirectory,
  readZipPart,
  ZipEntryNames,
} from "../server/document-zip";
import {
  convertWordDocument,
  extractDocument,
  previewAttachmentText,
} from "../server/documents";

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, promise };
}

test("La file borne l’attente et conserve son créneau jusqu’à la fin du nettoyage", async () => {
  const queue = new DocumentQueue(1, 1);
  const clean = deferred();
  const running = new AbortController(),
    waiting = new AbortController();
  const first = queue.run(async (signal) => {
    await clean.promise;
    signal.throwIfAborted();
  }, running.signal);
  const second = queue.run(async () => "deux", waiting.signal);
  await assert.rejects(
    queue.run(async () => "trois"),
    { status: 429 },
  );
  waiting.abort();
  await assert.rejects(second, { status: 408 });
  running.abort();
  const third = queue.run(async () => "trois");
  await assert.rejects(
    queue.run(async () => "quatre"),
    { status: 429 },
  );
  clean.release();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(await third, "trois");
  const timed = new DocumentQueue(1, 0, 15);
  await assert.rejects(
    timed.run((signal) => wait(1000, null, { signal })),
    { name: "AbortError" },
  );
  assert.equal(await timed.run(async () => 1), 1);
});

test("Le multipart réserve avant lecture et rend le créneau sur succès, interruption et expiration", async () => {
  const admit = uploadAdmission(1, 35, 40);
  const call = (bytes?: string) => {
    const req = Object.assign(new Readable({ read() {} }), {
      headers: { "content-length": bytes },
    });
    class MockResponse extends EventEmitter {
      code = 200;
      status(code: number) {
        this.code = code;
        return this;
      }
      setHeader() {}
      json() {
        this.emit("finish");
      }
      destroy() {
        this.emit("close");
      }
    }
    const res = new MockResponse();
    let error: { status?: number } | undefined;
    admit(req as unknown as Request, res as unknown as Response, (e) => {
      error = e as typeof error;
    });
    return {
      req,
      res,
      error,
      signal: documentRequestSignal(res as unknown as Response),
    };
  };
  assert.equal(call("41").error?.status, 413);
  const first = call();
  const refused = call();
  assert.equal(refused.error?.status, 429);
  assert.equal(refused.req.listenerCount("data"), 0);
  first.res.emit("finish");
  first.res.emit("close");
  const second = call();
  assert.ok(second.signal && !second.signal.aborted);
  second.req.emit("aborted");
  assert.ok(second.signal.aborted);
  const chunked = call();
  chunked.req.emit("data", Buffer.alloc(20));
  chunked.req.emit("data", Buffer.alloc(21));
  assert.equal(chunked.res.code, 413);
  assert.ok(chunked.signal?.aborted);
  const third = call();
  await wait(60);
  assert.ok(third.signal?.aborted);
  const final = call();
  assert.equal(final.error, undefined);
  final.res.emit("finish");
});

test("Le formulaire ordinaire reçoit le fichier et limite ses champs", async () => {
  const parse = async (fields: Record<string, string>) => {
    const form = new FormData();
    form.set("file", new Blob(["preuve"]), "piece.txt");
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    const body = new globalThis.Response(form),
      buffer = Buffer.from(await body.arrayBuffer());
    const req = Object.assign(Readable.from([buffer]), {
      headers: {
        "content-type": body.headers.get("content-type"),
        "content-length": String(buffer.length),
      },
      method: "POST",
    });
    const request = req as unknown as Request;
    await new Promise<void>((resolve, reject) =>
      receiveImportedDocument(request, new EventEmitter() as Response, (e) =>
        e ? reject(e) : resolve(),
      ),
    );
    return request.file?.buffer.toString();
  };
  assert.equal(
    await parse({ matterId: "", temporary: "true", ocrPages: "1,2" }),
    "preuve",
  );
  await assert.rejects(
    parse({ matterId: "", temporary: "true", ocrPages: "", autre: "x" }),
    { name: "MulterError" },
  );
  await assert.rejects(parse({ matterId: "a".repeat(1025) }), {
    code: "LIMIT_FIELD_VALUE",
  });
});

test("Le répertoire physique et la lecture réelle des parties utilisent des budgets distincts", async () => {
  const zip = new JSZip().file("un.txt", "abc").file("deux.txt", "de");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  assert.equal(inspectZipDirectory(buffer, archiveZipLimits), 2);
  assert.throws(
    () => inspectZipDirectory(buffer, { ...archiveZipLimits, entries: 1 }),
    { status: 413 },
  );
  assert.throws(
    () => inspectZipDirectory(buffer, { ...archiveZipLimits, total: 4 }),
    { status: 413 },
  );
  const budget = { remaining: 4 };
  assert.equal(
    (await readZipPart(zip.file("un.txt")!, budget, 3, true)).toString(),
    "abc",
  );
  await assert.rejects(readZipPart(zip.file("deux.txt")!, budget, 3, false), {
    status: 413,
  });
  await assert.rejects(
    readZipPart(zip.file("un.txt")!, { remaining: 10 }, 2, false),
    { status: 413 },
  );
});

test("Les noms bruts, Unicode et DOS sont comparés avant l’indexation des entrées", () => {
  const same = new ZipEntryNames();
  same.add(Buffer.from("a"), ["a"]);
  assert.throws(() => same.add(Buffer.from("a"), ["a"]), { status: 422 });
  const names = new ZipEntryNames();
  names.add(Buffer.from("été"), ["pièces\\été.txt"]);
  assert.throws(
    () =>
      names.add(Buffer.from("été".normalize("NFD")), [
        "pièces/été.txt".normalize("NFD"),
      ]),
    { status: 422 },
  );
});

test("Le texte et les pixels OCR sont cumulés avant le rendu de la page suivante", () => {
  const budget = { pixels: 9 };
  chargeOcrPixels(budget, 1.5, 3);
  assert.equal(budget.pixels, 3);
  assert.throws(() => chargeOcrPixels(budget, 2, 2), { status: 413 });
  assert.equal(budget.pixels, 3);
  assert.equal(textBudget("été", 3), "été");
  assert.throws(() => textBudget("été", 2), { status: 413 });
});

test("Une trame Word ordinaire passe par la conversion, l’extraction et l’aperçu bornés", async () => {
  const buffer = await Packer.toBuffer(
    new Document({
      sections: [{ children: [new Paragraph("Mention fictive")] }],
    }),
  );
  assert.match(await convertWordDocument(buffer, true), /Mention fictive/);
  assert.match(
    (await extractDocument(buffer, "annexe.docx"))[0].text,
    /Mention fictive/,
  );
  assert.match(
    await previewAttachmentText(buffer, "annexe.docx"),
    /Mention fictive/,
  );
  const controller = new AbortController();
  const pending = extractDocument(buffer, "annexe.docx", [], controller.signal);
  controller.abort();
  await assert.rejects(pending, { status: 408 });
  assert.match(await convertWordDocument(buffer, false), /Mention fictive/);
});
