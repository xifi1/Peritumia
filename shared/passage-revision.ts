export type ParagraphSnapshot = { index: number; key: string; text: string };
export type Passage = ParagraphSnapshot & { offset: number; before: string };
export type Replacement = Passage & { after: string; track: boolean };

export function selectedPassage(
  snapshot: ParagraphSnapshot[],
  selection: string,
): Passage | undefined {
  const before = selection.replace(/[\r\n]+$/, "");
  if (!before.trim() || /[\r\n\t]/.test(before)) return;
  let found: Passage | undefined;
  for (const paragraph of snapshot) {
    const offset = paragraph.text.indexOf(before);
    if (offset < 0) continue;
    if (found || paragraph.text.indexOf(before, offset + 1) !== -1) return;
    found = { ...paragraph, before, offset };
  }
  return found;
}

export function parseSuggestions(answer: string, passages: Passage[]) {
  // The host, never the model, chooses where an edit is allowed.
  const result = new Map<number, string>();
  try {
    const items: unknown = JSON.parse(
      answer.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, ""),
    );
    if (!Array.isArray(items)) return;
    const allowed = new Set(passages.map((p) => p.index + 1));
    for (const item of items) {
      if (
        !item ||
        !allowed.delete(item.id) ||
        typeof item.text !== "string" ||
        !item.text.trim() ||
        item.text.length > 8000 ||
        /[\r\n\t]/.test(item.text)
      )
        return;
      result.set(item.id - 1, item.text);
    }
    if (!allowed.size) return result;
  } catch {
    return;
  }
}
