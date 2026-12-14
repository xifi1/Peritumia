export const obligationKinds = {
  obligation: "Obligation",
  deliverable: "Livrable",
  deadline: "Échéance",
} as const;

export type ObligationKind = keyof typeof obligationKinds;
export type ContractSource = {
  documentId: string;
  page: number;
  offset: number;
  quote: string;
};
export type ContractPage = { number: number; text: string; ocr?: boolean };
export type ContractDocument = {
  id: string;
  name: string;
  date: string | null;
  pages: number;
};
export type ContractObligation = {
  id: string;
  contractId: string;
  contractTitle: string;
  matterId: string;
  title: string;
  kind: ObligationKind;
  assigneeId: string;
  assigneeName: string;
  dueDate: string | null;
  reminderDays: number | null;
  remindOn: string | null;
  source: ContractSource;
  status: "active" | "completed" | "superseded";
  supersedes: string | null;
  revision: number;
};
export type ContractPerformance = {
  id: string;
  obligationId: string;
  date: string;
  note: string;
  proofName: string | null;
  completed: boolean;
  author: string;
};
export type ContractInterpretation = {
  criterion: string;
  documents: string[];
  revision: number;
  source: ContractSource | null;
  at: string;
  author: string;
};
export type ContractTracking = {
  interpretations?: ContractInterpretation[];
  obligations: ContractObligation[];
  documents: ContractDocument[];
  performances: ContractPerformance[];
  members: { id: string; name: string }[];
  currentUserId: string;
};
export type ContractSuggestion = {
  kind: ObligationKind;
  title: string;
  dueDate: string | null;
  source: ContractSource;
};

const months = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
function explicitDate(text: string) {
  const match =
    /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{1,2})(?:er)?\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+(\d{4}))\b/iu.exec(
      text,
    );
  if (!match) return null;
  const day = match[3] ?? match[4] ?? match[7];
  const month =
    match[2] ?? match[5] ?? String(months.indexOf(match[8].toLowerCase()) + 1);
  const iso = [
    match[1] ?? match[6] ?? match[9],
    month.padStart(2, "0"),
    day.padStart(2, "0"),
  ].join("-");
  const parsed = new Date(iso + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

// Suggestions retain their exact offsets. Relative dates require a human decision.
export function contractSuggestions(
  documentId: string,
  page: ContractPage,
): ContractSuggestion[] {
  const results: ContractSuggestion[] = [];
  for (const match of page.text.matchAll(/[^.!?;]+(?:[.!?;]+|$)/gu)) {
    const quote = match[0].trim();
    if (!quote || quote.length > 4000) continue;
    const words = quote.replace(/\s+/g, " ");
    const delivery =
      /\b(livr(?:er|able|ables|era|e|aison)|remet(?:tre|tra)|fourn(?:ir|ira|it)|transmet(?:tre|tra)|remise du rapport)\b/i.test(
        words,
      );
    const commitment =
      /\b(doit|doivent|devra|devront|s[’']engage(?:nt)?|est tenu|sont tenus|obligation|garantit|assure|notifie|verse(?:ra)?|paiement)\b/i.test(
        words,
      );
    const deadline =
      /(?:échéance|au plus tard|avant le|date limite|dans un délai|sous \d+)/i.test(
        words,
      );
    if (!delivery && !commitment && !deadline) continue;
    results.push({
      kind: delivery
        ? "deliverable"
        : deadline && !commitment
          ? "deadline"
          : "obligation",
      title: words.slice(0, 240),
      dueDate: explicitDate(words),
      source: {
        documentId,
        page: page.number,
        offset: match.index + match[0].indexOf(quote),
        quote,
      },
    });
  }
  return results;
}
