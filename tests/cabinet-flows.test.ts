import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import { initialParty } from "../shared/intake";
import { emptyStatement } from "../shared/matter-fees";
import { balance, statusOf } from "../shared/prebilling";
import {
  questions,
  reviewSelection,
  type Answers,
  type Questionnaire,
} from "../shared/questionnaires";
import type { Draft } from "../src/types";

test("Questionnaires et préfacturation du cabinet", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-cabinet-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, list, put } = await import("../server/store");
  const portal = await import("../server/client-portal");
  const q = await import("../server/questionnaires");
  const { readInputDrafts, saveInputDraft } =
    await import("../server/input-drafts");
  const { createMatter } = await import("../server/opening");
  const {
    newContact,
    recordDecision,
    intakeDetails,
    saveParties,
    previewIntake,
  } = await import("../server/intake");
  const { requestedPieces } = await import("../server/client-followup");
  const { feeStatement, saveFeeStatement } =
    await import("../server/matter-fees");
  const { changeBilling, prebillCsv, billing } =
    await import("../server/prebilling");
  await import("../server/time-tracking");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const user = randomUUID(),
    ws = randomUUID();
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(ws, "Cabinet", "team");
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    user,
    "admin@example.test",
    "Test",
    "fiction",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(user, ws, "admin");
  const actor: Access = {
    userId: user,
    workspaceId: ws,
    sessionId: "test",
    role: "admin",
    validate: () => true,
  };
  const as = <T>(fn: () => T, overrides: Partial<Access> = {}) =>
    runWithAccess({ ...actor, ...overrides }, fn);
  const parties = [initialParty("Client fictif")];
  const matterFields = {
    title: "Questionnaire fictif",
    client: parties[0].name,
    area: "Civil",
    visibility: "private",
  };
  const template: Questionnaire = {
    kind: "unpaid",
    extra: "Quel tribunal est mentionné au contrat ?",
  };
  const answers: Answers = {
    counterparty: "Fournisseur test",
    reference: "Facture 52",
    amount: "125 € au 3 juin",
    partial: "Non",
    dispute: "Oui",
    issue: "Retard",
    receipt: "Oui",
    reservations: "Aucune",
    exchanges: "Courriel du 22 juin",
    objective: "Réponse écrite",
    extra: "Non précisé",
  };
  const submitted = { kind: "submit", expected: 0, answers, confirmed: true };
  const publish = { template, days: 2, confirmed: true, expected: 1 };
  await t.test(
    "Préouverture, confidentialité du brouillon, conditions, relecture et reprise à l’ouverture",
    () => {
      const file = as(() => newContact({ id: randomUUID(), parties }));
      assert.throws(() => as(() => q.publishContact(file.id, publish)), {
        status: 409,
      });
      as(() =>
        recordDecision(file.id, {
          id: randomUUID(),
          expected: file.revision,
          outcome: "cleared",
          note: "Noms examinés",
        }),
      );
      const owner = { userId: user, workspaceId: ws };
      const draft = {
        ...owner,
        key: "intake-questionnaire:" + file.id + ":publish",
        matterId: "",
      };
      const values = { template, days: "2" };
      as(() => saveInputDraft({ ...draft, revision: 0, values }));
      assert.throws(
        () =>
          as(() =>
            q.publishContact(file.id, {
              ...publish,
              inputDraft: { ...owner, revision: 0 },
            }),
          ),
        { status: 409 },
      );
      assert.deepEqual(
        as(() => readInputDrafts(draft)),
        { revision: 1, values },
      );
      assert.equal(as(() => q.contactRecords(file.id)).length, 0);
      const a = as(() =>
        q.publishContact(file.id, {
          ...publish,
          inputDraft: { ...owner, revision: 1 },
        }),
      );
      assert.deepEqual(
        as(() => readInputDrafts(draft)),
        { revision: 2, values: null },
      );
      const token = a.token + a.code;
      assert.throws(() => portal.publicPortal(a.token), { status: 404 });
      const p = portal.publicPortal(token);
      assert.deepEqual(p.questionnaire, template);
      assert.ok(!JSON.stringify(p).includes(parties[0].name));
      q.updateQuestionnaire(token, {
        kind: "draft",
        expected: 0,
        sealed: "A".repeat(88),
      });
      assert.equal(portal.publicPortal(token).progress?.sealed, "A".repeat(88));
      assert.ok(
        !JSON.stringify(as(() => q.contactRecords(file.id))).includes(
          "A".repeat(88),
        ),
      );
      assert.throws(
        () => as(() => q.contactRecords(file.id), { role: "reader" }),
        { status: 403 },
      );
      assert.throws(
        () => as(() => q.contactRecords(file.id), { userId: randomUUID() }),
        { status: 404 },
      );
      assert.throws(() => q.updateQuestionnaire(token, submitted), {
        status: 409,
      });
      assert.throws(() =>
        q.updateQuestionnaire(token, {
          ...submitted,
          expected: 1,
          answers: { ...answers, dispute: "Non" },
        }),
      );
      assert.throws(() =>
        q.updateQuestionnaire(token, {
          ...submitted,
          expected: 1,
          answers: { ...answers, reservations: "" },
        }),
      );
      q.updateQuestionnaire(token, { ...submitted, expected: 1 });
      assert.ok(portal.publicPortal(token).progress?.submittedAt);
      assert.equal(portal.publicPortal(token).progress?.sealed, undefined);
      assert.throws(
        () => q.updateQuestionnaire(token, { ...submitted, expected: 2 }),
        { status: 409 },
      );
      const scope = { fileId: file.id };
      assert.deepEqual(as(() => q.contactRecords(file.id))[0].answers, answers);
      const preview = as(() =>
        q.checkQuestionnaire(scope, a.id, { counterparty: "" }),
      );
      const review = {
        values: { objective: "Relire <script>test</script>" },
        pieces: ["Bon de réception"],
        stamp: preview.stamp,
        confirmed: true,
      };
      assert.throws(() =>
        as(() =>
          q.reviewQuestionnaire(scope, a.id, {
            ...review,
            pieces: ["Document inconnu"],
          }),
        ),
      );
      assert.throws(
        () =>
          as(() =>
            q.reviewQuestionnaire(scope, a.id, {
              ...review,
              values: { counterparty: "Autre nom" },
            }),
          ),
        { status: 409 },
      );
      const selection = {
        ...draft,
        key: "intake-questionnaire:" + file.id + ":" + a.id,
      };
      as(() =>
        saveInputDraft({ ...selection, revision: 0, values: review.values }),
      );
      assert.throws(
        () =>
          as(() =>
            q.reviewQuestionnaire(scope, a.id, {
              ...review,
              inputDraft: { ...owner, revision: 0 },
            }),
          ),
        { status: 409 },
      );
      assert.deepEqual(
        as(() => readInputDrafts(selection)),
        { revision: 1, values: review.values },
      );
      as(() =>
        q.reviewQuestionnaire(scope, a.id, {
          ...review,
          inputDraft: { ...owner, revision: 1 },
        }),
      );
      assert.deepEqual(
        as(() => readInputDrafts(selection)),
        { revision: 2, values: null },
      );
      assert.equal(as(() => list("drafts")).length, 0);
      const intake = {
        parties,
        reviewed: [],
        contactId: file.id,
        questionnaireId: a.id,
        questionnaireStamp: preview.stamp,
        expected: file.revision,
      };
      assert.throws(
        () =>
          as(() =>
            createMatter({
              ...matterFields,
              intake: { ...intake, questionnaireStamp: "x".repeat(64) },
            }),
          ),
        { status: 409 },
      );
      assert.ok(portal.publicPortal(token).progress?.submittedAt);
      const m = as(() =>
        createMatter({ ...matterFields, intake, visibility: "team" }),
      );
      assert.deepEqual(as(() => q.contactRecords(file.id))[0].answers, answers);
      assert.deepEqual(
        as(() => q.contactRecords(file.id), { userId: randomUUID() }),
        [],
      );
      const d = as(() => list<Draft>("drafts")).find(
        (d) => d.matterId === m.id,
      )!;
      assert.match(d.html, /Relire &lt;script&gt;/);
      assert.doesNotMatch(
        d.html,
        /Réponse écrite|Courriel du 22 juin|<script>/,
      );
      assert.deepEqual(
        as(() => requestedPieces(m.id)).map((p) => p.label),
        ["Bon de réception"],
      );
      assert.throws(() => portal.publicPortal(token), { status: 404 });
      assert.equal(questions(template, { dispute: "Non" }).pieces.length, 1);
    },
  );

  await t.test(
    "Un questionnaire du portail ne crée rien sans contrôle et refuse l’accès révoqué",
    async () => {
      const m = as(() => createMatter(matterFields));
      const a = await as(() =>
        portal.publishPortal(m.id, {
          recipient: "Client fictif",
          confirmed: true,
          days: 2,
          documents: [],
          requests: [],
          fees: null,
          next: "",
          instruction: "",
          questionnaire: template,
        }),
      );
      const token = a.token + a.code;
      q.updateQuestionnaire(token, submitted);
      const scope = { matterId: m.id };
      const preview = as(() =>
        q.checkQuestionnaire(scope, a.id, {
          counterparty: answers.counterparty,
        }),
      );
      const review = {
        confirmed: true,
        stamp: preview.stamp,
        values: { counterparty: answers.counterparty },
        pieces: [],
      };
      as(() =>
        createMatter({
          ...matterFields,
          client: answers.counterparty,
          title: "Dossier antérieur",
        }),
      );
      assert.throws(
        () => as(() => q.reviewQuestionnaire(scope, a.id, review)),
        { status: 409 },
      );
      const again = as(() =>
        q.checkQuestionnaire(scope, a.id, {
          counterparty: answers.counterparty,
        }),
      );
      assert.equal(again.matches.length, 1);
      const final = { ...review, stamp: again.stamp };
      assert.throws(
        () =>
          as(() => q.reviewQuestionnaire(scope, a.id, final), {
            role: "reader",
          }),
        { status: 403 },
      );
      const approved = as(() => q.reviewQuestionnaire(scope, a.id, final));
      assert.ok(approved.draftId);
      assert.throws(() => as(() => q.reviewQuestionnaire(scope, a.id, final)), {
        status: 409,
      });
      assert.ok(
        !JSON.stringify(portal.publicPortal(token)).includes(approved.draftId),
      );
      as(() => portal.revokePortal(m.id, a.id));
      assert.throws(() => q.updateQuestionnaire(token, submitted), {
        status: 404,
      });
    },
  );

  await t.test(
    "Une correction retire toutes les réponses et pièces des branches désactivées",
    () => {
      const original = {
        ...answers,
        partial: "Oui",
        payments: "50 euros en juin",
      };
      const proof = "Justificatifs des paiements partiels";
      const receipt = reviewSelection(
        template,
        original,
        { receipt: "Non", reservations: "Aucune" },
        ["Bon de réception"],
      );
      assert.deepEqual(receipt.values, { receipt: "Non" });
      assert.deepEqual(receipt.pieces, []);
      assert.ok(receipt.active.fields.some((f) => f.id === "substitute"));
      const changed = reviewSelection(
        template,
        original,
        {
          partial: "Non",
          payments: original.payments,
          dispute: "Non",
          receipt: "Oui",
          reservations: "Aucune",
          issue: "Retard",
        },
        [proof, "Bon de réception", "Correspondance relative à la livraison"],
      );
      assert.deepEqual(changed.values, { partial: "Non", dispute: "Non" });
      assert.deepEqual(changed.pieces, []);
      assert.equal(original.partial, "Oui");
      const contract = reviewSelection(
        { kind: "contract", extra: "" },
        { draft: "Oui", changes: "Durée" },
        { draft: "Non", changes: "Durée" },
        ["Dernière version du projet de contrat"],
      );
      assert.deepEqual(contract.values, { draft: "Non" });
      assert.deepEqual(contract.pieces, []);
      assert.ok(contract.active.fields.some((f) => f.id === "terms"));
    },
  );

  function prepareReview(client: string) {
    const file = as(() =>
      newContact({ id: randomUUID(), parties: [initialParty(client)] }),
    );
    const scope = { fileId: file.id };
    const clear = (expected: number) =>
      as(() =>
        recordDecision(file.id, {
          id: randomUUID(),
          expected,
          outcome: "cleared",
          note: "Noms examinés",
        }),
      );
    clear(file.revision);
    const a = as(() => q.publishContact(file.id, publish));
    const token = a.token + a.code;
    const original: Answers = {
      ...answers,
      partial: "Oui",
      payments: "50 euros en juin",
    };
    q.updateQuestionnaire(token, { ...submitted, answers: original });
    const check = () =>
      as(() => q.checkQuestionnaire(scope, a.id, { counterparty: "" }));
    const review = {
      confirmed: true,
      stamp: check().stamp,
      values: { partial: "Non" },
      pieces: [] as string[],
    };
    const updated = [
      ...file.parties,
      { name: answers.counterparty, role: "adverse", aliases: [] },
    ];
    const reviewed = as(() =>
      previewIntake({ ...scope, parties: updated }),
    ).map((m) => m.key);
    const input = {
      ...matterFields,
      client,
      intake: {
        parties: updated,
        reviewed,
        contactId: file.id,
        questionnaireId: a.id,
        questionnaireStamp: review.stamp,
        expected: file.revision,
      },
    };
    return {
      file,
      scope,
      clear,
      id: a.id,
      token,
      original,
      check,
      review,
      updated,
      input,
    };
  }
  await t.test(
    "À l’ouverture, ajouter la partie révélée requiert une nouvelle confirmation et un contrôle exhaustif",
    () => {
      const { file, scope, id, original, review, input, token } =
        prepareReview("Ouverture exemple");
      const proof = "Justificatifs des paiements partiels";
      for (const invalid of [
        { ...review, values: { partial: "Jamais" } },
        {
          ...review,
          values: { ...review.values, payments: original.payments },
        },
        { ...review, pieces: [proof] },
        { ...review, values: { dispute: "Non", receipt: "Oui" } },
        { ...review, values: { receipt: "Non" }, pieces: ["Bon de réception"] },
      ])
        assert.throws(
          () => as(() => q.reviewQuestionnaire(scope, id, invalid)),
          /justificatifs/,
        );
      const approved = as(() => q.reviewQuestionnaire(scope, id, review));
      assert.throws(() => as(() => createMatter(input)), { status: 409 });
      assert.ok(input.intake.reviewed.length);
      const intake = { ...input.intake, confirmedParties: true };
      assert.throws(
        () =>
          as(() =>
            createMatter({ ...input, intake: { ...intake, reviewed: [] } }),
          ),
        { status: 409 },
      );
      assert.throws(
        () =>
          as(() =>
            createMatter({
              ...input,
              intake: { ...intake, questionnaireStamp: "x".repeat(64) },
            }),
          ),
        { status: 409 },
      );
      // Older serialized selections must be checked again at transfer.
      const replace = db.prepare(
        "UPDATE client_questionnaires SET review=? WHERE id=?",
      );
      replace.run(JSON.stringify({ ...approved, pieces: [proof] }), id);
      assert.throws(() => as(() => createMatter({ ...input, intake })), {
        status: 409,
      });
      assert.equal(
        as(() => q.contactRecords(file.id))[0].openingCheck,
        undefined,
      );
      as(() => q.reviewQuestionnaire(scope, id, review));
      assert.equal(as(() => intakeDetails(file.id)).revision, file.revision);
      assert.ok(portal.publicPortal(token).progress?.submittedAt);
      const m = as(() => createMatter({ ...input, intake }));
      const result = as(() => intakeDetails(file.id));
      assert.equal(result.revision, file.revision + 1);
      assert.equal(result.decisions[0].revision, result.revision);
      assert.equal(result.decisions[0].outcome, "cleared");
      assert.equal(result.parties[1].name, original.counterparty);
      assert.throws(() => portal.publicPortal(token), { status: 404 });
      const qAfter = as(() => q.contactRecords(file.id))[0];
      assert.equal(qAfter.review?.fileRevision, result.revision);
      assert.deepEqual(qAfter.answers, original);
      const draft = as(() => list<Draft>("drafts")).find(
        (d) => d.matterId === m.id,
      )!;
      assert.match(draft.html, /Paiement partiel<\/strong> · Non/);
      assert.doesNotMatch(
        draft.html,
        /Règlements intervenus|50 euros|Justificatifs des paiements/,
      );
      assert.deepEqual(
        as(() => requestedPieces(m.id)),
        [],
      );
    },
  );
  await t.test(
    "Une modification préalable des parties exige la nouvelle décision et la revalidation du propriétaire sans réactiver le lien",
    () => {
      const {
        file,
        scope,
        clear,
        id,
        token,
        original,
        check,
        review,
        updated,
        input,
      } = prepareReview("Revalidation exemple");
      as(() => q.reviewQuestionnaire(scope, id, review));
      const changed = as(() =>
        saveParties(file.id, { expected: file.revision, parties: updated }),
      );
      assert.throws(() => portal.publicPortal(token), { status: 404 });
      assert.throws(check, { status: 409 });
      clear(changed.revision);
      assert.throws(() => as(() => q.publishContact(file.id, publish)), {
        status: 409,
        message: /parties ont changé/,
      });
      const stale = as(() => q.contactRecords(file.id))[0];
      assert.equal(stale.outdated, true);
      assert.equal(stale.openingCheck, undefined);
      assert.deepEqual(stale.answers, original);
      const stamp = check().stamp;
      assert.notEqual(stamp, review.stamp);
      const fresh = { ...review, stamp };
      const intake = {
        ...input.intake,
        expected: changed.revision,
        questionnaireStamp: stamp,
      };
      assert.throws(() => as(() => createMatter({ ...input, intake })), {
        status: 409,
      });
      assert.throws(() => as(() => q.reviewQuestionnaire(scope, id, review)), {
        status: 409,
      });
      assert.throws(
        () =>
          as(() => q.reviewQuestionnaire(scope, id, fresh), { role: "reader" }),
        { status: 403 },
      );
      assert.throws(
        () =>
          as(() => q.reviewQuestionnaire(scope, id, fresh), {
            userId: randomUUID(),
          }),
        { status: 404 },
      );
      as(() => q.reviewQuestionnaire(scope, id, fresh));
      const valid = as(() => q.contactRecords(file.id))[0];
      assert.equal(valid.outdated, false);
      assert.equal(valid.openingCheck?.stamp, stamp);
      assert.throws(() => portal.publicPortal(token), { status: 404 });
      const m = as(() => createMatter({ ...input, intake }));
      assert.ok(
        as(() => list<Draft>("drafts")).some((d) => d.matterId === m.id),
      );
    },
  );
  await t.test(
    "Offre et report préservent les temps, les provisions partielles et les identifiants d’export",
    () => {
      const m = as(() => createMatter(matterFields));
      db.prepare("INSERT INTO trial_workspaces VALUES(?,?)").run(user, ws);
      const receipt = {
        payer: m.client,
        capacity: "client",
        mandate: "",
        basis: "instructions",
        instructions: "Exemple",
        accounting: "AC1",
      };
      const line = (label: string, cents: number, kind = "service") => ({
        ...(kind === "advance" && { receipt }),
        id: randomUUID(),
        label,
        date: "2025-01-03",
        kind,
        cents,
        approval: "",
      });
      const entries = [
        line('=SUM(3;4) "test"', 10000),
        line("Démarche", 7000),
        line("Report", 17000),
        line("Taxi", 2000, "expense"),
        line("Provision", 14500, "advance"),
        line("Projet", 50000, "proposed"),
      ];
      const { revision, ...blank } = emptyStatement();
      const content = { ...blank, entries };
      as(() => saveFeeStatement(m.id, { expected: revision, content }));
      db.prepare("INSERT INTO validated_time VALUES(?,?,?)").run(
        m.id,
        entries[1].id,
        42,
      );
      const plan = {
        kind: "validate",
        through: "2025-01-31",
        note: "Décision du cabinet",
        reasons: {},
        statement: 1,
        decisions: { [entries[1].id]: "gift", [entries[2].id]: "defer" },
        useAdvances: true,
      };
      const post = (
        expected: number,
        action: unknown,
        overrides: Partial<Access> = {},
      ) =>
        as(
          () =>
            changeBilling(m.id, feeStatement, {
              expected,
              action,
              confirmed: true,
            }),
          overrides,
        );
      assert.throws(() => post(0, plan, { role: "reader" }), { status: 403 });
      const first = post(0, plan).batches[0];
      assert.equal(first.charges, 12000);
      assert.equal(first.advances, 12000);
      assert.equal(first.total, 0);
      assert.equal(
        first.lines.find((l) => l.treatment === "gift")?.minutes,
        42,
      );
      assert.throws(() => post(0, plan), { status: 409 });
      assert.throws(
        () =>
          as(() =>
            saveFeeStatement(m.id, {
              expected: 1,
              content: { ...content, entries: entries.slice(1) },
            }),
          ),
        { status: 409 },
      );
      const csv = () => as(() => prebillCsv(m.id, first.id));
      const firstExport = csv();
      assert.equal(firstExport, csv());
      assert.equal(
        as(() => billing(m.id, feeStatement(m.id))).exports[first.id],
        2,
      );
      assert.match(firstExport, /'=SUM\(3;4\)/);
      assert.ok(
        firstExport.includes(first.id) &&
          firstExport.includes(entries[0].id) &&
          firstExport.includes(m.reference) &&
          firstExport.includes(m.client),
      );
      const second = post(1, { ...plan, decisions: {} }).batches[0];
      assert.equal(second.advances, 2500);
      assert.equal(second.total, 14500);
      assert.throws(() => post(2, { ...plan, decisions: {} }));
      const id = second.id;
      const invoice = post(2, {
        kind: "invoice",
        id,
        reference: "FA-42",
        due: "2025-01-31",
      }).batches[0];
      assert.equal(statusOf(invoice), "En retard");
      const payment = {
        kind: "payment",
        id,
        reference: "VIR 12",
        receipt,
        date: "2025-02-02",
        cents: 10000,
      };
      assert.equal(balance(post(3, payment).batches[0]), 4500);
      assert.throws(() =>
        post(4, { ...payment, reference: "vir12", cents: 1 }),
      );
      assert.throws(() => post(4, { ...payment, reference: "VIR 13" }));
      const reminder = {
        kind: "reminder",
        id,
        message: "Merci de vérifier votre règlement.",
      };
      post(4, reminder);
      assert.throws(() => post(5, reminder), { status: 409 });
      assert.equal(
        statusOf(
          post(5, { ...payment, reference: "VIR 14", cents: 4500 }).batches[0],
        ),
        "Soldé",
      );
      assert.throws(() => post(6, reminder));
      assert.equal(as(() => billing(m.id, feeStatement(m.id))).revision, 6);
      const closed = { ...m, closedAt: new Date().toISOString() };
      as(() => put("matters", closed));
      assert.throws(() => post(6, plan), { status: 409 });
    },
  );
});
