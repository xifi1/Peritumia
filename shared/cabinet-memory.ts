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
    .replace(
      /(?:(?:\+|00)33(?:[\s.-]*\(0\))?[\s.-]*|0)[1-9](?:[\s.-]?\d{2}){4}\b/g,
      "[téléphone]",
    )
    .replace(/\bFR\d{2}(?:[\s-]?[A-Z0-9]){23}\b/gi, "[compte]")
    .replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/g, "[compte]");
  if (!terms.length) return filtered;
  // Match a folded copy, then replace the exact ranges in the original text.
  // Accents and punctuation elsewhere (including in legal quotes) stay intact.
  const normalize = (s: string) =>
    memoryKey(s)
      .replace(/[\s\p{P}]+/gu, " ")
      .trim();
  const suffix = new Map(
    terms.map((s) => [normalize(s), s.match(/\p{P}+$/u)?.[0] ?? ""]),
  );
  const keys = [...new Set(terms.map(normalize).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  if (!keys.length) return filtered;
  const matcher = new RegExp(
    keys
      .map((key) => key.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&"))
      .join("|"),
    "gu",
  );
  const starts: number[] = [];
  let folded = "";
  for (const match of filtered.matchAll(/\P{M}\p{M}*/gu)) {
    const character = /[\s\p{P}]/u.test(match[0]) ? " " : memoryKey(match[0]);
    if (character === " " && folded.endsWith(" ")) continue;
    folded += character;
    for (let i = 0; i < character.length; i++) starts.push(match.index);
  }
  starts.push(filtered.length);
  let result = "",
    cursor = 0;
  const clientKey = normalize(client);
  for (const match of folded.matchAll(matcher)) {
    result += filtered.slice(cursor, starts[match.index]);
    result += match[0] === clientKey ? "[client]" : "[confidentiel]";
    cursor = starts[match.index + match[0].length];
    const punctuation = suffix.get(match[0]);
    if (punctuation && filtered.startsWith(punctuation, cursor))
      cursor += punctuation.length;
  }
  return result + filtered.slice(cursor);
}
