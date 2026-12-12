import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

function installation(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "peritumia-rotation-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = join(root, "data");
  const keys = join(root, "keys");
  const kit = join(root, "recovery.key");
  mkdirSync(data, { mode: 0o700 });
  function run(env: NodeJS.ProcessEnv, ...args: string[]) {
    return execFileSync(process.execPath, args, {
      env: {
        PATH: process.env.PATH,
        HOME: root,
        DOTENV_CONFIG_PATH: join(root, "no.env"),
        NODE_ENV: "production",
        DATA_DIR: data,
        PERITUMIA_KEY_DIR: keys,
        PERITUMIA_RECOVERY_FILE: kit,
        ...env,
      },
      stdio: "pipe",
      timeout: 20000,
      encoding: "utf8",
    }).trim();
  }
  const cli = (env: NodeJS.ProcessEnv, ...args: string[]) =>
    run(env, "scripts/data-maintenance.mjs", ...args);
  const masterKeys = () => (existsSync(keys) ? readdirSync(keys) : []);
  function ring() {
    const files = readdirSync(data).filter((f) => /^keyring-.*\.json$/.test(f));
    assert.equal(files.length, 1);
    const salt = readFileSync(join(data, "peritumia.sqlite"))
      .subarray(0, 16)
      .toString("hex");
    assert.equal(files[0], "keyring-" + salt + ".json");
    return JSON.parse(readFileSync(join(data, files[0]), "utf8")).info;
  }
  return { root, data, keys, kit, run, cli, masterKeys, ring };
}

test("La rotation manuelle préserve les données, puis le nouveau kit permet de récupérer une installation automatique sans sa clé locale", (t) => {
  const { root, keys, kit, run, cli, masterKeys, ring } = installation(t);
  const passphrase = join(root, "passphrase");
  const manual = { PERITUMIA_PASSPHRASE_FILE: passphrase };
  const secret = randomBytes(32).toString("base64") + "\n";
  writeFileSync(passphrase, secret, { mode: 0o600 });
  cli(manual, "init", "--manual");
  assert.equal(cli({}, "state"), "manual");
  assert.deepEqual(masterKeys(), []);
  const initial = ring();
  const originalKit = readFileSync(kit);
  assert.throws(() => cli({}, "verify"), /phrase secrète/i);
  writeFileSync(passphrase, randomBytes(32).toString("base64"));
  assert.throws(() => cli(manual, "verify"), /déverrouillage/i);
  assert.equal(ring().salt, initial.salt);
  writeFileSync(passphrase, secret);
  cli(manual, "verify");

  // Use the application's production opening path at both ends of the lifecycle.
  const open =
    "import {openStore} from './server/storage.mjs'; const db = openStore(process.env.DATA_DIR);";
  run(
    manual,
    "--input-type=module",
    "-e",
    open + "db.exec('CREATE TABLE sample AS SELECT 42 AS value'); db.close();",
  );
  cli(manual, "rotate-key");
  const rotated = ring();
  assert.notEqual(rotated.salt, initial.salt);
  assert.equal(rotated.initializedAt, initial.initializedAt);
  assert.equal(rotated.recipient.id, initial.recipient.id);
  assert.equal(rotated.mode, "manual");
  assert.deepEqual(masterKeys(), []);
  cli(manual, "verify");
  cli({}, "recovery-check", kit);

  cli(manual, "change-mode", "--automatic");
  rmSync(passphrase);
  assert.equal(cli({}, "state"), "automatic");
  cli({}, "verify");
  const automatic = ring();
  assert.deepEqual(masterKeys(), [automatic.salt + ".key"]);
  cli({}, "recovery-check", kit);
  const newKit = join(root, "new-recovery.key");
  cli({ PERITUMIA_RECOVERY_FILE: newKit }, "rotate-recovery");
  const renewed = ring();
  assert.notEqual(renewed.recipient.id, initial.recipient.id);
  assert.ok(readFileSync(kit).equals(originalKit));
  assert.equal(statSync(newKit).mode & 0o077, 0);
  assert.deepEqual(masterKeys(), [renewed.salt + ".key"]);
  assert.throws(() => cli({}, "recovery-check", kit), /déverrouillage/i);
  cli({}, "recovery-check", newKit);

  rmSync(keys, { recursive: true });
  assert.throws(() => cli({}, "verify"), /clé de démarrage absente/i);
  assert.throws(() => cli({}, "recover", kit), /déverrouillage/i);
  assert.equal(ring().salt, renewed.salt);
  assert.deepEqual(masterKeys(), []);
  cli({}, "recover", newKit);
  cli({}, "verify");
  const recovered = ring();
  assert.equal(recovered.mode, "automatic");
  assert.equal(recovered.recipient.id, renewed.recipient.id);
  assert.notEqual(recovered.salt, renewed.salt);
  assert.deepEqual(masterKeys(), [recovered.salt + ".key"]);
  assert.equal(
    run(
      {},
      "--input-type=module",
      "-e",
      open +
        "console.log(db.prepare('SELECT value FROM sample').get().value); db.close();",
    ),
    "42",
  );
});

test("L’initialisation refuse les clés de démarrage dans le répertoire des données avant toute publication", (t) => {
  const { data, kit, cli } = installation(t);
  const file = join(data, "provided.key");
  const secret = randomBytes(32);
  writeFileSync(file, secret, { mode: 0o600 });
  for (const env of [
    { PERITUMIA_MASTER_FILE: file },
    { PERITUMIA_KEY_DIR: data },
    { PERITUMIA_KEY_DIR: join(data, "inside") },
  ]) {
    assert.throws(
      () => cli(env, "init"),
      /en dehors du répertoire des données/i,
    );
    assert.equal(cli({}, "state"), "new");
    assert.equal(existsSync(kit), false);
    assert.ok(readFileSync(file).equals(secret));
    assert.deepEqual(
      readdirSync(data).filter((f) => f !== ".peritumia-lock"),
      ["provided.key"],
    );
  }
});

test("La restauration ne transforme jamais implicitement le démarrage manuel en démarrage automatique", (t) => {
  const { root, kit, cli } = installation(t);
  const passphrase = join(root, "passphrase");
  writeFileSync(passphrase, randomBytes(32).toString("base64"), {
    mode: 0o600,
  });
  const manual = { PERITUMIA_PASSPHRASE_FILE: passphrase };
  const backup = join(root, "backup");
  const target = { DATA_DIR: join(root, "target") };
  cli(manual, "init", "--manual");
  cli(manual, "backup", backup);
  cli(target, "check-backup", backup, kit);
  assert.throws(() => cli(target, "restore", backup, kit), /--manual/);
  assert.equal(cli(target, "state"), "new");
  cli(target, "restore", backup, kit, "--automatic");
  assert.equal(cli(target, "state"), "automatic");
  cli(target, "verify");
  const second = { ...manual, DATA_DIR: join(root, "second") };
  writeFileSync(passphrase, randomBytes(32).toString("base64"));
  cli(second, "restore", backup, kit, "--manual");
  assert.equal(cli(second, "state"), "manual");
  cli(second, "verify");
});
