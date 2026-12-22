import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The registry manifest digest and the local image ID are independent.
const local = "sha256:" + "a".repeat(64);
const remote = "docker.io/xifi1/peritumia@sha256:" + "b".repeat(64);
const hubProfile = readFileSync("compose.docker-hub.yaml", "utf8");
const published = hubProfile.match(
  /^x-peritumia-release: (docker\.io\/xifi1\/peritumia@sha256:[a-f0-9]{64})$/m,
)[1];
const hubVersion = hubProfile.match(
  /^x-peritumia-version: ([\d.]+(?:-[\w.]+)?)$/m,
)[1];
const { version } = JSON.parse(readFileSync("package.json", "utf8"));

function fixture(t, server = false) {
  const dir = mkdtempSync(join(tmpdir(), "pt-image-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, "install.env");
  writeFileSync(join(dir, "lsof"), '#!/bin/sh\n[ -n "$OCCUPIED" ]\n', {
    mode: 0o700,
  });
  const kit = join(dir, "kit");
  const backup = join(dir, "backup");
  writeFileSync(join(dir, "logger"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  writeFileSync(
    join(dir, "docker"),
    `#!/bin/sh
set -eu
printf '%s\\n' "$*" >> "$HOME/calls"
case "$*" in
  "info --format {{.OSType}}/{{.Architecture}}") echo "\${PLATFORM:-linux/arm64}" ;;
  "info --format {{.MemTotal}}") echo 5400000000 ;;
  "compose version --short") echo "\${COMPOSE_VERSION:-2.25.0}" ;;
  "volume ls "*) printf '%s' "\${PREVIOUS:-}" ;;
  "ps -aq "*) printf '%s' "\${IN_USE:-}" ;;
  "compose "*" ps -a -q app") echo app-container ;;
  "inspect "*" app-container") echo "running / \${HEALTH:-healthy}" ;;
  "run "*" --entrypoint /bin/df "*)
    if [ -n "\${COLD:-}" ] && [ ! -f "$HOME/install.env" ]; then exit 1; fi
    echo '/dev/fixture 30000000 28000000 2000000 93% /' ;;
  "image inspect "*)
    case "$5" in
      "$REGISTRY") [ -f "$HOME/pulled" ] || exit 1 ;;
      "$LOCAL") [ -z "\${ABSENT:-}" ] || exit 1 ;;
      *-app:local) [ "$(cat "$HOME/alias")" = "$5" ] || exit 1
        if [ -n "\${MISMATCH:-}" ]; then echo "$OTHER"; exit; fi ;;
      *) exit 1 ;;
    esac
    echo "$LOCAL" ;;
  "image pull $REGISTRY") touch "$HOME/pulled"; echo "pull complete" ;;
  "image tag $LOCAL "*) echo "$4" > "$HOME/alias" ;;
  "run "*'node -e '*) echo 'fakeoffice fakesetup' ;;
  "run "*'keygen --output-pipe') echo fakekit ;;
  "run "*'restore --pipe '*) cat >/dev/null ;;
  "compose "*" build editor") if [ -n "\${RETAG:-}" ]; then echo stale > "$HOME/alias"; fi ;;
  "compose "*" maintenance state") echo "\${STATE:-automatic}" ;;
  "compose "*" maintenance backup "*) cat >/dev/null; echo fakebackup ;;
  "compose "*" --pipe"*) cat >/dev/null ;;
  "compose "*|info) ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o700 },
  );
  const run = (action, env = {}, ...args) =>
    execFileSync(
      "/bin/sh",
      [
        server ? "scripts/peritumia-server.sh" : "scripts/peritumia.sh",
        action,
        ...args,
      ],
      {
        env: {
          PATH: dir + ":/bin:/usr/bin",
          HOME: dir,
          REGISTRY: remote,
          LOCAL: local,
          OTHER: "sha256:" + "c".repeat(64),
          PERITUMIA_ENV_FILE: config,
          PERITUMIA_RECOVERY_FILE: kit,
          PERITUMIA_PROJECT: "pt-test",
          ...env,
        },
        stdio: "pipe",
      },
    );
  const calls = () => readFileSync(join(dir, "calls"), "utf8");
  return { config, kit, backup, calls, run };
}

test("Sans option, l’installation construit toujours l’application et l’éditeur", (t) => {
  const { config, run, calls } = fixture(t);
  run("init");
  run("up");
  run("verify");
  assert.doesNotMatch(readFileSync(config, "utf8"), /PERITUMIA_APP_IMAGE/);
  assert.match(calls(), /run --rm .* node:.*@sha256:/);
  assert.match(calls(), / build app editor$/m);
  assert.match(calls(), / build app$/m);
  assert.doesNotMatch(calls(), /^image |--no-build|--pull/m);
});

for (const server of [false, true]) {
  test(`init --docker-hub épingle l’image publiée en mode ${server ? "serveur" : "local"}`, (t) => {
    const { config, run, calls } = fixture(t, server);
    const env = { REGISTRY: published };
    const output = String(run("init", env, "--docker-hub"));
    if (hubVersion !== version) {
      assert.ok(
        output.includes("--docker-hub sélectionne l’image " + hubVersion),
      );
      assert.ok(output.includes("construire la version " + version));
    } else assert.doesNotMatch(output, /Attention, --docker-hub/);
    const settings = readFileSync(config, "utf8");
    assert.deepEqual(settings.match(/^PERITUMIA_APP_IMAGE=.*$/gm), [
      "PERITUMIA_APP_IMAGE=" + published,
    ]);
    run("init", env, "--docker-hub");
    assert.equal(readFileSync(config, "utf8"), settings);
    if (server) {
      writeFileSync(
        config,
        settings.replaceAll("cabinet.example", "cabinet.test"),
      );
      run("check", env);
    }
    run("up", env);
    assert.match(
      calls(),
      /compose\.docker-hub\.yaml up --no-build --pull never/,
    );
    assert.doesNotMatch(calls(), / build app|image tag| node:/);
    assert.deepEqual(calls().match(/^image pull .*$/gm), [
      "image pull " + published,
    ]);
  });
}

test("L’option Hub refuse un choix ambigu et conserve les installations existantes", (t) => {
  const { config, run } = fixture(t);
  assert.throws(() => run("init", {}, "--docker-hu"), /Usage/);
  assert.throws(
    () => run("init", { PERITUMIA_APP_IMAGE: local }, "--docker-hub"),
    /Choisissez/,
  );
  run("init");
  const original = readFileSync(config, "utf8");
  assert.throws(
    () => run("init", {}, "--docker-hub"),
    /Configuration existante/,
  );
  assert.equal(readFileSync(config, "utf8"), original);
});

test("Le manifeste épinglé est téléchargé une fois et conservé pour la suite", (t) => {
  const { config, kit, backup, run, calls } = fixture(t);
  run("init", { PERITUMIA_APP_IMAGE: remote });
  const settings = readFileSync(config, "utf8");
  assert.ok(settings.includes("PERITUMIA_APP_IMAGE=" + remote));
  assert.doesNotMatch(settings, /pull complete/);
  run("up", { STATE: "new" });
  run("backup", {}, backup);
  run("verify");
  run("check-backup", {}, backup, kit);
  run("restore", {}, backup, kit);
  run("drill", {}, backup, kit);
  const log = calls();
  assert.deepEqual(log.match(/^image pull .*$/gm), ["image pull " + remote]);
  assert.doesNotMatch(log, /image tag/);
  assert.match(log, /compose\.docker-hub\.yaml run --pull never/);
  assert.match(log, / build editor$/m);
  assert.doesNotMatch(log, / build( app.*)?$| node:|fakekit/m);
  assert.match(log, / up --no-build --pull never /);
  assert.match(log, / run --pull never .* maintenance verify /);
  const direct = log.match(/^run .*$/gm);
  assert.equal(direct.length, 3);
  for (const command of direct) {
    assert.match(command, /--pull=never .*--network none/);
    assert.ok(command.includes(local));
  }
  rmSync(join(config, "..", "pulled"));
  assert.throws(() => run("drill", {}, backup, kit), /hors ligne/);
  assert.throws(() => run("verify"), /hors ligne/);
  assert.equal(calls().match(/^image pull /gm).length, 1);
});

test("Le mode cabinet conserve le contrôle serveur et les constructions auxiliaires", (t) => {
  const { config, backup, kit, run, calls } = fixture(t, true);
  run("init", { PERITUMIA_APP_IMAGE: local });
  writeFileSync(
    config,
    readFileSync(config, "utf8").replaceAll("cabinet.example", "cabinet.test"),
  );
  run("check");
  run("up");
  // These are the two launcher calls made by backup-cabinet.mjs.
  run("backup", {}, backup);
  writeFileSync(kit, "fakekit", { mode: 0o600 });
  run("drill", {}, backup, kit);
  assert.match(
    calls(),
    /-e DEPLOYMENT_MODE=server maintenance backup --pipe --automatic/,
  );
  assert.match(calls(), /run --pull=never .*--network none .* restore --pipe/);
  assert.match(calls(), /compose.server.yaml build proxy$/m);
  assert.match(
    calls(),
    /compose.server.yaml build editor scanner-updates proxy$/m,
  );
  assert.match(calls(), / run --pull never .* scripts\/check-server.ts/);
  assert.doesNotMatch(calls(), /image pull| build app| node:/);
});

test("Un changement d’image sur une installation existante exige un choix persistant", (t) => {
  const { config, run, calls } = fixture(t);
  run("init");
  const settings = readFileSync(config, "utf8");
  assert.throws(
    () => run("up", { PERITUMIA_APP_IMAGE: local }),
    /Ajoutez la ligne/,
  );
  assert.equal(readFileSync(config, "utf8"), settings);
  for (const line of [
    " PERITUMIA_APP_IMAGE = " + local,
    "PERITUMIA_APP_IMAGE=",
    "PERITUMIA_APP_IMAGE=" + local + "\nPERITUMIA_APP_IMAGE=",
  ]) {
    writeFileSync(config, settings + line + "\n");
    assert.throws(() => run("up"), /PERITUMIA_APP_IMAGE/);
  }
  writeFileSync(config, settings + "PERITUMIA_APP_IMAGE=" + local + "\n");
  run("up");
  assert.match(calls(), / build editor$/m);
  assert.doesNotMatch(calls(), /image pull| build app/);
});

test("Les identifiants absents, contradictoires ou réétiquetés sont refusés", (t) => {
  const { run, calls } = fixture(t);
  assert.throws(
    () => run("init", { PERITUMIA_APP_IMAGE: local, ABSENT: 1 }),
    /locale absente/,
  );
  run("init", { PERITUMIA_APP_IMAGE: local });
  assert.throws(
    () => run("up", { PERITUMIA_APP_IMAGE: remote }),
    /Image différente/,
  );
  assert.throws(
    () => run("up", { COMPOSE_PROJECT_NAME: "autre" }),
    /COMPOSE_PROJECT_NAME/,
  );
  assert.throws(() => run("up", { MISMATCH: 1 }), /référence épinglée/);
  assert.throws(() => run("up", { ABSENT: 1 }), /locale absente/);
  run("stop", { ABSENT: 1 });
  assert.doesNotMatch(calls(), /image pull| build | maintenance | up /);
  assert.throws(() => run("up", { RETAG: 1 }), /référence épinglée/);
  assert.doesNotMatch(calls(), / maintenance | up /);
});

test("Aucun tag, autre dépôt, ID tronqué ou argument arbitraire ne passe à Docker", (t) => {
  const { run, calls } = fixture(t);
  for (const value of [
    "",
    "docker.io/xifi1/peritumia:latest",
    remote.replace("xifi1", "other"),
    local.slice(0, -1),
    local + "0",
    local.replace("a".repeat(64), "z".repeat(64)),
    remote + "\n",
    "--help",
  ]) {
    assert.throws(
      () => run("init", { PERITUMIA_APP_IMAGE: value }),
      /PERITUMIA_APP_IMAGE/,
    );
  }
  assert.doesNotMatch(calls(), /^image |^run | build /m);
});

test("Diagnostic local sans téléchargement ni écriture de configuration", (t) => {
  const { run, calls, config } = fixture(t);
  const stdout = String(run("doctor"));
  assert.match(stdout, /Diagnostic technique de disponibilité/);
  assert.match(stdout, /Contexte Docker actif/);
  assert.match(stdout, /linux\/arm64/);
  assert.match(stdout, /6 Go de mémoire/);
  assert.match(stdout, /Disque local/);
  assert.match(stdout, /Disque du moteur Docker : 1953/);
  assert.match(stdout, /15 Go/);
  assert.match(stdout, /8090 et 8091/);
  assert.throws(() => readFileSync(config), /ENOENT/);
  assert.doesNotMatch(calls(), /image pull| build | up |--env-file/);
  assert.match(calls(), /--pull=never --network none --read-only/);
  assert.throws(
    () => run("doctor", { PLATFORM: "windows/amd64" }),
    /Plateforme/,
  );
  assert.throws(
    () => run("doctor", { COMPOSE_VERSION: "v1.29.2" }),
    /Compose 2/,
  );
  assert.throws(() => run("doctor", { OCCUPIED: "1" }), /Port 8090 déjà/);
  assert.match(String(run("doctor", { COMPOSE_VERSION: "v2.23.1" })), /2.24.4/);
  assert.doesNotMatch(
    String(run("doctor", { COMPOSE_VERSION: "2.24.4" })),
    /recommandé pour Docker Hub/,
  );
});

test("Le premier téléchargement permet de mesurer le disque Docker avant la construction", (t) => {
  const { run, calls } = fixture(t);
  const stdout = String(run("install", { COLD: "1" }));
  assert.match(stdout, /Disque du moteur Docker : espace inconnu/);
  assert.match(stdout, /Disque du moteur Docker : 1953/);
  assert.match(
    calls(),
    /node -e [\s\S]*--entrypoint \/bin\/df [\s\S]*build app editor/,
  );
});

test("Installation en une commande et diagnostic après démarrage", (t) => {
  const { run, calls, config } = fixture(t);
  assert.throws(
    () => run("install", { PREVIOUS: "pt-test_app-data" }),
    /volumes existent/,
  );
  assert.throws(
    () => run("install", { IN_USE: "pt-test-app" }),
    /Nom de projet déjà/,
  );
  assert.throws(
    () => run("install", { PERITUMIA_APP_PORT: "8091" }),
    /distincts/,
  );
  assert.throws(() => run("install", {}, "--autre"), /Usage/);
  assert.doesNotMatch(calls(), / build | up |node -e/);
  const output = String(run("install"));
  assert.match(output, /Peritumia est prêt/);
  assert.doesNotMatch(output, /fakeoffice/);
  assert.match(calls(), /build app editor/);
  const before = readFileSync(config, "utf8");
  assert.throws(() => run("install"), /Installation existante/);
  assert.match(String(run("doctor")), /app : running \/ healthy/);
  assert.throws(
    () => run("doctor", { HEALTH: "unhealthy" }),
    /Service en échec/,
  );
  assert.equal(readFileSync(config, "utf8"), before);
});
test("Le raccourci install respecte le choix du profil et de l’image", (t) => {
  const localSetup = fixture(t);
  localSetup.run("install", { REGISTRY: published }, "--docker-hub");
  assert.match(localSetup.calls(), /compose\.docker-hub\.yaml up --no-build/);
  const serverSetup = fixture(t, true);
  assert.throws(() => serverSetup.run("install"), /réservé au mode local/);
});
