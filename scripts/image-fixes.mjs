// Evidence for the rebuilt ClamAV libraries. Keep the unmodified scanner
// results, including findings that overlap with component absence evidence.
import assert from "node:assert/strict";
import { validateImageComponents } from "./check-image-components.mjs";
import currentLedger from "./image-fixes.json" with { type: "json" };
import { rootProduct } from "./image-vex.mjs";

function one(items, label) {
  assert.equal(items.length, 1, label + " absent ou ambigu");
  return items[0];
}

function release(version) {
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  const parts = version.split(".").map(Number);
  assert.ok(parts.every(Number.isSafeInteger));
  return parts;
}

// Check every entry, even if a newer scanner database drops a match.
function checkBuild(dockerfile, ledger) {
  const { curl, libxml2 } = ledger;
  const source = dockerfile.replaceAll("\r\n", "\n");
  const lines = source.split("\n").map((line) => line.trim());
  for (const [key, pkg] of [
    ["curl_version", curl],
    ["version", libxml2],
  ]) {
    assert.deepEqual(
      lines.filter((line) => line.startsWith(key + "=")),
      [key + "=" + pkg.version + "; \\"],
      "Version du Dockerfile différente pour " + pkg.package,
    );
  }
  const upstream = curl.version.split("-")[0];
  const version = release(upstream);
  const archive = "curl_" + upstream + ".orig.tar.gz ";
  assert.match(curl.archiveSha256, /^[a-f0-9]{64}$/);
  const sources = /^done <<'SOURCES'\n([\s\S]*?)\nSOURCES$/m.exec(source);
  assert.ok(sources, "Liste des sources curl absente");
  const tar = one(
    sources[1].split("\n").filter((line) => line.startsWith(archive)),
    archive,
  );
  assert.equal(tar.split(" ")[1], curl.archiveSha256, "Empreinte de curl");
  for (const [id, { fixed, source }] of Object.entries(curl.advisories)) {
    assert.match(id, /^CVE-\d{4}-\d{4,}$/);
    assert.equal(source, "https://curl.se/docs/" + id + ".html");
    const floor = release(fixed);
    const i = version.findIndex((value, index) => value !== floor[index]);
    assert.ok(
      i === -1 || version[i] > floor[i],
      "Seuil curl non atteint " + id,
    );
  }
  const block =
    /^cat > \.\.\/noble\.sha256 <<'PATCHES'\n([\s\S]*?)\nPATCHES$/m.exec(
      source,
    );
  assert.ok(block, "Liste des correctifs libxml2 absente");
  const patches = block[1].split("\n");
  for (const [id, fix] of Object.entries(libxml2.advisories)) {
    assert.match(id, /^CVE-\d{4}-\d{4,}$/);
    assert.match(
      fix.source,
      /^https:\/\/ubuntu\.com\/security\/notices\/USN-\d+-\d+$/,
    );
    assert.equal(fix.patch, id + ".patch");
    assert.match(fix.sha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(
      patches.filter((line) => line.endsWith(" " + fix.patch)),
      [fix.sha256 + "  " + fix.patch],
      "Correctif libxml2 absent, ambigu ou modifié " + id,
    );
  }
}

export function verifiedFixes(
  sbom,
  report,
  components,
  dockerfile,
  ledger = currentLedger,
) {
  checkBuild(dockerfile, ledger);
  // Reuse the full path, architecture, unique package and SHA-256 checks.
  validateImageComponents("clamav", components.id, sbom, components);
  rootProduct(sbom, report, components.arch);
  const fixes = [];
  for (const [entry, pattern] of [
    [ledger.curl, /\/libcurl\.so\.4\.\d+\.\d+$/],
    [ledger.libxml2, /\/libxml2\.so\.2\.\d+\.\d+$/],
  ]) {
    const { package: name, version, advisories } = entry;
    const pkg = one(
      sbom.packages.filter((p) => p.name === name),
      name,
    );
    assert.equal(pkg.versionInfo, version, "Version différente pour " + name);
    const purl = one(
      pkg.externalRefs.filter((r) => r.referenceType === "purl"),
      "PURL " + name,
    ).referenceLocator;
    assert.equal(
      decodeURIComponent(purl.split("?")[0]),
      "pkg:deb/debian/" + name + "@" + version,
    );
    assert.deepEqual(new URL(purl).searchParams.getAll("arch"), [
      components.arch,
    ]);

    const file = one(
      sbom.files.filter((f) => pattern.test(f.fileName)),
      name,
    );
    const path = file.fileName;
    const sha256 = components.files[path];
    assert.match(sha256, /^[a-f0-9]{64}$/);
    assert.ok(file.SPDXID && pkg.SPDXID, "Identifiants SPDX absents");
    const owner = one(
      sbom.relationships.filter(
        (r) =>
          r.relationshipType === "CONTAINS" &&
          r.relatedSpdxElement === file.SPDXID,
      ),
      "Propriétaire SPDX de " + path,
    );
    assert.equal(
      owner.spdxElementId,
      pkg.SPDXID,
      "Mauvais paquet pour " + path,
    );

    const seen = new Set();
    for (const {
      vulnerability: { id },
      artifact,
    } of report.matches) {
      if (artifact.name !== name) continue;
      assert.equal(artifact.version, version, "Version Grype différente " + id);
      assert.equal(artifact.purl, purl, "PURL Grype différent " + id);
      if (!Object.hasOwn(advisories, id)) continue;
      assert.ok(!seen.has(id), "Correspondance Grype en double " + id);
      seen.add(id);
      const { source, fixed, patch } = advisories[id];
      fixes.push({
        id,
        package: name,
        version,
        path,
        sha256,
        source,
        ...(fixed ? { fixed } : { patch }),
      });
    }
  }
  return fixes.sort((a, b) => a.id.localeCompare(b.id, "en"));
}
