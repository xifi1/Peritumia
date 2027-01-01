// Scan the same native module that was exercised by the installation tests.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

export function inspectRuntime(image, sbom) {
  assert.match(sbom.spdxVersion, /^SPDX-2\.[23]$/);
  const dependency = (s) => sbom.packages.find(({ name }) => name === s);
  for (const name of [
    "better-sqlite3",
    "express",
    "libssl3t64",
    "tesseract-ocr-fra",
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
      dockerId,
      "node",
      "-e",
      [
        "const fs=require('node:fs');",
        "for(const tool of ['npm','npx','corepack','yarn','yarnpkg'])for(const dir of process.env.PATH.split(':'))if(fs.existsSync(dir+'/'+tool))throw Error('Unexpected '+tool);",
        "const binding='./node_modules/better-sqlite3/build/Release/peritumia-sqlcipher-'+process.versions.modules+'.node';",
        "const db=require('better-sqlite3')(':memory:',{nativeBinding:require('node:path').resolve(binding)});",
        "const sha256=require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(binding)).digest('hex');",
        "const legi=new (require('node:sqlite').DatabaseSync)(':memory:');",
        "const probe=engine=>engine.prepare(\"SELECT sqlite_version() AS version, sqlite_compileoption_used('ENABLE_FTS5') AS fts5\").get();",
        "const sqlite={cabinet:probe(db),legi:probe(legi)};",
        "const appVersion=require('./package.json').version;",
        "console.log(JSON.stringify({appVersion,version:db.pragma('cipher_version',{simple:true}).split(' ')[0],sqlite,sha256,node:process.version,platform:process.platform,arch:process.arch}));",
        "db.close();legi.close();",
      ].join(""),
    ),
  );
  // A standalone audit may inspect an older image than the checkout.
  checkApplicationVersion(sbom, appVersion);
  const sqlSource = read("scripts/build-sqlcipher.mjs");
  assert.match(native.version, /^\d+\.\d+\.\d+$/);
  checkDatabaseEngines(native);
  assert.ok(sqlSource.includes('const version = "' + native.version + '"'));
  const digest = sqlSource.match(/const digest =\s*"([a-f0-9]{64})"/)[1];
  const sql = "SPDXRef-Peritumia-SQLCipher";
  sbom.packages.push({
    SPDXID: sql,
    name: "sqlcipher",
    versionInfo: native.version,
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
  sbom.relationships.push({
    spdxElementId: dependency("better-sqlite3").SPDXID,
    relationshipType: "STATIC_LINK",
    relatedSpdxElement: sql,
  });

  return { dockerId, native };
}

export function checkDatabaseEngines(native) {
  assert.equal(native.version, "4.22.0", "Version SQLCipher inattendue");
  assert.deepEqual(
    native.sqlite?.cabinet,
    { version: "3.55.0", fts5: 1 },
    "SQLite du cabinet non conforme",
  );
  assert.equal(native.sqlite?.legi?.fts5, 1, "FTS5 absent de SQLite pour LEGI");
  assert.match(native.sqlite.legi.version, /^3\.\d+\.\d+$/);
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
  checkApplicationVersion(JSON.parse(sbom), version);
  const commit = exec("git", "rev-parse", "HEAD");
  if (process.env.GITHUB_SHA) assert.equal(process.env.GITHUB_SHA, commit);
  if (process.env.GITHUB_REF_TYPE === "tag") {
    assert.equal(process.env.GITHUB_REF_NAME, "v" + version);
  }
  assert.equal(audit.eligible, true);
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
    "scripts/peritumia.sh",
    "scripts/backup-cabinet.mjs",
    "scripts/release-evidence.mjs",
    "scripts/verify-release.mjs",
    "scripts/test-upgrade.mjs",
    "scripts/upgrade-dependencies.mjs",
    "tests/helpers/upgrade-offline.mjs",
    "scripts/audit-images.mjs",
    "scripts/check-image-components.mjs",
    "scripts/image-vex.mjs",
    "scripts/image-sources.mjs",
    "scripts/validate-vex.mjs",
    "compose.docker-hub.yaml",
    "compose.isolation.yaml",
    "deploy/clamd.conf",
    "deploy/images/caddy/Dockerfile",
    "deploy/images/clamav/Dockerfile",
    "deploy/images/clamav/check-signatures.sh",
    "deploy/images/euro-office/Dockerfile",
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
