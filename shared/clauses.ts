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
export function fillClause(body: string, values: Map<string, string>) {
  return body.replace(
    fieldPattern,
    (_, name: string) => values.get(name.trim())?.trim() || "",
  );
}
export function clauseTag(c: Pick<Clause, "id" | "revision">) {
  return `pt-clause:${c.id}:${c.revision}`;
}
