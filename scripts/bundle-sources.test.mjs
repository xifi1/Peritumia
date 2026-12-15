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
    "compose.yaml",
    "compose.server.yaml",
    "docs/beta11.md",
    "docs/docker-hub.md",
    "docs/installation.md",
    "deploy/images/euro-office/Dockerfile",
    "LICENSE",
    "NOTICE",
    "package-lock.json",
    "server/index.ts",
    "src/App.tsx",
    "shared/legal-review.ts",
  ])
    assert.ok(names.has(name), name);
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
