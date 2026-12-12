// The file name of a keyring is selected by SQLCipher's random 16-byte salt.
// Publishing the DB via one rename selects its matching, already durable keyring.
// No application startup may initialize, re-key, or silently open plaintext.
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import {
  closeSync,
  constants,
  existsSync,
  fsyncSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { DatabaseSync as Lock } from "node:sqlite";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { openDatabase } from "./database.mjs";
import { openKey, sealKey, validateRecovery } from "./hybrid.mjs";

export const dbName = "peritumia.sqlite";
const profile = "ML-KEM-1024 + P-384 · AES-256-GCM";
const engine = "SQLCipher 4.21.0 · AES-256";
let status;
const badKey =
  "Déverrouillage impossible. Vérifiez la clé ou utilisez le kit de secours.";
const utf8 = (s) => Buffer.from(s, "utf8");
const check = (v, message = badKey) => {
  if (!v) throw new Error(message);
};

export function syncFile(file) {
  const fd = openSync(file, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
export function privateWrite(file, bytes) {
  writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
  syncFile(file);
  syncFile(dirname(file));
}
export function privateRead(file) {
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stats = fstatSync(fd);
    check(
      stats.isFile() &&
        stats.nlink === 1 &&
        stats.size <= 32768 &&
        !(stats.mode & 0o077),
      "Le secret doit être un fichier privé (permissions 0600 ou 0400).",
    );
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}
export function outsideData(data, file) {
  // Check the nearest existing parent before creating a directory, then
  // check again before writing to catch aliases through symbolic links.
  let parent = resolve(dirname(file));
  while (!existsSync(parent) && parent !== dirname(parent))
    parent = dirname(parent);
  const path = relative(realpathSync(data), realpathSync(parent));
  check(
    path === ".." || path.startsWith(".." + sep),
    "Conservez les secrets en dehors du répertoire des données.",
  );
}

export function header(file) {
  const fd = openSync(file, "r");
  const salt = Buffer.alloc(16);
  try {
    check(
      readSync(fd, salt, 0, 16, 0) === 16,
      "Base vide ou incomplète. Restaurez une sauvegarde.",
    );
  } finally {
    closeSync(fd);
  }
  return salt.equals(utf8("SQLite format 3\0")) ? null : salt.toString("hex");
}
export function ringPath(file) {
  const id = header(file);
  check(
    id,
    "Base SQLite en clair détectée. Arrêtez les services et lancez la commande migrate avant de démarrer.",
  );
  return join(dirname(file), "keyring-" + id + ".json");
}
export function readRing(file) {
  const path = ringPath(file);
  check(
    existsSync(path),
    "Enveloppe de chiffrement absente. Restaurez une sauvegarde complète.",
  );
  let ring;
  try {
    ring = JSON.parse(privateRead(path).toString("utf8"));
  } catch {
    throw new Error("Enveloppe de chiffrement invalide ou inaccessible.");
  }
  check(
    ring?.info?.format === 1 &&
      ring.info.salt === header(file) &&
      ["automatic", "manual"].includes(ring.info.mode),
  );
  return ring;
}
function masterPath(salt) {
  return (
    process.env.PERITUMIA_MASTER_FILE ||
    join(
      process.env.PERITUMIA_KEY_DIR ||
        join(homedir(), ".config", "peritumia", "unlock"),
      salt + ".key",
    )
  );
}
function wrappingKey(data, info, password, create) {
  if (info.mode === "manual") {
    check(
      Buffer.isBuffer(password) &&
        password.length >= 20 &&
        password.length <= 1024,
      "Fournissez une phrase secrète de 20 à 1024 octets.",
    );
    return scryptSync(password, Buffer.from(info.salt, "hex"), 32, {
      N: 131072,
      r: 8,
      p: 1,
      maxmem: 192 * 1024 * 1024,
    });
  }
  const file = masterPath(info.salt);
  if (create && !process.env.PERITUMIA_MASTER_FILE) {
    outsideData(data, file);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    outsideData(data, file);
    privateWrite(file, randomBytes(32));
  }
  check(
    existsSync(file),
    "Clé de démarrage absente. Utilisez le kit de secours ou restaurez les clés de l’installation.",
  );
  outsideData(data, file);
  const bytes = privateRead(file);
  check(bytes.length === 32);
  return bytes;
}
export function retireKey(file, ring) {
  if (ring.info.mode === "automatic" && !process.env.PERITUMIA_MASTER_FILE) {
    const key = masterPath(ring.info.salt);
    if (existsSync(key)) unlinkSync(key);
  }
  if (file) unlinkSync(file);
}
const purpose = (info) =>
  JSON.stringify([
    "database",
    info.format,
    info.salt,
    info.mode,
    info.recipient.id,
    info.initializedAt,
    info.rotatedAt,
  ]);
const aad = (ring) => utf8(JSON.stringify([ring.info, ring.envelope]));

export async function makeRing(file, key, recipient, password, previous, data) {
  const salt = header(file);
  check(salt);
  const now = new Date().toISOString();
  check(password == null || password.length > 0, "Phrase secrète vide.");
  const info = {
    format: 1,
    salt,
    mode: password ? "manual" : "automatic",
    recipient,
    initializedAt: previous?.initializedAt || now,
    rotatedAt: previous ? now : "",
  };
  const envelope = await sealKey(key, recipient, purpose(info));
  const iv = randomBytes(12);
  const master = wrappingKey(data, info, password, true);
  try {
    const cipher = createCipheriv("aes-256-gcm", master, iv);
    cipher.setAAD(aad({ info, envelope }));
    const wrapped = Buffer.concat([
      iv,
      cipher.update(key),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString("base64");
    return { info, envelope, wrapped };
  } finally {
    master.fill(0);
  }
}
export function unsealLocal(file, ring, password, data = dirname(file)) {
  const master = wrappingKey(data, ring.info, password, false);
  try {
    const bytes = Buffer.from(ring.wrapped, "base64");
    check(bytes.length === 60 && bytes.toString("base64") === ring.wrapped);
    const cipher = createDecipheriv(
      "aes-256-gcm",
      master,
      bytes.subarray(0, 12),
    );
    cipher.setAAD(aad(ring));
    cipher.setAuthTag(bytes.subarray(44));
    return Buffer.concat([
      cipher.update(bytes.subarray(12, 44)),
      cipher.final(),
    ]);
  } catch {
    throw new Error(badKey);
  } finally {
    master.fill(0);
  }
}
export async function unsealRecovery(file, { info, envelope }, recovery) {
  check(info?.format === 1 && info.salt === header(file));
  await validateRecovery(recovery);
  check(info.recipient.id === recovery.recipient.id);
  return openKey(envelope, recovery, purpose(info));
}

// The older credential key and the independent archive authentication key
// are stored only inside encrypted database pages, never in the public envelope.
export function initializeMaterial(db, credentials, authKey) {
  check(credentials.length === 32 && authKey.length === 32);
  db.exec(
    "CREATE TABLE storage_material (id INTEGER PRIMARY KEY CHECK(id=1), credentials BLOB NOT NULL, archive_auth BLOB NOT NULL)",
  );
  db.prepare("INSERT INTO storage_material VALUES (1,?,?)").run(
    credentials,
    authKey,
  );
}
export function material(db) {
  const row = db
    .prepare(
      "SELECT credentials, archive_auth FROM storage_material WHERE id=1",
    )
    .get();
  check(row?.credentials?.length === 32 && row.archive_auth?.length === 32);
  return {
    credentials: Buffer.from(row.credentials),
    authKey: Buffer.from(row.archive_auth),
  };
}
export function credentialKey(db) {
  return material(db).credentials;
}
export function checkAuth(db, recovery) {
  check(
    timingSafeEqual(
      material(db).authKey,
      Buffer.from(recovery.authKey, "base64"),
    ),
  );
}

function isTestDir(dir) {
  if (
    process.env.NODE_ENV === "production" ||
    !(
      process.env.NODE_TEST_CONTEXT ||
      process.env.PERITUMIA_TEST_STORAGE === "1"
    )
  )
    return false;
  const path = realpathSync(dir);
  return [realpathSync(tmpdir()), realpathSync("/tmp")].some((root) =>
    path.startsWith(root + sep),
  );
}
export function openTestDatabase(file, options = {}) {
  check(
    isTestDir(dirname(file)) && basename(file) === dbName,
    "Dossier de test isolé requis.",
  );
  const path = join(dirname(file), ".temporary-test.key");
  const create = !existsSync(file) && !options.readOnly;
  if (create && !existsSync(path)) privateWrite(path, randomBytes(32));
  const db = openDatabase(file, privateRead(path), { create, ...options });
  if (create) initializeMaterial(db, randomBytes(32), randomBytes(32));
  return db;
}
export function storageStatus() {
  check(status, "Base non ouverte.");
  return { ...status };
}
// SQLite's advisory lock is released by the OS even after a crash. This
// database stays empty. No key, SQL parameter or application data enters it.
let processLock;
export function acquireLock(dataDir) {
  const lock = new Lock(join(dataDir, ".peritumia-lock"));
  try {
    lock.exec("PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE");
    return lock;
  } catch {
    lock.close();
    throw new Error(
      "Installation en cours d’utilisation. Arrêtez l’application avant la maintenance.",
    );
  }
}
export function openStore(dataDir) {
  const file = join(dataDir, dbName);
  if (isTestDir(dataDir)) {
    const db = openTestDatabase(file);
    status = {
      engine,
      profile: "Essai local",
      encrypted: true,
      mode: "test",
      initializedAt: new Date().toISOString(),
      rotatedAt: "",
      recoveryId: "",
    };
    return db;
  }
  check(
    !process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === "production",
    "Un test doit utiliser un répertoire temporaire.",
  );
  processLock = acquireLock(dataDir);
  check(
    existsSync(file),
    "Base absente. Lancez l’initialisation chiffrée ou restaurez votre sauvegarde.",
  );
  const ring = readRing(file);
  let password;
  if (ring.info.mode === "manual") {
    const source = process.env.PERITUMIA_PASSPHRASE_FILE;
    check(source, "Déverrouillage manuel requis.");
    outsideData(dataDir, source);
    password = privateRead(source);
    if (password.at(-1) === 10 && source !== "/dev/shm/peritumia-unlock")
      password = password.subarray(0, -1);
    if (source === "/dev/shm/peritumia-unlock") unlinkSync(source);
  }
  let key;
  try {
    key = unsealLocal(file, ring, password);
    const database = openDatabase(file, key);
    try {
      material(database);
    } catch (e) {
      database.close();
      throw e;
    }
    const { recipient, mode, initializedAt, rotatedAt } = ring.info;
    status = {
      engine,
      profile,
      encrypted: true,
      mode,
      initializedAt,
      rotatedAt,
      recoveryId: recipient.id,
    };
    return database;
  } finally {
    password?.fill(0);
    key?.fill(0);
  }
}
