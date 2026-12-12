export type Excerpt = { title: string; tags: string; text: string };
export type MemoryEntry = Excerpt & {
  id: string;
  draftId: string;
  versionId: string;
  number: number;
  createdAt: string;
};
export type MemoryResults = {
  entries: MemoryEntry[];
  canWithdraw: boolean;
  more: boolean;
};

export function memoryKey(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function maskExcerpt(
  text: string,
  client: string,
  privateWords: string[],
) {
  const terms = [
    ...new Set([client, ...privateWords].map((s) => s.trim()).filter(Boolean)),
  ].sort((a, b) => b.length - a.length);
  const filtered = text
    .replace(
      /[\p{Letter}\p{Number}._%+-]+@[\p{Letter}\p{Number}.-]+/gu,
      "[courriel]",
    )
    .replace(/(?:\+33(?:\s*\(0\))?|0)[1-9](?:[ .-]?\d{2}){4}\b/g, "[téléphone]")
    .replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/g, "[compte]");
  if (!terms.length) return filtered;
  const matcher = new RegExp(
    terms
      .map((t) =>
        t.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"),
      )
      .join("|"),
    "giu",
  );
  return filtered.replace(matcher, (match) =>
    memoryKey(match) === memoryKey(client) ? "[client]" : "[confidentiel]",
  );
}
