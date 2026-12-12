// Offline operations only. Docker sends secrets over a pipe, never in argv,
// Compose configuration or logs. Ordinary CLI invocations never print key data.
import "dotenv/config";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join, resolve, dirname, isAbsolute, relative, sep } from "node:path";
import { homedir } from "node:os";
import { Readable } from "node:stream";
import { generateRecovery, validateRecovery } from "../server/hybrid.mjs";
import { provision, maintain, restore, state } from "../server/maintenance.mjs";
import {
  acquireLock,
  privateRead,
  privateWrite,
  outsideData,
  syncFile,
  dbName,
  header,
  readRing,
  unsealLocal,
} from "../server/storage.mjs";

process.umask(0o077);
const data = resolve(process.env.DATA_DIR || ".data");
const [action, ...args] = process.argv.slice(2);
const piped = args.includes("--pipe");
const params = args.filter((a) => !a.startsWith("--"));
const operations = new Set([
  "init",
  "migrate",
  "verify",
  "backup",
  "restore",
  "check-backup",
  "rotate-key",
  "rotate-recovery",
  "recover",
  "recovery-check",
  "change-mode",
]);
const statusPath = join(data, "maintenance-status.json");
const startedAt = Date.now();
let archiveAt;

// No account, domain, key id, input, path or native error may enter these events.
// The status file is a local indicator only. Retain the authoritative events
// separately on the operator's collector, independently of the data volume.
function statusFields() {
  const result = {};
  if (!existsSync(statusPath)) return result;
  const old = JSON.parse(privateRead(statusPath).toString("utf8"));
  for (const field of [
    "lastBackupAt",
    "lastVerifiedAt",
    "lastRestoreAt",
    "lastFailureAt",
    "lastArchiveAt",
  ]) {
    if (
      typeof old[field] === "string" &&
      Number.isFinite(Date.parse(old[field]))
    )
      result[field] = new Date(old[field]).toISOString();
  }
  if (operations.has(old.lastFailure)) result.lastFailure = old.lastFailure;
  return result;
}

function record(success) {
  if (!operations.has(action)) return;
  const at = new Date().toISOString();
  console.error(
    JSON.stringify({
      at,
      operation: action,
      service: "storage",
      outcome: success ? "success" : "failure",
      durationMs: Date.now() - startedAt,
    }),
  );
  // An empty restore destination must remain empty after a preflight or failure.
  if (
    !existsSync(join(data, dbName)) ||
    (!success && ["migrate", "restore", "init"].includes(action))
  )
    return;
  try {
    const status = statusFields();
    if (!success) {
      status.lastFailureAt = at;
      status.lastFailure = action;
    } else {
      if (action === "backup") status.lastBackupAt = at;
      if (action === "restore") status.lastRestoreAt = at;
      if (
        ["verify", "check-backup", "restore", "recovery-check"].includes(action)
      )
        status.lastVerifiedAt = at;
      if (archiveAt) status.lastArchiveAt = archiveAt;
    }
    const temporary = statusPath + "." + randomUUID();
    privateWrite(temporary, JSON.stringify(status) + "\n");
    renameSync(temporary, statusPath);
    syncFile(data);
  } catch {
    // A committed restoration or rotation is never retried for a telemetry error.
    console.error(
      "Indicateur local de maintenance indisponible. Vérifiez la collecte.",
    );
  }
}
function requireInput(value, message) {
  if (!value) throw new Error(message);
}
function outsideProject(path, name, creating = false) {
  requireInput(
    path && isAbsolute(path),
    `Indiquez un chemin absolu ${name} hors du projet.`,
  );
  // Resolve the physical directory, including aliases through symlinks. In
  // Docker this is the container path. The launcher checks the host path too.
  const project = realpathSync.native(join(import.meta.dirname, ".."));
  // createKit resolves the destination before writing the new file.
  const parent = realpathSync.native(dirname(creating ? resolve(path) : path));
  const location = relative(project, parent);
  requireInput(
    location === ".." ||
      location.startsWith(".." + sep) ||
      isAbsolute(location),
    `${name} doit rester hors du projet.`,
  );
}
function serverKeys(mode) {
  if (action === "init" && mode !== "new") return;
  const choose = [
    "init",
    "migrate",
    "restore",
    "recover",
    "change-mode",
  ].includes(action);
  // Existing automatic installations can still start, rotate and back up
  // using their original key without selecting a new unlock mode.
  if (choose)
    requireInput(
      args.includes("--automatic") || args.includes("--manual"),
      "Choisissez explicitement --manual ou --automatic.",
    );
  const master = process.env.PERITUMIA_MASTER_FILE;
  const readingMaster =
    master &&
    mode === "automatic" &&
    !["state", "recover", "recovery-check", "check-backup"].includes(action);
  if ((choose && args.includes("--automatic")) || readingMaster) {
    outsideProject(master, "PERITUMIA_MASTER_FILE");
    outsideData(data, master);
    const file = lstatSync(master);
    requireInput(
      file.isFile() &&
        file.nlink === 1 &&
        file.size === 32 &&
        [0o400, 0o600].includes(file.mode & 0o777),
      "PERITUMIA_MASTER_FILE doit être un fichier privé de 32 octets (0400 ou 0600).",
    );
  }
  // A piped operation receives the already generated kit from the host.
  if (!piped && ["init", "migrate", "rotate-recovery"].includes(action)) {
    outsideProject(
      process.env.PERITUMIA_RECOVERY_FILE,
      "PERITUMIA_RECOVERY_FILE",
      true,
    );
  }
}
async function frames() {
  const it = process.stdin[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  async function line() {
    while (!buffer.includes(10)) {
      const { value, done } = await it.next();
      requireInput(!done && buffer.length < 32768, "Entrée incomplète.");
      buffer = Buffer.concat([buffer, value]);
    }
    const n = buffer.indexOf(10);
    requireInput(n <= 32768, "Entrée trop longue.");
    const s = buffer.subarray(0, n).toString("ascii");
    buffer = buffer.subarray(n + 1);
    const decoded = Buffer.from(s, "base64");
    requireInput(decoded.toString("base64") === s, "Entrée invalide.");
    return decoded;
  }
  const pass = await line(),
    kit = await line();
  async function* rest() {
    if (buffer.length) yield buffer;
    for (;;) {
      const { done, value } = await it.next();
      if (done) return;
      yield value;
    }
  }
  return {
    pass: pass.length ? pass : undefined,
    kit: kit.length ? kit : undefined,
    input: Readable.from(rest()),
  };
}
function parseKit(buf) {
  requireInput(buf, "Fichier de secours requis.");
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch {
    throw new Error("Format du kit de secours invalide.");
  }
}
function manualPass() {
  const path = process.env.PERITUMIA_PASSPHRASE_FILE;
  if (!path) return;
  outsideData(data, path);
  const bytes = privateRead(path);
  const pass = bytes.at(-1) === 10 ? bytes.subarray(0, -1) : bytes;
  requireInput(pass.length, "Phrase secrète vide.");
  return pass;
}
async function createKit() {
  const { recovery } = await generateRecovery();
  await validateRecovery(recovery);
  const dir = join(homedir(), ".config", "peritumia", "recovery");
  const path = resolve(
    process.env.PERITUMIA_RECOVERY_FILE ||
      join(dir, randomUUID() + ".recovery.key"),
  );
  outsideData(data, path);
  mkdirSync(dirname(path), { mode: 0o700, recursive: true });
  outsideData(data, path);
  privateWrite(path, JSON.stringify(recovery) + "\n");
  console.error(
    "Kit de secours créé. Conservez-le hors ligne, séparément des sauvegardes.\n" +
      path,
  );
  return { recovery, path };
}
function readKit(path) {
  requireInput(path, "Précisez le fichier de secours.");
  outsideData(data, path);
  return parseKit(privateRead(path));
}
async function main() {
  if (action === "keygen") {
    requireInput(
      !process.stdout.isTTY && args.includes("--output-pipe"),
      "La sortie de clé est réservée au lanceur sécurisé.",
    );
    const { recovery } = await generateRecovery();
    await validateRecovery(recovery);
    process.stdout.write(JSON.stringify(recovery) + "\n");
    return;
  }
  if (action === "unlock") {
    const { pass } = await frames();
    requireInput(
      pass && pass.length >= 20 && pass.length <= 1024,
      "Phrase de 20 à 1024 octets requise.",
    );
    const file = "/dev/shm/peritumia-unlock";
    const tmp = file + "-" + randomUUID();
    writeFileSync(tmp, pass, { mode: 0o600, flag: "wx" });
    pass.fill(0);
    renameSync(tmp, file);
    return;
  }
  const supported = [...operations, "state", "unlock-check"];
  requireInput(
    supported.includes(action),
    "Commande attendue : " + supported.join(", "),
  );
  requireInput(
    !(args.includes("--manual") && args.includes("--automatic")),
    "Les deux modes de démarrage sont incompatibles.",
  );
  for (const arg of args) {
    if (arg.startsWith("--"))
      requireInput(
        ["--pipe", "--manual", "--automatic"].includes(arg),
        "Option de maintenance inconnue.",
      );
  }
  mkdirSync(data, { mode: 0o700, recursive: true });
  const mode = state(data);
  if (process.env.DEPLOYMENT_MODE === "server") serverKeys(mode);
  if (action === "state") {
    console.log(mode);
    return;
  }
  if (action === "init" && mode !== "new") {
    requireInput(
      mode !== "legacy",
      "Base en clair. Arrêtez les services et exécutez migrate.",
    );
    console.log("Base existante conservée.");
    return;
  }
  if (action === "unlock-check") {
    const file = join(data, dbName);
    const pass = (await frames()).pass;
    try {
      unsealLocal(file, readRing(file), pass).fill(0);
    } finally {
      pass?.fill(0);
    }
    return;
  }
  const lock = acquireLock(data);
  let password;
  try {
    const values = piped ? await frames() : {};
    password = piped ? values.pass : manualPass();
    if (
      args.includes("--manual") ||
      (mode === "manual" &&
        [
          "verify",
          "rotate-key",
          "rotate-recovery",
          "backup",
          "change-mode",
        ].includes(action))
    ) {
      requireInput(
        password?.length >= 20,
        "Phrase secrète obligatoire, au moins 20 octets.",
      );
    }
    const fromKit = (index) =>
      piped ? parseKit(values.kit) : readKit(params[index]);
    if (["init", "migrate", "rotate-recovery"].includes(action)) {
      requireInput(
        action !== "migrate" || mode === "legacy",
        "Aucune base en clair à migrer.",
      );
      const file = join(data, dbName);
      const identity = () => (existsSync(file) ? header(file) : undefined);
      const before = identity();
      const generated = piped ? null : await createKit();
      const kit = piped ? fromKit(0) : generated.recovery;
      try {
        const info =
          action === "rotate-recovery"
            ? await maintain(data, action, { password, recovery: kit })
            : await provision(
                data,
                kit,
                args.includes("--automatic") ? undefined : password,
                {
                  migrate: action === "migrate",
                },
              );
        console.log(
          "Base chiffrée et vérifiée. Empreinte du kit " + info.recipient.id,
        );
      } catch (error) {
        if (
          generated &&
          before === identity() &&
          privateRead(generated.path).toString() === JSON.stringify(kit) + "\n"
        )
          unlinkSync(generated.path);
        throw error;
      }
      return;
    }
    if (action === "backup") {
      if (piped) {
        requireInput(!process.stdout.isTTY, "Sortie vers un fichier requise.");
        await maintain(data, action, { password, output: process.stdout });
        return;
      }
      requireInput(params[0], "Indiquez un dossier de sauvegarde neuf.");
      const destination = resolve(params[0]);
      outsideData(data, destination);
      mkdirSync(destination, { mode: 0o700 });
      const name = join(destination, "data.ptbackup"),
        partial = name + ".partial";
      try {
        await maintain(data, action, {
          password,
          output: () =>
            createWriteStream(partial, { flags: "wx", mode: 0o600 }),
        });
        syncFile(partial);
        renameSync(partial, name);
        syncFile(destination);
      } finally {
        if (existsSync(partial)) unlinkSync(partial);
      }
      console.log("Sauvegarde chiffrée terminée.");
      return;
    }
    if (action === "restore" || action === "check-backup") {
      requireInput(piped || params[0], "Indiquez le dossier de sauvegarde.");
      const kit = fromKit(1);
      const input = piped
        ? values.input
        : () => createReadStream(join(params[0], "data.ptbackup"));
      const result = await restore(
        data,
        kit,
        args.includes("--automatic") ? undefined : password,
        input,
        {
          allowAutomatic: args.includes("--automatic"),
          checkOnly: action === "check-backup",
        },
      );
      archiveAt = result.createdAt;
      const age = Date.now() - Date.parse(archiveAt);
      const hours = Number(process.env.PERITUMIA_BACKUP_MAX_HOURS || 24);
      if (
        age < -300000 ||
        age > (Number.isFinite(hours) && hours > 0 ? hours : 24) * 3600000
      )
        console.error(
          "Alerte de fraîcheur. Vérifiez la date de cette archive et les générations plus récentes.",
        );
      console.log(
        (action === "restore"
          ? "Restauration terminée. "
          : "Archive vérifiée. ") +
          "Sauvegarde du " +
          result.createdAt +
          " · " +
          result.recipientId,
      );
      return;
    }
    if (
      action === "recover" &&
      mode === "manual" &&
      !password &&
      !args.includes("--automatic")
    )
      throw new Error(
        "Indiquez une nouvelle phrase secrète ou choisissez explicitement --automatic.",
      );
    const recovery = ["recover", "recovery-check"].includes(action)
      ? fromKit(0)
      : undefined;
    if (action === "change-mode")
      requireInput(
        args.includes("--manual") !== args.includes("--automatic"),
        "Choisissez --manual ou --automatic.",
      );
    const info = await maintain(data, action, {
      password,
      recovery,
      newPassword: args.includes("--automatic") ? undefined : password,
    });
    console.log(
      "Contrôle réussi. Mode " + info.mode + " · " + info.recipient.id,
    );
  } finally {
    password?.fill(0);
    lock.close();
  }
}
main().then(
  () => record(true),
  (error) => {
    record(false);
    // Do not log serialized keys, native driver errors with SQL text or input bytes.
    console.error(
      error instanceof SyntaxError
        ? "Format de données invalide."
        : error.message,
    );
    process.exitCode = 1;
  },
);
