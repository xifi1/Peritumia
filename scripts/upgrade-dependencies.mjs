import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const driver = "node_modules/better-sqlite3";
const builder = "scripts/build-sqlcipher.mjs";
const json = (cwd, file) => JSON.parse(readFileSync(join(cwd, file), "utf8"));

export function prepareUpgradeDependencies({
  source,
  previous,
  target,
  baseline,
  check,
  cache = process.env.npm_config_cache || join(homedir(), ".npm"),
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

  // Only the native module built by pretest:upgrade can be reused. Its driver
  // and SQLCipher source, build options and checks must match the verified
  // previous archive. Never share a node_modules tree across different locks.
  const original = lock(previous);
  const candidate = lock(target);
  check(
    original[driver]?.integrity &&
      isDeepStrictEqual(original[driver], candidate[driver]) &&
      json(source, driver + "/package.json").version ===
        original[driver].version &&
      readFileSync(join(previous, builder)).equals(
        readFileSync(join(source, builder)),
      ),
    "Pilote ou compilation SQLCipher différents. Reconstruisez chaque version séparément.",
  );
  const binding = "peritumia-sqlcipher-" + process.versions.modules + ".node";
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
    mkdirSync(join(cwd, release), { recursive: true });
    copyFileSync(join(source, release, binding), join(cwd, release, binding));
  }
}
