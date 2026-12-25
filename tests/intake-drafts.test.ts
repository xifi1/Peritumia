import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import { initialParty } from "../shared/intake";

test("Saisies et contrôle des premiers contacts", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-intake-drafts-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, list, put } = await import("../server/store");
  const { saveInputDraft, readInputDrafts } =
    await import("../server/input-drafts");
  const { createMatter } = await import("../server/opening");
  const {
    newContact,
    intakeDetails,
    intakeRegistry,
    saveParties,
    reviewLegacy,
    recordDecision,
    replyToReferral,
    matterIntake,
  } = await import("../server/intake");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const owner = { userId: randomUUID(), workspaceId: randomUUID() };
  const actor: Access = {
    ...owner,
    role: "admin",
    sessionId: randomUUID(),
    validate: () => true,
  };
  const colleague = { ...actor, userId: randomUUID() };
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    owner.workspaceId,
    "Cabinet",
    "team",
  );
  for (const { userId, workspaceId, role } of [actor, colleague]) {
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      userId,
      userId + "@example.test",
      "Test",
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      userId,
      workspaceId,
      role,
    );
  }
  const draft = (key: string, matterId = "") => {
    const form = { ...owner, key, matterId };
    const values = { note: "Saisie en cours" };
    const save = (revision: number) => ({
      ...owner,
      revision: saveInputDraft({ ...form, values, revision }).revision,
    });
    return {
      save,
      saved: (revision: number) =>
        assert.deepEqual(readInputDrafts(form), { revision, values }),
      consumed: (revision: number) =>
        assert.deepEqual(readInputDrafts(form), {
          revision: revision + 1,
          values: null,
        }),
    };
  };
  const fields = (client: string) => ({
    title: "Dossier fictif",
    client,
    area: "Civil",
  });
  const decision = () => ({
    id: randomUUID(),
    expected: 1,
    outcome: "cleared",
    note: "Contrôle effectué.",
  });
  const check = (name: string, fn: () => void) =>
    t.test(name, () => runWithAccess(actor, fn));

  await check(
    "Le premier contact est créé une seule fois sans effacer une saisie plus récente",
    () => {
      const form = draft("intake:contact::");
      const input = {
        id: randomUUID(),
        parties: [initialParty("Atelier A")],
        inputDraft: form.save(0),
      };
      const current = form.save(1);
      assert.throws(() => newContact(input), { status: 409 });
      assert.throws(
        () =>
          newContact({
            ...input,
            inputDraft: { ...current, userId: colleague.userId },
          }),
        { status: 403 },
      );
      assert.throws(() => intakeDetails(input.id), { status: 404 });
      form.saved(2);
      const retry = { ...input, inputDraft: current };
      const file = newContact(retry);
      form.consumed(2);
      form.save(3);
      assert.deepEqual(newContact(retry), file);
      form.saved(4);
    },
  );

  await check(
    "L’ouverture et le transfert du questionnaire partagent la transaction du brouillon",
    () => {
      const form = draft("intake:matter::");
      const input = {
        ...fields("Atelier B"),
        intake: { inputDraft: form.save(0) },
      };
      const inputDraft = form.save(1);
      assert.throws(() => createMatter(input), { status: 409 });
      assert.throws(
        () =>
          createMatter({
            ...input,
            intake: { inputDraft, questionnaireId: randomUUID() },
          }),
        { status: 409 },
      );
      assert.equal(list("matters").length, 0);
      form.saved(2);
      createMatter({ ...input, intake: { inputDraft } });
      form.consumed(2);
    },
  );

  await check(
    "Avant et après ouverture, les parties et la décision consomment la saisie du bon dossier",
    () => {
      const client = "Atelier C";
      const { id } = newContact({
        id: randomUUID(),
        parties: [initialParty(client)],
      });
      const parties = [{ ...initialParty(client), aliases: ["Ancien C"] }];
      const contact = draft(`intake:parties:${id}:1`);
      const attempt = { expected: 1, parties, inputDraft: contact.save(0) };
      const current = contact.save(1);
      assert.throws(() => saveParties(id, attempt), { status: 409 });
      assert.equal(intakeDetails(id).revision, 1);
      contact.saved(2);
      saveParties(id, { ...attempt, inputDraft: current });
      contact.consumed(2);
      const opening = draft(`intake:matter:${id}:2`);
      const before = intakeDetails(id);
      const matter = createMatter({
        ...fields(client),
        intake: {
          contactId: id,
          expected: 2,
          parties,
          inputDraft: opening.save(0),
        },
      });
      opening.consumed(1);
      assert.equal(intakeDetails(id).revision, 2);
      assert.notEqual(intakeDetails(id).reviewStamp, before.reviewStamp);
      const linked = draft(`intake:parties:${id}:2`, matter.id);
      saveParties(id, {
        expected: 2,
        parties: [initialParty(client)],
        inputDraft: linked.save(0),
      });
      linked.consumed(1);
      const approval = draft(`intake-decision:${id}:3`, matter.id);
      recordDecision(id, {
        ...decision(),
        expected: 3,
        inputDraft: approval.save(0),
        reviewStamp: intakeDetails(id).reviewStamp,
      });
      approval.consumed(1);
    },
  );

  await check(
    "Le contrôle d’un ancien dossier préserve le brouillon en cas de conflit",
    () => {
      const matter = {
        ...fields("Atelier D"),
        id: randomUUID(),
        visibility: "private",
      };
      put("matters", matter);
      const form = draft("intake:parties::", matter.id);
      const input = {
        expected: 0,
        parties: [initialParty(matter.client)],
        inputDraft: form.save(0),
      };
      const inputDraft = form.save(1);
      assert.throws(() => reviewLegacy(matter.id, input), { status: 409 });
      assert.equal(matterIntake(matter.id), null);
      form.saved(2);
      reviewLegacy(matter.id, { ...input, inputDraft });
      form.consumed(2);
    },
  );

  await check(
    "Une réponse privée intervenue pendant la relecture interdit une décision aveugle",
    () => {
      const parties = [initialParty("Atelier E")];
      runWithAccess(colleague, () => newContact({ id: randomUUID(), parties }));
      const { id } = newContact({ id: randomUUID(), parties });
      const form = draft(`intake-decision:${id}:1`);
      const input = { ...decision(), inputDraft: form.save(0) };
      assert.throws(() => recordDecision(id, input), { status: 409 });
      const { reviewStamp } = intakeDetails(id);
      runWithAccess(colleague, () => {
        const [request] = intakeRegistry().requests;
        replyToReferral(request.id, { outcome: "discuss" });
      });
      assert.throws(() => recordDecision(id, { ...input, reviewStamp }), {
        status: 409,
      });
      form.saved(1);
      const updated = intakeDetails(id);
      assert.deepEqual(updated.decisions, []);
      assert.equal(updated.replies[0].outcome, "discuss");
      const reviewed = { ...input, reviewStamp: updated.reviewStamp };
      const inputDraft = form.save(1);
      assert.throws(() => recordDecision(id, reviewed), { status: 409 });
      assert.deepEqual(intakeDetails(id).decisions, []);
      form.saved(2);
      const final = { ...reviewed, inputDraft };
      const result = recordDecision(id, final);
      form.consumed(2);
      form.save(3);
      assert.deepEqual(recordDecision(id, final), result);
      assert.throws(
        () =>
          recordDecision(id, {
            ...decision(),
            reviewStamp: updated.reviewStamp,
          }),
        { status: 409 },
      );
      assert.equal(intakeDetails(id).decisions.length, 1);
      form.saved(4);
    },
  );

  await check(
    "Seuls les rapprochements visibles modifient le contrôle avant réponse",
    () => {
      const client = "Atelier F";
      const parties = [initialParty(client)];
      const { id } = newContact({ id: randomUUID(), parties });
      const { reviewStamp } = intakeDetails(id);
      runWithAccess(colleague, () => newContact({ id: randomUUID(), parties }));
      assert.equal(intakeDetails(id).reviewStamp, reviewStamp);
      runWithAccess(colleague, () =>
        createMatter({ ...fields(client), visibility: "team" }),
      );
      assert.equal(intakeDetails(id).matches.length, 1);
      assert.throws(() => recordDecision(id, { ...decision(), reviewStamp }), {
        status: 409,
      });
      assert.deepEqual(intakeDetails(id).decisions, []);
    },
  );
});
