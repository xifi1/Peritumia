// Scan the same native module that was exercised by the installation tests.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eligible } from "./image-policy.mjs";

const exec = (file, ...args) =>
  execFileSync(file, args, { encoding: "utf8" }).trim();
const read = (name) => readFileSync(name, "utf8");
const { version } = JSON.parse(read("package.json"));
assert.match(version, /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?$/);

export function checkApplicationVersion(sbom, expected) {
  assert.match(expected, /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?$/);
  const apps = sbom.packages.filter(
    (p) => p.name === "peritumia" && p.primaryPackagePurpose !== "CONTAINER",
  );
  assert.equal(apps.length, 1, "Paquet Peritumia absent ou ambigu");
  const [app] = apps;
  assert.equal(app.versionInfo, expected, "Version de Peritumia incohérente");
  const purls = (app.externalRefs ?? [])
    .filter((ref) => ref.referenceType === "purl")
    .map((ref) => ref.referenceLocator);
  assert.deepEqual(
    purls,
    ["pkg:npm/peritumia@" + expected],
    "Identifiant npm de Peritumia incohérent",
  );
}

export function usesWolfi(dockerfile) {
  return /^FROM cgr\.dev\/chainguard\/wolfi-base@sha256:[a-f0-9]{64} AS \w+$/m.test(
    dockerfile,
  );
}

export function inspectRuntime(
  image,
  sbom,
  wolfi = usesWolfi(read("Dockerfile")),
) {
  assert.match(sbom.spdxVersion, /^SPDX-2\.[23]$/);
  const dependency = (s) => sbom.packages.find(({ name }) => name === s);
  for (const name of [
    "better-sqlite3",
    "express",
    ...(wolfi
      ? ["openssl-4.0-libcrypto", "tesseract-fra", "tesseract-eng"]
      : ["libssl3t64", "tesseract-ocr-fra"]),
  ])
    assert.ok(dependency(name), "Missing package " + name);
  for (const name of ["npm", "npx", "corepack", "yarn"]) {
    assert.ok(
      !dependency(name),
      "Unexpected package manager in the runtime: " + name,
    );
  }
  const dockerId = exec(
    "docker",
    "image",
    "inspect",
    "--format",
    "{{.Id}}",
    image,
  );
  assert.match(dockerId, /^sha256:[a-f0-9]{64}$/);
  const { appVersion, ...native } = JSON.parse(
    exec(
      "docker",
      "run",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--tmpfs",
      "/tmp:rw,noexec,nosuid,nodev,size=32m,mode=1777",
      dockerId,
      "node",
      "--import",
      "tsx",
      "-e",
      read("scripts/probe-databases.cjs"),
    ),
  );
  // A standalone audit may inspect an older image than the checkout.
  checkApplicationVersion(sbom, appVersion);
  const sqlSource = read("scripts/build-sqlcipher.mjs");
  assert.match(native.version, /^\d+\.\d+\.\d+$/);
  checkDatabaseEngines(native, appVersion, wolfi);
  assert.ok(sqlSource.includes('const version = "' + native.version + '"'));
  const digest = sqlSource.match(/const digest =\s*"([a-f0-9]{64})"/)[1];
  let sourceInfo;
  if (appVersion !== "0.1.0-rc.4") {
    const hash = native.fts5PatchSha256;
    assert.ok(
      sqlSource.includes('"' + hash + '"'),
      "Correctifs FTS5 inattendus",
    );
    sourceInfo =
      "SQLCipher r2 with SQLite FTS5 backports for CVE-2026-152923, CVE-2026-154739, CVE-2026-154740, CVE-2026-154741 and CVE-2026-154742, including follow-up ba0c2b9d. Patch SHA256 " +
      hash;
  }
  const sql = "SPDXRef-Peritumia-SQLCipher";
  sbom.packages.push({
    SPDXID: sql,
    name: "sqlcipher",
    versionInfo: native.version,
    sourceInfo,
    downloadLocation:
      "https://codeload.github.com/sqlcipher/sqlcipher/tar.gz/refs/tags/v" +
      native.version,
    filesAnalyzed: false,
    checksums: [{ algorithm: "SHA256", checksumValue: digest }],
    licenseConcluded: "NOASSERTION",
    licenseDeclared: "BSD-3-Clause",
    copyrightText: "NOASSERTION",
    externalRefs: [
      {
        referenceCategory: "PACKAGE-MANAGER",
        referenceType: "purl",
        referenceLocator: "pkg:github/sqlcipher/sqlcipher@v" + native.version,
      },
    ],
  });
  if (wolfi) {
    // The Wolfi runtime also ships the shared library for coreutils. Make
    // the private static copy inside the SQLite addon explicit in SPDX.
    sbom.relationships.push({
      spdxElementId: sql,
      relationshipType: "STATIC_LINK",
      relatedSpdxElement: dependency("openssl-4.0-libcrypto").SPDXID,
    });
  }
  sbom.relationships.push({
    spdxElementId: dependency("better-sqlite3").SPDXID,
    relationshipType: "STATIC_LINK",
    relatedSpdxElement: sql,
  });

  return { dockerId, native };
}

export function checkDatabaseEngines(
  native,
  appVersion = version,
  wolfi = false,
) {
  assert.equal(native.version, "4.22.0", "Version SQLCipher inattendue");
  assert.deepEqual(
    native.sqlite?.cabinet,
    { version: "3.55.0", fts5: 1 },
    "SQLite du cabinet non conforme",
  );
  assert.equal(native.sqlite?.legi?.fts5, 1, "FTS5 absent de SQLite pour LEGI");
  assert.match(native.sqlite.legi.version, /^3\.\d+\.\d+$/);
  // Published RC4 records predate the shared binding and OpenSSL evidence.
  if (appVersion === "0.1.0-rc.4") return;
  assert.deepEqual(
    native.sqlite.legi,
    native.sqlite.cabinet,
    "Moteur SQLite de LEGI inattendu",
  );
  assert.match(native.sha256, /^[a-f0-9]{64}$/);
  assert.equal(
    native.legiBindingSha256,
    native.sha256,
    "Module LEGI différent du cabinet",
  );
  assert.match(
    native.sqlite.node ?? "",
    /^3\.\d+\.\d+$/,
    "Version SQLite de Node absente",
  );
  const patch = readFileSync("third-party/patches/sqlite-fts5.patch");
  assert.equal(
    native.fts5PatchSha256,
    createHash("sha256").update(patch).digest("hex"),
    "Empreinte des correctifs FTS5 incohérente",
  );
  assert.match(
    native.openssl?.node ?? "",
    /^3\.\d+\.\d+\b/,
    "Version OpenSSL de Node absente",
  );
  assert.match(
    native.openssl?.cabinet ?? "",
    wolfi ? /^OpenSSL 4\.0\.5\b/ : /^OpenSSL 3\.\d+\.\d+\b/,
    "Version OpenSSL du cabinet absente",
  );
}

// Assemble the same scoped tree for packaging and independent comparison.
// --worktree-attributes avoids loading millions of omitted LEGI blobs.
export function archiveArgs(commit, version) {
  const files = [
    ".dockerignore",
    ".env.docker.example",
    ".env.example",
    ".env.server.example",
    ".gitattributes",
    ".github",
    ".gitignore",
    ".gitleaks.toml",
    ".vercelignore",
    "CONTRIBUTING.md",
    "Dockerfile",
    "LICENSE",
    "LISEZ-MOI.txt",
    "NOTICE",
    "README.md",
    "ROADMAP.md",
    "SECURITY.md",
    "THIRD_PARTY_NOTICES.md",
    "compose.docker-hub.yaml",
    "compose.euro-office.yaml",
    "compose.isolation.yaml",
    "compose.secret.yaml",
    "compose.server.yaml",
    "compose.syslog.yaml",
    "compose.yaml",
    "deploy",
    "docs",
    "index.html",
    "legi/README.md",
    "package-lock.json",
    "package.json",
    "playwright.config.ts",
    "playwright.docker.config.ts",
    "playwright.site.config.ts",
    "public",
    "scripts",
    "server",
    "shared",
    "src",
    "tests",
    "third-party",
    "tsconfig.json",
    "vercel.json",
    "vite.config.ts",
  ];
  return [
    "archive",
    "--worktree-attributes",
    "--prefix=peritumia-" + version + "/",
    commit,
    "--",
    ...files,
  ];
}

// Only called after every scan has completed and the release gate has passed.
export function packageRelease(image, out, sbom, { dockerId, native }, audit) {
  assert.match(image, /^peritumia-test-[0-9]+-[0-9]+-app:tested$/);
  assert.equal(
    dockerId,
    process.env.PERITUMIA_TESTED_IMAGE_ID,
    "L’image analysée diffère de celle du test d’installation",
  );
  assert.equal(audit.eligible, true);
  assert.ok(eligible(audit.images), "Analyse incomplète ou bloquante");
  checkApplicationVersion(JSON.parse(sbom), version);
  const commit = exec("git", "rev-parse", "HEAD");
  if (process.env.GITHUB_SHA) assert.equal(process.env.GITHUB_SHA, commit);
  if (process.env.GITHUB_REF_TYPE === "tag") {
    assert.equal(process.env.GITHUB_REF_NAME, "v" + version);
  }
  assert.equal(audit.images.runtime.id, dockerId);
  assert.equal(
    exec("docker", "image", "inspect", "--format", "{{.Id}}", image),
    dockerId,
  );
  const images = [
    ...new Set(
      [
        "Dockerfile",
        ...["clamav", "caddy", "euro-office"].map(
          (n) => "deploy/images/" + n + "/Dockerfile",
        ),
      ].flatMap(
        (file) => read(file).match(/[a-z0-9.\/:-]+@sha256:[a-f0-9]{64}/g) ?? [],
      ),
    ),
  ];
  assert.ok(images.length >= 6);
  for (const name of ["caddy", "clamav", "euro-office"]) {
    assert.ok(images.includes(audit.images[name].reference));
  }
  mkdirSync(out, { mode: 0o700 });
  const write = (name, data) =>
    writeFileSync(join(out, name), data, { flag: "wx", mode: 0o600 });
  write("runtime.spdx.json", sbom);
  write(
    "build.json",
    JSON.stringify(
      { commit, version, dockerId, images, native, audit },
      null,
      2,
    ) + "\n",
  );
  const root = "peritumia-" + version;
  const archive = root + "-source.tar.gz";
  const [command, ...args] = archiveArgs(commit, version);
  exec(
    "git",
    command,
    "--format=tar.gz",
    "--output=" + join(out, archive),
    ...args,
  );
  const inventory = exec("tar", "tzf", join(out, archive)).split("\n");
  for (const file of [
    "LISEZ-MOI.txt",
    "docs/beta7.md",
    "docs/beta8.md",
    "docs/beta9.md",
    "docs/beta10.md",
    "docs/beta11.md",
    "docs/rc1.md",
    "docs/rc2.md",
    "docs/rc3.md",
    "docs/rc4.md",
    "docs/rc5.md",
    "docs/connexions-ia.md",
    "docs/recette-prompt-cabinet.md",
    "docs/recette-rc1.md",
    "docs/recette-rc2.md",
    "docs/recette-rc3.md",
    "docs/recette-rc4.md",
    "docs/recette-rc5.md",
    "docs/cabinet.md",
    "docs/import-et-commentaires.md",
    "docs/analyse-dossier.md",
    "docs/parcours-cabinet.md",
    "docs/docker-hub.md",
    "docs/legal/revue-exemples.md",
    "docs/legal/revue-beta11.md",
    "docs/legal/suivi-beta11.md",
    "docs/legal/revue-globale.md",
    "scripts/application-sources.txt",
    "scripts/bundle-sources.mjs",
    "docs/security/images.md",
    "scripts/install-image-tools.sh",
    "scripts/probe-databases.cjs",
    "scripts/build-sqlcipher.mjs",
    "third-party/patches/sqlite-fts5.patch",
    "scripts/peritumia.sh",
    "scripts/backup-cabinet.mjs",
    "scripts/release-evidence.mjs",
    "scripts/verify-release.mjs",
    "scripts/test-upgrade.mjs",
    "scripts/upgrade-dependencies.mjs",
    "tests/helpers/upgrade-offline.mjs",
    "scripts/audit-images.mjs",
    "scripts/image-policy.mjs",
    "scripts/check-image-components.mjs",
    "scripts/image-vex.mjs",
    "scripts/image-sources.mjs",
    "scripts/office-inventory.mjs",
    "scripts/pg-files.mjs",
    "scripts/rabbit-inventory.mjs",
    "scripts/validate-vex.mjs",
    "compose.docker-hub.yaml",
    "compose.isolation.yaml",
    "deploy/clamd.conf",
    "deploy/images/caddy/Dockerfile",
    "deploy/images/clamav/Dockerfile",
    "deploy/images/clamav/build-openssl.sh",
    "deploy/images/clamav/check-signatures.sh",
    "deploy/images/clamav/fetch-sources.sh",
    "deploy/images/clamav/install-openssl.sh",
    "deploy/images/clamav/minimal-rootfs.sh",
    "deploy/images/clamav/vendor.py",
    "scripts/image-fixes.mjs",
    "scripts/image-fixes.json",
    "deploy/images/euro-office/Dockerfile",
    "deploy/images/euro-office/nginx.conf",
    "deploy/images/euro-office/session.c",
    "deploy/images/euro-office/setup.sh",
    "deploy/images/euro-office/start.sh",
    "deploy/images/runtime/wolfi.sh",
    "legi/README.md",
  ])
    assert.ok(inventory.includes(root + "/" + file), "Missing " + file);
  for (const file of inventory)
    assert.doesNotMatch(
      file,
      /\/(?:\.env(?:\.(?!(?:[\w.]+\.)?example$).+)?$|\.data\/|legi\/global\/)|\.(?:key|ptbackup|sqlite)$/,
    );
  const checksum = (file) =>
    createHash("sha256")
      .update(readFileSync(join(out, file)))
      .digest("hex") +
    "  " +
    file +
    "\n";
  write(archive + ".sha256", checksum(archive));
  write(
    "SHA256SUMS",
    [archive, "runtime.spdx.json", "build.json"].map(checksum).join(""),
  );
  console.log("Artefacts prêts pour", commit);
}
