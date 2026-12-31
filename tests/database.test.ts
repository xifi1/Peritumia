import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { openDatabase, exportDatabase } from "../server/database.mjs";

function temporary(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-cipher-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, key: randomBytes(32), file: join(dir, "peritumia.sqlite") };
}
const witness = "Dossier confidentiel, essai de chiffrement";
function encrypted(file: string) {
  const bytes = readFileSync(file);
  assert.ok(bytes.length >= 4096);
  assert.equal(bytes.includes(witness), false);
  assert.equal(bytes.includes("SQLite format 3"), false);
  assert.equal(bytes.includes("CREATE TABLE"), false);
}

test("SQLCipher refuse les clés incorrectes, les bases absentes ou vides et les créations en conflit", (t) => {
  const { file, key } = temporary(t);
  assert.throws(() => openDatabase(file, key));
  assert.throws(() => openDatabase(file, Buffer.alloc(0), { create: true }));
  assert.throws(() => openDatabase(file, Buffer.alloc(31), { create: true }));
  assert.equal(existsSync(file), false);
  writeFileSync(file, "");
  assert.throws(() => openDatabase(file, key));
  assert.throws(() => openDatabase(file, key, { create: true }));
  assert.equal(statSync(file).size, 0);
  writeFileSync(file, "x");
  assert.throws(() => openDatabase(file, key));
  assert.throws(() => exportDatabase(file, null, file + ".new", key));
  assert.equal(readFileSync(file, "utf8"), "x");
  assert.equal(existsSync(file + ".new"), false);
  rmSync(file);
  writeFileSync(file + "-wal", "données du journal");
  assert.throws(() => openDatabase(file, key, { create: true }));
  assert.equal(existsSync(file), false);
  assert.equal(readFileSync(file + "-wal", "utf8"), "données du journal");
  rmSync(file + "-wal");
  const db = openDatabase(file, key, { create: true });
  assert.equal(db.isOpen, true);
  db.close();
  assert.equal(db.isOpen, false);
  encrypted(file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const old = readFileSync(file);
  assert.throws(() => openDatabase(file, randomBytes(32)));
  assert.throws(() => openDatabase(file, key, { create: true }));
  assert.deepEqual(readFileSync(file), old);
});

test("SQLCipher chiffre les pages de données et du WAL, y compris les versions binaires", (t) => {
  const { key, file } = temporary(t);
  const db = openDatabase(file, key, { create: true });
  try {
    assert.equal(
      db.prepare("SELECT sqlite_version() AS version").get()?.version,
      "3.55.0",
    );
    assert.match(
      String(db.prepare("PRAGMA cipher_version").get()?.cipher_version),
      /^4\.22\.0 community$/,
    );
    assert.equal(
      db
        .prepare("SELECT sqlite_compileoption_used('TEMP_STORE=3') AS enabled")
        .get()?.enabled,
      1,
    );
    db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE docs(id INTEGER PRIMARY KEY, title TEXT, body BLOB); BEGIN",
    );
    assert.equal(db.isTransaction, true);
    db.prepare("INSERT INTO docs(title,body) VALUES(?,?)").run(
      witness,
      Buffer.from(witness),
    );
    db.exec("COMMIT");
    assert.equal(db.isTransaction, false);
    encrypted(file + "-wal");
  } finally {
    db.close();
  }
  encrypted(file);
  const native = new DatabaseSync(file, { readOnly: true });
  try {
    assert.throws(() => native.prepare("SELECT * FROM sqlite_schema").all());
  } finally {
    native.close();
  }
  const read = openDatabase(file, key, { readOnly: true });
  try {
    assert.deepEqual(read.prepare("SELECT title,body FROM docs").get(), {
      title: witness,
      body: Buffer.from(witness),
    });
    assert.throws(() => read.exec("DELETE FROM docs"));
  } finally {
    read.close();
  }
});

test("Import puis rotation hors ligne préservent schéma, rowid, index JSON, déclencheurs, versions et contenus", (t) => {
  const { dir, key, file } = temporary(t);
  const legacy = join(dir, "dossier d'essai #1?.sqlite");
  const db = new DatabaseSync(legacy);
  db.exec(
    "PRAGMA auto_vacuum=FULL; PRAGMA application_id=5984; PRAGMA user_version=9; CREATE TABLE records(id TEXT PRIMARY KEY, data TEXT); CREATE INDEX by_stage ON records(json_extract(data,'$.stage')); CREATE TABLE bodies(id TEXT PRIMARY KEY REFERENCES records(id),version BLOB); CREATE TRIGGER del AFTER DELETE ON records BEGIN DELETE FROM bodies WHERE id=old.id; END;",
  );
  db.exec(
    "INSERT INTO records(rowid,id,data) VALUES (9,'v1','{}'),(42,'v2','{}')",
  );
  db.prepare("INSERT INTO bodies VALUES(?,?)").run("v2", Buffer.from(witness));
  db.close();
  const original = readFileSync(legacy);
  assert.throws(() => openDatabase(legacy, key));
  assert.throws(() => exportDatabase(legacy, randomBytes(32), file, key));
  assert.equal(existsSync(file), false);
  exportDatabase(legacy, null, file, key);
  assert.deepEqual(readFileSync(legacy), original);
  encrypted(file);
  const rotated = join(dir, "new.sqlite");
  const k2 = randomBytes(32);
  const first = readFileSync(file);
  assert.throws(() => exportDatabase(file, null, rotated, k2));
  assert.throws(() => exportDatabase(file, randomBytes(32), rotated, k2));
  assert.throws(() => exportDatabase(file, key, file, k2));
  assert.equal(existsSync(rotated), false);
  exportDatabase(file, key, rotated, k2);
  assert.deepEqual(readFileSync(file), first);
  assert.throws(() => openDatabase(rotated, key));
  const reopened = openDatabase(rotated, k2);
  try {
    assert.equal(
      reopened.prepare("PRAGMA user_version").get()?.user_version,
      9,
    );
    assert.equal(
      reopened.prepare("PRAGMA application_id").get()?.application_id,
      5984,
    );
    assert.equal(reopened.prepare("PRAGMA auto_vacuum").get()?.auto_vacuum, 1);
    assert.deepEqual(
      reopened.prepare("SELECT rowid, id FROM records ORDER BY rowid").all(),
      [
        { rowid: 9, id: "v1" },
        { rowid: 42, id: "v2" },
      ],
    );
    assert.deepEqual(
      reopened.prepare("SELECT version FROM bodies").get()?.version,
      Buffer.from(witness),
    );
    reopened.exec("DELETE FROM records");
    assert.equal(
      reopened.prepare("SELECT count(*) AS n FROM bodies").get()?.n,
      0,
    );
  } finally {
    reopened.close();
  }
});

test("La migration refuse les archives altérées et les contraintes violées sans écraser la cible", (t) => {
  const { dir, file, key } = temporary(t);
  const target = join(dir, "copie.sqlite");
  const db = openDatabase(file, key, { create: true });
  db.exec("CREATE TABLE t(data BLOB); INSERT INTO t VALUES(zeroblob(8192));");
  db.close();
  const bytes = readFileSync(file);
  bytes[bytes.length - 120] ^= 1;
  writeFileSync(file, bytes);
  assert.throws(() => exportDatabase(file, key, target, randomBytes(32)));
  assert.equal(existsSync(target), false);
  assert.deepEqual(readFileSync(file), bytes);
  const legacy = join(dir, "clair.sqlite");
  const old = new DatabaseSync(legacy);
  old.exec(
    "PRAGMA foreign_keys=OFF; CREATE TABLE p(id INTEGER PRIMARY KEY); CREATE TABLE child(id INTEGER REFERENCES p(id)); INSERT INTO child VALUES (1)",
  );
  old.close();
  assert.throws(() => exportDatabase(legacy, null, target, key));
  assert.equal(existsSync(target), false);
  writeFileSync(target, "déjà là");
  assert.throws(() => exportDatabase(legacy, null, target, key));
  assert.equal(readFileSync(target, "utf8"), "déjà là");
});
