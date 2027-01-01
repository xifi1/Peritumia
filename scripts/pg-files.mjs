// Additional read-only check after Syft --file-metadata-selection=all.
// Require binary evidence for PostgreSQL, not just a metadata declaration.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const hash = (text) => createHash("sha256").update(text).digest("hex");
const source = {
  name: "postgresql",
  version: "19.0",
  license: "PostgreSQL",
  downloadLocation:
    "https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2",
  purl: "pkg:generic/postgresql@19.0",
  cpe: "cpe:2.3:a:postgresql:postgresql:19.0:*:*:*:*:*:*:*",
};
const archive =
  "a89fd70efbad6a08c7dbed8d4872e3af30170d9e5ca9dc7906523be95b4e692d";
const manifest = "share/peritumia/SHA256SUMS";

export function checkPostgresFiles(sbom) {
  const product = sbom.packages.filter((p) =>
    p.externalRefs?.some(
      (r) =>
        r.referenceType === "purl" &&
        r.referenceLocator.startsWith("pkg:generic/postgresql@"),
    ),
  );
  assert.equal(product.length, 1, "PostgreSQL absent ou ambigu");
  const [pg] = product;
  assert.equal(pg.name, source.name);
  assert.equal(pg.versionInfo, source.version);
  for (const [type, identity] of [
    ["purl", source.purl],
    ["cpe23Type", source.cpe],
  ]) {
    assert.ok(
      pg.externalRefs.some(
        (r) => r.referenceType === type && r.referenceLocator === identity,
      ),
      identity,
    );
  }
  const sums = new Map(),
    ids = new Map();
  for (const file of sbom.files) {
    if (!file.fileName.startsWith("opt/pgsql/")) continue;
    const path = file.fileName.slice("opt/pgsql/".length);
    assert.ok(
      !ids.has(path) && !/[\n\r]/.test(path),
      "Chemin PostgreSQL ambigu " + path,
    );
    ids.set(path, file.SPDXID);
    const hashes = file.checksums?.filter((s) => s.algorithm === "SHA256");
    if (!hashes?.length) continue; // directories and symbolic links
    assert.equal(hashes.length, 1, path);
    assert.match(hashes[0].checksumValue, /^[a-f0-9]{64}$/, path);
    sums.set(path, hashes[0].checksumValue);
  }
  for (const path of [
    "bin/postgres",
    "bin/psql",
    "bin/initdb",
    "bin/pg_ctl",
    "bin/pg_isready",
    "lib/plpgsql.so",
    "share/peritumia/needed.txt",
    "share/peritumia/configure.txt",
    "share/peritumia/COPYRIGHT",
  ]) {
    assert.ok(sums.has(path), "Fichier PostgreSQL absent " + path);
  }
  assert.ok(
    sbom.relationships.some(
      (r) =>
        r.relationshipType === "OTHER" &&
        r.comment?.startsWith("evident-by:") &&
        r.spdxElementId === pg.SPDXID &&
        r.relatedSpdxElement === ids.get("bin/postgres"),
    ),
    "Binaire PostgreSQL non associé au paquet Syft",
  );
  assert.equal(
    sums.get("share/peritumia/source.sha256"),
    hash(archive + "  postgresql-19.0.tar.bz2\n"),
  );
  assert.equal(
    sums.get("share/peritumia/source.json"),
    hash(JSON.stringify(source, null, 2) + "\n"),
  );
  const sha256 = sums.get(manifest);
  sums.delete(manifest);
  const text = [...sums.keys()]
    .sort()
    .map((path) => sums.get(path) + "  " + path + "\n")
    .join("");
  assert.equal(
    sha256,
    hash(text),
    "Manifeste SHA256SUMS de PostgreSQL incohérent",
  );
  return { files: sums.size, sha256 };
}
