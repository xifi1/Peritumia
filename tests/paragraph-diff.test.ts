import { test } from "node:test";
import assert from "node:assert/strict";
import { paragraphChanges } from "../shared/paragraph-diff";
test("Comparaison de paragraphes avec répétitions, ajout et retrait", () => {
  assert.deepEqual(
    paragraphChanges("A\nRéférence\nA\nFin", "A\nCondition\nRéférence\nFin"),
    {
      grouped: false,
      changes: [
        { removed: [], added: ["Condition"] },
        { removed: ["A"], added: [] },
      ],
    },
  );
  assert.deepEqual(paragraphChanges("A\n\nB", "A\r\nB").changes, []);
  assert.deepEqual(paragraphChanges("", "Ajout").changes, [
    { removed: [], added: ["Ajout"] },
  ]);
});
test("Comparaison de longs passages sans troncature", () => {
  const a = Array.from({ length: 2000 }, (_, i) => "Ancien " + i);
  const b = a.map((_, i) => "Nouveau " + i);
  const middle = a.join("\n");
  assert.equal(
    paragraphChanges(
      "Prix ancien\n" + middle + "\nFin A",
      "Prix nouveau\n" + middle + "\nFin B",
    ).changes.length,
    2,
  );
  assert.deepEqual(paragraphChanges(a.join("\n"), b.join("\n")), {
    grouped: true,
    changes: [{ removed: a, added: b }],
  });
});
