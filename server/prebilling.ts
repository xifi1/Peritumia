import { clientId } from "./client-identities";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import {
  receiptSchema,
  checkReceipt,
  trialReceipts,
  requireTrialReceipts,
  correctionSchema,
} from "./receipt";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  allocate,
  balance,
  dayInParis,
  lockedLines,
  statusOf,
  treatmentLabels,
  type Batch,
  type Billing,
} from "../shared/prebilling";
import {
  feeLabels,
  type FeeEntry,
  type FeeStatement,
} from "../shared/matter-fees";
import { invalidWordCharacter } from "../shared/workflows";
import { currentAccess, requireAdmin } from "./access";
import { db, get, list } from "./store";
import { PublicError } from "./public-error";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import type { Matter } from "../src/types";

db.exec(`CREATE TABLE IF NOT EXISTS matter_prebilling(
 matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL, content TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS allocation_sizes(
  matter_id TEXT NOT NULL REFERENCES matter_prebilling(matter_id) ON DELETE CASCADE,
  allocation_id TEXT NOT NULL, shares INTEGER NOT NULL,
  PRIMARY KEY (allocation_id,matter_id)
);
CREATE TABLE IF NOT EXISTS prebilling_exports(
 matter_id TEXT NOT NULL REFERENCES matter_prebilling(matter_id) ON DELETE CASCADE,
 batch_id TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (matter_id,batch_id)
)`);

function readHistory(id: string) {
  const row = db
    .prepare("SELECT revision,content FROM matter_prebilling WHERE matter_id=?")
    .get(id);
  return {
    revision: Number(row?.revision ?? 0),
    batches: row ? (JSON.parse(String(row.content)) as Batch[]) : [],
  };
}
export function lockedFeeIds(id: string) {
  return new Set(lockedLines(readHistory(id).batches).keys());
}
export function checkLockedLines(
  id: string,
  old: FeeEntry[],
  next: FeeEntry[],
) {
  const locked = lockedFeeIds(id);
  if (!locked.size) return;
  const byId = new Map(next.map((e) => [e.id, e]));
  for (const e of old)
    if (
      locked.has(e.id) &&
      JSON.stringify(e) !== JSON.stringify(byId.get(e.id))
    ) {
      throw new PublicError(
        "Cette ligne figure sur une préfacturation validée. Elle ne peut plus être modifiée.",
        409,
      );
    }
}
export function billing(id: string, statement: FeeStatement): Billing {
  const minutes = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='validated_time'",
    )
    .get()
    ? Object.fromEntries(
        db
          .prepare(
            "SELECT entry_id,minutes FROM validated_time WHERE matter_id=?",
          )
          .all(id)
          .map((r) => [String(r.entry_id), Number(r.minutes)]),
      )
    : {};
  return {
    ...readHistory(id),
    trialReceipts: trialReceipts(),
    statementRevision: statement.revision,
    minutes,
    mayExport: mayExport(id),
    exports: Object.fromEntries(
      db
        .prepare(
          "SELECT batch_id,count FROM prebilling_exports WHERE matter_id=?",
        )
        .all(id)
        .map((row) => [String(row.batch_id), Number(row.count)]),
    ),
  };
}
const text = (length: number) =>
  z
    .string()
    .trim()
    .max(length)
    .refine((t) => !invalidWordCharacter.test(t));
const reference = text(160).refine((t) => !!t && !/[\r\n]/.test(t));
const rev = z.int().nonnegative();
const change = z.strictObject({
  expected: rev,
  confirmed: z.literal(true),
  inputDraft: inputDraftRevision.optional(),
  action: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("validate"),
      statement: rev,
      note: text(1500),
      through: z.iso.date(),
      reasons: z.record(z.uuid(), text(300)),
      useAdvances: z.boolean(),
      decisions: z.record(z.uuid(), z.enum(["charge", "defer", "gift"])),
    }),
    z.strictObject({
      kind: z.literal("invoice"),
      id: z.uuid(),
      reference,
      due: z.iso.date(),
    }),
    z.strictObject({
      kind: z.literal("payment"),
      receipt: receiptSchema.optional(),
      id: z.uuid(),
      reference,
      cents: z.int().min(1).max(99999999999),
      date: z.iso.date(),
    }),
    z.strictObject({
      kind: z.literal("reminder"),
      id: z.uuid(),
      message: text(2500).refine((t) => !!t),
    }),
  ]),
});
const stale = () =>
  new PublicError(
    "Le relevé ou les règlements ont changé. Actualisez avant de valider.",
    409,
  );
const key = (s: string) =>
  s.normalize("NFKC").toLocaleUpperCase("fr").replace(/\s+/gu, "");
// Single payments use matter-local references. Once allocated, a reference
// is reserved across all matters this user can see, regardless of entry point.
function checkPaymentReference(
  reference: string,
  entry: "single" | "allocation",
) {
  const accessible = list<Matter>("matters").map((m) => m.id);
  const referenceKey = key(reference);
  const previous = db.prepare(`SELECT json_extract(p.value,'$.reference') AS ref
    FROM matter_prebilling h, json_each(h.content) b, json_each(b.value,'$.payments') p
    WHERE h.matter_id IN (SELECT value FROM json_each(?))
    AND (? OR json_extract(p.value,'$.allocationId') IS NOT NULL)`);
  for (const row of previous.iterate(
    JSON.stringify(accessible),
    Number(entry === "allocation"),
  )) {
    if (key(String(row.ref)) === referenceKey)
      throw new PublicError(
        "Ce règlement est déjà enregistré dans un dossier accessible.",
        409,
      );
  }
}
export function changeBilling(
  id: string,
  read: (id: string) => FeeStatement,
  input: unknown,
) {
  currentAccess(true);
  const { expected, action: a, inputDraft } = change.parse(input);
  db.exec("SAVEPOINT change_prebilling");
  try {
    const statement = read(id);
    const matter = get<Matter>("matters", id);
    if (!matter) throw new PublicError("Dossier introuvable.", 404);
    if (matter.closedAt) throw new PublicError("Le dossier est clôturé.", 409);
    const data = billing(id, statement);
    if (expected !== data.revision) throw stale();
    const date = dayInParis();
    let audit: string;
    if (a.kind === "validate") {
      if (statement.revision !== a.statement) throw stale();
      if (a.useAdvances) requireTrialReceipts();
      const plan = allocate(
        statement.entries,
        data,
        a.decisions,
        a.useAdvances,
        a.reasons,
        a.through,
      );
      if (
        Object.keys(a.decisions).some(
          (id) =>
            !plan.lines.some((l) => l.id === id && l.treatment !== "advance"),
        )
      )
        throw stale();
      if (plan.lines.some((l) => l.treatment === "charge" && !l.cents))
        throw new PublicError(
          "Indiquez le montant de chaque ligne à facturer.",
        );
      if (
        !plan.lines.some(
          (l) => l.treatment === "charge" || l.treatment === "gift",
        )
      )
        throw new PublicError("Sélectionnez une ligne à facturer ou à offrir.");
      if (
        plan.lines.some(
          (l) =>
            (l.treatment === "gift" || l.treatment === "defer") && !l.reason,
        ) &&
        !a.note
      )
        throw new PublicError(
          "Précisez un motif pour les lignes offertes ou reportées.",
        );
      const number = data.batches.length + 1;
      data.batches.unshift({
        ...plan,
        id: randomUUID(),
        matterReference: matter.reference,
        client: matter.client,
        number,
        date,
        note: plan.lines.some(
          (l) => l.treatment === "gift" || l.treatment === "defer",
        )
          ? a.note
          : "",
        payments: [],
        reminders: [],
      });
      audit = "Préfacturation validée · PF-" + number;
    } else {
      const b = data.batches.find((b) => b.id === a.id);
      if (!b) throw stale();
      if (a.kind === "invoice") {
        if (b.invoice || !b.charges) throw stale();
        if (
          data.batches.some(
            (b) => b.invoice && key(b.invoice.reference) === key(a.reference),
          )
        )
          throw new PublicError("Cette facture est déjà rattachée au dossier.");
        b.invoice = { reference: a.reference, due: a.due };
        audit = "Facture rattachée";
      } else {
        const remaining = balance(b);
        if (!b.invoice || remaining <= 0) throw stale();
        if (a.kind === "payment") {
          const receipt = checkReceipt(a.receipt, b.client);
          if (matter.client !== b.client)
            throw new PublicError(
              "Le client de la facture diffère du dossier. Vérifiez le débiteur avant tout versement.",
              409,
            );
          if (a.cents > remaining || a.date > date)
            throw new PublicError(
              "Vérifiez la date du règlement et le solde restant.",
            );
          if (
            data.batches.some((b) =>
              b.payments.some((p) => key(p.reference) === key(a.reference)),
            )
          )
            throw new PublicError(
              "Ce règlement est déjà enregistré dans le dossier.",
            );
          checkPaymentReference(a.reference, "single");
          b.payments.push({
            debtorId: clientId(matter) ?? id,
            receipt,
            date: a.date,
            cents: a.cents,
            reference: a.reference,
          });
          audit = "Règlement enregistré";
        } else {
          requireMatterExport(id);
          if (
            statusOf(b, date) !== "En retard" ||
            b.reminders.some((r) => r.date === date)
          )
            throw new PublicError(
              "Vérifiez l’échéance et les relances déjà préparées aujourd’hui.",
              409,
            );
          b.reminders.push({ date, balance: remaining, message: a.message });
          audit = "Relance préparée";
        }
      }
      audit += " · PF-" + b.number;
    }
    if (inputDraft)
      consumeInputDraft(
        "prebill:" + a.kind + ":" + (a.kind === "validate" ? "" : a.id),
        id,
        inputDraft.revision,
        inputDraft,
      );
    data.revision++;
    db.prepare(
      `INSERT INTO matter_prebilling VALUES (?,?,?) ON CONFLICT(matter_id) DO UPDATE SET revision=excluded.revision,content=excluded.content`,
    ).run(id, data.revision, JSON.stringify(data.batches));
    auditMatter(id, audit);
    db.exec("RELEASE change_prebilling");
    return data;
  } catch (e) {
    db.exec("ROLLBACK TO change_prebilling; RELEASE change_prebilling");
    throw e;
  }
}

const remittance = z.strictObject({
  reference,
  date: z.iso.date(),
  cents: z.int().positive().max(99999999999),
  confirmed: z.literal(true),
  selections: z
    .array(
      z.strictObject({
        matterId: z.uuid(),
        batchId: z.uuid(),
        receipt: receiptSchema,
        clientId: z.uuid().nullable(),
        expected: rev,
        cents: z.int().positive().max(99999999999),
      }),
    )
    .min(1)
    .max(500),
});

// Keep the same reference on every share, even when two invoices belong
// to one matter. Only the share belonging to that matter leaves this API.
export function allocatePayment(input: unknown) {
  requireAdmin();
  requireTrialReceipts();
  const { reference, date, cents, selections } = remittance.parse(input);
  const receipts = new Map<string, string>();
  const first = selections[0].receipt;
  if (
    date > dayInParis() ||
    selections.reduce((sum, s) => sum + s.cents, 0) !== cents
  )
    throw new PublicError(
      "Vérifiez la date et répartissez exactement le montant du règlement.",
    );
  if (new Set(selections.map((s) => s.batchId)).size !== selections.length)
    throw new PublicError("Sélectionnez chaque facture une seule fois.");
  const allocationId = randomUUID();
  db.exec("SAVEPOINT allocate_payment");
  try {
    checkPaymentReference(reference, "allocation");
    const changed = new Map<string, ReturnType<typeof readHistory>>();
    for (const selection of selections) {
      const { matterId, batchId, expected } = selection;
      let data = changed.get(matterId);
      if (!data) {
        const matter = get<Matter>("matters", matterId);
        if (!matter) throw new PublicError("Dossier introuvable.", 404);
        if (matter.closedAt)
          throw new PublicError(
            "Rouvrez le dossier avant d’enregistrer un règlement.",
            409,
          );
        data = readHistory(matterId);
        changed.set(matterId, data);
      }
      const batch = data.batches.find((b) => b.id === batchId);
      if (
        expected !== data.revision ||
        !batch?.invoice ||
        selection.cents > balance(batch)
      )
        throw stale();
      const matter = get<Matter>("matters", matterId)!;
      const verified = clientId(matter);
      if (selection.clientId !== verified || matter.client !== batch.client)
        throw new PublicError(
          "L’identité du débiteur a changé. Vérifiez la facture et la fiche client.",
          409,
        );
      const debtor = verified ?? matterId;
      const previous = receipts.get(debtor);
      // A checked identity can have distinct trading names. The first
      // invoice confirms the payer, subsequent shares require identical proof.
      const receipt = previous
        ? selection.receipt
        : checkReceipt(selection.receipt, batch.client);
      if (
        first.capacity !== receipt.capacity ||
        first.payer !== receipt.payer ||
        first.accounting !== receipt.accounting ||
        (previous && previous !== JSON.stringify(receipt))
      )
        throw new PublicError(
          "Vérifiez le payeur commun, la référence comptable et la cohérence des instructions par débiteur.",
        );
      receipts.set(debtor, JSON.stringify(receipt));
      if (receipts.size > 1 && first.capacity !== "agent")
        throw new PublicError(
          "Débiteurs distincts ou non rapprochés. Vérifiez les fiches ou renseignez le mandat pour chaque débiteur.",
        );
      batch.payments.push({
        debtorId: debtor,
        receipt,
        date,
        reference,
        cents: selection.cents,
        allocationId,
      });
    }
    for (const [id, data] of changed) {
      const result = db
        .prepare(
          "UPDATE matter_prebilling SET revision=revision+1,content=? WHERE matter_id=? AND revision=?",
        )
        .run(JSON.stringify(data.batches), id, data.revision);
      if (!result.changes) throw stale();
      db.prepare("INSERT INTO allocation_sizes VALUES(?,?,?)").run(
        id,
        allocationId,
        selections.length,
      );
      auditMatter(
        id,
        "Règlement ventilé · " +
          data.batches
            .filter((b) =>
              b.payments.some((p) => p.allocationId === allocationId),
            )
            .map((b) => "PF-" + b.number)
            .join(", "),
      );
    }
    db.exec("RELEASE allocate_payment");
    return { allocationId };
  } catch (error) {
    db.exec("ROLLBACK TO allocate_payment; RELEASE allocate_payment");
    throw error;
  }
}

// A reversal is additive. All shares must still be visible, open and at
// the revisions reviewed by the administrator. The reference stays reserved.
const reversal = z.strictObject({
  kind: z.literal("reverse"),
  confirmed: z.literal(true),
  reference,
  correction: correctionSchema,
  shares: z
    .array(
      z.strictObject({ matterId: z.uuid(), batchId: z.uuid(), expected: rev }),
    )
    .min(1)
    .max(500),
});
export function reversePayment(input: unknown) {
  const { userId } = requireAdmin();
  requireTrialReceipts();
  const { reference, correction, shares } = reversal.parse(input);
  if (new Set(shares.map((s) => s.batchId)).size !== shares.length)
    throw stale();
  const changed = new Map<string, ReturnType<typeof readHistory>>();
  const reversalEntry = {
    ...correction,
    at: new Date().toISOString(),
    by: userId,
  };
  let allocationId: string | undefined;
  db.exec("SAVEPOINT reverse_payment");
  try {
    for (const [i, s] of shares.entries()) {
      const m = get<Matter>("matters", s.matterId);
      if (!m || m.closedAt)
        throw new PublicError(
          "Vérifiez vos accès et l’ouverture de tous les dossiers du versement.",
          409,
        );
      const data = changed.get(m.id) ?? readHistory(m.id);
      const payment = data.batches
        .find((b) => b.id === s.batchId)
        ?.payments.find((p) => p.reference === reference);
      if (
        data.revision !== s.expected ||
        !payment ||
        payment.reversal ||
        (i > 0 && (!allocationId || payment.allocationId !== allocationId))
      )
        throw stale();
      allocationId = payment.allocationId;
      payment.reversal = reversalEntry;
      changed.set(m.id, data);
    }
    if (allocationId) {
      const count = db
        .prepare(
          "SELECT shares FROM allocation_sizes WHERE allocation_id=? AND matter_id=?",
        )
        .get(allocationId, shares[0].matterId);
      // Older entries predate the share count. Compare only within this workspace.
      const initialSize =
        count?.shares ??
        db
          .prepare(
            `SELECT count(*) n FROM matter_prebilling h JOIN records m ON m.id=h.matter_id,
        json_each(h.content) b, json_each(b.value,'$.payments') p
        WHERE m.workspace_id=? AND json_extract(p.value,'$.allocationId')=?`,
          )
          .get(currentAccess().workspaceId, allocationId)?.n;
      if (initialSize !== shares.length)
        throw new PublicError(
          "Impossible de vérifier l’ensemble du versement. Contrôlez les dossiers et vos droits.",
          409,
        );
    }
    for (const [id, data] of changed) {
      const result = db
        .prepare(
          "UPDATE matter_prebilling SET revision=revision+1,content=? WHERE matter_id=? AND revision=?",
        )
        .run(JSON.stringify(data.batches), id, data.revision);
      if (!result.changes) throw stale();
      auditMatter(id, "Annulation justifiée d’un règlement fictif");
    }
    db.exec("RELEASE reverse_payment");
    return { reversed: true };
  } catch (e) {
    db.exec("ROLLBACK TO reverse_payment; RELEASE reverse_payment");
    throw e;
  }
}
// Quote every field, including numbers. Neutralize spreadsheet formulas in text fields.
const money = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
function csvCell(value: string | number) {
  const s = String(value);
  return (
    '"' +
    (/^[\s\u0000-\u001f]*[=+@-]/u.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
}
export function prebillCsv(id: string, batchId: string) {
  requireMatterExport(id);
  const b = readHistory(id).batches.find((b) => b.id === batchId);
  if (!b) throw new PublicError("Préfacturation introuvable.", 404);
  const rows: (string | number)[][] = [
    [
      "Préfacturation",
      "Date",
      "Nature",
      "Libellé",
      "Minutes réelles",
      "Décision",
      "Montant initial TTC (EUR)",
      "À facturer TTC (EUR)",
      "Provision imputée (EUR)",
      "Règlement (EUR)",
      "Solde TTC (EUR)",
      "Facture",
      "Échéance",
      "Identifiant de préfacture",
      "Identifiant de ligne",
      "Minutes facturées",
      "Motif",
    ],
    ...b.lines.map((l) => [
      "PF-" + b.number,
      l.date,
      feeLabels[l.kind],
      l.label,
      l.minutes ?? "",
      treatmentLabels[l.treatment],
      l.cents === null ? "" : money(l.cents),
      l.treatment === "charge" ? money(l.amount) : "",
      l.treatment === "advance" ? money(l.amount) : "",
      "",
      "",
      "",
      "",
      b.id,
      l.id,
      l.minutes ? (l.treatment === "charge" ? l.minutes : 0) : "",
      l.reason ||
        (l.treatment === "gift" || l.treatment === "defer" ? b.note : ""),
    ]),
    ...b.payments.map((p) => [
      "PF-" + b.number,
      p.date,
      p.reversal ? "Règlement annulé" : "Règlement",
      p.reference,
      "",
      "",
      "",
      "",
      "",
      money(p.reversal ? 0 : p.cents),
      "",
      "",
      "",
      b.id,
      "",
      "",
      "",
    ]),
    [
      "PF-" + b.number,
      b.date,
      "Synthèse",
      "Préfacturation sans valeur de facture",
      "",
      statusOf(b),
      "",
      "",
      "",
      "",
      money(balance(b)),
      b.invoice?.reference ?? "",
      b.invoice?.due ?? "",
      b.id,
      "",
      "",
      "",
    ],
  ];
  const count = db
    .prepare(
      `INSERT INTO prebilling_exports VALUES (?,?,1)
  ON CONFLICT(matter_id,batch_id) DO UPDATE SET count=count+1 RETURNING count`,
    )
    .get(id, b.id);
  auditMatter(
    id,
    "Export de préfacturation · PF-" + b.number + " · n° " + count?.count,
  );
  return (
    "\ufeff" +
    rows
      .map((row, i) =>
        [
          ...row,
          ...(i === 0
            ? ["Référence dossier", "Client"]
            : [b.matterReference, b.client]),
          ...reconciliation(i, b),
        ]
          .map(csvCell)
          .join(";"),
      )
      .join("\r\n") +
    "\r\n"
  );
}

function reconciliation(index: number, b: Batch) {
  if (index === 0)
    return [
      "Référence comptable",
      "Montant initial reçu",
      "Annulé le",
      "Référence de correction",
      "Motif de correction",
    ];
  const line = b.lines[index - 1],
    payment = b.payments[index - b.lines.length - 1];
  return [
    (line?.receipt ?? payment?.receipt)?.accounting ?? "",
    payment ? money(payment.cents) : "",
    payment?.reversal?.at ?? "",
    payment?.reversal?.accounting ?? "",
    payment?.reversal?.reason ?? "",
  ];
}
