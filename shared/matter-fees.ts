export const feeKinds = [
  "service",
  "expense",
  "advance",
  "proposed",
  "agreed",
] as const;
export type FeeKind = (typeof feeKinds)[number];
export const feeLabels: Record<FeeKind, string> = {
  service: "Diligence réalisée",
  expense: "Frais à refacturer",
  advance: "Provision reçue",
  proposed: "Travail supplémentaire proposé",
  agreed: "Travail supplémentaire accepté",
};

export type Receipt = {
  payer: string;
  capacity: "client" | "agent";
  mandate: string;
  basis: "instructions" | "default";
  instructions: string;
  accounting: string;
};
export type Correction = {
  reason: string;
  accounting: string;
  at: string;
  by: string;
};
export type FeeEntry = {
  receipt?: Receipt;
  id: string;
  kind: FeeKind;
  date: string;
  label: string;
  cents: number | null;
  approval: string;
};

export type FeeContent = {
  scope: string;
  terms: string;
  convention: string;
  entries: FeeEntry[];
};
export type FeeStatement = FeeContent & {
  revision: number;
  mayExport?: boolean;
  lockedEntryIds?: string[];
  trialReceipts?: boolean;
  corrections?: (Correction & { previous: FeeEntry })[];
};

export function emptyStatement(): FeeStatement {
  return { revision: 0, scope: "", terms: "", convention: "", entries: [] };
}

const euro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
});
export function formatFee(cents: number) {
  return euro.format(cents / 100);
}

export function feeInCents(input: string): number | null {
  const amount = input.trim();
  if (!amount) return null;
  if (!/^\d{1,9}([,.]\d{1,2})?$/.test(amount)) {
    throw new Error(
      "Saisissez un montant en euros avec deux décimales au maximum.",
    );
  }
  const [whole, fraction = ""] = amount.split(/[,.]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function orderedFees(entries: FeeEntry[]) {
  return [...entries].sort((a, b) => a.date.localeCompare(b.date));
}
export function feeDate(date: string) {
  return date.split("-").reverse().join("/");
}
export function totalProvisions(entries: FeeEntry[]) {
  return entries.reduce(
    (sum, e) => sum + (e.kind === "advance" ? (e.cents ?? 0) : 0),
    0,
  );
}
