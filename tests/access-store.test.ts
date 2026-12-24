import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Access } from "../server/access";
test("Politiques du stockage : refus par défaut, relations et périmètre SQL", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-acl-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const a: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: "a",
    role: "admin",
    validate: () => true,
  };
  const b: Access = {
    ...a,
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: "b",
  };
  const editor: Access = {
    ...a,
    userId: randomUUID(),
    sessionId: "editor",
    role: "editor",
  };
  const reader: Access = { ...editor, sessionId: "reader", role: "reader" };
  const own = randomUUID(),
    shared = randomUUID(),
    draft = randomUUID();
  const as = <T>(user: Access, work: () => T) => runWithAccess(user, work);
  const denies = (work: () => unknown, status: number) =>
    assert.throws(work, (e: any) => e.status === status);
  try {
    as(a, () => {
      store.put("matters", {
        id: own,
        title: "Private",
        visibility: "private",
      } as any);
      store.put("matters", {
        id: shared,
        title: "Shared",
        visibility: "team",
      } as any);
      store.saveDraft({
        id: draft,
        title: "Document",
        html: "<p>Content</p>",
        matterId: shared,
        updatedAt: new Date().toISOString(),
      });
    });
    await t.test(
      "Lectures privées, espaces distincts, lecteurs et sessions invalides",
      () => {
        denies(() => store.list("matters"), 401);
        as(b, () => {
          assert.equal(store.get("drafts", draft), undefined);
          assert.deepEqual(store.draftVersions(draft), []);
          denies(() => store.put("drafts", { id: draft }), 404);
          denies(() => store.remove("drafts", draft), 404);
        });
        as(editor, () => {
          assert.equal(store.get("matters", own), undefined);
          assert.ok(store.get("drafts", draft));
          denies(
            () =>
              store.put("pieces", { id: randomUUID(), matterId: own } as any),
            404,
          );
        });
        as(reader, () => {
          assert.ok(store.get("drafts", draft));
          denies(() => store.put("drafts", { id: draft }), 403);
          denies(() => store.deleteMatter(shared), 403);
        });
        as({ ...a, validate: () => false }, () =>
          denies(() => store.list("drafts"), 401),
        );
      },
    );
    await t.test(
      "Un éditeur devenu lecteur ne reçoit plus ses conversations",
      () => {
        const exchange = { id: randomUUID(), matterId: shared, messages: [] };
        as(editor, () => {
          store.put("conversations", exchange);
          assert.ok(store.get("conversations", exchange.id));
        });
        as(reader, () => {
          assert.ok(store.get("matters", shared));
          assert.ok(store.get("drafts", draft));
          assert.equal(store.get("conversations", exchange.id), undefined);
          assert.deepEqual(store.list("conversations"), []);
        });
        as(a, () => assert.ok(store.get("conversations", exchange.id)));
        as(b, () =>
          assert.equal(store.get("conversations", exchange.id), undefined),
        );
      },
    );
    await t.test("Rôle inconnu et type de ressource inconnu refusés", () => {
      as({ ...a, role: "unexpected" as any }, () =>
        denies(() => store.list("drafts"), 401),
      );
      as(a, () =>
        denies(
          () => store.put("unrecognized" as any, { id: randomUUID() }),
          400,
        ),
      );
    });
    await t.test(
      "Seul le premier transfert d’historique invalide les éditeurs ouverts",
      () => {
        as(a, () => {
          const id = randomUUID();
          store.saveDraft({
            id,
            title: "Projet privé",
            html: "<p>Révision</p>",
            matterId: own,
            updatedAt: "",
          });
          const head = store.draftVersions(id)[0].id;
          const move = {
            requestId: randomUUID(),
            action: "history" as const,
            matterId: shared,
            versionId: head,
            expectedHead: head,
            expectedCount: 1,
          };
          assert.equal(store.shareDraft(id, move).moved, true);
          assert.equal(store.shareDraft(id, move).moved, false);
        });
      },
    );
    await t.test(
      "Versions et fichiers Word ne peuvent référencer un document étranger",
      () => {
        as(b, () => {
          denies(
            () =>
              store.put("draftVersions", {
                id: randomUUID(),
                draftId: draft,
                draft: { id: draft },
              } as any),
            404,
          );
          denies(
            () =>
              store.put("office", {
                id: `office:${draft}`,
                matterId: "",
                base64: "fake",
              } as any),
            404,
          );
        });
      },
    );
    await t.test(
      "L’historique reste filtré par espace même avec une ligne incohérente préexistante",
      () => {
        const id = randomUUID();
        store.db
          .prepare(
            "INSERT INTO records(kind,id,data,workspace_id,owner_id) VALUES(?,?,?,?,?)",
          )
          .run(
            "draftVersions",
            id,
            JSON.stringify({
              id,
              draftId: draft,
              title: "Foreign confidential",
              number: 99,
            }),
            b.workspaceId,
            b.userId,
          );
        as(a, () =>
          assert.ok(!store.draftVersions(draft).some((v) => v.id === id)),
        );
        as(a, () => store.deleteMatter(shared));
        assert.ok(
          store.db.prepare("SELECT 1 FROM records WHERE id=?").get(id),
          "Cascade must not delete rows belonging to another workspace",
        );
      },
    );
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
