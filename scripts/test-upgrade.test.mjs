import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "upgrade-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("Une archive source inconnue est refusée avant extraction et sans fuite dans les journaux", (t) => {
  const dir = sandbox(t);
  const file = join(dir, "archive.tar.gz");
  writeFileSync(file, "contenu à ne pas afficher");
  const result = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "test-upgrade.mjs"), file],
    {
      env: { TMPDIR: dir },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Empreinte SHA-256/);
  assert.doesNotMatch(
    result.stdout + result.stderr,
    /contenu à ne pas afficher|archive\.tar\.gz/,
  );
  assert.deepEqual(readdirSync(dir), ["archive.tar.gz"]);
});

test("Le garde de migration bloque et consigne fetch et TCP même si l'appelant ignore les erreurs", (t) => {
  const dir = sandbox(t);
  const audit = join(dir, "audit");
  const guard = new URL(
    "../tests/helpers/upgrade-offline.mjs",
    import.meta.url,
  );
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      guard.href,
      "--input-type=module",
      "-e",
      `import { connect } from "node:net";
     try { await fetch("http://127.0.0.1:1"); } catch {}
     try { connect(1, "127.0.0.1"); } catch {}`,
    ],
    {
      env: { TMPDIR: dir, QUALIFICATION_NETWORK_AUDIT: audit },
      timeout: 5000,
    },
  );
  assert.equal(result.status, 0);
  assert.equal(
    readFileSync(audit, "utf8"),
    "outbound-attempt\noutbound-attempt\n",
  );
});
