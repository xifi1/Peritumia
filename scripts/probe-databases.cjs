// Supplied via node --import tsx -e to the tested image. Only /tmp is
// writable. No cabinet data, index, credentials or configuration are mounted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomBytes } = require("node:crypto");
const { tmpdir } = require("node:os");

for (const tool of ["npm", "npx", "corepack", "yarn", "yarnpkg"]) {
  for (const dir of process.env.PATH.split(":")) {
    if (fs.existsSync(path.join(dir, tool))) throw Error("Unexpected " + tool);
  }
}

const appVersion = require("./package.json").version;
const previous = appVersion === "0.1.0-rc.4";
const binding = path.resolve(
  "node_modules/better-sqlite3/build/Release",
  "peritumia-sqlcipher-" +
    (previous ? "" : "r2-") +
    process.versions.modules +
    ".node",
);
const digest = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const probe = (engine) =>
  engine
    .prepare(
      "SELECT sqlite_version() AS version, sqlite_compileoption_used('ENABLE_FTS5') AS fts5",
    )
    .get();
const dir = fs.mkdtempSync(path.join(tmpdir(), "peritumia-probe-"));
const index = path.join(dir, "legi.sqlite");
const sqlite = { node: process.versions.sqlite };
const openssl = { node: process.versions.openssl };
let legiBindingSha256, version;
try {
  // Open LEGI *before* the cabinet so a native module loaded only for the
  // cabinet cannot pass as evidence for the search engine.
  const {
    openLegiDatabase,
    createLegiSchema,
  } = require("./server/legi-index.ts");
  const writer = openLegiDatabase(index, "build");
  try {
    createLegiSchema(writer);
  } finally {
    writer.close();
  }
  const reader = openLegiDatabase(index, "read");
  try {
    sqlite.legi = probe(reader);
    assert.equal(reader.prepare("PRAGMA query_only").get().query_only, 1);
    assert.equal(
      reader.prepare("PRAGMA trusted_schema").get().trusted_schema,
      0,
    );
    if (!previous) {
      assert.equal(
        reader.prepare("PRAGMA cipher_version").get()?.cipher_version,
        "4.22.0 community",
        "La recherche LEGI doit utiliser le module SQLCipher corrigé",
      );
      assert.ok(require.cache[binding], "Module LEGI inattendu");
      legiBindingSha256 = digest(binding);
    }
  } finally {
    reader.close();
  }

  const { openDatabase } = require("./server/database.mjs");
  const db = openDatabase(path.join(dir, "cabinet.sqlite"), randomBytes(32), {
    create: true,
  });
  try {
    assert.ok(require.cache[binding], "Module du cabinet inattendu");
    sqlite.cabinet = probe(db);
    version = db.pragma("cipher_version", { simple: true }).split(" ")[0];
    openssl.cabinet = db.pragma("cipher_provider_version", { simple: true });
  } finally {
    db.close();
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(
  JSON.stringify({
    appVersion,
    version,
    sqlite,
    openssl,
    sha256: digest(binding),
    legiBindingSha256,
    fts5PatchSha256: previous
      ? undefined
      : digest("third-party/patches/sqlite-fts5.patch"),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  }),
);
