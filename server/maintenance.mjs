// All operations run with the app offline and an exclusive installation lock.
// The temporary restore payload contains a SQLCipher DB and an HPKE envelope,
// never plaintext documents, a local wrapping key, or an executable archive.
import {
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  openSync,
  closeSync,
  readSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { randomBytes, createDecipheriv } from "node:crypto";
import { openDatabase, exportDatabase } from "./database.mjs";
import {
  encryptArchive,
  decryptArchive,
  validateRecipient,
  validateRecovery,
} from "./hybrid.mjs";
import {
  dbName,
  header,
  material,
  initializeMaterial,
  checkAuth,
  readRing,
  ringPath,
  makeRing,
  unsealLocal,
  unsealRecovery,
  retireKey,
  privateRead,
  privateWrite,
  syncFile,
} from "./storage.mjs";

function requireValid(value, message = "Données de maintenance invalides.") {
  if (!value) throw new Error(message);
}

export function state(dir) {
  const file = join(dir, dbName);
  if (!existsSync(file)) {
    requireValid(
      !readdirSync(dir).some((f) =>
        /^(?:peritumia\.sqlite-|before-accounts-|credentials\.key|keyring-|\.staging-)/.test(
          f,
        ),
      ),
      "Fichiers résiduels présents sans base. Restaurez le dossier complet ou utilisez un nouveau volume.",
    );
    return "new";
  }
  return header(file) ? readRing(file).info.mode : "legacy";
}
function offline(file) {
  for (const suffix of ["-wal", "-shm", "-journal"])
    requireValid(
      !existsSync(file + suffix),
      "Journal SQLite présent. Fermez proprement les services avant la maintenance.",
    );
}
function snapshot(file) {
  const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (!stat) return null;
  requireValid(
    stat.isFile() && stat.nlink === 1n,
    "Migration refusée. Le fichier doit être ordinaire et sans autre lien.",
  );
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join("/");
}
function hasTable(db, name) {
  return !!db
    .prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
    .get(name);
}

function verify(file, key, recovery) {
  const db = openDatabase(file, key, { readOnly: true });
  try {
    requireValid(
      !db.pragma("cipher_integrity_check").length &&
        db.pragma("integrity_check", { simple: true }) === "ok" &&
        !db.pragma("foreign_key_check").length,
      "Échec de la vérification d’intégrité.",
    );
    const { credentials, authKey } = material(db);
    if (recovery) checkAuth(db, recovery);
    if (hasTable(db, "credentials")) {
      for (const row of db
        .prepare("SELECT workspace_id,kind,sealed FROM credentials")
        .iterate()) {
        const [iv, tag, content] = row.sealed
          .split(".")
          .map((x) => Buffer.from(x, "base64"));
        const decipher = createDecipheriv("aes-256-gcm", credentials, iv);
        decipher.setAAD(Buffer.from(row.workspace_id + ":" + row.kind));
        decipher.setAuthTag(tag);
        JSON.parse(
          Buffer.concat([decipher.update(content), decipher.final()]).toString(
            "utf8",
          ),
        );
      }
    }
    credentials.fill(0);
    return authKey;
  } catch {
    throw new Error("Échec du contrôle de la base ou des accès chiffrés.");
  } finally {
    db.close();
  }
}
function publicRing({ info, envelope }) {
  return { info, envelope };
}
function oldCopies(dir) {
  return readdirSync(dir)
    .filter((name) => /^before-accounts-.*\.sqlite$/.test(name))
    .map((name) => join(dir, name));
}

// A verified sidecar is synced before the single atomic DB rename. Removing
// superseded material happens only after the new generation is durable.
async function publish({
  data,
  source,
  sourceKey,
  previous,
  password,
  recovery,
  oldRing,
  replaceRecovery = false,
}) {
  const file = join(data, dbName),
    oldPath = oldRing && ringPath(file);
  const legacy = source && sourceKey === null;
  const legacyKey = join(data, "credentials.key");
  const before = snapshot(file);
  const credentialsBefore = legacy && snapshot(legacyKey);
  const scratch = mkdtempSync(join(data, ".staging-"));
  const candidate = join(scratch, dbName),
    fresh = randomBytes(32);
  const recipient = recovery?.recipient || previous.recipient;
  let previousPath, stagedRing;
  try {
    await validateRecipient(recipient);
    if (recovery) await validateRecovery(recovery);
    if (source) {
      offline(source);
      exportDatabase(source, sourceKey, candidate, fresh);
    }
    const db = openDatabase(candidate, fresh, { create: !source });
    try {
      if (!source || legacy) {
        if (legacy) {
          const columns = db.pragma("table_info(records)").map((c) => c.name);
          requireValid(
            hasTable(db, "records") &&
              ["kind", "id", "data"].every((name) => columns.includes(name)) &&
              columns.includes("workspace_id") === columns.includes("owner_id"),
            "Base Peritumia non reconnue.",
          );
          requireValid(
            !hasTable(db, "storage_material"),
            "Une base déjà protégée ne peut pas être migrée comme base en clair.",
          );
        }
        const needsKey =
          hasTable(db, "credentials") &&
          db.prepare("SELECT 1 FROM credentials LIMIT 1").get();
        const old =
          legacy && existsSync(legacyKey) ? privateRead(legacyKey) : undefined;
        requireValid(
          !needsKey || old,
          "Clé des accès absente. Restaurez credentials.key avant la migration.",
        );
        initializeMaterial(
          db,
          old || randomBytes(32),
          Buffer.from(recovery.authKey, "base64"),
        );
        old?.fill(0);
      } else if (replaceRecovery) {
        db.prepare("UPDATE storage_material SET archive_auth=? WHERE id=1").run(
          Buffer.from(recovery.authKey, "base64"),
        );
      }
    } finally {
      db.close();
    }
    verify(candidate, fresh, recovery).fill(0);
    const ring = await makeRing(
      candidate,
      fresh,
      recipient,
      password,
      previous,
      data,
    );
    stagedRing = ring;
    const candidateRing = ringPath(candidate);
    privateWrite(candidateRing, JSON.stringify(ring));
    const checked = readRing(candidate);
    const unwrapped = unsealLocal(candidate, checked, password, data);
    try {
      requireValid(unwrapped.equals(fresh));
      if (recovery) {
        const rescued = await unsealRecovery(candidate, checked, recovery);
        try {
          requireValid(rescued.equals(unwrapped));
        } finally {
          rescued.fill(0);
        }
      }
    } finally {
      unwrapped.fill(0);
    }
    offline(file);
    requireValid(
      source === file ? existsSync(file) : !existsSync(file),
      "Destination déjà occupée.",
    );
    syncFile(candidate);
    const finalRing = join(data, "keyring-" + ring.info.salt + ".json");
    privateWrite(finalRing, readFileSync(candidateRing));
    previousPath = finalRing;
    // Older servers do not know about .peritumia-lock. Take their SQLite
    // write lock *after* export has closed all descriptors to the old file.
    let guard;
    try {
      if (legacy) {
        requireValid(
          before && snapshot(file) === before,
          "La base source a changé.",
        );
        guard = new DatabaseSync(file);
        try {
          guard.exec("PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE");
        } catch {
          throw new Error(
            "Base en cours d’utilisation. Arrêtez l’ancienne version avant la migration.",
          );
        }
        requireValid(
          snapshot(legacyKey) === credentialsBefore,
          "Clé historique modifiée pendant la migration.",
        );
      }
      offline(file);
      requireValid(
        snapshot(file) === before,
        "La destination a changé pendant la maintenance.",
      );
      renameSync(candidate, file);
      previousPath = undefined;
      stagedRing = undefined;
      syncFile(data);
      if (
        legacy &&
        credentialsBefore &&
        snapshot(legacyKey) === credentialsBefore
      )
        unlinkSync(legacyKey);
    } finally {
      guard?.close();
    }
    if (oldRing) {
      // Historic encrypted copies can still be recovered with the old offline kit.
      if (oldCopies(data).some((path) => header(path) === oldRing.info.salt)) {
        const history = oldPath + ".recovery";
        if (!existsSync(history))
          privateWrite(history, JSON.stringify(publicRing(oldRing)));
      }
      retireKey(oldPath, oldRing);
    }
    return ring.info;
  } finally {
    fresh.fill(0);
    if (previousPath) unlinkSync(previousPath);
    if (stagedRing) retireKey(undefined, stagedRing);
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function provision(
  data,
  recovery,
  password,
  { migrate = false } = {},
) {
  const mode = state(data);
  requireValid(
    mode === (migrate ? "legacy" : "new"),
    mode === "legacy"
      ? "Base en clair. Arrêtez les services et exécutez migrate."
      : "Initialisation refusée, contrôlez la base existante.",
  );
  if (migrate) {
    requireValid(
      !oldCopies(data).some((path) => !header(path)),
      "Déplacez les copies before-accounts en clair dans un stockage chiffré avant la migration.",
    );
  }
  return publish({
    data,
    source: migrate ? join(data, dbName) : undefined,
    sourceKey: null,
    recovery,
    password,
  });
}

export async function maintain(
  data,
  action,
  { password, recovery, newPassword, output } = {},
) {
  const file = join(data, dbName);
  offline(file);
  const ring = readRing(file);
  await validateRecipient(ring.info.recipient);
  const rescue = action === "recover" || action === "recovery-check";
  const key = rescue
    ? await unsealRecovery(file, ring, recovery)
    : unsealLocal(file, ring, password);
  let auth;
  try {
    auth = verify(file, key, rescue ? recovery : undefined);
    if (action === "verify" || action === "recovery-check") return ring.info;
    if (action === "backup") {
      const manifest = Buffer.from(JSON.stringify(publicRing(ring)));
      const size = Buffer.alloc(4);
      size.writeUInt32BE(manifest.length);
      async function* payload() {
        yield size;
        yield manifest;
        yield* createReadStream(file);
      }
      return await encryptArchive(
        Readable.from(payload()),
        typeof output === "function" ? output() : output,
        ring.info.recipient,
        auth,
      );
    }
    requireValid(
      ["rotate-key", "recover", "rotate-recovery", "change-mode"].includes(
        action,
      ),
    );
    const replaceRecovery = action === "rotate-recovery";
    if (replaceRecovery)
      requireValid(
        recovery && recovery.recipient.id !== ring.info.recipient.id,
      );
    return await publish({
      data,
      source: file,
      sourceKey: key,
      oldRing: ring,
      previous: ring.info,
      replaceRecovery,
      recovery: rescue || replaceRecovery ? recovery : undefined,
      password:
        rescue || action === "change-mode"
          ? newPassword
          : ring.info.mode === "manual"
            ? password
            : undefined,
    });
  } finally {
    key.fill(0);
    auth?.fill(0);
  }
}

function manifest(file) {
  const fd = openSync(file, "r");
  try {
    const prefix = Buffer.alloc(4);
    requireValid(readSync(fd, prefix, 0, 4, 0) === 4);
    const len = prefix.readUInt32BE();
    requireValid(len > 0 && len < 16384);
    const bytes = Buffer.alloc(len);
    requireValid(readSync(fd, bytes, 0, len, 4) === len);
    return { start: 4 + len, ring: JSON.parse(bytes.toString("utf8")) };
  } finally {
    closeSync(fd);
  }
}

export async function restore(
  data,
  recovery,
  password,
  input,
  { checkOnly = false, allowAutomatic = false } = {},
) {
  if (!checkOnly)
    requireValid(
      readdirSync(data).every((f) => f === ".peritumia-lock"),
      "Restauration refusée. Le volume de destination doit être vide.",
    );
  await validateRecovery(recovery);
  const scratch = mkdtempSync(join(data, ".staging-"));
  const payload = join(scratch, "sealed.bin"),
    source = join(scratch, dbName);
  let key;
  try {
    const result = await decryptArchive(
      typeof input === "function" ? input() : input,
      createWriteStream(payload, { flags: "wx", mode: 0o600 }),
      recovery,
    );
    const { ring, start } = manifest(payload);
    await pipeline(
      createReadStream(payload, { start }),
      createWriteStream(source, { flags: "wx", mode: 0o600 }),
    );
    unlinkSync(payload);
    key = await unsealRecovery(source, ring, recovery);
    verify(source, key, recovery).fill(0);
    requireValid(
      checkOnly || ring.info.mode === "automatic" || password || allowAutomatic,
      "Sauvegarde en mode manuel. Précisez --manual avec une nouvelle phrase secrète ou choisissez explicitement --automatic.",
    );
    if (!checkOnly)
      await publish({
        data,
        source,
        sourceKey: key,
        previous: ring.info,
        password,
        recovery,
      });
    return result;
  } finally {
    key?.fill(0);
    rmSync(scratch, { recursive: true, force: true });
  }
}
