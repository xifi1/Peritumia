// No real object storage, credentials, data, private key or server.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config, upload, verify } from "./backup-cabinet.mjs";

const env = {
  PERITUMIA_BACKUP_BUCKET: "test-container",
  PERITUMIA_BACKUP_OWNER: "000000000001",
  PERITUMIA_BACKUP_PREFIX: "test-installation",
  PERITUMIA_RETENTION_DAYS: "3",
};
function fixture(t, age = 0) {
  const dir = mkdtempSync(join(tmpdir(), "pt-lock-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "data.ptbackup");
  const content = Buffer.alloc(4096);
  content.write("PTBACK01");
  content.writeBigUInt64BE(BigInt(Date.now() - age), 8);
  writeFileSync(file, content, { mode: 0o600 });
  let state;
  function submit(args) {
    const field = (name) => {
      assert.ok(args.includes(name));
      return args[args.indexOf(name) + 1];
    };
    assert.equal(field("--expected-bucket-owner"), env.PERITUMIA_BACKUP_OWNER);
    if (args[0] === "put-object") {
      assert.equal(field("--if-none-match"), "*");
      assert.equal(field("--object-lock-mode"), "COMPLIANCE");
      assert.equal(field("--body"), file);
      state = {
        VersionId: "example/mV1",
        ChecksumSHA256: field("--checksum-sha256"),
        ObjectLockMode: field("--object-lock-mode"),
        ObjectLockRetainUntilDate: field("--object-lock-retain-until-date"),
        ContentLength: content.length,
        LastModified: new Date().toISOString(),
        Metadata: { created: field("--metadata").split("=")[1] },
      };
    } else {
      assert.equal(args[0], "head-object");
      assert.equal(field("--version-id"), state.VersionId);
      assert.equal(field("--checksum-mode"), "ENABLED");
    }
    return state;
  }
  return { dir, submit, get: () => state };
}
test("L’adresse et les limites de rétention sont explicites", () => {
  for (const [name, value] of [
    ["PERITUMIA_BACKUP_OWNER", ""],
    ["PERITUMIA_BACKUP_PREFIX", "../cabinet"],
    ["PERITUMIA_BACKUP_BUCKET", ""],
    ["PERITUMIA_RETENTION_DAYS", "0"],
    ["PERITUMIA_RETENTION_DAYS", "5000"],
  ])
    assert.throws(() => config({ ...env, [name]: value }));
});
test("Copie immuable liée à une version et à une empreinte", async (t) => {
  const { dir, submit, get } = fixture(t);
  const opts = config(env);
  const receipt = await upload(opts, dir, submit);
  assert.deepEqual(
    JSON.parse(readFileSync(join(dir, "receipt.json"))),
    receipt,
  );
  assert.equal(verify(opts, receipt, submit), true);
  for (const [name, value] of [
    ["VersionId", "changed"],
    ["ObjectLockMode", "GOVERNANCE"],
    ["ObjectLockRetainUntilDate", new Date().toISOString()],
    ["ContentLength", 8192],
    ["ChecksumSHA256", "another"],
    ["Metadata", {}],
  ]) {
    assert.throws(() =>
      verify(opts, receipt, () => ({ ...get(), [name]: value })),
    );
  }
  assert.throws(() => verify(opts, { ...receipt, bucket: "wrong" }, submit));
  assert.throws(() =>
    verify(opts, { ...receipt, key: "test-installation/../../hidden" }, submit),
  );
});
test("La remise en ligne d’une ancienne copie ne rafraîchit pas sa date", async (t) => {
  const { dir, submit } = fixture(t, 90000000);
  await assert.rejects(upload(config(env), dir, submit));
});
test("Un fichier en clair ne part jamais vers le stockage objet", async (t) => {
  const { dir } = fixture(t);
  writeFileSync(join(dir, "data.ptbackup"), Buffer.alloc(4000));
  let called = false;
  await assert.rejects(
    upload(config(env), dir, () => {
      called = true;
    }),
  );
  assert.equal(called, false);
});
