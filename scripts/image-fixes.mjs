// Evidence for the rebuilt ClamAV libraries. Keep the unmodified scanner
// results, including findings that overlap with component absence evidence.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  cargoLockSha256,
  clamavArchiveSha256,
  clamavReference,
  clamavVersion,
} from "./image-sources.mjs";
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

// Syft's Rust lockfile cataloguer must see the complete reviewed graph,
// including transitive dependencies and packages for other build targets.
// Every PURL must be tied to the same lockfile shipped with the engine.
export function cargoInventory(sbom, lock) {
  assert.ok(lock.SPDXID, "Identifiant Cargo.lock absent");
  const sources = new Set(
    sbom.relationships
      .filter(
        (r) =>
          r.relatedSpdxElement === lock.SPDXID &&
          r.relationshipType === "OTHER" &&
          r.comment?.startsWith("evident-by:"),
      )
      .map((r) => r.spdxElementId),
  );
  const purls = new Set();
  for (const pkg of sbom.packages) {
    const refs = (pkg.externalRefs ?? []).filter(
      (r) => r.referenceType === "purl",
    );
    if (!refs.some((r) => r.referenceLocator.startsWith("pkg:cargo/")))
      continue;
    const url = one(refs, "PURL Cargo").referenceLocator;
    assert.ok(!purls.has(url), "PURL Cargo en double");
    assert.equal(
      decodeURIComponent(url),
      "pkg:cargo/" + pkg.name + "@" + pkg.versionInfo,
      "Dépendance Cargo incohérente",
    );
    assert.ok(
      pkg.SPDXID && sources.delete(pkg.SPDXID),
      "Dépendance sans lien avec Cargo.lock",
    );
    purls.add(url);
  }
  const packages = purls.size;
  const sha256 = createHash("sha256")
    .update([...purls].sort().join("\n") + "\n")
    .digest("hex");
  return { packages, sha256 };
}

// Reconcile the rebuilt engine with the reviewed archive, Wolfi packages and Cargo graph.
export function verifiedClamavSources(sbom, report, components, dockerfile) {
  const signatures = clamavReference(dockerfile);
  assert.equal(
    components.distribution,
    "wolfi",
    "Inventaire ClamAV hors Wolfi",
  );
  validateImageComponents("clamav", components.id, sbom, components);
  rootProduct(sbom, report, components.arch);

  const pkg = (name, version) => {
    const entry = one(
      sbom.packages.filter((p) => p.name === name),
      name,
    );
    assert.equal(entry.versionInfo, version, "Version différente pour " + name);
    return one(
      entry.externalRefs.filter((r) => r.referenceType === "purl"),
      name,
    ).referenceLocator;
  };
  const engine = pkg("clamav", clamavVersion);
  assert.equal(engine, "pkg:github/Cisco-Talos/clamav@" + clamavVersion);
  const binary = "usr/bin/clamd";
  assert.match(
    components.files[binary],
    /^[a-f0-9]{64}$/,
    "Empreinte clamd absente",
  );
  const libraries = [];
  for (const [name, version, upstream, path] of [
    ["libcurl-minimal", "8.24.0-r0", "curl", "usr/lib/libcurl.so.4.8.0"],
    ["libxml2-16", "2.15.4-r6", "libxml2", "usr/lib/libxml2.so.16.1.4"],
  ]) {
    const purl = pkg(name, version);
    assert.equal(
      components.versions[name],
      version,
      "Version non vérifiée de " + name,
    );
    assert.deepEqual(new URL(purl).searchParams.getAll("upstream"), [upstream]);
    assert.match(components.files[path], /^[a-f0-9]{64}$/);
    libraries.push({ purl, path, sha256: components.files[path] });
  }
  const lock = one(
    sbom.files.filter(
      (f) => f.fileName === "usr/share/peritumia/clamav/Cargo.lock",
    ),
    "Cargo.lock",
  );
  assert.equal(
    components.files[lock.fileName],
    cargoLockSha256,
    "Cargo.lock différent de la compilation",
  );
  const cargo = cargoInventory(sbom, lock);
  assert.deepEqual(
    cargo,
    {
      packages: 290,
      sha256:
        "2b40e316be8219f4c2d0053cb19401a75ac94e2f001dd453c8a3fc4d59fe0c83",
    },
    "Dépendances Cargo différentes du verrou examiné",
  );
  return {
    signatures,
    engine: {
      version: clamavVersion,
      archiveSha256: clamavArchiveSha256,
      path: binary,
      sha256: components.files[binary],
    },
    libraries,
    cargo: { lockSha256: cargoLockSha256, ...cargo },
  };
}
