// Supplement Syft for the installed editor files and the two unpackaged
// upstream distributions. Never remove a scanner finding or a package.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { checkPostgresFiles } from "./pg-files.mjs";
import { rabbitInventory } from "./rabbit-inventory.mjs";

const metadata = "/usr/share/peritumia/";
const postgres = {
  id: "PostgreSQL",
  name: "postgresql",
  version: "19.0",
  purl: "pkg:generic/postgresql@19.0",
  url: "https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2",
  file: "pg.sha256",
  sha: "a89fd70efbad6a08c7dbed8d4872e3af30170d9e5ca9dc7906523be95b4e692d",
  license: "PostgreSQL",
  products: ["postgresql:postgresql"],
};
const rabbit = {
  id: "RabbitMQ",
  name: "rabbitmq-server",
  version: "4.4.2",
  purl: "pkg:generic/rabbitmq-server@4.4.2",
  url: "https://github.com/rabbitmq/rabbitmq-server/releases/download/v4.4.2/rabbitmq-server-generic-unix-4.4.2.tar.xz",
  file: "rabbit.sha256",
  sha: "0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280",
  license: "MPL-2.0",
  // NVD dictionary, 2027-01-01. The latest 4.4 entry (4.4.0) is Broadcom.
  // https://services.nvd.nist.gov/rest/json/cpes/2.0?cpeNameId=8464049B-B34F-4650-B62B-2EDEDC54FD10
  // The retired Pivotal and VMware identifiers (3.8.8) redirect to Broadcom.
  // PCF is a different product. Keep the generic alias used by the NVD
  // criteria for CVE-2026-144240 too, without constraining target software.
  products: ["broadcom:rabbitmq_server", "rabbitmq:rabbitmq-server"],
};

function editor(arch) {
  assert.ok(
    ["amd64", "arm64"].includes(arch),
    "Architecture Euro-Office inconnue",
  );
  return {
    id: "Euro-Office",
    name: "euro-office-documentserver",
    version: "9.3.10-0",
    purl:
      "pkg:deb/ubuntu/euro-office-documentserver@9.3.10-0?arch=" +
      arch +
      "&distro=ubuntu-24.04",
    // The pinned OCI image contains installed files, not a .deb archive.
    url: "NOASSERTION",
    license: "NOASSERTION",
    products: [],
  };
}

function rootOf(sbom) {
  const roots = sbom.relationships.filter(
    (r) => r.relationshipType === "DESCRIBES",
  );
  assert.equal(roots.length, 1, "Racine SPDX absente ou ambiguë");
  const root = roots[0].relatedSpdxElement;
  assert.ok(
    root && sbom.packages.filter((p) => p.SPDXID === root).length === 1,
    "Racine SPDX introuvable",
  );
  return root;
}

function unique(items, label) {
  assert.ok(items.length <= 1, "Identité ambiguë pour " + label);
  return items[0];
}

function locate(sbom, spec) {
  const stem = spec.purl.split("@")[0] + "@";
  const candidates = sbom.packages.filter((p) => {
    const purls = (p.externalRefs ?? []).filter(
      (r) => r.referenceType === "purl",
    );
    // A same-named library in another ecosystem must retain its own identity.
    return (
      purls.some((r) => r.referenceLocator.startsWith(stem)) ||
      (p.name === spec.name && (!spec.sha || !purls.length))
    );
  });
  const pkg = unique(candidates, spec.name);
  if (!pkg) return;
  assert.equal(pkg.name, spec.name, "Nom incohérent pour " + spec.name);
  assert.equal(
    pkg.versionInfo,
    spec.version,
    "Version incohérente pour " + spec.name,
  );
  assert.ok(
    pkg.SPDXID &&
      sbom.packages.filter((p) => p.SPDXID === pkg.SPDXID).length === 1,
    "Identifiant SPDX absent ou ambigu pour " + spec.name,
  );
  return pkg;
}

function inventory(sbom, arch, readInside) {
  const add = readInside !== undefined;
  const root = rootOf(sbom);
  for (const spec of [editor(arch), postgres, rabbit]) {
    let pkg = locate(sbom, spec);
    if (!pkg && add) {
      const SPDXID = "SPDXRef-Peritumia-" + spec.id;
      assert.ok(
        !sbom.packages.some((p) => p.SPDXID === SPDXID),
        "Collision " + SPDXID,
      );
      pkg = {
        SPDXID,
        name: spec.name,
        versionInfo: spec.version,
        filesAnalyzed: false,
        downloadLocation: spec.url,
        licenseConcluded: "NOASSERTION",
        licenseDeclared: spec.license,
        copyrightText: "NOASSERTION",
        externalRefs: [],
      };
      sbom.packages.push(pkg);
    }
    assert.ok(pkg && pkg.SPDXID !== root, "Composant manquant " + spec.name);
    if (add) pkg.externalRefs ??= [];
    for (const [type, locator, category] of [
      ["purl", spec.purl, "PACKAGE-MANAGER"],
      ...spec.products.map((product) => [
        "cpe23Type",
        "cpe:2.3:a:" + product + ":" + spec.version + ":*:*:*:*:*:*:*",
        "SECURITY",
      ]),
    ]) {
      const ref = unique(
        (pkg.externalRefs ?? []).filter(
          (r) =>
            r.referenceType === type &&
            (type === "purl" || r.referenceLocator === locator),
        ),
        locator,
      );
      if (!ref && add) {
        pkg.externalRefs.push({
          referenceCategory: category,
          referenceType: type,
          referenceLocator: locator,
        });
      } else {
        assert.equal(
          ref?.referenceLocator,
          locator,
          "Référence incohérente pour " + spec.name,
        );
        assert.equal(ref.referenceCategory, category);
      }
    }
    if (spec.sha) {
      if (
        add &&
        (!pkg.licenseDeclared || pkg.licenseDeclared === "NOASSERTION")
      )
        pkg.licenseDeclared = spec.license;
      if (
        add &&
        (!pkg.downloadLocation || pkg.downloadLocation === "NOASSERTION")
      )
        pkg.downloadLocation = spec.url;
      assert.equal(
        pkg.downloadLocation,
        spec.url,
        "Source incohérente pour " + spec.name,
      );
      const digest = unique(
        (pkg.checksums ?? []).filter((c) => c.algorithm === "SHA256"),
        spec.file,
      );
      if (!digest && add) {
        (pkg.checksums ??= []).push({
          algorithm: "SHA256",
          checksumValue: spec.sha,
        });
      } else {
        assert.equal(
          digest?.checksumValue,
          spec.sha,
          "Empreinte incohérente pour " + spec.name,
        );
      }
    }
    const edge = unique(
      sbom.relationships.filter(
        (r) =>
          r.relationshipType === "CONTAINS" &&
          r.spdxElementId === root &&
          r.relatedSpdxElement === pkg.SPDXID,
      ),
      spec.name,
    );
    if (!edge && add) {
      sbom.relationships.push({
        spdxElementId: root,
        relationshipType: "CONTAINS",
        relatedSpdxElement: pkg.SPDXID,
      });
    } else assert.ok(edge, "Lien SPDX absent pour " + spec.name);
    if (spec === rabbit) rabbitInventory(sbom, pkg, readInside);
  }
  return sbom;
}

function metadataFiles(arch) {
  const office = editor(arch);
  return [
    ["office.tsv", [office.name, office.version, arch].join("\t")],
    [postgres.file, postgres.sha],
    [rabbit.file, rabbit.sha],
  ];
}

export function enrichOffice(sbom, arch, readInside) {
  for (const [file, value] of metadataFiles(arch)) {
    const text = readInside(metadata + file);
    assert.ok(
      text === value || text === value + "\n",
      "Preuve invalide " + file,
    );
  }
  return inventory(sbom, arch, readInside);
}

export function checkOfficeInventory(sbom, arch) {
  return inventory(sbom, arch);
}

const digest = (text) => createHash("sha256").update(text).digest("hex");

// Keep the full build manifest in the audit so a release can be rechecked
// without running an image or reading files from an untrusted archive.
export function officeSources(sbom, arch, wolfiManifest) {
  checkOfficeInventory(sbom, arch);
  const postgresql = checkPostgresFiles(sbom);
  const files = new Map();
  for (const file of sbom.files) {
    const key = file.fileName;
    if (
      !key.startsWith("usr/share/peritumia/") &&
      !key.startsWith("var/www/euro-office/documentserver/") &&
      key !== "usr/lib/apk/db/installed"
    )
      continue;
    assert.ok(!files.has(key), "Chemin ambigu " + key);
    files.set(key, file);
  }
  function fileDigest(path) {
    const hashes = files
      .get(path)
      ?.checksums?.filter((s) => s.algorithm === "SHA256");
    assert.equal(
      hashes?.length,
      1,
      "Empreinte de fichier absente ou ambiguë " + path,
    );
    const sha = hashes[0].checksumValue;
    assert.match(sha, /^[a-f0-9]{64}$/, path);
    assert.notEqual(sha, digest(""), "Fichier vide " + path);
    return sha;
  }
  for (const [file, expected] of metadataFiles(arch)) {
    const sha = fileDigest(metadata.slice(1) + file);
    assert.ok(
      [digest(expected), digest(expected + "\n")].includes(sha),
      "Preuve Euro-Office incohérente " + file,
    );
  }
  for (const path of [
    "usr/share/peritumia/office.list",
    "usr/share/peritumia/office.md5sums",
    "usr/lib/apk/db/installed",
    "var/www/euro-office/documentserver/server/DocService/docservice",
    "var/www/euro-office/documentserver/server/FileConverter/converter",
  ])
    fileDigest(path);

  assert.equal(typeof wolfiManifest, "string", "Manifeste Wolfi absent");
  assert.equal(
    fileDigest("usr/share/peritumia/wolfi.tsv"),
    digest(wolfiManifest),
    "Empreinte du manifeste Wolfi incohérente",
  );
  const apks = new Map();
  for (const pkg of sbom.packages) {
    const refs = (pkg.externalRefs ?? []).filter(
      (r) => r.referenceType === "purl",
    );
    for (const { referenceLocator: url } of refs) {
      if (url.startsWith("pkg:deb/"))
        assert.equal(
          url,
          editor(arch).purl,
          "Paquet Debian inattendu dans Euro-Office",
        );
      if (!url.startsWith("pkg:apk/")) continue;
      assert.equal(refs.length, 1, "Identifiant APK ambigu");
      assert.equal(
        decodeURIComponent(url.split("?")[0]),
        "pkg:apk/wolfi/" + pkg.name + "@" + pkg.versionInfo,
      );
      const params = new URL(url).searchParams;
      assert.deepEqual(params.getAll("distro"), ["wolfi-20230201"]);
      assert.deepEqual(params.getAll("arch"), [
        arch === "amd64" ? "x86_64" : "aarch64",
      ]);
      assert.ok(params.getAll("upstream").length <= 1);
      assert.ok(!apks.has(pkg.name), "Paquet Wolfi ambigu " + pkg.name);
      apks.set(pkg.name, [pkg.versionInfo, params.get("upstream") ?? pkg.name]);
    }
  }
  for (const name of [
    "wolfi-baselayout",
    "nginx-mainline",
    "erlang-29",
    "valkey-9.2",
  ])
    assert.ok(apks.has(name), "Paquet Wolfi absent " + name);
  const packages = apks.size;
  for (const row of wolfiManifest.replace(/\n$/, "").split("\n")) {
    const fields = row.split("\t");
    assert.equal(fields.length, 5, "Ligne Wolfi incomplète");
    const [name, version, origin, revision, license] = fields;
    assert.match(revision, /^[a-f0-9]{40}$/);
    assert.match(license, /\S/);
    assert.deepEqual(
      apks.get(name),
      [version, origin],
      "Identité Wolfi incohérente " + name,
    );
    apks.delete(name);
  }
  assert.equal(apks.size, 0, "Manifeste Wolfi incomplet");
  return { distribution: "wolfi", packages, wolfiManifest, postgresql };
}
