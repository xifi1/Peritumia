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

test("Node et Wolfi sont épinglés pour la compilation et le système minimal", () => {
  const dockerfile = readFileSync("Dockerfile", "utf8");
  const stages = dockerfile.split(/\r?\n/).filter((line) => /^\s*FROM\s/i.test(line));
  assert.equal(stages.length, 7);
  assert.match(stages[0], /^FROM node:24-trixie-slim@sha256:[a-f0-9]{64} AS base$/);
  assert.match(stages[1], /^FROM cgr\.dev\/chainguard\/wolfi-base@sha256:[a-f0-9]{64} AS wolfi$/);
  assert.deepEqual(stages.slice(2), [
    "FROM wolfi AS toolchain",
    "FROM toolchain AS build",
    "FROM toolchain AS notices",
    "FROM wolfi AS system",
    "FROM scratch AS runtime",
  ]);
  assert.match(dockerfile, /PERITUMIA_WOLFI=1/);
  assert.match(dockerfile, /COPY --from=base \/usr\/local\/bin\/node /);
});

test("Les images fournisseurs correspondent aux attestations et aux notices", () => {
  check(process.cwd());
});

test("ClamAV vérifie son archive et chacune des quatre dépendances Rust avant utilisation", (t) => {
  const script = readFileSync(
    "deploy/images/clamav/fetch-sources.sh",
    "utf8",
  ).replaceAll("\r\n", "\n");
  const files = [
    "clamav-1.5.5.tar.gz",
    "onenote_parser-1.1.1.crate",
    "uuid-1.23.1.crate",
    "sanitise-file-name-1.0.0.crate",
    "enum-primitive-derive-0.3.0.crate",
  ];
  // Exercise the real workflow with small offline fixtures. Fail if a
  // protocol is relaxed, a digest is ignored, or a corrupt file is promoted.
  const hash = (file: string) =>
    createHash("sha256").update(file).digest("hex");
  const body = script
    .replace("mkdir -p /src /crates", "mkdir -p src crates")
    .replace("cd /src", "cd src")
    .replace("cd /crates", "cd ../crates")
    .replace(/^sha=[a-f0-9]{64}$/m, "sha=" + hash(files[0]))
    .replace(
      /^[a-f0-9]{64}  (\S+\.crate)$/gm,
      (_, file: string) => hash(file) + "  " + file,
    );
  const dir = mkdtempSync(join(tmpdir(), "peritumia-clamav-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const exercise = (bad: string) => {
    const root = mkdtempSync(join(dir, "source-"));
    const result = () =>
      execFileSync(
        "sh",
        [
          "-c",
          `
    sha256sum() { shasum -a 256 "$@"; }
    curl() {
      case "$*" in
        *"--proto =https --proto-redir =https "*) ;;
        *) exit 20;;
      esac
      while test "$1" != --output; do shift; done
      file="\${2%.part}"
      case "$3" in
        "https://www.clamav.net/downloads/production/clamav-1.5.5.tar.gz") ;;
        "https://static.crates.io/crates/\${file%-[0-9]*}/$file") ;;
        *) exit 21;;
      esac
      if test "$BAD" = "$file"; then printf corrupt > "$2"
      else printf '%s' "$file" > "$2"; fi
    }
    ${body}`,
        ],
        {
          env: { PATH: process.env.PATH, BAD: bad },
          cwd: root,
          stdio: "pipe",
        },
      );
    const output = (file: string) =>
      join(root, file.endsWith(".crate") ? "crates" : "src", file);
    if (bad) {
      assert.throws(result, /Command failed/);
      assert.equal(existsSync(output(bad)), false);
    } else {
      result();
      for (const file of files)
        assert.equal(readFileSync(output(file), "utf8"), file);
    }
  };
  exercise("");
  for (const file of files) exercise(file);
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
    "deploy/images/clamav/fetch-sources.sh",
    "deploy/images/clamav/vendor.py",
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
  rejected(
    clamav,
    /FROM cgr\.dev\/\S+ AS builder/,
    "FROM wolfi:latest AS builder",
  );
  rejected(clamav, /FROM scratch AS runtime/, "FROM upstream AS runtime");
  rejected(clamav, /--from=upstream --chown=1000:1000/, "--from=builder");
  rejected(
    clamav,
    /--from=upstream \/usr\/share\/common-licenses\//,
    "--from=upstream /usr/bin/",
  );
  rejected(clamav, /CARGO_NET_OFFLINE=true/, "CARGO_NET_OFFLINE=false");
  rejected(clamav, /RUN --network=none cmake/, "RUN cmake");
  rejected(clamav, /[a-f0-9]{64}  Cargo\.lock/, "bad  Cargo.lock");
  rejected(clamav, /[a-f0-9]{64}  \/vendor\.py/, "bad  /vendor.py");
  rejected(
    clamav,
    /\/fetch-sources\.sh' \| sha256sum -c -/,
    "/fetch-sources.sh' | cat",
  );
  rejected(
    "deploy/images/clamav/fetch-sources.sh",
    /sha=[a-f0-9]{64}/,
    "sha=" + "a".repeat(64),
  );
  rejected(
    "deploy/images/clamav/fetch-sources.sh",
    /onenote_parser-1\.1\.1/,
    "onenote_parser-0.3.1",
  );
  rejected("deploy/images/clamav/vendor.py", /"=1\.1\.1"/, '"=0.3.1"');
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
