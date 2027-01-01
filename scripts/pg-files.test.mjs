import assert from "node:assert/strict";
import { postgresFixture as fixture } from "./pg-files.fixture.mjs";
import test from "node:test";
import { checkPostgresFiles } from "./pg-files.mjs";

test("Vérifie le binaire PostgreSQL et reconstruit son manifeste sans modifier le rapport", () => {
  const s = fixture();
  const before = structuredClone(s);
  assert.equal(checkPostgresFiles(s).files, 11);
  assert.deepEqual(s, before);
});

test("Rejette une identité PostgreSQL ambiguë, une preuve détachée et les altérations du disque", () => {
  for (const modify of [
    (s) => s.packages.push(structuredClone(s.packages[0])),
    (s) => (s.packages[0].versionInfo = "18.0"),
    (s) => (s.relationships[0].relatedSpdxElement = "SPDXRef-File-3"),
    (s) => s.files.pop(),
    (s) => s.files.push(structuredClone(s.files[0])),
  ]) {
    const s = fixture();
    modify(s);
    assert.throws(() => checkPostgresFiles(s));
  }
  for (const [index] of fixture().files.entries()) {
    const s = fixture();
    s.files[index].checksums[0].checksumValue = "0".repeat(64);
    assert.throws(() => checkPostgresFiles(s));
  }
});
