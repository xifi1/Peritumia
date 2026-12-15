import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess } from "../server/access";
import type { Draft } from "../src/types";

test("Le classement interne suit les versions, renommages et copies. La remise repart d’un texte relu.", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-note-"));
  process.env.DATA_DIR = dir;
  const {
    db,
    saveDraft,
    get,
    draftVersions,
    put,
    shareDraft,
    restoreDraftVersion,
  } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { isInternalDocument, createReviewedCopy } =
    await import("../server/internal-documents");
  const actor = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "editor" as const,
    validate: () => true,
    sessionId: randomUUID(),
  };
  const id = randomUUID();
  runWithAccess(actor, () => {
    const mid = randomUUID();
    const matter = { id: mid, visibility: "team", title: "Affaire" };
    put("matters", matter);
    const note: Draft = {
      id,
      internalOnly: true,
      title: "Analyse",
      html: "<h1>Secret</h1>",
      updatedAt: new Date().toISOString(),
      matterId: "",
    };
    saveDraft(note, Buffer.from("commentaire confidentiel"));
    const v1 = draftVersions(id)[0].id;
    saveDraft({ ...note, title: "Renommée", internalOnly: false });
    const v2 = draftVersions(id)[0].id;
    assert.equal(isInternalDocument(id), true);
    assert.equal(restoreDraftVersion(id, v1, v2).internalOnly, true);
    const current = draftVersions(id)[0].id;
    const { draft } = shareDraft(id, {
      action: "copy",
      requestId: randomUUID(),
      matterId: mid,
      versionId: v1,
      expectedCount: 3,
      expectedHead: current,
    });
    assert.equal(isInternalDocument(draft.id), true);
    const versionId = draftVersions(draft.id)[0].id;
    const request = {
      title: "Courrier",
      recipient: "Client",
      text: "Bonjour\n<exemple> & fin",
      reviewed: true,
      versionId,
    };
    assert.throws(() =>
      createReviewedCopy(draft.id, { ...request, reviewed: false }),
    );
    assert.throws(
      () => createReviewedCopy(draft.id, { ...request, versionId: v1 }),
      /changé/,
    );
    assert.throws(
      () =>
        runWithAccess({ ...actor, role: "reader" }, () =>
          createReviewedCopy(draft.id, request),
        ),
      /lecture seule/,
    );
    const clean = createReviewedCopy(draft.id, request);
    assert.equal(clean.matterId, mid);
    assert.equal(clean.html, "<p>Bonjour</p><p>&lt;exemple&gt; &amp; fin</p>");
    assert.equal(isInternalDocument(clean.id), false);
    assert.equal(get("office", "office:" + clean.id), undefined);
    assert.equal(draftVersions(clean.id).length, 1);
    const event = db
      .prepare("SELECT who,event FROM matter_events WHERE matter_id=?")
      .get(mid)!;
    assert.equal(event.who, actor.userId);
    for (const value of [draft.id, clean.id, versionId, "Client"])
      assert.ok(String(event.event).includes(value));
    assert.equal(isInternalDocument(draft.id), true);
  });
  assert.equal(isInternalDocument(id), true);
});
