// Private application data only. The optional public LEGI corpus stays on node:sqlite.
import Database from "better-sqlite3";
import { closeSync, existsSync, lstatSync, openSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const nativeBinding = join(
  dirname(
    createRequire(import.meta.url).resolve("better-sqlite3/package.json"),
  ),
  "build/Release/peritumia-sqlcipher-" + process.versions.modules + ".node",
);

function rawKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw new Error("Clé SQLCipher absente ou invalide.");
  return "x'" + key.toString("hex") + "'";
}

function existingFile(path, pageSize = 4096) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  // SQLite can treat a one-byte file as empty. A truncated page must never
  // be accepted as a fresh database. Legacy SQLite pages start at 512 bytes.
  if (
    !stat?.isFile() ||
    stat.nlink !== 1 ||
    !stat.size ||
    stat.size % pageSize !== 0
  )
    throw new Error("Base absente, vide ou irrégulière.");
}

// A creation is exclusive. Never turn a lost or corrupted database into a new account.
export function openDatabase(
  path,
  key,
  { readOnly = false, create = false } = {},
) {
  const secret = rawKey(key);
  const file = resolve(path);
  if (!existsSync(nativeBinding))
    throw new Error(
      "Module SQLCipher absent. Exécutez npm run db:build avec cette version de Node.js.",
    );
  if (file !== file.trim() || (readOnly && create))
    throw new Error("Ouverture de base invalide.");
  if (create) {
    for (const suffix of ["-wal", "-shm", "-journal"])
      if (lstatSync(file + suffix, { throwIfNoEntry: false }))
        throw new Error("Journaux SQLite présents à destination.");
    closeSync(openSync(file, "wx", 0o600));
  } else existingFile(file);
  let db;
  try {
    db = new Database(file, {
      nativeBinding,
      readonly: readOnly,
      fileMustExist: true,
    });
    // SQLCipher requires keying before any access to the schema. Ordinary SQLite
    // silently accepts unknown PRAGMAs, so check both engine and compilation.
    db.pragma('key = "' + secret + '"');
    if (
      db.pragma("cipher_version", { simple: true }) !== "4.22.0 community" ||
      !db
        .prepare(
          "SELECT sqlite_version()='3.55.0' AND sqlite_compileoption_used('TEMP_STORE=3') AND sqlite_compileoption_used('ENABLE_FTS5') AS ok",
        )
        .get().ok
    )
      throw new Error("Moteur SQLCipher non conforme.");
    db.exec("PRAGMA trusted_schema = OFF; PRAGMA foreign_keys = ON");
    db.prepare("SELECT count(*) FROM sqlite_schema").get();
    if (create) db.pragma("user_version = 0"); // Write the encrypted first page now.
    Object.defineProperties(db, {
      isTransaction: { get: () => db.inTransaction },
      isOpen: { get: () => db.open },
    });
    return db;
  } catch {
    db?.close();
    if (create) rmSync(file, { force: true });
    // Never propagate an exception containing a SQL statement with key material.
    throw new Error(
      "Échec d’ouverture de la base SQLCipher. Vérifiez le moteur, la clé et l’intégrité du fichier.",
    );
  }
}

function verify(db, schema, encrypted) {
  const check = db.pragma(schema + ".integrity_check");
  if (
    check.length !== 1 ||
    check[0].integrity_check !== "ok" ||
    db.pragma(schema + ".foreign_key_check").length ||
    (encrypted && db.pragma(schema + ".cipher_integrity_check").length)
  )
    throw new Error("Échec du contrôle d’intégrité de la base.");
}

function compareData(db) {
  const catalog = (schema) =>
    db
      .prepare(
        "SELECT type,name,tbl_name,sql FROM " +
          schema +
          ".sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY type,name",
      )
      .all();
  const objects = catalog("previous");
  if (!isDeepStrictEqual(objects, catalog("main")))
    throw new Error("Schéma incomplet après migration.");
  for (const { type, name } of objects) {
    if (type !== "table") continue;
    // Application tables use rowid, including for document history. Compare
    // both row order and values, streaming one row from each database at a time.
    const table = '"' + name.replaceAll('"', '""') + '"';
    const rows = (schema) =>
      db
        .prepare(
          "SELECT rowid, * FROM " + schema + "." + table + " ORDER BY rowid",
        )
        .raw()
        .safeIntegers()
        .iterate();
    const copied = rows("main");
    try {
      for (const row of rows("previous"))
        if (!isDeepStrictEqual(row, copied.next().value))
          throw new Error("Écart de données après migration.");
      if (!copied.next().done)
        throw new Error("Données supplémentaires après migration.");
    } finally {
      copied.return();
    }
  }
}

// Run offline to keep the snapshot stable. Only an explicit null source key
// authorises a plaintext import. The destination is always encrypted.
export function exportDatabase(sourcePath, sourceKey, targetPath, targetKey) {
  const source = resolve(sourcePath);
  const target = resolve(targetPath);
  const sourceSecret = sourceKey === null ? "" : rawKey(sourceKey);
  existingFile(source, sourceKey === null ? 512 : 4096);
  const db = openDatabase(target, targetKey, { create: true });
  try {
    try {
      // Read-only URI support is enabled in the native build. Parameters also
      // keep the key and filesystem paths out of SQL text and diagnostics.
      db.prepare("ATTACH DATABASE ? AS previous KEY ?").run(
        pathToFileURL(source).href + "?mode=ro",
        sourceSecret,
      );
      verify(db, "previous", sourceKey !== null);
      db.pragma("foreign_keys = OFF");
      const autoVacuum = db.pragma("previous.auto_vacuum", { simple: true });
      if (autoVacuum !== db.pragma("auto_vacuum", { simple: true })) {
        db.pragma("auto_vacuum = " + autoVacuum);
        db.exec("VACUUM main");
      }
      db.transaction(() => {
        db.prepare("SELECT sqlcipher_export('main','previous')").get();
        for (const setting of ["application_id", "user_version"])
          db.pragma(
            setting +
              " = " +
              db.pragma("previous." + setting, { simple: true }),
          );
        compareData(db);
      })();
    } finally {
      db.close();
    }
    const check = openDatabase(target, targetKey, { readOnly: true });
    try {
      verify(check, "main", true);
    } finally {
      check.close();
    }
  } catch (error) {
    rmSync(target, { force: true });
    throw error;
  }
}
