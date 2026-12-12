import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validateRegistry } from "./validate-vex.mjs";

const file = "peritumia-0.1.0-beta.7-linux-amd64.openvex.json";
const read = (name) =>
  readFileSync(
    new URL("../docs/security/vex/" + name, import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
const notes = read("README.md");
const current = JSON.parse(read(file));
function validate(change, proof = notes) {
  const doc = structuredClone(current);
  const s = doc.statements[0];
  change?.(doc, s, s.products[0]);
  return validateRegistry([[file, doc]], proof);
}

test("La déclaration de la bêta 7 désigne le paquet npm et une image précise", () => {
  assert.ok(validate() >= 1);
  const [s] = current.statements;
  assert.equal(s.vulnerability.name, "CVE-2026-140241");
  assert.equal(s.products[0].subcomponents[0]["@id"], "pkg:npm/tar@7.5.22");
  assert.equal(
    s.products[0].hashes["sha-256"],
    "b89c834ac7a98d0925c7a6c27c3aeaa4d0b720dcd981bceaf09e733566f56a06",
  );
});

test("Contexte, auteur, date UTC, version et au moins une déclaration sont requis", () => {
  for (const field of [
    "@context",
    "@id",
    "author",
    "timestamp",
    "version",
    "statements",
  ])
    assert.throws(() => validate((doc) => delete doc[field]));
  assert.throws(() => validate((doc) => (doc.version = 0)));
  assert.throws(() => validate((doc) => (doc.statements = [])));
});

test("Un tag flottant, une empreinte erronée ou un identifiant alternatif sont refusés", () => {
  assert.throws(() =>
    validate((d, s, p) => (p["@id"] = "pkg:oci/peritumia@latest")),
  );
  assert.throws(() =>
    validate((d, s, p) => (p.hashes["sha-256"] = "0".repeat(64))),
  );
  assert.throws(() =>
    validate((d, s, p) => (p.identifiers = { purl: "pkg:oci/peritumia" })),
  );
  assert.throws(() =>
    validate((d, s, p) => (p.subcomponents[0]["@id"] = "pkg:npm/tar")),
  );
  assert.throws(() => validate((d, s, p) => s.products.push(p)));
});

test("L’avis, le motif, l’analyse et la preuve doivent être cohérents", () => {
  assert.throws(() => validate((d, s) => (s.status = "fixed")));
  assert.throws(() => validate((d, s) => (s.vulnerability.aliases = [])));
  assert.throws(() => validate((d, s) => (s.justification = "accepted_risk")));
  assert.throws(() => validate((d, s) => (s.impact_statement = " ")));
  assert.throws(() => validate((d, s) => delete s.status_notes));
  assert.throws(() =>
    validate(null, notes.replaceAll("pkg:npm/tar@7.5.22", "pkg:npm/tar@8.0.2")),
  );
  assert.throws(() =>
    validate(null, notes.replace("## CVE-2026-140241", "## Autre avis")),
  );
});

test("Les doublons de CVE ou d’alias sur la même image sont refusés", () => {
  assert.throws(() => validate((d, s) => d.statements.push(s)), /en double/);
  assert.throws(
    () =>
      validate((d, s) =>
        s.vulnerability.aliases.push(s.vulnerability.aliases[0]),
      ),
    /en double/,
  );
});
