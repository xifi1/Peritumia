import { judilibreIdSchema, type JudilibreDecision } from "./judilibre";

export const casePositions = [
  "Appuie le passage",
  "Nuance le passage",
  "Contredit le passage",
  "Situation à distinguer",
];
export const excerptLimit = 1500;
export type CaseReview = {
  source: string;
  excerpt: string;
  position: string;
  note: string;
};
export function caseCitation(decision: JudilibreDecision, review: CaseReview) {
  const quote = review.excerpt.trim();
  if (
    decision.environment !== "production" ||
    !judilibreIdSchema.safeParse(decision.id).success ||
    decision.url !== "https://www.courdecassation.fr/decision/" + decision.id ||
    review.source !== decision.id ||
    !quote ||
    quote.length > excerptLimit ||
    !decision.text.includes(quote) ||
    !casePositions.includes(review.position) ||
    !review.note.trim()
  )
    return;
  const ref = [
    decision.title,
    decision.ecli && !decision.title.includes(decision.ecli) && decision.ecli,
    decision.solution,
  ]
    .filter(Boolean)
    .join(" · ");
  return [
    ref,
    "« " + quote + " »",
    "Portée retenue — " + review.position + ". " + review.note.trim(),
    decision.url,
  ].join("\n");
}
