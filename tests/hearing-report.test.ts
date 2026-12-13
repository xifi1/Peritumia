import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mammoth from "mammoth";
import { runWithAccess, type Access } from "../server/access";
import type { Matter } from "../src/types";

test("Retour d’audience et renvoi confirmé sur sa version Word", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "peritumia-report-"));
  process.env.DATA_DIR = temp;
  const store = await import("../server/store");
  t.after(() => {
    store.db.close();
    rmSync(temp, { recursive: true, force: true });
  });
  await import("../server/auth");
  const { saveHearingReport } = await import("../server/hearing-report");
  const { listDeadlines, saveDeadline } = await import("../server/deadlines");
  const owner: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "editor",
    sessionId: "test",
    validate: () => true,
  };
  store.db
    .prepare("INSERT INTO workspaces VALUES(?,?,?)")
    .run(owner.workspaceId, "Cabinet", "team");
  store.db
    .prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)")
    .run(owner.userId, "Rédacteur", "redacteur@example.test", "unused");
  store.db
    .prepare("INSERT INTO memberships VALUES(?,?,?)")
    .run(owner.userId, owner.workspaceId, owner.role);
  const mid = randomUUID();
  const matter: Matter = {
    id: mid,
    title: "Affaire S. contre X.",
    reference: "Réf. D-223",
    client: "Mme S.",
    visibility: "private",
    area: "Civil",
    createdAt: "2026-03-01",
    updatedAt: "2026-03-01",
  };
  const adjournment = {
    dueDate: "2026-03-20",
    assigneeId: owner.userId,
    confirmed: true,
    reminderDays: 2,
  };
  const report = {
    requestId: randomUUID(),
    hearingDate: "2026-03-07",
    court: "Tribunal fictif",
    subject: "Paiement",
    attendees: "Mme S. et son avocat",
    discussion: "Examen du devis A & B <à vérifier>",
    outcome: "Le juge a demandé un justificatif.",
    actions: "Nous adresser le relevé bancaire.",
    dates: "Annonce orale de la présidente.",
    adjournment,
  };
  await runWithAccess(owner, async () => {
    store.put("matters", matter);
    await t.test(
      "le serveur contrôle l’accès, la date et l’accord, puis annule le Word si l’attribution échoue",
      async () => {
        for (const [access, status] of [
          [{ ...owner, role: "reader" }, 403],
          [{ ...owner, userId: randomUUID() }, 404],
          [{ ...owner, workspaceId: randomUUID() }, 404],
        ] as const)
          await assert.rejects(
            runWithAccess(access, () => saveHearingReport(mid, report)),
            { status },
          );
        for (const patch of [
          { confirmed: false },
          { dueDate: report.hearingDate },
          { assigneeId: randomUUID() },
        ])
          await assert.rejects(
            saveHearingReport(mid, {
              ...report,
              adjournment: { ...adjournment, ...patch },
            }),
          );
        assert.equal(store.list("drafts").length, 0);
        assert.equal(listDeadlines().length, 0);
      },
    );

    await t.test(
      "deux soumissions simultanées créent un seul Word et une seule échéance éditable",
      async () => {
        const [draft, retry] = await Promise.all([
          saveHearingReport(mid, report),
          saveHearingReport(mid, report),
        ]);
        assert.equal(retry.id, draft.id);
        assert.equal(store.list("drafts").length, 1);
        await assert.rejects(
          saveHearingReport(mid, { ...report, subject: "Autre" }),
          { status: 409 },
        );
        const [version] = store.draftVersions(draft.id);
        const word = store.getDraftVersion(draft.id, version.id)!;
        const { value } = await mammoth.extractRawText({
          buffer: Buffer.from(word.base64!, "base64"),
        });
        for (const segment of [
          "Mme S.",
          matter.reference,
          "7 mars 2026",
          report.discussion,
          report.outcome,
          report.actions,
          "20 mars 2026",
        ])
          assert.ok(value.includes(segment), segment);
        assert.equal(listDeadlines().length, 1);
        const [deadline] = listDeadlines(undefined, "2026-03-18");
        assert.equal(deadline.hearingDate, report.hearingDate);
        assert.equal(deadline.dueDate, adjournment.dueDate);
        assert.equal(deadline.remindOn, "2026-03-18");
        assert.deepEqual(deadline.hearingSource, {
          draftId: draft.id,
          versionId: version.id,
        });
        assert.throws(
          () =>
            saveDeadline(mid, {
              id: randomUUID(),
              expected: 0,
              content: deadline,
            }),
          { status: 400 },
        );
        store.saveDraft({ ...draft, html: "<p>Modifié</p>" });
        const updated = saveDeadline(mid, {
          id: deadline.id,
          expected: deadline.revision,
          content: { ...deadline, completed: true },
        });
        assert.deepEqual(updated.hearingSource, deadline.hearingSource);
        assert.equal(listDeadlines().length, 0);
        assert.equal((await saveHearingReport(mid, report)).id, draft.id);
        assert.equal(listDeadlines(mid).length, 1);
        assert.equal(listDeadlines(mid)[0].completed, true);
        store.remove("drafts", draft.id);
        const [hidden] = listDeadlines(mid);
        assert.equal(hidden.hearingSource, undefined);
        assert.equal(hidden.hearingDate, report.hearingDate);
        const changeDate = (dueDate: string) =>
          saveDeadline(mid, {
            id: hidden.id,
            expected: hidden.revision,
            content: { ...hidden, dueDate, hearingDate: "2020-01-01" },
          });
        for (const date of ["2026-03-06", report.hearingDate])
          assert.throws(() => changeDate(date), {
            status: 400,
            message: /postérieure/,
          });
        const rescheduled = changeDate("2026-03-08");
        assert.equal(rescheduled.hearingDate, report.hearingDate);
        assert.equal(rescheduled.dueDate, "2026-03-08");
        assert.equal(rescheduled.remindOn, "2026-03-06");
        assert.equal(listDeadlines(mid)[0].hearingSource, undefined);
        await assert.rejects(saveHearingReport(mid, report), { status: 409 });
        assert.equal(store.list("drafts").length, 0);
      },
    );

    await t.test(
      "la création du Word consomme uniquement la révision relue du brouillon privé",
      async () => {
        const { saveInputDraft, readInputDrafts } =
          await import("../server/input-drafts");
        const scope = { userId: owner.userId, workspaceId: owner.workspaceId };
        const target = { ...scope, matterId: mid, key: "hearing-report" };
        const requestId = randomUUID();
        const values = { requestId, notes: { subject: "Saisie en cours" } };
        const first = saveInputDraft({ ...target, revision: 0, values });
        const second = saveInputDraft({
          ...target,
          revision: first.revision,
          values: { ...values, day: report.hearingDate },
        });
        const submit = (revision: number) => ({
          ...report,
          requestId,
          adjournment: null,
          inputDraft: { ...scope, revision },
        });
        const documents = store.list("drafts").length;
        await assert.rejects(saveHearingReport(mid, submit(first.revision)), {
          status: 409,
        });
        await assert.rejects(
          saveHearingReport(mid, {
            ...submit(second.revision),
            inputDraft: {
              ...scope,
              userId: randomUUID(),
              revision: second.revision,
            },
          }),
          { status: 403 },
        );
        assert.equal(store.list("drafts").length, documents);
        assert.equal(
          (readInputDrafts(target) as { revision: number }).revision,
          second.revision,
        );
        await assert.rejects(
          saveHearingReport(mid, {
            ...submit(second.revision),
            adjournment: { ...adjournment, assigneeId: randomUUID() },
          }),
        );
        assert.equal(
          (readInputDrafts(target) as { revision: number }).revision,
          second.revision,
        );
        const submitted = await saveHearingReport(mid, submit(second.revision));
        assert.deepEqual(readInputDrafts(target), {
          values: null,
          revision: second.revision + 1,
        });
        assert.equal(
          (await saveHearingReport(mid, submit(second.revision))).id,
          submitted.id,
        );
        assert.equal(store.list("drafts").length, documents + 1);
      },
    );
    await t.test(
      "un compte rendu sans renvoi n’ajoute aucune échéance",
      async () => {
        const draft = await saveHearingReport(mid, {
          ...report,
          requestId: randomUUID(),
          adjournment: null,
        });
        assert.equal(listDeadlines(mid).length, 1);
        assert.doesNotMatch(draft.html, /Audience de renvoi/);
      },
    );
  });
});
