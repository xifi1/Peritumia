import {
  orderedFees,
  type FeeEntry,
  type Receipt,
  type Correction,
} from "./matter-fees";

export const treatmentLabels = {
  charge: "Facturer",
  gift: "Offrir",
  defer: "Reporter",
  advance: "Imputer la provision",
} as const;
export type Treatment = "charge" | "gift" | "defer";
export type PrebillLine = FeeEntry & {
  minutes?: number;
  reason?: string;
  treatment: Treatment | "advance";
  amount: number;
};
export type Allocation = {
  lines: PrebillLine[];
  charges: number;
  advances: number;
  total: number;
};
export type Batch = Allocation & {
  id: string;
  matterReference: string;
  client: string;
  number: number;
  date: string;
  note: string;
  invoice?: { reference: string; due: string };
  payments: {
    date: string;
    cents: number;
    reference: string;
    allocationId?: string;
    debtorId?: string;
    receipt?: Receipt;
    reversal?: Correction;
  }[];
  reminders: { date: string; balance: number; message: string }[];
};
export type Billing = {
  trialReceipts?: boolean;
  revision: number;
  statementRevision: number;
  batches: Batch[];
  minutes: Record<string, number>;
  mayExport: boolean;
  exports: Record<string, number>;
};

export function dayInParis() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(
    new Date(),
  );
}
export function balance(batch: Batch) {
  return (
    batch.total -
    batch.payments.reduce((sum, p) => sum + (p.reversal ? 0 : p.cents), 0)
  );
}
export function statusOf(batch: Batch, today = dayInParis()) {
  if (!balance(batch)) return "Soldé";
  if (!batch.invoice) return "À facturer";
  if (batch.invoice.due < today) return "En retard";
  return batch.payments.some((p) => !p.reversal)
    ? "Règlement partiel"
    : "En attente";
}
export function lockedLines(batches: Batch[]) {
  const locked = new Map<string, number>();
  for (const batch of batches)
    for (const row of batch.lines) {
      if (row.treatment !== "defer")
        locked.set(row.id, (locked.get(row.id) ?? 0) + row.amount);
    }
  return locked;
}
export function allocate(
  entries: FeeEntry[],
  data: Billing,
  decisions: Record<string, Treatment>,
  useAdvances: boolean,
  reasons: Record<string, string> = {},
  through?: string,
): Allocation {
  const lines: PrebillLine[] = [];
  const locked = lockedLines(data.batches);
  const ordered = orderedFees(entries);
  let charges = 0,
    advances = 0;
  for (const e of ordered) {
    if (through && e.date > through) continue;
    if (locked.has(e.id) || !["service", "expense"].includes(e.kind)) continue;
    const treatment = decisions[e.id] ?? (e.cents ? "charge" : "defer");
    const amount = treatment === "charge" ? (e.cents ?? 0) : 0;
    charges += amount;
    lines.push({
      ...e,
      treatment,
      amount,
      minutes: data.minutes[e.id],
      reason: treatment === "charge" ? undefined : reasons[e.id]?.trim(),
    });
  }
  if (useAdvances)
    for (const e of ordered) {
      if ((through && e.date > through) || e.kind !== "advance") continue;
      const amount = Math.min(
        charges - advances,
        (e.cents ?? 0) - (locked.get(e.id) ?? 0),
      );
      if (amount <= 0) continue;
      advances += amount;
      lines.push({ ...e, treatment: "advance", amount });
    }
  return { lines, charges, advances, total: charges - advances };
}
