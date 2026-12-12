import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";

const sha = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
const dbName = "peritumia.sqlite";
const legacyKey = "credentials.key";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "peritumia-maintenance-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Supply an explicit production environment, with no inherited test or real operator secrets.
  const smtp = randomBytes(32).toString("base64");
  const kit = join(root, "offline", "kit.key");
  function install(name: string) {
    const data = join(root, name);
    const keys = join(root, name + "-unlock");
    const file = join(data, dbName);
    mkdirSync(data, { mode: 0o700 });
    function invoke(args: string[], input?: Buffer) {
      return execFileSync(process.execPath, args, {
        env: {
          PATH: process.env.PATH,
          HOME: root,
          NODE_ENV: "production",
          DOTENV_CONFIG_PATH: join(root, "no.env"),
          DATA_DIR: data,
          PERITUMIA_KEY_DIR: keys,
          PERITUMIA_RECOVERY_FILE: kit,
          SMTP_PASSWORD: smtp,
        },
        input,
        stdio: "pipe",
        timeout: 20000,
      });
    }
    const cli = (...args: string[]) =>
      invoke(["scripts/data-maintenance.mjs", ...args])
        .toString()
        .trim();
    return { data, keys, file, invoke, cli };
  }
  return { root, kit, smtp, install };
}

function seed(data: string) {
  const credentials = randomBytes(32),
    iv = randomBytes(12);
  const apiKey = randomBytes(32).toString("hex");
  const title = "Dossier privé " + randomBytes(16).toString("hex");
  const cipher = createCipheriv("aes-256-gcm", credentials, iv);
  cipher.setAAD(Buffer.from("firm:openai"));
  const body = Buffer.concat([
    cipher.update(JSON.stringify({ key: apiKey })),
    cipher.final(),
  ]);
  const sealed = [iv, cipher.getAuthTag(), body]
    .map((b) => b.toString("base64"))
    .join(".");
  writeFileSync(join(data, legacyKey), credentials, { mode: 0o600 });
  const db = new DatabaseSync(join(data, dbName));
  try {
    db.exec(
      "CREATE TABLE records(kind TEXT NOT NULL,id TEXT PRIMARY KEY,data TEXT NOT NULL,workspace_id TEXT,owner_id TEXT); CREATE TABLE credentials(workspace_id TEXT NOT NULL,kind TEXT NOT NULL,sealed TEXT NOT NULL,PRIMARY KEY(workspace_id,kind));",
    );
    db.prepare(
      "INSERT INTO records VALUES('matters','matter',?,'firm','member')",
    ).run(JSON.stringify({ id: "matter", title }));
    db.prepare("INSERT INTO credentials VALUES('firm','openai',?)").run(sealed);
  } finally {
    db.close();
  }
  return { credentials, apiKey, title, sealed };
}

// Open through the actual API storage path, not through the test-only adapter.
// Return a digest instead of sending either secret or client data to stdout.
const readAsMember = [
  "--import",
  "tsx",
  "--input-type=module",
  "-e",
  "import { createHash } from 'node:crypto';" +
    "import { runWithAccess } from './server/access.ts';" +
    "import { getProviderKey } from './server/credentials.ts';" +
    "import { get } from './server/store.ts';" +
    "runWithAccess({workspaceId:'firm',userId:'member',role:'admin',validate:()=>true},()=>{" +
    "const data = [getProviderKey('openai'),get('matters','matter')?.title];" +
    "process.stdout.write(createHash('sha256').update(JSON.stringify(data)).digest('hex'));});",
];

function singleFile(dir: string, pattern: RegExp) {
  const files = readdirSync(dir).filter((p) => pattern.test(p));
  assert.equal(files.length, 1);
  return join(dir, files[0]);
}
function assertNoSecrets(file: string, values: (Buffer | string)[]) {
  const bytes = readFileSync(file);
  assert.ok(bytes.length > 0);
  assert.equal(statSync(file).mode & 0o077, 0);
  for (const value of ["SQLite format 3", "CREATE TABLE", ...values]) {
    assert.equal(bytes.includes(value), false);
    if (Buffer.isBuffer(value)) {
      assert.equal(bytes.includes(value.toString("base64")), false);
      assert.equal(bytes.includes(value.toString("hex")), false);
    }
  }
}

test("Le pilote en clair migre, sauvegarde puis restaure le dossier et l’accès AES sur une installation neuve", (t) => {
  const { root, kit, smtp, install } = fixture(t);
  const source = install("original"),
    target = install("restored");
  const { credentials, apiKey, title, sealed } = seed(source.data);
  assert.ok(readFileSync(source.file).includes(title));
  assert.equal(source.cli("state"), "legacy");
  assert.throws(() => source.cli("init"), /migrate/i);
  assert.equal(existsSync(kit), false);
  source.cli("migrate");
  assert.equal(source.cli("state"), "automatic");
  assert.equal(existsSync(join(source.data, legacyKey)), false);
  assert.equal(existsSync(join(source.data, ".temporary-test.key")), false);
  assert.equal(statSync(kit).mode & 0o077, 0);
  const master = readFileSync(singleFile(source.keys, /\.key$/));
  const recovery = JSON.parse(readFileSync(kit, "utf8"));
  const secrets = [
    credentials,
    apiKey,
    title,
    sealed,
    smtp,
    master,
    Buffer.from(recovery.privateKey, "base64"),
    Buffer.from(recovery.authKey, "base64"),
  ];
  assertNoSecrets(source.file, secrets);
  const expected = sha(JSON.stringify([apiKey, title]));
  assert.equal(source.invoke(readAsMember).toString(), expected);
  source.cli("verify");
  source.cli("recovery-check", kit);
  const backup = join(root, "archive");
  source.cli("backup", backup);
  assert.deepEqual(readdirSync(backup), ["data.ptbackup"]);
  const archive = join(backup, "data.ptbackup");
  assertNoSecrets(archive, secrets);
  // Recovery must not depend on the original automatic unlocking material.
  rmSync(source.keys, { recursive: true });
  target.cli("check-backup", backup, kit);
  assert.equal(existsSync(target.file), false);
  target.cli("restore", backup, kit);
  target.cli("verify");
  assert.equal(target.invoke(readAsMember).toString(), expected);
  assertNoSecrets(target.file, secrets);
  assert.equal(
    readFileSync(singleFile(target.keys, /\.key$/)).equals(master),
    false,
  );
  const before = sha(readFileSync(target.file));
  assert.throws(() => target.cli("restore", backup, kit), /vide/);
  assert.equal(sha(readFileSync(target.file)), before);
});

test("Verrou, clé locale erronée et métadonnées cassées interdisent une maintenance destructive", (t) => {
  const { install, kit } = fixture(t);
  const app = install("active");
  app.cli("init");
  const file = singleFile(app.data, /^keyring-.*\.json$/);
  const before = sha(readFileSync(app.file));
  const ring = readFileSync(file),
    privateKey = readFileSync(kit);
  const lock = new DatabaseSync(join(app.data, ".peritumia-lock"));
  try {
    lock.exec("BEGIN EXCLUSIVE");
    assert.throws(() => app.cli("rotate-key"), /utilisation|arrêtez/i);
  } finally {
    lock.close();
  }
  const secret = singleFile(app.keys, /\.key$/),
    correct = readFileSync(secret);
  writeFileSync(secret, randomBytes(32));
  assert.throws(() => app.cli("verify"), /clé|déverrouillage/i);
  app.cli("init");
  assert.equal(sha(readFileSync(app.file)), before);
  assert.ok(readFileSync(file).equals(ring));
  writeFileSync(secret, correct);
  const parsed = JSON.parse(ring.toString("utf8"));
  parsed.info.initializedAt = "2000-01-01T00:00:00.000Z";
  writeFileSync(file, JSON.stringify(parsed));
  assert.throws(() => app.cli("verify"));
  assert.throws(() => app.cli("recovery-check", kit));
  writeFileSync(file, "{");
  assert.throws(() => app.cli("init"));
  assert.equal(readFileSync(file, "utf8"), "{");
  rmSync(file);
  assert.throws(() => app.cli("init"));
  assert.equal(existsSync(file), false);
  assert.equal(sha(readFileSync(app.file)), before);
  assert.ok(readFileSync(kit).equals(privateKey));
});

test("Une archive modifiée, tronquée ou privée de sa preuve d’origine ne publie aucune donnée", (t) => {
  const { root, kit, install } = fixture(t);
  const src = install("source"),
    dest = install("target");
  src.cli("init");
  const backup = join(root, "archive");
  src.cli("backup", backup);
  const file = join(backup, "data.ptbackup");
  const original = readFileSync(file);
  const modified = Buffer.from(original);
  modified[Math.floor(original.length / 2)] ^= 1;
  const forged = Buffer.from(original);
  forged[forged.length - 1] ^= 1;
  for (const payload of [modified, forged, original.subarray(0, -64)]) {
    writeFileSync(file, payload);
    assert.throws(() => dest.cli("restore", backup, kit));
    assert.deepEqual(
      readdirSync(dest.data).filter((f) => f !== ".peritumia-lock"),
      [],
    );
  }
  writeFileSync(file, original);
  const recovery = JSON.parse(readFileSync(kit, "utf8"));
  recovery.authKey = randomBytes(32).toString("base64");
  const invalid = join(root, "bad.kit");
  writeFileSync(invalid, JSON.stringify(recovery), { mode: 0o600 });
  assert.throws(
    () => dest.cli("restore", backup, invalid),
    /origine|intégrité/i,
  );
  assert.equal(dest.cli("state"), "new");
  dest.cli("check-backup", backup, kit);
});

test("Une migration sans la bonne clé des accès laisse intacts la base et les identifiants historiques", (t) => {
  const { install, kit } = fixture(t);
  const src = install("legacy");
  const { credentials } = seed(src.data);
  const file = join(src.data, legacyKey),
    wrong = randomBytes(32);
  writeFileSync(file, wrong);
  const before = sha(readFileSync(src.file));
  assert.throws(() => src.cli("migrate"));
  assert.equal(src.cli("state"), "legacy");
  assert.equal(sha(readFileSync(src.file)), before);
  assert.ok(readFileSync(file).equals(wrong));
  assert.deepEqual(
    readdirSync(src.data)
      .filter((f) => f !== ".peritumia-lock")
      .sort(),
    [legacyKey, dbName],
  );
  // An operator must be able to retry at the same paths after correcting the key.
  assert.equal(existsSync(kit), false);
  if (existsSync(src.keys)) assert.deepEqual(readdirSync(src.keys), []);
  writeFileSync(file, credentials);
  src.cli("migrate");
  src.cli("verify");
});

test("La migration préserve une base étrangère, une base liée et une installation ouverte par l’ancien serveur", (t) => {
  const { root, kit, install } = fixture(t);
  const src = install("source");
  const other = install("other");
  const foreign = new DatabaseSync(other.file);
  foreign.exec("CREATE TABLE users(id INTEGER PRIMARY KEY)");
  foreign.close();
  assert.throws(() => other.cli("migrate"), /non reconnue/);
  assert.equal(other.cli("state"), "legacy");
  seed(src.data);
  const before = sha(readFileSync(src.file));
  const link = join(root, "copy.sqlite");
  linkSync(src.file, link);
  assert.throws(() => src.cli("migrate"), /lien/);
  rmSync(link);
  const previous = new DatabaseSync(src.file);
  try {
    previous.exec("BEGIN IMMEDIATE");
    assert.throws(() => src.cli("migrate"), /ancienne version|utilisation/);
  } finally {
    previous.close();
  }
  assert.equal(sha(readFileSync(src.file)), before);
  assert.equal(existsSync(kit), false);
  assert.equal(src.cli("state"), "legacy");
  src.cli("migrate");
  src.cli("verify");
});
