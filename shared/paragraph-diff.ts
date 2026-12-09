// Anchor unchanged paragraphs with a longest common subsequence. Trim shared
// ends first so a small edit in a long document stays cheap.
export function paragraphChanges(before: string, after: string) {
  const lines = (text: string) =>
    text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  const a = lines(before),
    b = lines(after);
  let start = 0,
    endA = a.length,
    endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const removed = a.slice(start, endA),
    added = b.slice(start, endB);
  const changes: { removed: string[]; added: string[] }[] = [];
  if (!removed.length && !added.length) return { changes, grouped: false };
  const width = added.length + 1;
  if ((removed.length + 1) * width > 2_000_000) {
    // Match paragraphs in order without allocating a quadratic table.
    // Positions are consumed monotonically, including repeated paragraphs.
    const positions = new Map<string, number[]>();
    for (let j = added.length - 1; j >= 0; j--) {
      const indices = positions.get(added[j]);
      if (indices) indices.push(j);
      else positions.set(added[j], [j]);
    }
    let oldStart = 0,
      newStart = 0;
    for (let i = 0; i < removed.length; i++) {
      const indices = positions.get(removed[i]);
      while (indices?.length && indices[indices.length - 1] < newStart)
        indices.pop();
      const j = indices?.pop();
      if (j === undefined) continue;
      if (oldStart < i || newStart < j)
        changes.push({
          removed: removed.slice(oldStart, i),
          added: added.slice(newStart, j),
        });
      oldStart = i + 1;
      newStart = j + 1;
    }
    if (oldStart < removed.length || newStart < added.length)
      changes.push({
        removed: removed.slice(oldStart),
        added: added.slice(newStart),
      });
    return { changes, grouped: true };
  }
  const matrix = new Uint32Array((removed.length + 1) * width);
  for (let i = removed.length - 1; i >= 0; i--)
    for (let j = added.length - 1; j >= 0; j--)
      matrix[i * width + j] =
        removed[i] === added[j]
          ? 1 + matrix[(i + 1) * width + j + 1]
          : Math.max(matrix[(i + 1) * width + j], matrix[i * width + j + 1]);
  let i = 0,
    j = 0;
  let block = { removed: [] as string[], added: [] as string[] };
  function flush() {
    if (block.removed.length || block.added.length) changes.push(block);
    block = { removed: [], added: [] };
  }
  while (i < removed.length || j < added.length) {
    if (i < removed.length && j < added.length && removed[i] === added[j]) {
      flush();
      i++;
      j++;
    } else if (
      i < removed.length &&
      (j === added.length ||
        matrix[(i + 1) * width + j] >= matrix[i * width + j + 1])
    )
      block.removed.push(removed[i++]);
    else block.added.push(added[j++]);
  }
  flush();
  return { changes, grouped: false };
}
