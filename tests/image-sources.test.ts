import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const script = resolve("scripts/image-sources.mjs");
const check = (cwd: string) =>
  execFileSync(process.execPath, [script], { cwd, stdio: "pipe" });

test("La construction et l’exécution utilisent des bases Debian compatibles et épinglées", () => {
  const stages = readFileSync("Dockerfile", "utf8")
    .split(/\r?\n/)
    .filter((line) => /^\s*FROM\s/i.test(line));
  assert.equal(stages.length, 3);
  assert.match(
    stages[0],
    /^FROM node:24-trixie-slim@sha256:[a-f0-9]{64} AS base$/,
  );
  assert.equal(stages[1], "FROM base AS build");
  assert.match(
    stages[2],
    /^FROM debian:trixie-slim@sha256:[a-f0-9]{64} AS runtime$/,
  );
});

test("Les images fournisseurs correspondent aux attestations et aux notices", () => {
  check(process.cwd());
});

test("Les profils Compose utilisent exclusivement les dérivés locaux attendus", () => {
  const service = (file: string, name: string, image: string) => {
    const blocks = readFileSync(file, "utf8")
      .replaceAll("\r\n", "\n")
      .split("\n  " + name + ":\n");
    assert.equal(blocks.length, 2, file + " / " + name);
    const body = blocks[1].split(/^ {0,2}\S/m, 1)[0].split("\n");
    assert.ok(
      body.includes(
        "    image: ${COMPOSE_PROJECT_NAME:-peritumia}-" + image + ":local",
      ),
    );
    assert.ok(body.includes("    pull_policy: never"));
    if (name === "scanner")
      assert.ok(!body.some((line) => line.startsWith("    build:")));
    else assert.ok(body.includes("    build: ./deploy/images/" + image));
  };
  const server = "compose.server.yaml";
  for (const file of ["compose.yaml", "compose.euro-office.yaml", server])
    service(file, "editor", "euro-office");
  service(server, "proxy", "caddy");
  service(server, "scanner", "clamav");
  service(server, "scanner-updates", "clamav");
});

test("Une mise à jour partielle ou sans empreinte est refusée", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-images-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of [
    "deploy/images/caddy/Dockerfile",
    "deploy/images/clamav/Dockerfile",
    "deploy/images/euro-office/Dockerfile",
    "third-party/euro-office-source.json",
    "THIRD_PARTY_NOTICES.md",
  ]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), readFileSync(file));
  }
  check(dir);
  const rejected = (file: string, search: RegExp, replacement: string) => {
    const target = join(dir, file);
    const original = readFileSync(target, "utf8");
    const changed = original.replace(search, replacement);
    assert.notEqual(changed, original);
    writeFileSync(target, changed);
    assert.throws(() => check(dir), /AssertionError/);
    writeFileSync(target, original);
  };
  rejected(
    "deploy/images/euro-office/Dockerfile",
    /documentserver:v9\.\d+\.\d+/,
    "documentserver:v9.0.0",
  );
  rejected(
    "deploy/images/clamav/Dockerfile",
    /clamav:1\.\d+\.\d+/,
    "clamav:latest",
  );
  const clamav = "deploy/images/clamav/Dockerfile";
  rejected(clamav, /FROM upstream AS build/, "FROM debian:latest AS build");
  rejected(clamav, /FROM upstream AS runtime/, "FROM build AS runtime");
  rejected(clamav, /ADD --checksum=sha256:[a-f0-9]{64}/, "ADD");
  rejected(
    "deploy/images/caddy/Dockerfile",
    /(caddy:\S+?)@sha256:[a-f0-9]{64}/,
    "$1",
  );
  rejected(
    "deploy/images/caddy/Dockerfile",
    /(golang:\S+?)@sha256:[a-f0-9]{64}/,
    "$1",
  );
  rejected(
    "third-party/euro-office-source.json",
    /"indexDigest": "sha256:/,
    '"indexDigest": "old:',
  );
  rejected(
    "third-party/euro-office-source.json",
    /"path": "core"/,
    '"path": "server"',
  );
  // The upstream build checks out two repositories separately from the tag.
  // Reject a substituted build commit, a changed Git reference or an extra override.
  const ledger = "third-party/euro-office-source.json";
  rejected(
    ledger,
    /("path": "dictionaries",\s*"commit": ")[a-f0-9]{40}/,
    "$1" + "f".repeat(40),
  );
  rejected(
    ledger,
    /("tagSubmoduleDifferences": \{\s*"dictionaries": ")[a-f0-9]{40}/,
    "$1" + "f".repeat(40),
  );
  rejected(
    ledger,
    /"tagSubmoduleDifferences": \{/,
    '"tagSubmoduleDifferences": {"core": "' + "f".repeat(40) + '",',
  );
  rejected("THIRD_PARTY_NOTICES.md", /Caddy 2\.\d+\.\d+/, "Caddy 2.0.0");
});
