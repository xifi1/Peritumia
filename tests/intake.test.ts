import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runWithAccess, type Access } from "../server/access";
import { initialParty, type IntakeParty } from "../shared/intake";
import type { Matter } from "../src/types";

test("Les contrôles identifient les variantes, excluent les espaces tiers et sollicitent seulement le détenteur d'une fiche privée", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-intake-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  await import("../server/auth");
  const intake = await import("../server/intake");
  const ws = randomUUID();
  const base: Access = {
    userId: "anne",
    role: "admin",
    sessionId: "s",
    workspaceId: ws,
    validate: () => true,
  };
  const as = <T>(
    user: string,
    fn: () => T,
    space = ws,
    role: Access["role"] = "editor",
  ) => runWithAccess({ ...base, userId: user, workspaceId: space, role }, fn);
  for (const name of ["anne", "jacques", "céline"])
    store.db
      .prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)")
      .run(name, name + "@example.test", name, "unused");
  const matter = (
    client: string,
    visibility: Matter["visibility"],
  ): Matter => ({
    id: randomUUID(),
    title: "Affaire " + randomUUID(),
    client,
    visibility,
    reference: "DOS-004",
    area: "Civil",
    createdAt: "",
    updatedAt: "",
  });
  const query: IntakeParty[] = [
    initialParty("Entreprise Rotin"),
    { name: "Lise Neige", role: "adverse", aliases: ["Néige, Élisa"] },
  ];
  try {
    const legacy = matter("Elisa Neige", "team");
    as("jacques", () => store.put("matters", legacy));
    const privateMatter = matter("Nom hautement privé", "private");
    const privateAlias = {
      name: "Nom hautement privé",
      role: "client" as const,
      aliases: ["Entreprise Rotin"],
    };
    as("jacques", () =>
      intake.saveOpening(privateMatter, { parties: [privateAlias] }),
    );
    const privateId = as("jacques", () =>
      intake.matterIntake(privateMatter.id),
    )!.id;
    const foreignId = as(
      "céline",
      () => intake.newContact({ id: randomUUID(), parties: query }),
      randomUUID(),
    ).id;
    const id = randomUUID();
    const record = as("anne", () => intake.newContact({ id, parties: query }));
    assert.equal(
      as("anne", () => intake.newContact({ id, parties: query })).id,
      id,
    );
    assert.deepEqual(
      as("anne", () =>
        intake.previewIntake({ parties: query, fileId: id }),
      ).map((x) => x.source),
      [legacy.title],
    );
    const initial = as("anne", () => intake.intakeDetails(record.id));
    assert.deepEqual(initial.replies, []);
    assert.ok(!JSON.stringify(initial).includes(privateMatter.title));
    assert.ok(!JSON.stringify(initial).includes(privateMatter.id));
    assert.deepEqual(
      as("céline", () => intake.intakeRegistry().requests),
      [],
    );
    assert.throws(() => as("anne", () => intake.intakeDetails(foreignId)), {
      status: 404,
    });
    assert.throws(() => as("anne", () => intake.intakeDetails(privateId)), {
      status: 404,
    });
    assert.throws(() => as("jacques", () => intake.intakeDetails(id)), {
      status: 404,
    });
    assert.throws(
      () => as("anne", () => intake.intakeRegistry(), ws, "reader"),
      { status: 403 },
    );
    const requests = as("jacques", () => intake.intakeRegistry().requests);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].name, "Nom hautement privé");
    assert.ok(!JSON.stringify(requests).includes("Lise"));
    assert.throws(
      () =>
        as("céline", () =>
          intake.replyToReferral(requests[0].id, { outcome: "clear" }),
        ),
      { status: 404 },
    );
    const approval = {
      id: randomUUID(),
      expected: 1,
      outcome: "cleared",
      note: "Parties examinées.",
    };
    assert.throws(
      () =>
        as("anne", () =>
          intake.recordDecision(id, {
            ...approval,
            source: initial.matches[0].key,
          }),
        ),
      /ensemble/,
    );
    as("anne", () => intake.recordDecision(id, approval));
    as("jacques", () =>
      intake.replyToReferral(requests[0].id, { outcome: "discuss" }),
    );
    const challenged = as("anne", () => intake.recordDecision(id, approval));
    assert.equal(challenged.decisions.length, 0);
    assert.equal(challenged.history?.[0].id, approval.id);
    assert.equal(
      as("anne", () => intake.intakeDetails(id)).replies[0].colleague,
      "jacques",
    );
    const action = {
      id: randomUUID(),
      expected: 1,
      outcome: "homonym",
      source: initial.matches[0].key,
      note: "Dates vérifiées.",
    };
    as("anne", () => intake.recordDecision(id, action));
    assert.equal(
      as("anne", () => intake.recordDecision(id, action)).decisions.length,
      1,
    );
    assert.throws(
      () =>
        as("anne", () =>
          intake.recordDecision(id, {
            ...action,
            source: "matter/" + privateMatter.id,
          }),
        ),
      { status: 404 },
    );
    const restricted: Matter = { ...legacy, visibility: "private" };
    as("jacques", () => store.put("matters", restricted));
    const hidden = as("anne", () => intake.intakeDetails(id));
    assert.ok(!JSON.stringify(hidden).includes(legacy.title));
    assert.equal(hidden.decisions[0].source, "Rapprochement indisponible");
    as("jacques", () => store.put("matters", legacy));
    const opened = matter("Entreprise Rotin", "private");
    assert.throws(
      () =>
        as("anne", () =>
          intake.saveOpening(opened, {
            contactId: id,
            expected: 1,
            parties: query,
            reviewed: [],
          }),
        ),
      { status: 409 },
    );
    assert.throws(
      () =>
        as("anne", () =>
          intake.saveOpening(opened, {
            contactId: id,
            expected: 2,
            parties: query,
          }),
        ),
      { status: 409 },
    );
    assert.equal(
      as("anne", () => store.get("matters", opened.id)),
      undefined,
    );
    as("anne", () =>
      intake.saveOpening(opened, {
        contactId: id,
        expected: 1,
        parties: query,
      }),
    );
    assert.equal(as("anne", () => intake.matterIntake(opened.id))!.id, id);
    assert.equal(
      as("anne", () => intake.intakeRegistry().contacts.length),
      0,
    );
    assert.throws(
      () =>
        as("anne", () =>
          intake.recordDecision(id, {
            ...action,
            expected: 2,
            id: randomUUID(),
          }),
        ),
      { status: 409 },
    );
    assert.equal(
      as("jacques", () => intake.matterIntake(legacy.id)),
      null,
    );
    const legacyReview = as("jacques", () =>
      intake.reviewLegacy(legacy.id, {
        expected: 0,
        parties: [initialParty(legacy.client)],
      }),
    );
    assert.equal(
      as("jacques", () => intake.matterIntake(legacy.id))!.id,
      legacyReview.id,
    );
    assert.throws(() =>
      as("jacques", () =>
        intake.saveParties(legacyReview.id, { expected: 1, parties: query }),
      ),
    );
    as("anne", () =>
      intake.saveParties(id, {
        expected: 1,
        parties: [initialParty("Entreprise Rotin")],
      }),
    );
    assert.equal(as("anne", () => intake.intakeDetails(id)).replies.length, 0);
    as("anne", () => store.deleteMatter(opened.id));
    assert.throws(() => as("anne", () => intake.intakeDetails(id)), {
      status: 404,
    });
    await t.test(
      "Retirer un alias invalide uniquement sa demande, même après conversion en dossier privé",
      () => {
        const owner = {
          ...initialParty("Atelier Ambre"),
          aliases: ["Bérénice", "Société Topaze"],
        };
        const contact = as("jacques", () =>
          intake.newContact({ id: randomUUID(), parties: [owner] }),
        );
        const request = as("anne", () =>
          intake.newContact({
            id: randomUUID(),
            parties: [
              initialParty("Berenice"),
              { name: "Topaze Société", role: "adverse", aliases: [] },
            ],
          }),
        );
        const pending = () =>
          as("jacques", () => intake.intakeRegistry().requests);
        const before = pending();
        assert.equal(before.length, 2);
        as("anne", () =>
          intake.saveOpening(matter(request.parties[0].name, "private"), {
            contactId: request.id,
            expected: request.revision,
            parties: request.parties,
          }),
        );
        assert.deepEqual(pending(), before);
        const opened = matter(owner.name, "private");
        as("jacques", () =>
          intake.saveOpening(opened, {
            contactId: contact.id,
            expected: contact.revision,
            parties: [owner],
          }),
        );
        assert.deepEqual(
          pending(),
          before.map((r) => ({ ...r, source: opened.title })),
        );
        as("jacques", () =>
          intake.saveParties(contact.id, {
            expected: contact.revision,
            parties: [{ ...owner, aliases: ["Société Topaze"] }],
          }),
        );
        const after = pending();
        assert.equal(after.length, 1);
        const stale = before.find((r) => r.id !== after[0].id)!;
        assert.throws(
          () =>
            as("jacques", () =>
              intake.replyToReferral(stale.id, { outcome: "discuss" }),
            ),
          { status: 404 },
        );
        assert.deepEqual(
          as("anne", () => intake.intakeDetails(request.id)).replies,
          [],
        );
        assert.throws(
          () =>
            as(
              "jacques",
              () => intake.replyToReferral(after[0].id, { outcome: "clear" }),
              randomUUID(),
            ),
          { status: 404 },
        );
        as("jacques", () =>
          intake.replyToReferral(after[0].id, { outcome: "clear" }),
        );
        const replies = as("anne", () =>
          intake.intakeDetails(request.id),
        ).replies;
        assert.deepEqual(
          replies.map((r) => r.label),
          ["Topaze Société"],
        );
      },
    );
  } finally {
    store.db.close();
    rmSync(dir, { force: true, recursive: true });
  }
});
