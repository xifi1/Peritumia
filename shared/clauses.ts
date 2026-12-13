export const negotiationPositions = ["client", "balanced", "provider"] as const;
export type NegotiationPosition = (typeof negotiationPositions)[number];
export const positionLabels: Record<NegotiationPosition, string> = {
  client: "Favorable au client",
  balanced: "Équilibrée",
  provider: "Favorable au prestataire",
};
export type ClauseText = {
  title: string;
  family: string;
  contract: string;
  party: string;
  guidance: string;
  body: string;
  position?: NegotiationPosition;
};

export type Clause = ClauseText & {
  id: string;
  revision: number;
  status: "draft" | "published";
  stamp: string;
};

export type DocumentClause = { tag: string; text: string; controlId: string };

export function latestPublishedClauses(clauses: Clause[]) {
  const published = new Map<string, Clause>();
  for (const clause of clauses) {
    if (
      clause.status === "published" &&
      clause.revision > (published.get(clause.id)?.revision ?? 0)
    )
      published.set(clause.id, clause);
  }
  return published;
}

const fieldPattern = /\{\{([^{}\r\n]{1,60})\}\}/g;
export function clauseFields(body: string, pattern = fieldPattern) {
  return [...new Set(Array.from(body.matchAll(pattern), (m) => m[1].trim()))];
}
export function validClauseFields(body: string, pattern = fieldPattern) {
  return (
    !/[{}]/.test(body.replace(pattern, "")) &&
    clauseFields(body, pattern).every(Boolean)
  );
}
export function fillClause(
  body: string,
  values: Map<string, string>,
  maxLength = Infinity,
) {
  return substituteFields(
    body,
    fieldPattern,
    (name) => values.get(name)?.trim() || "",
    maxLength,
    "Le texte de la clause remplie dépasse la taille admise.",
  );
}

export function substituteFields(
  body: string,
  pattern: RegExp,
  valueFor: (name: string) => string,
  maxLength: number,
  tooLong: string,
) {
  const parts: string[] = [];
  let end = 0;
  let length = 0;
  function append(text: string) {
    length += text.length;
    if (length > maxLength) throw new Error(tooLong);
    parts.push(text);
  }
  for (const match of body.matchAll(pattern)) {
    append(body.slice(end, match.index));
    append(valueFor(match[1].trim()));
    end = match.index + match[0].length;
  }
  append(body.slice(end));
  return parts.join("");
}
export function clauseTag(c: Pick<Clause, "id" | "revision">) {
  return `pt-clause:${c.id}:${c.revision}`;
}
