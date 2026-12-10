import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import mammoth from "mammoth";
import { runWithAccess, type Access } from "../server/access";
import {
  emptyStatement,
  feeInCents,
  totalProvisions,
} from "../shared/matter-fees";
import type { Matter } from "../src/types";

test("Le relevé garde les montants en centimes et distingue mission, provisions et accord", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-fees-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { feeStatement, saveFeeStatement, feeStatementWord } =
    await import("../server/matter-fees");
  const admin: Access = {
    userId: "a",
    workspaceId: randomUUID(),
    role: "admin",
    sessionId: "s",
    validate: () => true,
  };
  const matter: Matter = {
    id: randomUUID(),
    title: "Affaire S",
    reference: "A1",
    client: "Client S",
    visibility: "team",
    area: "",
    createdAt: "",
    updatedAt: "",
  };
  try {
    await runWithAccess(admin, async () => {
      store.put("matters", matter);
      assert.equal(feeStatement(matter.id).revision, 0);
      assert.equal(feeInCents("12345,67"), 1234567);
      assert.throws(() => feeInCents("1,234"));
      const item = {
        id: randomUUID(),
        kind: "advance",
        label: "Provision par virement",
        date: "2026-03-05",
        cents: 10025,
        approval: "",
      };
      const extra = {
        ...item,
        id: randomUUID(),
        kind: "proposed",
        label: "Expertise complémentaire",
        cents: 9900,
      };
      const { revision, ...initial } = emptyStatement();
      const content = {
        ...initial,
        scope: "Conseil",
        terms: "Forfait",
        convention: "H-03",
        entries: [item, extra],
      };
      const payload = { expected: revision, content };
      assert.equal(saveFeeStatement(matter.id, payload).revision, 1);
      assert.equal(saveFeeStatement(matter.id, payload).revision, 1);
      assert.throws(
        () =>
          saveFeeStatement(matter.id, {
            expected: 0,
            content: { ...content, scope: "Autre" },
          }),
        { status: 409 },
      );
      assert.throws(() =>
        saveFeeStatement(matter.id, {
          expected: 1,
          content: {
            ...content,
            entries: [item, { ...extra, kind: "agreed" }],
          },
        }),
      );
      const next = saveFeeStatement(matter.id, {
        expected: 1,
        content: {
          ...content,
          entries: [
            item,
            { ...extra, kind: "agreed", approval: "Courriel du 06/03" },
          ],
        },
      });
      assert.equal(totalProvisions(next.entries), 10025);
      const word = await feeStatementWord(matter, next);
      const { value } = await mammoth.extractRawText({ buffer: word });
      for (const text of [
        "Conseil",
        "H-03",
        "Provision par virement",
        "Travail supplémentaire accepté",
        "Courriel du 06/03",
        "100,25",
        "99,00",
      ])
        assert.ok(value.includes(text), text);
      runWithAccess({ ...admin, userId: "reader", role: "reader" }, () => {
        assert.equal(feeStatement(matter.id).revision, 2);
        assert.throws(() => saveFeeStatement(matter.id, payload), {
          status: 403,
        });
      });
      runWithAccess({ ...admin, workspaceId: randomUUID() }, () =>
        assert.throws(() => feeStatement(matter.id), { status: 404 }),
      );
      store.deleteMatter(matter.id);
      assert.equal(
        store.db.prepare("SELECT count(*) n FROM matter_fees").get()?.n,
        0,
      );
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
