export type ClauseText = {
  title: string;
  family: string;
  contract: string;
  party: string;
  guidance: string;
  body: string;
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
export function clauseFields(body: string) {
  return [
    ...new Set(Array.from(body.matchAll(fieldPattern), (m) => m[1].trim())),
  ];
}
export function validClauseFields(body: string) {
  return (
    !/[{}]/.test(body.replace(fieldPattern, "")) &&
    clauseFields(body).every(Boolean)
  );
}
export function fillClause(
  body: string,
  values: Map<string, string>,
  maxLength = Infinity,
) {
  const parts: string[] = [];
  let end = 0;
  let length = 0;
  function append(text: string) {
    length += text.length;
    if (length > maxLength)
      throw new Error(
        "Le texte de la clause remplie dépasse la taille admise.",
      );
    parts.push(text);
  }
  for (const match of body.matchAll(fieldPattern)) {
    append(body.slice(end, match.index));
    append(values.get(match[1].trim())?.trim() || "");
    end = match.index + match[0].length;
  }
  append(body.slice(end));
  return parts.join("");
}
export function clauseTag(c: Pick<Clause, "id" | "revision">) {
  return `pt-clause:${c.id}:${c.revision}`;
}
