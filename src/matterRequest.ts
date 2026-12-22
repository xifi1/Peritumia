export type MatterRequestValues = {
  text: string;
  selection?: string[];
  availableIds?: string[];
};

export type PreparedMatterRequest = {
  text: string;
  pieces: string[];
  clearSubmitted?: () => Promise<boolean>;
};

export function samePieces(a: string[], b: string[]) {
  const ids = new Set(a);
  return a.length === b.length && b.every((id) => ids.has(id));
}

export function requestSelection(
  { text, selection, availableIds }: MatterRequestValues,
  currentIds: string[],
) {
  // Older drafts kept only the text when all pieces were selected. We cannot
  // tell which files existed then, so ask the author to select them again.
  const legacy = !!text && !selection;
  const selected = new Set(selection ?? (legacy ? [] : currentIds));
  return {
    pieces: currentIds.filter((id) => selected.has(id)),
    changed:
      legacy ||
      (!!selection && !samePieces(availableIds ?? selection, currentIds)),
  };
}
