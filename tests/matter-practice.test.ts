import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import { weekEnd, aidStage, type AidMission } from "../shared/matter-practice";
import type { Matter } from "../src/types";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

test("Suivi des missions et fiche de rendez-vous en espace individuel ou partagé", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-practice-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { aidMissions, saveAid, getResolution, saveResolution } =
    await import("../server/matter-practice");
  const { resolutionPdf } = await import("../server/resolution-pdf");
  const owner: Access = {
    userId: "a",
    workspaceId: randomUUID(),
    role: "admin",
    sessionId: "s",
    validate: () => true,
  };
  const shared: Matter = {
    title: "Litige – atelier",
    id: randomUUID(),
    visibility: "team",
    reference: "C-26",
    client: "",
    area: "",
    createdAt: "",
    updatedAt: "",
  };
  const personal: Matter = {
    ...shared,
    id: randomUUID(),
    visibility: "private",
  };
  const content: AidMission = {
    title: "Audience",
    decision: "AJ 12",
    certificate: "correction",
    certificateReference: "",
    correction: "Vérifier le numéro de RG",
    followUpOn: "2026-03-01",
    contact: "Greffe",
    sentOn: "",
    paidOn: "",
    paidCents: null,
  };
  const id = randomUUID();
  try {
    await runWithAccess(owner, async () => {
      store.put("matters", shared);
      store.put("matters", personal);
      const input = { id, expected: 0, content };
      assert.equal(saveAid(shared.id, input).revision, 1);
      assert.equal(saveAid(shared.id, input).revision, 1);
      saveAid(personal.id, input);
      assert.equal(aidMissions().length, 2);
      assert.throws(
        () =>
          saveAid(shared.id, {
            ...input,
            content: { ...content, contact: "Autre" },
          }),
        { status: 409 },
      );
      assert.throws(() =>
        saveAid(shared.id, {
          ...input,
          expected: 1,
          content: { ...content, correction: "" },
        }),
      );
      const settled = saveAid(shared.id, {
        id,
        expected: 1,
        content: {
          ...content,
          certificate: "received",
          followUpOn: "",
          sentOn: "2026-02-15",
          paidOn: "2026-03-12",
          paidCents: 16000,
        },
      });
      assert.equal(aidStage(settled), "Paiement reçu");
      assert.equal(
        aidStage({ ...settled, paidOn: "2099-01-01" }),
        "Transmission ou paiement à vérifier",
      );
      for (const invalid of [
        { paidOn: "2099-01-01" },
        { sentOn: "2099-01-01" },
        { paidOn: "2026-03-12", paidCents: 0 },
      ]) {
        assert.throws(() =>
          saveAid(shared.id, {
            id,
            expected: 2,
            content: { ...content, ...invalid },
          }),
        );
      }
      const correction = saveAid(shared.id, {
        id,
        expected: 2,
        content: {
          ...content,
          paidOn: settled.paidOn,
          paidCents: settled.paidCents,
        },
      });
      assert.equal(aidStage(correction), "Attestation à corriger");
      assert.equal(correction.followUpOn, content.followUpOn);
      assert.equal(getResolution(shared.id).revision, 0);
      const sheet = {
        objective: "Préserver la relation commerciale",
        options: [
          {
            kind: "mediation",
            description: "Un tiers accompagne les échanges",
            cost: "À convenir",
            duration: "Deux séances",
          },
        ],
        choice: "mediation",
        nextAction: "Proposer deux dates",
        reviewOn: "2026-03-09",
      };
      assert.throws(() =>
        saveResolution(shared.id, {
          expected: 0,
          content: { ...sheet, choice: "litigation" },
        }),
      );
      const saved = saveResolution(shared.id, { expected: 0, content: sheet });
      assert.equal(
        saveResolution(shared.id, { expected: 0, content: sheet }).revision,
        1,
      );
      assert.throws(
        () =>
          saveResolution(shared.id, {
            expected: 0,
            content: { ...sheet, nextAction: "Téléphoner" },
          }),
        { status: 409 },
      );
      const task = getDocument({
        data: new Uint8Array(resolutionPdf(shared, saved)),
        useSystemFonts: true,
      });
      const pdf = await task.promise;
      try {
        assert.equal(pdf.numPages, 1);
        const page = await pdf.getPage(1);
        const text = (await page.getTextContent()).items
          .map((t) => ("str" in t ? t.str : ""))
          .join(" ");
        for (const word of [
          "Préserver la relation commerciale",
          "Deux séances",
          "Proposer deux dates",
          "09/03/2026",
        ])
          assert.ok(text.includes(word), text);
      } finally {
        await task.destroy();
      }
      const reader = { ...owner, userId: "reader", role: "reader" as const };
      runWithAccess(reader, () => {
        assert.deepEqual(
          aidMissions().map((x) => x.matterId),
          [shared.id],
        );
        assert.equal(getResolution(shared.id).revision, 1);
        assert.throws(() => getResolution(personal.id), { status: 404 });
        assert.throws(() => saveAid(shared.id, input), { status: 403 });
        assert.throws(
          () => saveResolution(shared.id, { expected: 0, content: sheet }),
          { status: 403 },
        );
      });
      runWithAccess({ ...owner, workspaceId: randomUUID() }, () => {
        assert.equal(aidMissions().length, 0);
        assert.throws(() => getResolution(shared.id), { status: 404 });
      });
      store.deleteMatter(shared.id);
      assert.equal(
        store.db
          .prepare(
            "SELECT count(*) AS n FROM matter_practice WHERE matter_id=?",
          )
          .get(shared.id)?.n,
        0,
      );
      assert.equal(weekEnd(new Date(2026, 11, 31)), "2027-01-03");
      assert.equal(weekEnd(new Date(2026, 11, 13)), "2026-12-13");
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
