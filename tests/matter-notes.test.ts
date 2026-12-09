import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Access } from "../server/access";
test("Chronologie et passation : sources exactes, droits par dossier, concurrence et suppression", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-passation-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { matterNotes, saveMatterNote } =
    await import("../server/matter-notes");
  const ws = randomUUID(),
    matter = randomUUID(),
    archived = randomUUID(),
    pieceId = randomUUID(),
    draftId = randomUUID(),
    id = randomUUID();
  const admin: Access = {
    userId: "a",
    workspaceId: ws,
    sessionId: "a",
    role: "admin",
    validate: () => true,
  };
  const reader: Access = { ...admin, userId: "reader", role: "reader" };
  const as = <T>(access: Access, work: () => T) => runWithAccess(access, work);
  const passage = {
    kind: "piece",
    pieceId,
    page: 2,
    offset: 8,
    quote: "6 000 EUR",
  };
  const content = {
    kind: "fact",
    text: "Solde déclaré",
    date: "2026-06-20",
    status: "Allégué",
    source: passage,
  };
  const post = (expected: number, value = content) =>
    saveMatterNote(matter, { id, expected, content: value });
  try {
    as(admin, () => {
      for (const [key, visibility] of [
        [matter, "team"],
        [archived, "private"],
      ])
        store.put("matters", { id: key, visibility } as any);
      store.put("pieces", {
        id: pieceId,
        matterId: matter,
        pages: [{ number: 2, text: "Solde : 6 000 EUR" }],
      } as any);
      store.saveDraft({
        id: draftId,
        title: "Note",
        matterId: archived,
        updatedAt: "",
        html: "<p>Réserve</p>",
      });
      assert.throws(
        () => post(0, { ...content, source: { ...passage, page: 1 } }),
        { status: 409 },
      );
      assert.throws(
        () => post(0, { ...content, source: { ...passage, offset: 0 } }),
        { status: 409 },
      );
      assert.throws(
        () => saveMatterNote(archived, { id, expected: 0, content }),
        { status: 404 },
      );
      const versionId = store.draftVersions(draftId)[0].id;
      assert.throws(
        () =>
          saveMatterNote(matter, {
            id,
            expected: 0,
            content: {
              kind: "check",
              category: "Réserve de relecture",
              text: "Réserve",
              resolved: false,
              source: { kind: "version", draftId, versionId },
            },
          }),
        { status: 404 },
      );
      assert.equal(post(0).revision, 1);
      assert.equal(post(0).revision, 1);
      assert.equal(post(1, { ...content, status: "Contesté" }).revision, 2);
      assert.throws(() => post(1, { ...content, text: "Autre révision" }), {
        status: 409,
      });
    });
    as(reader, () => {
      assert.equal(matterNotes(matter).length, 1);
      assert.throws(() => post(2), { status: 403 });
      assert.throws(() => matterNotes(archived), { status: 404 });
    });
    as({ ...admin, workspaceId: randomUUID() }, () => {
      assert.throws(() => matterNotes(matter), { status: 404 });
      assert.throws(() => post(2), { status: 404 });
    });
    as(admin, () => {
      store.remove("pieces", pieceId);
      assert.equal(matterNotes(matter)[0].source?.kind, "piece");
      store.deleteMatter(matter);
      assert.equal(
        store.db.prepare("SELECT count(*) AS n FROM matter_notes").get()!.n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
