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
// SQLite's FTS5 fixes from 2026-12-15 to 2026-12-18. Drop these
// backports and change the binding revision when updating SQLCipher.
const patch = resolve(
  import.meta.dirname,
  "../third-party/patches/sqlite-fts5.patch",
);
const patchDigest =
  "12dfa206018f0ca3da2b20fe7ee121046d669f6e5990d328923bfc61d23a89f0";
const sha256 = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
if (sha256(patch) !== patchDigest)
  throw new Error("Empreinte invalide des correctifs SQLite FTS5.");
const driver = dirname(
  createRequire(import.meta.url).resolve("better-sqlite3/package.json"),
);
const out = join(driver, "build/Release");
const binding = join(
  out,
  "peritumia-sqlcipher-r2-" + process.versions.modules + ".node",
);
const darwin = process.platform === "darwin";
const wolfi =
  process.platform === "linux" && process.env.PERITUMIA_WOLFI === "1";

function check(nativeBinding) {
  const db = new Database(":memory:", { nativeBinding });
  try {
    if (wolfi) {
      db.pragma("key = 'build-time in-memory test'");
      if (
        !/^OpenSSL 4\.0\.5\b/.test(
          db.pragma("cipher_provider_version", { simple: true }),
        )
      )
        throw new Error("Fournisseur OpenSSL inattendu pour SQLCipher.");
    }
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
    // A cached r1 build has the same SQLite version. r2 passes a typed
    // pointer to auxiliary functions and no longer exposes an integer in SQL.
    db.exec(
      "CREATE VIRTUAL TABLE docs USING fts5(title); INSERT INTO docs VALUES ('recette')",
    );
    if (
      !db
        .prepare(
          "SELECT typeof(docs)='null' AND bm25(docs)<0 AS ok FROM docs WHERE docs MATCH 'recette'",
        )
        .get()?.ok
    )
      throw new Error("Révision FTS5 inattendue.");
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
  if (sha256(archive) !== digest)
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
  run("patch", ["-f", "-F", "0", "-p1", "-i", patch]);
  for (const [file, expected] of Object.entries({
    "fts5Int.h":
      "feec7cac35969e1614c154f71865b5206efe804c9932aa573240e16a495bd21c",
    "fts5_buffer.c":
      "9179e2f6e9b2faf3466c072e9f83da0f68811a21e05fb0d503c4b617bf10eb75",
    "fts5_config.c":
      "5af01ac83d1eccb04bab4713b7fbdcaebf1349f50245e9b632051defc6dcb049",
    "fts5_expr.c":
      "e73efb77ceedeecb251067e643e78bafd974f9f7e3045e2887e0061d1030cf26",
    "fts5_main.c":
      "488ea0e9a1e50344071db20abd9866b671b9d1ef151b5903c343400e2efd77ff",
    "fts5_index.c":
      "47ddfb98f4af7e8a0bd663ba202f6a1e50037813c0739e50448f87dcf9f4880f",
  })) {
    if (sha256(join(source, "ext/fts5", file)) !== expected)
      throw new Error("Source SQLite FTS5 non conforme après correction.");
  }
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
    "-I" +
      dirname(
        createRequire(join(driver, "package.json")).resolve(
          "node-addon-api/package.json",
        ),
      ),
    "-DNAPI_VERSION=10",
    "-DNAPI_DISABLE_CPP_EXCEPTIONS",
    "-DNODE_API_SWALLOW_UNTHROWABLE_EXCEPTIONS",
    "-DNODE_GYP_MODULE_NAME=better_sqlite3",
    "-DBUILDING_NODE_EXTENSION",
    "-DNDEBUG",
    join(driver, "src/better_sqlite3.cpp"),
    "cipher.o",
    ...(darwin ? [] : ["-ldl"]),
    // Node exports its own OpenSSL symbols. Bind the Wolfi provider locally
    // and keep it private to the SQLCipher addon.
    ...(wolfi
      ? [
          "-Wl,--exclude-libs=libcrypto.a",
          "/usr/lib/libcrypto.a",
          "-l:libbrotlienc.so.1",
          "-l:libbrotlidec.so.1",
        ]
      : libs),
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
