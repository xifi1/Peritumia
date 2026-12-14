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
import { currentAccess } from "./access";
import { db, get } from "./store";
import { PublicError } from "./public-error";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import type { Matter } from "../src/types";

db.exec(`CREATE TABLE IF NOT EXISTS matter_prebilling(
 matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL, content TEXT NOT NULL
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
export function checkLockedLines(
  id: string,
  old: FeeEntry[],
  next: FeeEntry[],
) {
  const locked = lockedLines(readHistory(id).batches);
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
export function changeBilling(
  id: string,
  read: (id: string) => FeeStatement,
  input: unknown,
) {
  currentAccess(true);
  const { expected, action: a } = change.parse(input);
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
          b.payments.push({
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

// Quote every field, including numbers. Neutralize spreadsheet formulas in text fields.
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
  const money = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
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
      "Règlement",
      p.reference,
      "",
      "",
      "",
      "",
      "",
      money(p.cents),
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
        ]
          .map(csvCell)
          .join(";"),
      )
      .join("\r\n") +
    "\r\n"
  );
}
