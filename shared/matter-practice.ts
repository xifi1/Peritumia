import { dayInParis } from "./prebilling";
export const certificateStates = {
  needed: "À réclamer",
  requested: "Demandée",
  correction: "À corriger",
  received: "Reçue",
} as const;

export type AidMission = {
  title: string;
  decision: string;
  certificate: keyof typeof certificateStates;
  certificateReference: string;
  correction: string;
  sentOn: string;
  followUpOn: string;
  contact: string;
  paidOn: string;
  paidCents: number | null;
};
export type AidRow = AidMission & {
  id: string;
  matterId: string;
  revision: number;
};

export function aidRecordInvalid(item: AidMission, today = dayInParis()) {
  return item.sentOn > today || item.paidOn > today || item.paidCents === 0;
}
export function aidNeedsFollowUp(item: AidMission, today = dayInParis()) {
  return (
    !item.paidOn ||
    item.certificate === "correction" ||
    aidRecordInvalid(item, today)
  );
}
export function aidStage(item: AidMission) {
  if (item.certificate === "correction") return "Attestation à corriger";
  if (aidRecordInvalid(item)) return "Transmission ou paiement à vérifier";
  if (item.paidOn) return "Paiement reçu";
  if (item.sentOn) return "Transmise à la CARPA";
  return (
    "Attestation " + certificateStates[item.certificate].toLocaleLowerCase("fr")
  );
}
export function localDay(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function weekEnd(date: Date) {
  const end = new Date(date);
  end.setDate(end.getDate() + (7 - (end.getDay() || 7)));
  return localDay(end);
}

export const resolutionOptions = {
  negotiation: "Négociation",
  mediation: "Médiation",
  conciliation: "Conciliation",
  litigation: "Contentieux",
} as const;

export type ResolutionKind = keyof typeof resolutionOptions;
export type ResolutionOption = {
  kind: ResolutionKind;
  description: string;
  cost: string;
  duration: string;
};
export type ResolutionSheet = {
  objective: string;
  options: ResolutionOption[];
  choice: ResolutionKind | "";
  nextAction: string;
  reviewOn: string;
};
export type SavedSheet = ResolutionSheet & { revision: number };
export const emptySheet = (): SavedSheet => ({
  objective: "",
  options: [],
  choice: "",
  nextAction: "",
  reviewOn: "",
  revision: 0,
});
