import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  existsSync,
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
  assert.equal(stages.length, 5);
  assert.match(
    stages[0],
    /^FROM node:24-trixie-slim@sha256:[a-f0-9]{64} AS base$/,
  );
  assert.equal(stages[1], "FROM base AS build");
  assert.match(
    stages[2],
    /^FROM debian:trixie-slim@sha256:[a-f0-9]{64} AS ssl$/,
  );
  assert.equal(stages[3], stages[2].replace(/ AS ssl$/, " AS system"));
  assert.equal(stages[4], "FROM scratch AS runtime");
  assert.ok(
    readFileSync("deploy/images/clamav/Dockerfile", "utf8")
      .split(/\r?\n/)
      .includes(stages[2]),
  );
});

test("Les images fournisseurs correspondent aux attestations et aux notices", () => {
  check(process.cwd());
});

test("ClamAV ne retient que les sources Ubuntu dont l’empreinte est conforme, même en cas de repli", (t) => {
  const file = readFileSync("deploy/images/clamav/Dockerfile", "utf8");
  const block = file
    .replaceAll("\r\n", "\n")
    .split("RUN <<'NOBLE'\n")[1]
    .split("\nNOBLE\n")[0];
  const hash = createHash("sha256").update("archive").digest("hex");
  const dir = mkdtempSync(join(tmpdir(), "peritumia-xml-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Simulate a failed transfer, a corrupt response, then the pinned content.
  const script = `
curl() {
  for url do :; done
  case "$url" in
    https://archive.ubuntu.com/*) printf archive; return 22 ;;
    https://security.ubuntu.com/*) printf invalid ;;
    https://snapshot.ubuntu.com/*) printf %s "$LAST" ;;
    *) return 1 ;;
  esac
}
${block.replace(/^sha=[a-f0-9]{64}$/m, "sha=" + hash)}`;
  const run = (last: string) =>
    execFileSync("sh", ["-c", script], {
      cwd: dir,
      env: { PATH: process.env.PATH, LAST: last },
      stdio: "pipe",
    });
  const archive = join(dir, "noble.tar.xz");
  assert.throws(() => run("invalid"));
  assert.equal(existsSync(archive), false);
  run("archive");
  assert.equal(readFileSync(archive, "utf8"), "archive");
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

test("Les quatre archives Debian de curl exigent une empreinte vérifiée, même sur le miroir de secours", (t) => {
  const fetch = readFileSync("deploy/images/clamav/Dockerfile", "utf8")
    .replaceAll("\r\n", "\n")
    .split("RUN <<'CURL_SOURCE'\n")[1]
    .split("\ndpkg-source -x ")[0];
  const files = fetch
    .split("done <<'SOURCES'\n")[1]
    .split("\nSOURCES")[0]
    .split("\n")
    .map((line) => line.split(" ")[0]);
  assert.equal(files.length, 4);
  const digest = createHash("sha256").update("verified").digest("hex");
  const script = `
curl() {
  while [ "$1" != "-o" ]; do shift; done
  case "$3" in
    https://deb.debian.org/*) printf corrupt > "$2" ;;
    https://snapshot.debian.org/*)
      if [ "$2" = "$BAD.part" ]; then printf invalid > "$2"
      else printf verified > "$2"; fi ;;
    *) return 1 ;;
  esac
}
${fetch.replace(/ [a-f0-9]{64} /g, " " + digest + " ")}
`;
  const run = (bad = "") => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-curl-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    // If both mirrors fail, a stale non-empty file must not count as a success.
    if (bad) writeFileSync(join(dir, bad), "stale");
    execFileSync("sh", ["-c", script], {
      cwd: dir,
      env: { PATH: process.env.PATH, BAD: bad },
      stdio: "pipe",
    });
    for (const file of files)
      assert.equal(readFileSync(join(dir, file), "utf8"), "verified");
  };
  run();
  for (const file of files) assert.throws(() => run(file), /Command failed/);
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
  rejected(clamav, /FROM upstream AS system/, "FROM build AS system");
  rejected(clamav, /FROM scratch AS runtime/, "FROM upstream AS runtime");
  rejected(clamav, /FROM debian:trixie-slim@\S+/, "FROM debian:latest");
  rejected(clamav, /^sha=[a-f0-9]{64}$/m, "sha=");
  rejected(
    clamav,
    /noble\.tar\.xz\.part" \| sha256sum -c -; then/,
    'noble.tar.xz.part" | cat; then',
  );
  rejected(
    clamav,
    /\$file\.part" \| sha256sum -c -; then/,
    '$file.part" | cat; then',
  );
  rejected(clamav, /\.dsc [a-f0-9]{64} /, ".dsc ");
  rejected(clamav, /\.orig\.tar\.gz\.asc /, ".orig.tar.gz ");
  rejected(
    clamav,
    /dpkg-source -x curl_\S+/,
    "dpkg-source -x curl_4.2.0-1.dsc",
  );
  const proxy = "deploy/images/caddy/Dockerfile";
  rejected(proxy, /FROM scratch AS runtime/, "FROM upstream AS runtime");
  rejected(proxy, /CGO_ENABLED=0/, "CGO_ENABLED=1");
  rejected(proxy, /CADDY_VERSION=v[\d.]+/, "CADDY_VERSION=v2.0.0");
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

test("OpenSSL exige les quatre sources Debian et les deux correctifs officiels intacts", (t) => {
  const script = readFileSync(
    "deploy/images/clamav/build-openssl.sh",
    "utf8",
  ).replaceAll("\r\n", "\n");
  const section = /\n(    while read -r sha file; do[\s\S]+?\nPATCHES)\n}/.exec(
    script,
  );
  assert.ok(section);
  const files: string[] = [];
  const block = section[1].replace(
    /^[a-f0-9]{64} (?:([a-f0-9]{40}) )?(\S+)$/gm,
    (_, commit: string | undefined, file: string) => {
      files.push(file);
      const content = commit ? "From " + commit + " verified" : file;
      const hash = createHash("sha256").update(content).digest("hex");
      return hash + " " + (commit ? commit + " " : "") + file;
    },
  );
  assert.equal(files.length, 6);
  assert.deepEqual(files.slice(-2), [
    "CVE-2026-120664.patch",
    "CVE-2026-72896.patch",
  ]);
  const dir = mkdtempSync(join(tmpdir(), "peritumia-openssl-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Exercise the real read loops without invoking apt or the network.
  const run = (bad: string) =>
    execFileSync(
      "sh",
      [
        "-ec",
        `
    curl() {
      if test "$file" = "$BAD"; then printf corrupt > "$file"
      elif test -n "\${commit:-}"; then printf 'From %s verified' "$commit" > "$file"
      else printf '%s' "$file" > "$file"; fi
    }
    sha256sum() { shasum -a 256 "$@"; }
    ${block}
  `,
      ],
      { cwd: dir, env: { PATH: process.env.PATH, BAD: bad }, stdio: "pipe" },
    );
  run("");
  for (const file of files) assert.throws(() => run(file), /Command failed/);
});
