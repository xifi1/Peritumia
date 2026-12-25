import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runWithAccess } from "../server/access";
import type { Matter } from "../src/types";

test("Honoraires et préfacturation · vérifier puis retirer uniquement la saisie confirmée", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-fees-drafts-"));
  process.env.DATA_DIR = dir;
  const { db, put } = await import("../server/store");
  await import("../server/auth");
  const { saveFeeStatement, feeStatement } =
    await import("../server/matter-fees");
  const { changeBilling, billing } = await import("../server/prebilling");
  const { readInputDrafts, saveInputDraft } =
    await import("../server/input-drafts");
  const userId = randomUUID(),
    workspaceId = randomUUID(),
    id = randomUUID();
  const owner = { userId, workspaceId };
  const scope = { ...owner, matterId: id };
  const write = (key: string, revision = 0) =>
    saveInputDraft({
      ...scope,
      key,
      revision,
      values: { text: "saisie " + revision },
    });
  const read = (key: string) => readInputDrafts({ ...scope, key });
  try {
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      workspaceId,
      "Cabinet",
      "team",
    );
    db.prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)").run(
      userId,
      "Compte",
      "frais@example.test",
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      userId,
      workspaceId,
      "admin",
    );
    runWithAccess(
      { ...owner, role: "admin", sessionId: "test", validate: () => true },
      () => {
        const matter: Matter = {
          id,
          title: "Dossier",
          visibility: "team",
          client: "Client",
          reference: "DOS-1",
          area: "",
          createdAt: "",
          updatedAt: "",
        };
        put("matters", matter);
        const content = {
          scope: "Mission",
          terms: "",
          convention: "",
          entries: [],
        };
        const first = {
          expected: 0,
          content,
          inputDraft: { ...owner, revision: 1 },
        };
        write("fees-mission");
        write("fees-mission", 1);
        write("fees-entry");
        assert.throws(() => saveFeeStatement(id, first), { status: 409 });
        assert.throws(
          () =>
            saveFeeStatement(id, {
              ...first,
              inputDraft: { ...owner, userId: randomUUID(), revision: 2 },
            }),
          { status: 403 },
        );
        assert.equal(feeStatement(id).revision, 0);
        const submit = { ...first, inputDraft: { ...owner, revision: 2 } };
        assert.equal(saveFeeStatement(id, submit).revision, 1);
        assert.deepEqual(read("fees-mission"), { revision: 3, values: null });
        write("fees-mission", 3);
        assert.equal(saveFeeStatement(id, submit).revision, 1);
        assert.deepEqual(read("fees-mission"), {
          revision: 4,
          values: { text: "saisie 3" },
        });

        const line = {
          id: randomUUID(),
          label: "Audience",
          kind: "service",
          date: "2026-01-03",
          approval: "",
          cents: 12540,
        };
        const add = {
          content: { ...content, entries: [line] },
          expected: 1,
          inputDraft: { ...owner, revision: 1, lineId: line.id },
        };
        assert.throws(() =>
          saveFeeStatement(id, {
            ...add,
            inputDraft: { ...add.inputDraft, lineId: randomUUID() },
          }),
        );
        assert.equal(saveFeeStatement(id, add).revision, 2);
        assert.deepEqual(read("fees-entry"), { revision: 2, values: null });
        const key = "fees-" + line.id;
        write(key);
        write("prebill:validate:");
        const validate = {
          expected: 0,
          confirmed: true,
          inputDraft: { ...owner, revision: 0 },
          action: {
            kind: "validate",
            statement: 2,
            note: "",
            through: "2026-01-31",
            reasons: {},
            useAdvances: false,
            decisions: {},
          },
        };
        assert.throws(() => changeBilling(id, feeStatement, validate), {
          status: 409,
        });
        assert.equal(billing(id, feeStatement(id)).batches.length, 0);
        validate.inputDraft.revision = 1;
        const batch = changeBilling(id, feeStatement, validate).batches[0];
        assert.equal(batch.total, 12540);
        assert.deepEqual(read("prebill:validate:"), {
          revision: 2,
          values: null,
        });
        // The line is now frozen. Rolling back its removal also restores its draft.
        assert.throws(
          () => saveFeeStatement(id, { ...add, expected: 2, content }),
          { status: 409 },
        );
        assert.deepEqual(read(key), {
          revision: 1,
          values: { text: "saisie 0" },
        });
        const invoice = "prebill:invoice:" + batch.id;
        write(invoice);
        const attach = {
          expected: 1,
          confirmed: true,
          inputDraft: { ...owner, revision: 1 },
          action: {
            kind: "invoice",
            id: batch.id,
            reference: "FAC-1",
            due: "2026-02-01",
          },
        };
        assert.throws(
          () =>
            changeBilling(id, feeStatement, {
              ...attach,
              inputDraft: { ...owner, revision: 1, workspaceId: randomUUID() },
            }),
          { status: 403 },
        );
        assert.equal(
          changeBilling(id, feeStatement, attach).batches[0].invoice?.reference,
          "FAC-1",
        );
        assert.deepEqual(read(invoice), { revision: 2, values: null });
      },
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
