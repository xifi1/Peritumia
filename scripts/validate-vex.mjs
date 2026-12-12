// Local, offline profile of OpenVEX 0.2.0. No statement filters scanner output.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const registry = new URL("../docs/security/vex/", import.meta.url);
const source =
  "https://github.com/xifi1/Peritumia/blob/main/docs/security/vex/";
const justifications = new Set([
  "component_not_present",
  "vulnerable_code_not_present",
  "vulnerable_code_not_in_execute_path",
  "vulnerable_code_cannot_be_controlled_by_adversary",
  "inline_mitigations_already_exist",
]);

// Restrict this registry to explicit fields. In particular a second, broader
// product identifier must not be able to change the scope of the declaration.
function fields(object, allowed) {
  for (const key of Object.keys(object))
    assert.ok(allowed.includes(key), "Champ hors profil OpenVEX : " + key);
}

function imageDigest(product) {
  fields(product, ["@id", "hashes", "subcomponents"]);
  const image = product["@id"];
  const digest =
    /^pkg:oci\/[a-z0-9][a-z0-9._-]*@sha256(?:%3A|:)([a-f0-9]{64})\?[^#\s]+$/.exec(
      image,
    )?.[1];
  assert.ok(digest, "PURL OCI avec SHA-256 requis");
  assert.match(new URL(image).searchParams.get("arch"), /^(amd64|arm64)$/);
  assert.deepEqual(
    product.hashes,
    { "sha-256": digest },
    "Empreinte OCI incohérente",
  );
  assert.ok(
    Array.isArray(product.subcomponents) && product.subcomponents.length === 1,
    "Un composant par déclaration",
  );
  fields(product.subcomponents[0], ["@id"]);
  assert.match(
    product.subcomponents[0]["@id"],
    /^pkg:[a-z0-9.+-]+\/[^@\s*]+@[a-zA-Z0-9][^@\s*]*$/,
  );
  return digest;
}

function validateStatement(statement, notes, seen) {
  fields(statement, [
    "vulnerability",
    "products",
    "status",
    "justification",
    "impact_statement",
    "status_notes",
  ]);
  const {
    vulnerability,
    products,
    status,
    justification,
    impact_statement,
    status_notes,
  } = statement;
  assert.equal(status, "not_affected");
  assert.ok(justifications.has(justification), "Motif OpenVEX inconnu");
  assert.ok(
    typeof impact_statement === "string" && impact_statement.trim(),
    "Explication requise",
  );
  assert.ok(
    Array.isArray(products) && products.length === 1,
    "Une image par déclaration",
  );
  const digest = imageDigest(products[0]);
  fields(vulnerability, ["@id", "name", "aliases"]);
  const { name, aliases = [] } = vulnerability;
  assert.match(name, /^CVE-\d{4}-\d{4,}$/);
  assert.ok(Array.isArray(aliases));
  for (const id of aliases)
    assert.match(id, /^GHSA-[a-z0-9]{4}(-[a-z0-9]{4}){2}$/);
  for (const id of [name, ...aliases]) {
    const key = digest + "/" + id;
    assert.ok(!seen.has(key), "Déclaration en double pour " + id);
    seen.add(key);
  }
  const advisory = new URL(vulnerability["@id"]);
  assert.equal(advisory.protocol, "https:");
  assert.ok(
    [name, ...aliases].some((id) => advisory.pathname.endsWith("/" + id)),
    "Avis incohérent",
  );
  assert.equal(status_notes, source + "README.md#" + name.toLowerCase());
  const section = notes
    .split(/^## /m)
    .find((text) => text.startsWith(name + "\n"));
  for (const item of [
    "(" + vulnerability["@id"] + ")",
    "`" + products[0]["@id"] + "`",
    "`" + products[0].subcomponents[0]["@id"] + "`",
  ])
    assert.ok(
      section?.includes(item),
      "Justificatif absent ou incohérent pour " + name,
    );
  return digest;
}

export function validateRegistry(documents, notes) {
  const seen = new Set();
  const images = new Set();
  let count = 0;
  for (const [file, doc] of documents) {
    fields(doc, [
      "@context",
      "@id",
      "author",
      "timestamp",
      "version",
      "statements",
    ]);
    assert.match(file, /^[a-z0-9.-]+\.openvex\.json$/);
    assert.equal(doc["@context"], "https://openvex.dev/ns/v0.2.0");
    assert.equal(doc["@id"], source + file);
    assert.ok(
      typeof doc.author === "string" && doc.author.trim(),
      "Auteur requis",
    );
    assert.ok(
      Number.isSafeInteger(doc.version) && doc.version > 0,
      "Version invalide",
    );
    assert.equal(
      new Date(doc.timestamp).toISOString(),
      doc.timestamp,
      "Date UTC invalide",
    );
    assert.ok(
      Array.isArray(doc.statements) && doc.statements.length,
      "Document vide",
    );
    const digests = doc.statements.map((s) =>
      validateStatement(s, notes, seen),
    );
    assert.equal(new Set(digests).size, 1, "Une image par document");
    assert.ok(
      !images.has(digests[0]),
      "Plusieurs documents pour la même image",
    );
    images.add(digests[0]);
    count += digests.length;
  }
  return count;
}

if (import.meta.main) {
  const read = (file) =>
    readFileSync(new URL(file, registry), "utf8").replaceAll("\r\n", "\n");
  const files = readdirSync(registry).filter((name) => name.endsWith(".json"));
  const count = validateRegistry(
    files.map((file) => [file, JSON.parse(read(file))]),
    read("README.md"),
  );
  console.log(
    `OpenVEX — ${count} déclaration(s) vérifiée(s), aucune alerte filtrée.`,
  );
}
