import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { imageFixture } from "../tests/helpers/image-components.mjs";
import ledger from "./image-fixes.json" with { type: "json" };
import {
  cargoInventory,
  verifiedClamavSources,
  verifiedFixes,
} from "./image-fixes.mjs";

// Older release archives used these Debian backports. Keep their tests
// independent of the current Wolfi build recipe.
const dockerfile = [
  "curl_version=" + ledger.curl.version + "; \\",
  "version=" + ledger.libxml2.version + "; \\",
  "done <<'SOURCES'",
  "curl_8.24.0.orig.tar.gz " + ledger.curl.archiveSha256,
  "SOURCES",
  "cat > ../noble.sha256 <<'PATCHES'",
  ...Object.values(ledger.libxml2.advisories).map(
    (fix) => fix.sha256 + "  " + fix.patch,
  ),
  "PATCHES",
].join("\n");

function fixture(arch = "amd64") {
  const { sbom, target, collect } = imageFixture("clamav", arch);
  const report = { source: { target }, matches: [] };
  for (const [family, entry] of Object.entries(ledger)) {
    const { package: name, version } = entry;
    const pkg = sbom.packages.find((p) => p.name === name);
    const file = sbom.files.find((f) =>
      f.fileName.includes(family === "curl" ? "/libcurl.so." : "/libxml2.so."),
    );
    pkg.versionInfo = version;
    const purl =
      "pkg:deb/debian/" +
      name +
      "@" +
      encodeURIComponent(version) +
      "?arch=" +
      arch;
    pkg.externalRefs[0].referenceLocator = purl;
    pkg.SPDXID = "SPDXRef-" + name;
    file.SPDXID = "SPDXRef-File-" + name;
    sbom.relationships.push({
      spdxElementId: pkg.SPDXID,
      relationshipType: "CONTAINS",
      relatedSpdxElement: file.SPDXID,
    });
    for (const id of Object.keys(entry.advisories)) {
      report.matches.push({
        vulnerability: { id },
        artifact: { name, version, purl },
      });
    }
  }
  const components = collect();
  const verify = (build = dockerfile) =>
    verifiedFixes(sbom, report, components, build);
  return { sbom, report, components, verify };
}

test("Relie chaque correction ClamAV au paquet et au fichier de la plateforme sans toucher à Grype", () => {
  for (const arch of ["amd64", "arm64"]) {
    const { report, verify, components } = fixture(arch);
    report.matches.reverse();
    const raw = structuredClone(report);
    const fixes = verify();
    assert.deepEqual(report, raw);
    assert.equal(fixes.length, 45);
    assert.equal(fixes.filter((fix) => fix.fixed).length, 38);
    assert.equal(fixes.filter((fix) => fix.patch).length, 7);
    assert.deepEqual(
      fixes.map((fix) => fix.id),
      raw.matches.map((m) => m.vulnerability.id).sort(),
    );
    const lib =
      "usr/lib/" + (arch === "amd64" ? "x86_64" : "aarch64") + "-linux-gnu/";
    for (const [id, name, path, detail] of [
      [
        "CVE-2026-10536",
        "libcurl4t64",
        lib + "libcurl.so.4.8.0",
        {
          fixed: "8.21.0",
          source: "https://curl.se/docs/CVE-2026-10536.html",
        },
      ],
      [
        "CVE-2026-6653",
        "libxml2",
        lib + "libxml2.so.2.9.14",
        {
          patch: "CVE-2026-6653.patch",
          source: "https://ubuntu.com/security/notices/USN-8456-1",
        },
      ],
    ]) {
      assert.deepEqual(
        fixes.find((f) => f.id === id),
        {
          id,
          package: name,
          path,
          version: components.versions[name],
          sha256: components.files[path],
          ...detail,
        },
      );
    }
    report.matches = [report.matches[0], report.matches.at(-1)];
    report.matches[0].vulnerability.id = "CVE-2026-0000";
    assert.equal(verify().length, 1);
    report.matches[1].vulnerability.id = "CVE-2026-6653"; // Wrong package.
    assert.deepEqual(verify(), []);
  }
});

test("Refuse les versions, PURL, fichiers et manifestes absents ou ambigus", () => {
  for (const change of [
    ({ report }) => report.matches.push(report.matches[0]),
    ({ report }) => (report.matches[0].artifact.version += "0"),
    ({ report }) => (report.matches.at(-1).artifact.purl += "0"),
    ({ report }) =>
      (report.source.target.manifestDigest = "sha256:" + "a".repeat(64)),
    ({ sbom }) => sbom.packages.push(sbom.packages[1]),
    ({ sbom }) =>
      sbom.packages[1].externalRefs.push(sbom.packages[1].externalRefs[0]),
    ({ sbom }) => (sbom.files[1].checksums[0].checksumValue = "a".repeat(64)),
    ({ sbom }) => sbom.files.push(sbom.files[2]),
    ({ sbom }) => (sbom.relationships.at(-1).spdxElementId = "SPDXRef-other"),
    ({ components }) =>
      delete components.files[Object.keys(components.files)[2]],
  ]) {
    const data = fixture();
    change(data);
    assert.throws(data.verify, assert.AssertionError);
  }
});

test("Refuse une recette modifiée même si le rapport ne cite plus les avis", () => {
  const { report, verify } = fixture();
  report.matches = [];
  assert.deepEqual(verify(), []);
  const fix = ledger.libxml2.advisories["CVE-2026-6653"];
  for (const [from, to] of [
    [ledger.curl.archiveSha256, "1".repeat(64)],
    [fix.sha256, "2".repeat(64)],
    [fix.patch, "CVE-2026-0000.patch"],
    ["curl_version=" + ledger.curl.version, "curl_version=8.14.1"],
    ["version=" + ledger.libxml2.version, "version=2.9.14"],
  ]) {
    assert.throws(
      () => verify(dockerfile.replace(from, to)),
      assert.AssertionError,
    );
  }
  const entry = ledger.curl.advisories["CVE-2026-10536"];
  const { fixed } = entry;
  try {
    entry.fixed = "8.24.1";
    assert.throws(() => verify(), /Seuil curl/);
  } finally {
    entry.fixed = fixed;
  }
});

test("L’inventaire Cargo lie chaque version à son verrou et refuse les doublons", () => {
  const lock = { SPDXID: "cargo-lock" };
  const names = ["uuid", "onenote_parser"];
  const packages = names.map((name) => ({
    name,
    versionInfo: "1.0",
    SPDXID: "pkg-" + name,
    externalRefs: [
      { referenceType: "purl", referenceLocator: "pkg:cargo/" + name + "@1.0" },
    ],
  }));
  const relationships = packages.map((pkg) => ({
    relationshipType: "OTHER",
    comment: "evident-by: Cargo.lock",
    spdxElementId: pkg.SPDXID,
    relatedSpdxElement: lock.SPDXID,
  }));
  const read = () => cargoInventory({ packages, relationships }, lock);
  const a = read();
  assert.equal(a.packages, 2);
  assert.match(a.sha256, /^[a-f0-9]{64}$/);
  packages.reverse();
  assert.deepEqual(read(), a);
  packages.push(packages[0]);
  assert.throws(read, /en double/);
  packages.pop();
  packages[0].versionInfo = "2.0";
  assert.throws(read, /incohérente/);
  packages[0].externalRefs[0].referenceLocator = "pkg:cargo/onenote_parser@2.0";
  assert.notEqual(read().sha256, a.sha256);
  relationships[0].relatedSpdxElement = "other";
  assert.throws(read, /sans lien/);
});

test("Un ancien inventaire Debian ne prouve pas les sources du moteur recompilé", () => {
  const source = readFileSync("deploy/images/clamav/Dockerfile", "utf8");
  const { sbom, report, components } = fixture();
  const verify = () => verifiedClamavSources(sbom, report, components, source);
  assert.throws(verify, /hors Wolfi/);
  components.distribution = "wolfi";
  assert.throws(verify, /incohérentes/);
});
