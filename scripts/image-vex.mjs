// Per-build drafts only. Never pass these documents to the scanner.
// A missing package version fix or an unobserved call is not a justification.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { validateImageComponents } from "./check-image-components.mjs";

const perl = [
  ["CVE-2026-151128", "Module/Load.pm"],
  ["CVE-2026-151129", "Module/Load.pm"],
  ["CVE-2026-148636", "CPAN/Meta/YAML.pm"],
  ["CVE-2026-82560", "Pod/Text.pm"],
  ["CVE-2026-9538", "Archive/Tar.pm"],
].map(([id, path]) => [id, "perl-base", path]);
const cli = ["111951", "86410", "92390", "12064"].map((n) => [
  "CVE-2026-" + n,
  "libcurl4t64",
  "curl",
]);
const rules = {
  runtime: perl,
  clamav: [...perl, ...cli, ["CVE-2026-74860", "libxml2", "libxml2mod"]],
  caddy: [["CVE-2026-157324", "busybox", "httpd"]],
};

function one(items, label) {
  assert.equal(items.length, 1, label + " absent ou ambigu");
  return items[0];
}
function purl(pkg) {
  return one(
    pkg.externalRefs.filter((r) => r.referenceType === "purl"),
    "PURL",
  ).referenceLocator;
}
// Euro-Office has no OpenVEX rules. Its OCI identity still has to match
// the platform and the Grype manifest, just like the other images.
export function rootProduct(sbom, report, arch) {
  const edge = one(
    sbom.relationships.filter(
      (r) =>
        r.spdxElementId === "SPDXRef-DOCUMENT" &&
        r.relationshipType === "DESCRIBES",
    ),
    "Racine SPDX",
  );
  const root = one(
    sbom.packages.filter((p) => p.SPDXID === edge.relatedSpdxElement),
    "Produit SPDX",
  );
  const locator = purl(root);
  const match =
    /^pkg:oci\/([^@?#\s]+)@sha256(?:%3A|:)([a-f0-9]{64})\?[^#\s]+$/.exec(
      locator,
    );
  assert.ok(match, "Empreinte OCI absente");
  const params = new URL(locator).searchParams;
  assert.deepEqual(
    params.getAll("arch"),
    [arch],
    "Architecture OCI incohérente",
  );
  assert.equal(
    decodeURIComponent(match[1]) + ":" + one(params.getAll("tag"), "Tag OCI"),
    report.source.target.userInput,
    "Référence OCI différente de l’image analysée",
  );
  assert.equal(
    one(
      root.checksums.filter((c) => c.algorithm === "SHA256"),
      "Empreinte SPDX",
    ).checksumValue,
    match[2],
  );
  assert.equal(
    report.source.target.manifestDigest,
    "sha256:" + match[2],
    "Manifeste Grype différent du produit SPDX",
  );
  return { "@id": locator, hashes: { "sha-256": match[2] } };
}

export function imageVex(name, id, sbom, report, components) {
  validateImageComponents(name, id, sbom, components);
  const product = rootProduct(sbom, report, components.arch);
  const statements = [];
  for (const [cve, component, path] of rules[name]) {
    const matches = report.matches.filter(
      (m) => m.vulnerability.id === cve && m.artifact.name === component,
    );
    if (!matches.length) continue;
    const { artifact } = one(matches, cve);
    const pkg = one(
      sbom.packages.filter((p) => p.name === component),
      component,
    );
    const ref = purl(pkg);
    assert.ok(components.absent.includes(path), "Preuve d’absence manquante");
    assert.equal(artifact.version, pkg.versionInfo);
    assert.equal(artifact.purl, ref, "PURL du composant différent du rapport");
    const platform = components.arch === "amd64" ? "x86_64" : "aarch64";
    const apk = name === "caddy";
    assert.ok(
      decodeURIComponent(ref.split("?")[0]) ===
        (apk ? "pkg:apk/alpine/" : "pkg:deb/debian/") +
          component +
          "@" +
          artifact.version,
    );
    assert.deepEqual(new URL(ref).searchParams.getAll("arch"), [
      apk ? platform : components.arch,
    ]);
    const impact =
      path === "httpd"
        ? "La liste des fonctions du binaire BusyBox ne contient pas httpd. Aucun exécutable httpd ni paquet busybox-extras dans cette image."
        : path === "curl"
          ? "Cet avis vise le client en ligne de commande curl. L’image embarque la bibliothèque libcurl, mais le paquet client et son exécutable sont absents."
          : path === "libxml2mod"
            ? "Cet avis concerne les liaisons Python. Les fichiers libxml2mod et libxml2.py et le paquet Python correspondant sont absents de cette image."
            : "Le module Perl " +
              path +
              " visé par cet avis est absent de la liste complète des modules exportés de cette image et de son inventaire SPDX.";
    statements.push({
      vulnerability: {
        "@id": "https://www.cve.org/CVERecord?id=" + cve,
        name: cve,
      },
      products: [{ ...product, subcomponents: [{ "@id": ref }] }],
      status: "not_affected",
      justification: "vulnerable_code_not_present",
      impact_statement: impact,
      status_notes:
        "Projet à relire pour le seul produit de l’inventaire SPDX local. Voir le relevé components dans audit.json pour l’image " +
        id +
        ".",
    });
  }
  if (!statements.length) return null;
  const doc = {
    "@context": "https://openvex.dev/ns/v0.2.0",
    author: "Peritumia",
    timestamp: new Date(sbom.creationInfo.created).toISOString(),
    version: 1,
    statements,
  };
  return {
    "@id":
      "urn:sha256:" +
      createHash("sha256").update(JSON.stringify(doc)).digest("hex"),
    ...doc,
  };
}
