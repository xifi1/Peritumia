import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { featureCatalog } from "../src/featureCatalog";

test("Chaque fiche du catalogue figure dans la revue et renvoie à une suite existante", () => {
  const report = new URL("../docs/legal/revue-globale.md", import.meta.url);
  const rows = [
    ...readFileSync(report, "utf8").matchAll(
      /^\| (\d+)\. (.+?) \| (.+?) \| \[[^\]]+\]\((\.\.\/\.\.\/tests\/[\w-]+\.test\.ts)\) \|$/gm,
    ),
  ];
  const titles = featureCatalog.flatMap((group) =>
    group.features.map((feature) => feature.title),
  );
  assert.deepEqual(
    rows.map((row) => row[2]),
    titles,
  );
  for (const [index, [, number, , , file]] of rows.entries()) {
    assert.equal(Number(number), index + 1);
    assert.ok(statSync(new URL(file, report)).isFile());
  }
});
