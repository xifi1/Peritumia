import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runWithAccess, type Access } from "../server/access";
import { dayInParis } from "../shared/prebilling";

test("Dossiers du client, ventilation et relais, sur des accès distincts", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-cabinet-hub-"));
  process.env.DATA_DIR = dir;
  const {
    db,
    put: store,
    saveDraft,
    draftVersions,
  } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const put = <T extends { id: string }>(kind: string, data: T) =>
    store(kind, data);
  const { cabinetDirectory, clientRecords, cabinetBilling } =
    await import("../server/cabinet");
  await import("../server/exhibit-api");
  await import("../server/client-portal");
  await import("../server/credentials");
  await import("../server/intake");
  const { feeStatement, saveFeeStatement } =
    await import("../server/matter-fees");
  const {
    billing,
    changeBilling,
    allocatePayment,
    reversePayment,
    prebillCsv,
  } = await import("../server/prebilling");
  const { absences, activeCoverage, changeAbsences } =
    await import("../server/absences");
  const { saveDeadline, listDeadlines } = await import("../server/deadlines");
  const { assignedApprovals } = await import("../server/version-approvals");
  const admin: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "admin",
    sessionId: randomUUID(),
    validate: () => true,
  };
  const principal: Access = { ...admin, userId: randomUUID(), role: "editor" };
  const sub: Access = { ...principal, userId: randomUUID() };
  const reader: Access = { ...admin, userId: randomUUID(), role: "reader" };
  const outsider: Access = {
    ...admin,
    userId: randomUUID(),
    workspaceId: randomUUID(),
  };
  for (const w of [admin, outsider])
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      w.workspaceId,
      "Cabinet",
      "team",
    );
  for (const a of [admin, principal, sub, reader, outsider]) {
    db.prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)").run(
      a.userId,
      a.role,
      a.userId + "@example.test",
      "unused",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      a.userId,
      a.workspaceId,
      a.role,
    );
  }
  const { changeClientIdentity, clientId } =
    await import("../server/client-identities");
  const markTrial = (actor: Access) =>
    db
      .prepare("INSERT INTO trial_workspaces VALUES(?,?)")
      .run(actor.userId, actor.workspaceId);
  const proof = {
    payer: "Lac Bleu",
    capacity: "client",
    mandate: "",
    basis: "instructions",
    instructions: "Note 1",
    accounting: "AC1",
  };
  const today = dayInParis();
  const base = {
    title: "Honoraires",
    client: "Lac Bleu",
    visibility: "team",
    reference: "LB",
    contacts: "Camille",
  };
  const a = randomUUID(),
    b = randomUUID(),
    c = randomUUID(),
    d = randomUUID(),
    hidden = randomUUID();
  runWithAccess(sub, () =>
    put("matters", { ...base, id: hidden, visibility: "private" }),
  );
  runWithAccess(admin, () => {
    put("matters", { ...base, id: a });
    put("matters", { ...base, id: b, client: " Lac  bleu " });
    put("matters", {
      ...base,
      id: c,
      client: "Lac Bléu",
      closedAt: new Date().toISOString(),
    });
    runWithAccess(principal, () =>
      put("matters", { ...base, id: d, title: "Habilitations limitées" }),
    );
    db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
      d,
      JSON.stringify({ members: [principal.userId] }),
    );
  });
  const invoice = (id: string, label: string) => {
    const { revision, ...old } = feeStatement(id);
    const line = {
      id: randomUUID(),
      kind: "service",
      date: today,
      label,
      cents: 10000,
      approval: "",
    };
    saveFeeStatement(id, {
      expected: revision,
      content: { ...old, entries: [...old.entries, line] },
    });
    const { revision: expected } = billing(id, feeStatement(id));
    const data = changeBilling(id, feeStatement, {
      expected,
      confirmed: true,
      action: {
        kind: "validate",
        statement: revision + 1,
        through: today,
        useAdvances: false,
        reasons: {},
        decisions: {},
        note: "",
      },
    });
    const batch = data.batches[0];
    changeBilling(id, feeStatement, {
      expected: data.revision,
      confirmed: true,
      action: {
        kind: "invoice",
        id: batch.id,
        reference: label,
        due: "2020-06-02",
      },
    });
    return batch.id;
  };
  await t.test(
    "Les homonymes partiels et les dossiers masqués sont exclus. Les échanges ne livrent pas de secret.",
    () => {
      runWithAccess(admin, () => {
        db.prepare("INSERT INTO barreau_messages VALUES(?,?,?)").run(
          a,
          randomUUID(),
          "Message classé",
        );
        const link = randomUUID();
        db.prepare(
          "INSERT INTO client_deposit_links(id,matter_id,token_hash,provider,expires_at) VALUES(?,?,?,?,?)",
        ).run(link, a, "secret", "Cliente", today);
        db.prepare("INSERT INTO client_portals VALUES(?,?,?,?,?,?)").run(
          link,
          admin.workspaceId,
          admin.userId,
          0,
          today,
          "{}",
        );
        db.prepare(
          "INSERT INTO client_portal_events(link_id,at,kind,text) VALUES(?,?,?,?)",
        ).run(link, today, "message", "Reçu");
        assert.equal(clientRecords(b).length, 1);
        assert.equal(clientRecords(b)[0].exchanges.length, 0);
        const match = (id: string) => {
          const m = cabinetDirectory().matters.find((r) => r.id === id)!;
          return {
            id,
            client: m.client,
            contacts: m.contacts,
            clientId: m.clientId,
          };
        };
        const linkRequest = {
          kind: "link",
          source: match(a),
          target: match(b),
          confirmed: true,
        };
        runWithAccess(sub, () =>
          assert.throws(() => changeClientIdentity(linkRequest), {
            status: 403,
          }),
        );
        changeClientIdentity(linkRequest);
        assert.throws(() => changeClientIdentity(linkRequest), { status: 409 });
        assert.equal(clientRecords(b).length, 2);
        put("matters", {
          ...base,
          id: b,
          client: " Lac  bleu ",
          contacts: "Autre adresse",
        });
        put("matters", { ...base, id: b, client: " Lac  bleu " });
        assert.equal(clientRecords(b).length, 1);
        changeClientIdentity({ ...linkRequest, source: match(a) });
        db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
          a,
          JSON.stringify({ members: [admin.userId] }),
        );
        runWithAccess(sub, () => {
          assert.equal(clientRecords(b).length, 1);
          assert.deepEqual(clientRecords(b)[0].messages, []);
          assert.throws(() => clientRecords(a), { status: 404 });
        });
        db.prepare("DELETE FROM matter_policies WHERE matter_id=?").run(a);
        changeClientIdentity({
          kind: "unlink",
          source: match(b),
          confirmed: true,
        });
        assert.equal(clientRecords(b).length, 1);
        changeClientIdentity({ ...linkRequest, source: match(a) });
        const records = clientRecords(a);
        assert.deepEqual(
          new Set(records.map((r) => r.matterId)),
          new Set([a, b]),
        );
        assert.equal(
          records.find((r) => r.matterId === a)?.messages[0].title,
          "Message classé",
        );
        assert.equal(
          records
            .find((r) => r.matterId === a)
            ?.exchanges.find((e) => e.kind === "message")?.text,
          "Reçu",
        );
        assert.ok(!JSON.stringify(records).includes("secret"));
        assert.throws(() => clientRecords(hidden), { status: 404 });
        assert.equal(cabinetDirectory().matters.length, 3);
      });
      runWithAccess(outsider, () => {
        assert.throws(() => clientRecords(a), { status: 404 });
        assert.deepEqual(cabinetBilling(), []);
      });
    },
  );
  await t.test(
    "Le versement est indivisible même entre dossiers et garde la référence sur deux factures du même dossier.",
    () => {
      const [one, two, three] = runWithAccess(admin, () => [
        invoice(a, "F1"),
        invoice(a, "F2"),
        invoice(b, "F3"),
      ]);
      const payment = {
        confirmed: true,
        reference: "VIR 94",
        date: today,
        cents: 23000,
        selections: [
          { matterId: a, expected: 4, batchId: one, cents: 10000 },
          { matterId: a, expected: 4, batchId: two, cents: 8000 },
          { matterId: b, expected: 2, batchId: three, cents: 5000 },
        ].map((s) => ({
          ...s,
          receipt: proof,
          clientId: clientId({
            id: s.matterId,
            client: s.matterId === a ? base.client : " Lac  bleu ",
          }),
        })),
      };
      for (const user of [reader, sub])
        runWithAccess(user, () => {
          assert.throws(() => cabinetBilling(), { status: 403 });
          assert.throws(() => allocatePayment(payment), { status: 403 });
          assert.ok(clientRecords(a).every((r) => !r.fees));
        });
      runWithAccess(admin, () => {
        assert.throws(() => allocatePayment(payment), { status: 403 });
        const single = {
          expected: 4,
          confirmed: true,
          action: {
            kind: "payment",
            id: one,
            date: today,
            cents: 10000,
            reference: "VIR1",
            receipt: proof,
          },
        };
        assert.throws(() => changeBilling(a, feeStatement, single), {
          status: 403,
        });
        assert.throws(() => reversePayment({}), { status: 403 });
        markTrial(admin);
        assert.throws(() =>
          changeBilling(a, feeStatement, {
            ...single,
            action: { ...single.action, receipt: undefined },
          }),
        );
        const snapshot = () => cabinetBilling();
        const before = snapshot();
        assert.equal(before.find((r) => r.matterId === a)?.overdue, 20000);
        for (const last of [
          { expected: 0 },
          { matterId: c },
          { matterId: hidden },
          { batchId: one },
          { clientId: null },
          { receipt: { ...proof, payer: "Un tiers" } },
          { receipt: { ...proof, instructions: "Contradiction" } },
          { receipt: { ...proof, instructions: "" } },
          { cents: 10001 },
        ]) {
          const invalid = payment.selections.map((s, i) =>
            i === 2 ? { ...s, ...last } : s,
          );
          assert.throws(() =>
            allocatePayment({
              ...payment,
              selections: invalid,
              cents: invalid.reduce((s, n) => s + n.cents, 0),
            }),
          );
          assert.deepEqual(snapshot(), before);
        }
        assert.throws(() => allocatePayment({ ...payment, cents: 22999 }));
        // Simulate an interrupted write to the second of two accounts.
        db.exec(`CREATE TEMP TRIGGER fail_second_account BEFORE UPDATE ON matter_prebilling
          WHEN NEW.matter_id='${b}' BEGIN SELECT RAISE(ABORT,'arrêt simulé'); END;`);
        assert.throws(() => allocatePayment(payment));
        db.exec("DROP TRIGGER fail_second_account");
        assert.deepEqual(snapshot(), before);
        assert.equal(
          db
            .prepare(
              "SELECT count(*) n FROM matter_events WHERE event LIKE 'Règlement ventilé%'",
            )
            .get()?.n,
          0,
        );
        const { allocationId } = allocatePayment(payment);
        const after = snapshot();
        const updated = after.find((r) => r.matterId === a)!;
        assert.equal(updated.overdue, 2000);
        assert.equal(updated.revision, 5);
        assert.equal(after.find((r) => r.matterId === b)?.unpaid, 5000);
        assert.equal(
          clientRecords(a).find((r) => r.matterId === b)?.fees?.unpaid,
          5000,
        );
        assert.ok(
          after
            .flatMap((r) => r.bills)
            .every(
              (r) =>
                r.payments[0].reference === "VIR 94" &&
                r.payments[0].allocationId === allocationId,
            ),
        );
        assert.throws(
          () =>
            allocatePayment({
              ...payment,
              reference: "vir94",
              selections: [
                { ...payment.selections[1], cents: 400, expected: 5 },
              ],
              cents: 400,
            }),
          { status: 409 },
        );
        assert.deepEqual(snapshot(), after);
      });
    },
  );
  await t.test(
    "Mandataire commun, preuve par débiteur et correction atomique rapprochée",
    () => {
      runWithAccess(admin, () => {
        const clients = ["Lac Bleu", "Autre client"];
        const shares = clients.map((client, i) => {
          const id = randomUUID();
          put("matters", {
            ...base,
            id,
            client,
            contacts: client + " contact",
          });
          return {
            matterId: id,
            batchId: invoice(id, "MANDAT-" + i),
            expected: 2,
          };
        });
        const agent = {
          ...proof,
          capacity: "agent",
          payer: "Représentant",
          basis: "default",
        };
        const selections = shares.map((s, i) => ({
          ...s,
          cents: 10000,
          clientId: null,
          receipt: {
            ...agent,
            mandate: "M-" + i,
            instructions: "Instructions " + i,
          },
        }));
        const payment = {
          confirmed: true,
          reference: "VIR-M",
          cents: 20000,
          date: today,
          selections,
        };
        for (const illegal of [
          selections.map((s, i) => ({
            ...s,
            receipt: { ...proof, payer: clients[i] },
          })),
          selections.map((s, i) => ({
            ...s,
            receipt: i === 0 ? s.receipt : { ...s.receipt, mandate: "" },
          })),
          selections.map((s, i) => ({
            ...s,
            receipt: i === 0 ? s.receipt : { ...s.receipt, payer: "Autre" },
          })),
        ]) {
          assert.throws(() =>
            allocatePayment({ ...payment, selections: illegal }),
          );
          assert.ok(
            shares.every(
              (s) =>
                billing(s.matterId, feeStatement(s.matterId)).revision === 2,
            ),
          );
        }
        allocatePayment(payment);
        const corrected = shares.map((s) => ({ ...s, expected: 3 }));
        const reverse = {
          kind: "reverse",
          confirmed: true,
          shares: corrected,
          reference: payment.reference,
          correction: { reason: "Mauvaise ventilation", accounting: "AC-COR" },
        };
        const snapshot = cabinetBilling();
        assert.throws(
          () => reversePayment({ ...reverse, shares: corrected.slice(0, 1) }),
          { status: 409 },
        );
        assert.throws(() => reversePayment({ ...reverse, shares }), {
          status: 409,
        });
        assert.throws(() =>
          reversePayment({
            ...reverse,
            correction: { reason: "", accounting: "AC" },
          }),
        );
        runWithAccess(sub, () =>
          assert.throws(() => reversePayment(reverse), { status: 403 }),
        );
        assert.deepEqual(cabinetBilling(), snapshot);
        reversePayment(reverse);
        assert.throws(() => reversePayment(reverse), { status: 409 });
        for (const [i, s] of shares.entries()) {
          const account = cabinetBilling().find(
            (m) => m.matterId === s.matterId,
          )!;
          assert.equal(account.unpaid, 10000);
          const entry = account.bills[0].payments[0];
          assert.equal(entry.receipt?.mandate, "M-" + i);
          assert.equal(entry.receipt?.instructions, "Instructions " + i);
          assert.equal(entry.reversal?.by, admin.userId);
          assert.equal(entry.reversal?.reason, reverse.correction.reason);
          assert.equal(entry.cents, 10000);
          const csv = prebillCsv(s.matterId, s.batchId);
          assert.match(csv, /Règlement annulé/);
          assert.match(csv, /AC-COR/);
          assert.ok(!csv.includes("M-" + (1 - i)));
        }
      });
    },
  );
  await t.test(
    "Une référence ventilée bloque la saisie individuelle uniquement si une part est accessible.",
    () => {
      const source = randomUUID();
      const target = randomUUID();
      const single = (matterId: string, id: string, reference: string) =>
        changeBilling(matterId, feeStatement, {
          expected: billing(matterId, feeStatement(matterId)).revision,
          confirmed: true,
          action: {
            kind: "payment",
            id,
            reference,
            date: today,
            cents: 100,
            receipt: proof,
          },
        });
      const targetBill = runWithAccess(admin, () => {
        put("matters", { ...base, id: source, visibility: "private" });
        put("matters", { ...base, id: target });
        const one = invoice(source, "PR-1");
        const two = invoice(source, "PR-2");
        const third = invoice(target, "PR-3");
        allocatePayment({
          confirmed: true,
          reference: "VIR 420",
          date: today,
          cents: 200,
          selections: [one, two].map((batchId) => ({
            matterId: source,
            clientId: null,
            receipt: proof,
            batchId,
            expected: 4,
            cents: 100,
          })),
        });
        const before = cabinetBilling();
        assert.throws(() => single(target, third, "vir420"), { status: 409 });
        assert.deepEqual(cabinetBilling(), before);
        return third;
      });
      runWithAccess(principal, () => {
        assert.throws(() => clientRecords(source), { status: 404 });
        assert.equal(
          single(target, targetBill, "VIR 420").batches[0].payments.length,
          1,
        );
      });
      runWithAccess(outsider, () => {
        markTrial(outsider);
        const other = randomUUID();
        put("matters", { ...base, id: other });
        assert.equal(
          single(other, invoice(other, "EXT-1"), "VIR 420").batches[0].payments
            .length,
          1,
        );
      });
    },
  );
  await t.test(
    "Revalidation de la délégation, des deux habilitations, des dates et du double visa.",
    () => {
      const create = {
        kind: "create",
        confirmed: true,
        deadlines: true,
        approvals: true,
        matterIds: [a],
        start: today,
        end: today,
        substitute: sub.userId,
      };
      const covered = () =>
        runWithAccess(sub, () =>
          activeCoverage()(a, principal.userId, "deadlines"),
        );
      runWithAccess(admin, () => {
        const pieceId = randomUUID();
        put("pieces", { id: pieceId, matterId: a, name: "Source", pages: [] });
        saveDeadline(a, {
          id: randomUUID(),
          expected: 0,
          content: {
            title: "Signifier",
            assigneeId: principal.userId,
            pieceId,
            page: null,
            dueDate: today,
            reminderDays: 0,
            completed: false,
          },
        });
        const draft = {
          id: randomUUID(),
          matterId: a,
          title: "Courrier",
          html: "<p>Fictif</p>",
          updatedAt: new Date().toISOString(),
        };
        saveDraft(draft);
        const version = draftVersions(draft.id)[0];
        db.prepare(
          "INSERT INTO version_approvals(id,draftId,versionId,requesterId,requesterName,reviewerId,reviewerName,requestedAt,state) VALUES(?,?,?,?,?,?,?,?,?)",
        ).run(
          randomUUID(),
          draft.id,
          version.id,
          admin.userId,
          "Auteur",
          principal.userId,
          "Titulaire",
          today,
          "pending",
        );
      });
      runWithAccess(reader, () =>
        assert.throws(() => changeAbsences(create), { status: 403 }),
      );
      runWithAccess(principal, () => {
        for (const id of [principal.userId, reader.userId, outsider.userId])
          assert.throws(() => changeAbsences({ ...create, substitute: id }), {
            status: 403,
          });
        assert.throws(() => changeAbsences({ ...create, matterIds: [a, d] }), {
          status: 403,
        });
        assert.equal(absences().periods.length, 0);
        assert.throws(() => changeAbsences({ ...create, matterIds: [c] }), {
          status: 403,
        });
        changeAbsences(create);
        assert.throws(() => changeAbsences(create), { status: 409 });
      });
      assert.ok(covered());
      runWithAccess(sub, () => {
        assert.equal(listDeadlines(undefined, today).length, 1);
        assert.equal(assignedApprovals()[0].delegatedFor, "Titulaire");
        assert.deepEqual(absences().gaps, []);
        assert.throws(
          () => changeAbsences({ ...create, substitute: principal.userId }),
          /circulaire/,
        );
        assert.throws(
          () => changeAbsences({ ...create, substitute: admin.userId }),
          /en chaîne/,
        );
        db.prepare("UPDATE version_approvals SET requesterId=?").run(
          sub.userId,
        );
        assert.equal(assignedApprovals().length, 0);
        const gaps = absences().gaps;
        assert.equal(gaps[0].title, "Courrier");
        assert.deepEqual(gaps[0].alternatives, ["admin"]);
        runWithAccess(principal, () => {
          assert.deepEqual(absences().gaps, gaps);
          assert.equal(
            absences().candidates.find((c) => c.id === sub.userId)?.blocked
              .length,
            1,
          );
        });
        runWithAccess(admin, () => assert.deepEqual(absences().gaps, []));
        db.prepare("UPDATE version_approvals SET requesterId=?").run(
          admin.userId,
        );
        db.prepare(
          `INSERT INTO version_approvals(id,draftId,versionId,requesterId,requesterName,reviewerId,reviewerName,requestedAt,state)
        SELECT ?,draftId,versionId,requesterId,requesterName,?,reviewerName,requestedAt,'approved' FROM version_approvals`,
        ).run(randomUUID(), sub.userId);
        assert.equal(assignedApprovals().length, 0);
        assert.equal(absences().gaps.length, 1);
        assert.deepEqual(absences().gaps[0].alternatives, []);
        const id = absences().periods[0].id;
        changeAbsences({ kind: "revoke", id });
        assert.throws(() => changeAbsences({ kind: "revoke", id }), {
          status: 409,
        });
        assert.equal(listDeadlines(undefined, today).length, 0);
        assert.equal(absences().gaps.length, 0);
      });
      assert.equal(covered(), false);
      runWithAccess(principal, () => assert.equal(absences().gaps.length, 0));
      runWithAccess(principal, () => changeAbsences(create));
      db.prepare("UPDATE matter_coverages SET ends='2020-01-01'").run();
      assert.equal(covered(), false);
      runWithAccess(principal, () => assert.equal(absences().gaps.length, 0));
      runWithAccess(principal, () => changeAbsences(create));
      db.prepare(
        "DELETE FROM version_approvals WHERE state='approved' AND reviewerId=?",
      ).run(sub.userId);
      runWithAccess(principal, () => assert.deepEqual(absences().gaps, []));
      runWithAccess(sub, () => assert.equal(assignedApprovals().length, 1));
      db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
        a,
        JSON.stringify({ members: [principal.userId] }),
      );
      const verifyLoss = () =>
        runWithAccess(principal, () => {
          const result = absences();
          assert.equal(result.gaps.length, 1);
          assert.equal(result.gaps[0].title, "Courrier");
          const alerts = result.periods.filter((c) => c.accessLost);
          assert.equal(alerts.length, 1);
          assert.equal(alerts[0].cancelled, true);
          assert.deepEqual(alerts[0].accessLost, {
            deadlines: true,
            approvals: true,
          });
        });
      verifyLoss();
      db.prepare("DELETE FROM matter_policies WHERE matter_id=?").run(a);
      assert.equal(covered(), false);
      verifyLoss();
      runWithAccess(principal, () => {
        changeAbsences(create);
        assert.ok(!absences().periods.some((c) => c.accessLost));
      });
      db.prepare("UPDATE memberships SET role='reader' WHERE user_id=?").run(
        sub.userId,
      );
      verifyLoss();
      db.prepare("UPDATE memberships SET role='editor' WHERE user_id=?").run(
        sub.userId,
      );
      assert.equal(covered(), false);
      verifyLoss();
      runWithAccess(sub, () =>
        assert.ok(!absences().periods.some((c) => c.accessLost)),
      );
      runWithAccess(principal, () => changeAbsences(create));
      db.prepare("DELETE FROM memberships WHERE user_id=?").run(
        principal.userId,
      );
      db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
        principal.userId,
        principal.workspaceId,
        principal.role,
      );
      assert.equal(covered(), false);
      runWithAccess(principal, () => assert.equal(absences().gaps.length, 0));
      runWithAccess(principal, () => changeAbsences(create));
      runWithAccess(admin, () => {
        put("matters", { ...base, id: a, closedAt: new Date().toISOString() });
        put("matters", { ...base, id: a });
      });
      assert.equal(covered(), false);
      runWithAccess(principal, () => assert.equal(absences().gaps.length, 0));
    },
  );
  await t.test(
    "Une paire de relais antérieurs est signalée seulement sur les dates et tâches communes",
    () => {
      const insert = db.prepare(
        "INSERT INTO matter_coverages VALUES(?,?,?,?,?,?,?,?,0)",
      );
      const id = randomUUID();
      insert.run(id, a, principal.userId, sub.userId, today, today, 1, 1);
      const reverse = randomUUID();
      insert.run(reverse, a, sub.userId, principal.userId, today, today, 0, 1);
      for (const actor of [principal, sub])
        runWithAccess(actor, () => {
          const cycles = absences().periods.filter((c) => c.circular);
          assert.equal(cycles.length, 2);
          assert.ok(
            cycles.every((c) => c.circular?.approvals && !c.circular.deadlines),
          );
        });
      runWithAccess(admin, () =>
        assert.equal(absences().periods.filter((c) => c.circular).length, 0),
      );
      db.prepare(
        "UPDATE matter_coverages SET starts='2099-12-30',ends='2099-12-31' WHERE id=?",
      ).run(reverse);
      runWithAccess(principal, () =>
        assert.equal(absences().periods.filter((c) => c.circular).length, 0),
      );
      db.prepare("UPDATE matter_coverages SET starts=?,ends=? WHERE id=?").run(
        today,
        today,
        reverse,
      );
      runWithAccess(principal, () => {
        changeAbsences({ kind: "revoke", id });
        assert.ok(!absences().periods.some((c) => c.circular || c.accessLost));
      });
    },
  );
});
