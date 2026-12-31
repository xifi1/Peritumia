// Use a dedicated binding. The prebuilt better-sqlite3 module links ordinary SQLite.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";

const version = "4.22.0";
const digest =
  "da37fa00352b7f95fbea49edbe564bceb6279ba780fe011caf6c3bf4d9807089";
const driver = dirname(
  createRequire(import.meta.url).resolve("better-sqlite3/package.json"),
);
const out = join(driver, "build/Release");
const binding = join(
  out,
  "peritumia-sqlcipher-" + process.versions.modules + ".node",
);
const darwin = process.platform === "darwin";

function check(nativeBinding) {
  const db = new Database(":memory:", { nativeBinding });
  try {
    if (
      db.pragma("cipher_version", { simple: true }) !==
        version + " community" ||
      !db
        .prepare(
          "SELECT sqlite_version()='3.55.0' AND sqlite_compileoption_used('TEMP_STORE=3') AND sqlite_compileoption_used('ENABLE_FTS5') AS ok",
        )
        .get().ok
    )
      throw new Error("Compilation SQLCipher non conforme.");
  } finally {
    db.close();
  }
}

function build(work) {
  const headers = [
    process.env.NODE_HEADERS,
    resolve(dirname(process.execPath), "../include/node"),
    join(
      homedir(),
      "Library/Caches/node-gyp",
      process.versions.node,
      "include/node",
    ),
    join(homedir(), ".cache/node-gyp", process.versions.node, "include/node"),
  ].find((dir) => dir && existsSync(join(dir, "node.h")));
  if (!headers)
    throw new Error(
      "Indiquez dans NODE_HEADERS le dossier contenant node.h pour cette version de Node.",
    );
  const openssl =
    process.env.OPENSSL_PREFIX ||
    (darwin
      ? process.arch === "arm64"
        ? "/opt/homebrew/opt/openssl@3"
        : "/usr/local/opt/openssl@3"
      : "/usr");
  const source = join(work, "sqlcipher-" + version);
  const archive = join(work, "source.tar.gz");
  if (process.env.PERITUMIA_SQLCIPHER_ARCHIVE) {
    copyFileSync(process.env.PERITUMIA_SQLCIPHER_ARCHIVE, archive);
  } else {
    execFileSync(
      "curl",
      [
        "-q",
        "--proto",
        "=https",
        "--retry",
        "3",
        "--max-time",
        "180",
        "-fsSL",
        "https://codeload.github.com/sqlcipher/sqlcipher/tar.gz/refs/tags/v" +
          version,
        "-o",
        archive,
      ],
      { stdio: "inherit" },
    );
  }
  if (
    createHash("sha256").update(readFileSync(archive)).digest("hex") !== digest
  )
    throw new Error(
      "Empreinte invalide de l’archive SQLCipher. Compilation annulée.",
    );
  execFileSync("tar", ["-xzf", archive, "-C", work]);
  const flags = [
    "-DSQLITE_HAS_CODEC",
    "-DSQLITE_EXTRA_INIT=sqlcipher_extra_init",
    "-DSQLITE_EXTRA_SHUTDOWN=sqlcipher_extra_shutdown",
    "-DSQLITE_TEMP_STORE=3",
    "-DSQLITE_THREADSAFE=1",
    "-DSQLITE_USE_URI=1",
    "-DSQLITE_ENABLE_COLUMN_METADATA",
    "-DSQLITE_ENABLE_FTS5",
  ];
  const libs = ["-L" + join(openssl, "lib"), "-lcrypto"];
  const run = (cmd, args) =>
    execFileSync(cmd, args, {
      cwd: source,
      stdio: ["ignore", "ignore", "inherit"],
    });
  run("./configure", [
    "--with-tempstore=always",
    "--enable-fts5",
    "CFLAGS=" + flags.join(" ") + " -I" + join(openssl, "include"),
    "LDFLAGS=" + libs.join(" "),
  ]);
  run("make", ["-j2", "sqlite3.c"]);
  run("cc", [
    "-fPIC",
    "-fvisibility=hidden",
    "-O2",
    "-c",
    "sqlite3.c",
    "-o",
    "cipher.o",
    ...flags,
    "-I" + join(openssl, "include"),
  ]);
  // Only expose sqlite3.h on the include path. On a case-insensitive volume,
  // the SQLCipher VERSION file shadows the C++ standard header <version>.
  copyFileSync(join(source, "sqlite3.h"), join(work, "sqlite3.h"));
  const target = join(work, "peritumia.node");
  run("c++", [
    "-std=c++20",
    "-O2",
    "-fPIC",
    "-fvisibility=hidden",
    ...(darwin
      ? ["-bundle", "-Wl,-undefined,dynamic_lookup"]
      : ["-shared", "-Wl,-Bsymbolic"]),
    "-I" + headers,
    "-I" + work,
    "-DNODE_GYP_MODULE_NAME=better_sqlite3",
    "-DBUILDING_NODE_EXTENSION",
    "-DNDEBUG",
    join(driver, "src/better_sqlite3.cpp"),
    "cipher.o",
    ...libs,
    "-o",
    target,
  ]);
  check(target);
  renameSync(target, binding);
}

if (!darwin && process.platform !== "linux") {
  throw new Error(
    "Compilez SQLCipher sous macOS ou Linux, ou utilisez Docker sous WSL2.",
  );
}
// A Node ABI can outlive a SQLCipher upgrade. Build into a distinct file
// and replace the old module only after the new one has passed its checks.
let rebuild = process.argv.includes("--force") || !existsSync(binding);
if (!rebuild) {
  try {
    check(binding);
  } catch {
    rebuild = true;
  }
}
if (rebuild) {
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(out, ".build-"));
  try {
    build(work);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
console.log(
  "SQLCipher",
  version,
  "·",
  process.platform,
  process.arch,
  process.version,
);
