import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const driver = "node_modules/better-sqlite3";
const builder = "scripts/build-sqlcipher.mjs";
// Each historical builder independently checks its archive before extraction.
// Pin the driver too, as its C++ sources are part of the executable module.
const legacyBuilder =
  "bbae09cc7408a7ee3445a5d433073484192fef874c34b9ade0564cc21fc91882";
const rc4Builder =
  "cdb102c3f0ac56601d93399fc88daf994c9a4624c9135de03b65c0dc8dcc7d82";
const legacyDriverIntegrity =
  "sha512-dq9AtApgg5PGFtBzPFSBl3HZQjHok5gaQCM6zh2Yk0aSmDCs1CbnVI8/HgASQkNKsWFpseIO9beg5xxpYhbIfA==";
const json = (cwd, file) => JSON.parse(readFileSync(join(cwd, file), "utf8"));

export function prepareUpgradeDependencies({
  source,
  previous,
  target,
  baseline,
  check,
  cache = process.env.npm_config_cache || join(homedir(), ".npm"),
  previousArchive = process.env.PERITUMIA_PREVIOUS_SQLCIPHER_ARCHIVE,
  rc4Archive = process.env.PERITUMIA_RC4_SQLCIPHER_ARCHIVE,
}) {
  function lock(cwd) {
    const pkg = json(cwd, "package.json");
    const lock = json(cwd, "package-lock.json");
    check(
      pkg.version === lock.version && pkg.version === lock.packages[""].version,
      "Version incohérente dans le verrou npm.",
    );
    for (const field of ["dependencies", "devDependencies"])
      check(
        isDeepStrictEqual(pkg[field], lock.packages[""][field]),
        "Dépendances absentes du verrou npm.",
      );
    if (cwd === previous)
      check(pkg.version === baseline, "Version source inattendue.");
    else
      check(
        pkg.version !== baseline,
        "La cible doit être distincte de la version de départ.",
      );
    return lock.packages;
  }

  // Only share a binding if both the driver and the SQLCipher builder match.
  const original = lock(previous);
  const candidate = lock(target);
  const baselineBuilder = readFileSync(join(previous, builder));
  const reuse =
    baselineBuilder.equals(readFileSync(join(source, builder))) &&
    isDeepStrictEqual(original[driver], candidate[driver]);
  const isRc4 = baseline === "0.1.0-rc.4";
  const archive = isRc4 ? rc4Archive : previousArchive;
  const version = isRc4 ? "4.22.0" : "4.21.0";
  const knownPrevious =
    (isRc4 ||
      ["0.1.0-beta.11", "0.1.0-rc.1", "0.1.0-rc.2", "0.1.0-rc.3"].includes(
        baseline,
      )) &&
    original[driver]?.version === "12.11.1" &&
    original[driver].integrity === legacyDriverIntegrity &&
    createHash("sha256").update(baselineBuilder).digest("hex") ===
      (isRc4 ? rc4Builder : legacyBuilder);
  check(
    candidate[driver]?.integrity &&
      json(source, driver + "/package.json").version ===
        candidate[driver].version &&
      (reuse || knownPrevious),
    "Pilote ou compilation SQLCipher différents. Reconstruisez chaque version séparément.",
  );
  if (!reuse) {
    check(
      archive && existsSync(archive),
      `Archive SQLCipher ${version} requise. Définissez ${isRc4 ? "PERITUMIA_RC4_SQLCIPHER_ARCHIVE" : "PERITUMIA_PREVIOUS_SQLCIPHER_ARCHIVE"} avant le test hors ligne.`,
    );
  }
  const binding =
    "peritumia-sqlcipher-r2-" + process.versions.modules + ".node";
  const release = join(driver, "build/Release");
  for (const cwd of [previous, target]) {
    const result = spawnSync(
      "npm",
      [
        "ci",
        "--offline",
        "--cache",
        cache,
        "--ignore-scripts",
        "--omit=dev",
        "--no-audit",
        "--no-fund",
        "--no-update-notifier",
        "--logs-max=0",
      ],
      {
        cwd,
        env: { HOME: cwd, TMPDIR: cwd, PATH: process.env.PATH },
        stdio: "ignore",
        timeout: 120000,
      },
    );
    check(
      result.status === 0,
      "Installation npm hors ligne impossible. Vérifiez le cache npm et les empreintes des dépendances.",
    );
    if (cwd === previous && !reuse) {
      const build = spawnSync(process.execPath, [builder], {
        cwd,
        env: {
          HOME: cwd,
          TMPDIR: cwd,
          PATH: process.env.PATH,
          PERITUMIA_SQLCIPHER_ARCHIVE: resolve(archive),
        },
        stdio: "ignore",
        timeout: 240000,
      });
      check(
        build.status === 0,
        `Compilation hors ligne de SQLCipher ${version} impossible. Vérifiez l’archive et les outils de compilation.`,
      );
    } else {
      mkdirSync(join(cwd, release), { recursive: true });
      copyFileSync(join(source, release, binding), join(cwd, release, binding));
    }
  }
}
