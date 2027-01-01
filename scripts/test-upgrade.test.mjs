import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { prepareUpgradeDependencies } from "./upgrade-dependencies.mjs";

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "upgrade-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("La migration isole les verrous npm et refuse de partager un pilote incompatible", (t) => {
  const dir = sandbox(t);
  const source = join(dir, "source");
  const previous = join(dir, "previous");
  const target = join(dir, "target");
  const baseline = "0.1.0-rc.4";
  const driver = "node_modules/better-sqlite3";
  const binding = join(
    driver,
    "build/Release",
    "peritumia-sqlcipher-r2-" + process.versions.modules + ".node",
  );
  const write = (cwd, file, value) =>
    writeFileSync(join(cwd, file), JSON.stringify(value));
  const prepare = () =>
    prepareUpgradeDependencies({
      source,
      previous,
      target,
      baseline,
      check: assert.ok,
      cache: join(dir, "cache"),
    });
  // Tiny local packages exercise npm's actual integrity checks, with no
  // registry access and no installed dependency from the checkout.
  mkdirSync(join(dir, "package"));
  function pack(name, version) {
    write(dir, "package/package.json", {
      name,
      version,
      scripts: { postinstall: "exit 1" },
    });
    const file = name + "-" + version + ".tgz";
    execFileSync("tar", ["-czf", file, "package"], { cwd: dir });
    const hash = createHash("sha512")
      .update(readFileSync(join(dir, file)))
      .digest("base64");
    return {
      version,
      resolved: "file:../" + file,
      integrity: "sha512-" + hash,
    };
  }
  const native = pack("better-sqlite3", "1.0.0");
  for (const cwd of [source, previous]) {
    mkdirSync(join(cwd, "scripts"), { recursive: true });
    write(cwd, "scripts/build-sqlcipher.mjs", "identique");
  }
  mkdirSync(join(source, driver, "build/Release"), { recursive: true });
  write(source, driver + "/package.json", { version: native.version });
  write(source, binding, "pilote");
  function project(cwd, version, dependency, sqliteDriver = native) {
    const pkg = {
      name: "test",
      version,
      dependencies: {
        "better-sqlite3": sqliteDriver.resolved,
        semver: dependency.resolved,
      },
    };
    mkdirSync(cwd, { recursive: true });
    write(cwd, "package.json", pkg);
    write(cwd, "package-lock.json", {
      name: pkg.name,
      version,
      lockfileVersion: 3,
      packages: {
        "": pkg,
        [driver]: sqliteDriver,
        "node_modules/semver": dependency,
      },
    });
  }
  const old = pack("semver", "7.8.5");
  const current = pack("semver", "7.8.6");
  project(previous, "0.1.0-rc.1", old);
  project(target, "0.1.0-rc.5", current);
  assert.throws(prepare, /Version source inattendue/);
  project(previous, baseline, old);
  project(target, baseline, current);
  assert.throws(prepare, /distincte de la version de départ/);
  project(target, "0.1.0-rc.5", current);
  project(previous, baseline, old, pack("better-sqlite3", "0.9.0"));
  assert.throws(prepare, /SQLCipher différents/);
  project(previous, baseline, old);
  prepare();
  for (const [cwd, expected] of [
    [previous, old],
    [target, current],
  ]) {
    assert.equal(
      JSON.parse(readFileSync(join(cwd, "node_modules/semver/package.json")))
        .version,
      expected.version,
    );
    assert.deepEqual(
      readFileSync(join(cwd, binding)),
      readFileSync(join(source, binding)),
    );
  }
  project(previous, baseline, {
    ...old,
    integrity: "sha512-" + Buffer.alloc(64).toString("base64"),
  });
  assert.throws(prepare, /Installation npm hors ligne impossible/);
  write(source, "scripts/build-sqlcipher.mjs", "modifié");
  assert.throws(prepare, /SQLCipher différents/);
});

test("Une archive source inconnue est refusée avant extraction et sans fuite dans les journaux", (t) => {
  const dir = sandbox(t);
  const file = join(dir, "archive.tar.gz");
  writeFileSync(file, "contenu à ne pas afficher");
  for (const args of [[], ["0.1.0-rc.4", "--cache-only"]]) {
    const result = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "test-upgrade.mjs"), file, ...args],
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
  }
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
