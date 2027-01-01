import test from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sourceFile } from "./bundle-sources.mjs";

test("Les sources distribuées incluent les éléments de reconstruction et écartent les données de l’installation", () => {
  const root = realpathSync(".");
  const lines = readFileSync("scripts/application-sources.txt", "utf8")
    .trim()
    .split(/\r?\n/);
  const names = new Set(lines);
  assert.equal(names.size, lines.length);
  for (const name of names) {
    sourceFile(root, name);
    assert.doesNotMatch(
      name,
      /^(?:legi|output|releases|backups|\.data|\.git)\//,
    );
  }
  for (const name of [
    "Dockerfile",
    ".dockerignore",
    "scripts/application-sources.txt",
    ".env.server.example",
    "scripts/bundle-sources.mjs",
    "scripts/peritumia.sh",
    "scripts/build-sqlcipher.mjs",
    "third-party/patches/sqlite-fts5.patch",
    "compose.yaml",
    "compose.server.yaml",
    "docs/beta11.md",
    "docs/connexions-ia.md",
    "docs/docker-hub.md",
    "docs/installation.md",
    "docs/rc1.md",
    "docs/rc2.md",
    "docs/rc3.md",
    "docs/rc4.md",
    "docs/rc5.md",
    "docs/recette-prompt-cabinet.md",
    "docs/recette-rc1.md",
    "docs/recette-rc2.md",
    "docs/recette-rc3.md",
    "docs/recette-rc4.md",
    "docs/recette-rc5.md",
    "deploy/images/euro-office/Dockerfile",
    "deploy/images/euro-office/nginx.conf",
    "deploy/images/euro-office/session.c",
    "deploy/images/euro-office/setup.sh",
    "deploy/images/euro-office/start.sh",
    "LICENSE",
    "NOTICE",
    "package-lock.json",
    "server/index.ts",
    "src/App.tsx",
    "shared/legal-review.ts",
  ])
    assert.ok(names.has(name), name);
});

test("Docker sélectionne les guides, les fichiers Compose et de déploiement sans parcourir le corpus LEGI", () => {
  const rules = readFileSync(".dockerignore", "utf8").split(/\r?\n/);
  for (const rule of rules.filter((line) => line.startsWith("!")))
    assert.doesNotMatch(rule.split("/")[0], /[*?\[]/, rule);
  const files = readFileSync("scripts/application-sources.txt", "utf8")
    .split(/\r?\n/)
    .filter((name) => /^(compose[.]|deploy\/|docs\/)/.test(name));
  assert.deepEqual(
    rules
      .filter((line) => /^!(compose[.]|deploy\/.+|docs\/.+)/.test(line))
      .sort(),
    files.map((name) => "!" + name).sort(),
  );
});

test("L’archive refuse les liens et les secrets, même s’ils ont été ajoutés à la liste", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pt-source-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "private.ts"), "fictif");
  symlinkSync(join(root, "private.ts"), join(root, "link.ts"));
  writeFileSync(join(root, ".env.server.example"), "SMTP_PASSWORD=fictif");
  for (const name of [
    "link.ts",
    ".env.server.example",
    ".env",
    ".env.docker",
    "x.key",
    "x.sqlite",
    "x.ptbackup",
    "../src/a.ts",
    "/etc/passwd",
    "src/../private.ts",
  ])
    assert.throws(() => sourceFile(root, name));
});
