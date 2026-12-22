import { nameSubstitution, type Alias } from "./chat-review";

export type ParagraphSnapshot = {
  index: number;
  key: string;
  text: string;
  /** Current text excludes tracked deletions. Its offsets are not Word offsets. */
  tracked?: boolean;
};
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

function validSuggestion(text: unknown): text is string {
  return (
    typeof text === "string" &&
    text.length <= 8000 &&
    !!text.trim() &&
    !/[\r\n\t]/.test(text)
  );
}

export function parseSuggestions(
  answer: string,
  passages: Passage[],
  restoreAliases?: Alias[],
) {
  // The host, never the model, chooses where an edit is allowed.
  const result = new Map<number, string>();
  try {
    const items: unknown = JSON.parse(
      answer.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, ""),
    );
    if (!Array.isArray(items)) return;
    const allowed = new Set(passages.map((p) => p.index + 1));
    for (const item of items) {
      if (!item || !allowed.delete(item.id) || !validSuggestion(item.text))
        return;
      result.set(item.id - 1, item.text);
    }
    if (allowed.size) return;
    // Restore only the decoded fields. Quotes and backslashes in a name must
    // never change the JSON structure or give the model a new destination.
    if (restoreAliases?.length) {
      const restore = nameSubstitution(restoreAliases, true);
      for (const [index, text] of result) {
        const restored = restore(text);
        if (!validSuggestion(restored)) return;
        result.set(index, restored);
      }
    }
    return result;
  } catch {
    return;
  }
}
