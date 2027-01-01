// Scan the final application and the exact service digests selected by Compose.
// This file has no npm dependencies, so it can also run in the daily workflow.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { checkImageComponents } from "./check-image-components.mjs";
import { verifiedFixes, verifiedClamavSources } from "./image-fixes.mjs";
import { eligible, levels, names } from "./image-policy.mjs";
import { imageVex, rootProduct } from "./image-vex.mjs";
import {
  officeReference,
  officeUsesWolfi,
  serviceImages,
} from "./image-sources.mjs";
import { enrichOffice, officeSources } from "./office-inventory.mjs";
import { checkPostgresFiles } from "./pg-files.mjs";
import {
  inspectRuntime,
  packageRelease,
  usesWolfi,
} from "./release-evidence.mjs";

export { eligible };
const states = ["fixed", "not-fixed", "wont-fix", "unknown", ""];

// Check the effective user configuration before Grype adds its built-in
// kernel-header matcher rules to the JSON report. Never log credentials.
export function checkFilters(config) {
  for (const field of ["ignore", "exclude", "vex-documents"]) {
    if (!config.split(/\r?\n/).includes(field + ": []"))
      throw new Error(
        "Configuration Grype incompatible avec le contrôle intégral (" +
          field +
          ")",
      );
  }
}

export function summarize(report, now = Date.now()) {
  // Grype omits ignoredMatches when there are no ignored matches.
  const { descriptor, matches, ignoredMatches = [] } = report;
  assert.equal(descriptor.name, "grype");
  assert.match(descriptor.version, /\S/, "Version Grype absente");
  assert.equal(descriptor.db.status.valid, true);
  assert.equal(typeof descriptor.db.status.built, "string");
  const age = now - Date.parse(descriptor.db.status.built);
  assert.ok(
    age >= -300_000 && age <= 48 * 3600_000,
    "Base Grype périmée ou invalide",
  );
  const config = descriptor.configuration;
  assert.equal(config["only-fixed"], false);
  assert.equal(config["only-notfixed"], false);
  assert.equal(config["ignore-wontfix"], "");
  assert.deepEqual(config["vex-documents"], []);
  assert.deepEqual(config.exclude, []);
  assert.ok(Array.isArray(matches));
  assert.ok(
    Array.isArray(ignoredMatches),
    "Liste ignoredMatches Grype invalide",
  );
  const counts = Object.fromEntries(levels.map((level) => [level, 0]));
  const fixes = { available: 0, unavailable: 0, unknown: 0 };
  const blocking = [];
  for (const { vulnerability: v, artifact } of matches) {
    assert.ok(v.id && artifact.name && levels.includes(v.severity));
    assert.ok(states.includes(v.fix.state), "État de correction Grype inconnu");
    counts[v.severity]++;
    if (v.fix.state === "fixed") fixes.available++;
    else if (!v.fix.state || v.fix.state === "unknown") fixes.unknown++;
    else fixes.unavailable++;
    blocking.push({
      id: v.id,
      severity: v.severity,
      package: artifact.name,
      installed: artifact.version,
      fixState: v.fix.state,
      fixedIn: v.fix.versions,
    });
  }
  return {
    grype: descriptor.version,
    database: descriptor.db.status.built,
    counts,
    fixes,
    blocking,
    suppressed: ignoredMatches.length,
  };
}

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  })?.trim();
}
const sha256 = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

// The upstream image digest alone cannot distinguish the patched scanner.
// Require the rebuilt Debian package and reject mixed inventories.
export function checkScannerXml(sbom) {
  const versions = sbom.packages
    .filter((p) => p.name === "libxml2")
    .map((p) => p.versionInfo);
  assert.deepEqual(
    versions,
    ["2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia2"],
    "Inventaire ClamAV : paquet libxml2 avec les huit correctifs absent ou ambigu",
  );
}

export function checkScannerCurl(sbom) {
  assert.deepEqual(
    sbom.packages
      .filter((p) => p.name === "libcurl4t64")
      .map((p) => p.versionInfo),
    ["8.24.0-1~deb13+peritumia1"],
    "Inventaire ClamAV : rétroportage libcurl absent ou ambigu",
  );
}

// Check the versions in the binary inventory independently of the Dockerfile
// pins. The daily workflow runs without npm dependencies. Both floors end in
// .0, so only the major and minor components of stable versions need comparing.
export function checkCaddy(sbom) {
  const { packages } = sbom;
  assert.ok(
    packages.some((p) => p.name === "github.com/caddyserver/caddy/v2"),
    "Inventaire Caddy : module principal absent",
  );
  for (const name of ["curl", "libcurl"]) {
    assert.ok(
      !packages.some((p) => p.name === name),
      "Inventaire Caddy : paquet indésirable " + name,
    );
  }
  for (const exporter of [
    "otlplog/otlploggrpc",
    "otlplog/otlploghttp",
    "otlpmetric/otlpmetricgrpc",
    "otlpmetric/otlpmetrichttp",
    "otlptrace",
    "otlptrace/otlptracegrpc",
    "otlptrace/otlptracehttp",
  ]) {
    const name = "go.opentelemetry.io/otel/exporters/otlp/" + exporter;
    const found = packages.filter((p) => p.name === name);
    const [major, minor] = exporter.startsWith("otlplog/") ? [0, 24] : [1, 48];
    const raw = found[0]?.versionInfo;
    const version = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
      .exec(typeof raw === "string" ? raw : "")
      ?.slice(1)
      .map(Number);
    assert.ok(
      found.length === 1 &&
        version?.every(Number.isSafeInteger) &&
        (version[0] > major || (version[0] === major && version[1] >= minor)),
      `Inventaire Caddy : ${exporter} absent, ambigu ou antérieur à v${major}.${minor}.0`,
    );
  }
}

export function checkEuroOffice(sbom, reference, dockerfile) {
  const pinned = officeReference(dockerfile);
  assert.equal(
    reference,
    pinned,
    "Référence Euro-Office différente du Dockerfile",
  );
  // The reviewed upstream Debian package uses the tag version and revision 0.
  const version = pinned.split(":v")[1].split("@")[0] + "-0";
  const packages = sbom.packages.filter(
    (p) => p.name === "euro-office-documentserver",
  );
  assert.equal(
    packages.length,
    1,
    "Inventaire Euro-Office : euro-office-documentserver absent ou ambigu",
  );
  assert.equal(
    packages[0].versionInfo,
    version,
    "Inventaire Euro-Office : version attendue " + version,
  );
  const refs = (packages[0].externalRefs ?? []).filter(
    (ref) => ref.referenceType === "purl",
  );
  assert.equal(refs.length, 1, "PURL Euro-Office absente ou ambiguë");
  const locator = refs[0].referenceLocator;
  assert.equal(
    locator.split("?")[0],
    "pkg:deb/ubuntu/euro-office-documentserver@" + version,
    "PURL Euro-Office incohérente",
  );
  const arch = new URL(locator).searchParams.getAll("arch");
  assert.ok(
    arch.length === 1 && ["amd64", "arm64"].includes(arch[0]),
    "Architecture du paquet Euro-Office absente ou ambiguë",
  );
  return arch[0];
}

// Upstream installs the ClamAV binaries outside the Debian package database.
// Include the executable's version even when Syft only found OS packages.
export function includeClamAV(sbom, reference, output) {
  const version = /^ClamAV (\d+\.\d+\.\d+)(?:\/|$)/.exec(output)?.[1];
  assert.ok(
    version && reference.startsWith("clamav/clamav:" + version + "-debian@"),
  );
  const root = sbom.relationships.find(
    (r) => r.relationshipType === "DESCRIBES",
  );
  assert.ok(root, "Racine SPDX manquante");
  if (
    sbom.packages.some((p) => p.name === "clamav" && p.versionInfo === version)
  )
    return;
  const SPDXID = "SPDXRef-Peritumia-ClamAV";
  sbom.packages.push({
    SPDXID,
    name: "clamav",
    versionInfo: version,
    filesAnalyzed: false,
    downloadLocation:
      "https://github.com/Cisco-Talos/clamav/tree/clamav-" + version,
    licenseConcluded: "NOASSERTION",
    licenseDeclared: "NOASSERTION",
    copyrightText: "NOASSERTION",
    externalRefs: [
      {
        referenceCategory: "PACKAGE-MANAGER",
        referenceType: "purl",
        referenceLocator: "pkg:github/Cisco-Talos/clamav@" + version,
      },
    ],
  });
  sbom.relationships.push({
    spdxElementId: root.relatedSpdxElement,
    relationshipType: "CONTAINS",
    relatedSpdxElement: SPDXID,
  });
}

// Read the exact image by ID, never a tag or the editor's live volumes.
// Keep the final newline for comparison with the hashes Syft collected.
function officeFile(id, path) {
  return execFileSync(
    "docker",
    [
      "run",
      "--rm",
      "--pull=never",
      "--network=none",
      "--read-only",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--user=65534:65534",
      "--entrypoint=/usr/bin/cat",
      id,
      path,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
}

export function collectOfficeSources(sbom, arch, readInside) {
  // Require Syft's association with the real executable before supplementing
  // the binary entry with the version and checksum of its source tarball.
  checkPostgresFiles(sbom);
  enrichOffice(sbom, arch, readInside);
  return officeSources(
    sbom,
    arch,
    readInside("/usr/share/peritumia/wolfi.tsv"),
  );
}

export function scan(name, image, reference, dir) {
  const inventory = join(dir, name + ".spdx.json");
  const results = join(dir, name + ".grype.json");
  const identity = run("docker", [
    "image",
    "inspect",
    "--format",
    "{{.Id}} {{.Os}} {{.Architecture}}",
    image,
  ]);
  assert.match(identity, /^sha256:[a-f0-9]{64} linux (amd64|arm64)$/);
  const [id, , arch] = identity.split(" ");
  // Include loose binaries and build evidence. Syft's default Docker
  // cataloguers do not read ClamAV's vendored Rust lockfile.
  const wolfi =
    name === "euro-office"
      ? officeUsesWolfi()
      : (name === "runtime" || name === "clamav") &&
        usesWolfi(
          readFileSync(
            name === "runtime"
              ? "Dockerfile"
              : "deploy/images/clamav/Dockerfile",
            "utf8",
          ),
        );
  run(
    "syft",
    [
      "scan",
      "docker:" + image,
      ...(wolfi && name === "clamav"
        ? ["--select-catalogers", "+rust-cargo-lock-cataloger"]
        : []),
      "-q",
      "-o",
      "spdx-json=" + inventory,
    ],
    name === "caddy" || wolfi
      ? { env: { ...process.env, SYFT_FILE_METADATA_SELECTION: "all" } }
      : {},
  );
  const sbom = JSON.parse(readFileSync(inventory, "utf8"));
  assert.match(sbom.spdxVersion, /^SPDX-2\.[23]$/);
  assert.ok(sbom.packages.length > 1, "Inventaire vide");
  let runtime, editorSources;
  if (name === "runtime") {
    runtime = inspectRuntime(image, sbom, wolfi);
    assert.equal(runtime.dockerId, id);
    assert.equal(runtime.native.platform, "linux");
    assert.equal(runtime.native.arch, arch === "amd64" ? "x64" : "arm64");
    assert.ok(
      sbom.packages.some(
        (p) => p.name === "node" && "v" + p.versionInfo === runtime.native.node,
      ),
    );
  } else if (name === "clamav") {
    if (!wolfi) {
      checkScannerXml(sbom);
      checkScannerCurl(sbom);
    }
    const output = run("docker", [
      "run",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--user",
      "clamav",
      "--entrypoint",
      "clamd",
      id,
      "--version",
    ]);
    includeClamAV(sbom, reference, output);
  } else if (name === "caddy") {
    checkCaddy(sbom);
  } else {
    if (wolfi)
      editorSources = collectOfficeSources(sbom, arch, (path) =>
        officeFile(id, path),
      );
    assert.equal(
      checkEuroOffice(sbom, reference),
      arch,
      "Architecture du paquet Euro-Office différente de Docker",
    );
  }
  if (name === "runtime" || name === "clamav" || editorSources) {
    writeFileSync(inventory, JSON.stringify(sbom, null, 2) + "\n");
  }
  // No --only-fixed, --ignore-* or automatic VEX exemptions. Use the same
  // validated database snapshot for all reports in a single run.
  run("grype", ["sbom:" + inventory, "-q", "-o", "json=" + results], {
    env: { ...process.env, GRYPE_DB_AUTO_UPDATE: "false" },
  });
  assert.equal(
    run("docker", ["image", "inspect", "--format", "{{.Id}}", image]),
    id,
  );
  const report = JSON.parse(readFileSync(results, "utf8"));
  assert.equal(
    report.source.target.userInput,
    image,
    "Image analysée par Grype",
  );
  const result = summarize(report);
  const summary = {
    image,
    reference,
    id,
    packages: sbom.packages.length,
    inventorySha256: sha256(inventory),
    reportSha256: sha256(results),
    ...result,
  };
  if (name === "euro-office") {
    if (wolfi) {
      assert.equal(report.distro?.name, "wolfi", "Distribution Grype absente");
      summary.sources = editorSources;
    }
    rootProduct(sbom, report, arch);
  } else {
    summary.components = checkImageComponents(name, id, sbom);
    assert.equal(summary.components.arch, arch);
    if (name === "runtime" || name === "clamav") {
      assert.equal(summary.components.layout, "minimal", "Image non minimale");
      assert.equal(
        summary.components.distribution,
        wolfi ? "wolfi" : undefined,
        "Distribution différente de la recette de construction",
      );
      if (wolfi)
        assert.equal(
          report.distro?.name,
          "wolfi",
          "Distribution Grype absente",
        );
    }
    if (name === "clamav" && wolfi) {
      summary.sources = verifiedClamavSources(
        sbom,
        report,
        summary.components,
        readFileSync("deploy/images/clamav/Dockerfile", "utf8"),
      );
    } else if (name === "clamav") {
      summary.backports = verifiedFixes(
        sbom,
        report,
        summary.components,
        readFileSync("deploy/images/clamav/Dockerfile", "utf8"),
      );
    }
    const vex = imageVex(name, id, sbom, report, summary.components);
    if (vex) {
      const file = join(dir, name + ".openvex.json");
      writeFileSync(file, JSON.stringify(vex, null, 2) + "\n");
      summary.vexSha256 = sha256(file);
    }
  }
  return { summary, runtime, arch };
}

export function markdown({ images, eligible: approved }) {
  const ready = approved === true && eligible(images);
  const lines = [
    "## Images Docker · " + (ready ? "contrôle réussi" : "publication bloquée"),
    "",
    "La livraison exige zéro détection sur les quatre images. Chaque couple paquet et avis bloque la publication, quelle que soit sa gravité et même sans correctif.",
    "",
    "| Image | Critiques | Élevées | Moyennes | Faibles | Négligeables | Gravité inconnue | Avec correctif | Sans correctif | Correctif inconnu | Détections | Ignorées |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const name of names) {
    const item = images[name];
    if (!item) {
      lines.push("| " + name + " | **Échec du contrôle** |");
      continue;
    }
    const { counts, fixes, blocking } = item;
    lines.push(
      "| " +
        [
          name,
          ...levels.map((level) => counts[level]),
          fixes.available,
          fixes.unavailable,
          fixes.unknown,
          blocking.length,
          item.suppressed,
        ].join(" | ") +
        " |",
    );
  }
  lines.push(
    "",
    "Les inventaires SPDX, rapports Grype et détails des blocages figurent dans l’artefact image-audit.",
    "Une correspondance ignorée par Grype bloque la publication. Elle est comptée séparément des totaux par gravité.",
    "Les vérifications des composants et les projets OpenVEX ne retirent aucune alerte.",
  );
  if (images.clamav?.backports?.length) {
    lines.push(
      "",
      "Le rapport brut inclut " +
        images.clamav.backports.length +
        " avis curl et libxml2 associés à des correctifs vérifiés. Les sources et les empreintes des bibliothèques figurent dans `images.clamav.backports` de `audit.json`.",
    );
  }
  return lines.join("\n") + "\n";
}

function main() {
  const [image, project, dir, mode] = process.argv.slice(2);
  assert.ok(
    image &&
      project &&
      dir &&
      process.argv.length <= 6 &&
      [undefined, "--ci"].includes(mode),
    "node scripts/audit-images.mjs IMAGE PROJET_SERVEUR NOUVEAU_DOSSIER [--ci]",
  );
  assert.match(image, /^[a-z0-9][a-z0-9_.-]*:[a-zA-Z0-9_.-]+$/);
  assert.match(project, /^[a-z0-9][a-z0-9_-]+$/);
  const refs = serviceImages();
  checkFilters(run("grype", ["config", "--load"]));
  mkdirSync(dir, { mode: 0o700 });
  const images = {};
  let runtime;
  for (const name of names) {
    try {
      console.log("Inventaire et analyse de " + name);
      const local =
        name === "runtime" ? image : project + "-" + name + ":local";
      const result = scan(name, local, refs[name], dir);
      if (images.runtime)
        assert.equal(
          result.arch,
          images.runtime.components.arch,
          "Architecture différente de celle de l’application",
        );
      images[name] = result.summary;
      if (name === "runtime") runtime = result.runtime;
    } catch (error) {
      console.error("Échec du contrôle de " + name, error.message);
    }
  }
  const audit = { images, eligible: eligible(images) };
  const table = markdown(audit);
  writeFileSync(join(dir, "audit.json"), JSON.stringify(audit, null, 2) + "\n");
  writeFileSync(join(dir, "SUMMARY.md"), table);
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      "eligible=" + audit.eligible + "\n",
    );
  assert.equal(Object.keys(images).length, names.length, "Analyse incomplète");
  assert.equal(
    new Set(Object.values(images).map((i) => i.database)).size,
    1,
    "Bases Grype différentes",
  );
  if (!audit.eligible) {
    process.exitCode = 2;
    return;
  }
  if (mode === "--ci") {
    const sbom = readFileSync(join(dir, "runtime.spdx.json"));
    packageRelease(image, "evidence", sbom, runtime, audit);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
