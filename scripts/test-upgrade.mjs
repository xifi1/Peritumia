// Real, offline upgrade on disposable volumes. Never inherit provider settings,
// load a checkout's .env, or print API payloads, recovery material or child logs.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { sourceFile } from "./bundle-sources.mjs";

const source = resolve(import.meta.dirname, "..");
const baseline = "0.1.0-beta.11";
const archive =
  process.argv[2] ??
  join(
    source,
    "releases",
    "v" + baseline,
    "publication",
    "peritumia-" + baseline + "-source.tar.gz",
  );
// Published checksum for peritumia-0.1.0-beta.11-source.tar.gz. Do not trust a
// checksum supplied alongside an unverified archive.
const digest =
  "a12e6121dab0a8e88e4f4fe681c8247b5d936c7779dd674d18e1d19863a4bf01";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const offline = [
  "--import",
  new URL("../tests/helpers/upgrade-offline.mjs", import.meta.url).href,
];
process.umask(0o077);
const work = mkdtempSync(join(tmpdir(), "peritumia-upgrade-"));
const at = (name) => join(work, name);
const beta = at("beta"),
  target = at("target"),
  kit = at("recovery"),
  audit = at("network");
const marker = "FICTIF-" + randomUUID();
const database = (data) => readFileSync(join(data, "peritumia.sqlite"));
class Failure extends Error {}
function check(ok, message) {
  if (!ok) throw new Failure(message);
}
function prepare() {
  check(
    process.argv.length <= 3 && existsSync(archive),
    "Indiquez le chemin de l’archive source de la bêta 11.",
  );
  const bytes = readFileSync(archive);
  check(
    sha256(bytes) === digest,
    "Empreinte SHA-256 de la bêta 11 incorrecte.",
  );
  mkdirSync(beta);
  execFileSync("tar", ["-xzf", "-", "--strip-components=1"], {
    cwd: beta,
    input: bytes,
    env: { PATH: process.env.PATH },
    stdio: ["pipe", "ignore", "pipe"],
  });
  const files = readFileSync(
    sourceFile(source, "scripts/application-sources.txt"),
    "utf8",
  )
    .trim()
    .split(/\r?\n/);
  for (const name of files) {
    if (
      !/^(server\/|shared\/|src\/|scripts\/data-maintenance\.mjs$|package(-lock)?\.json$|tsconfig\.json$)/.test(
        name,
      )
    )
      continue;
    const input = sourceFile(source, name);
    mkdirSync(dirname(join(target, name)), { recursive: true });
    copyFileSync(input, join(target, name));
  }
  // The SQLCipher binding is already built for this Node ABI. Share dependencies
  // only while the two complete lock graphs (apart from the version) agree.
  function dependencies(cwd) {
    const lock = JSON.parse(
      readFileSync(join(cwd, "package-lock.json"), "utf8"),
    );
    const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    check(
      pkg.version === lock.version && pkg.version === lock.packages[""].version,
      "Version incohérente dans le verrou npm.",
    );
    for (const field of ["dependencies", "devDependencies"])
      check(
        isDeepStrictEqual(pkg[field], lock.packages[""][field]),
        "Dépendances absentes du verrou npm.",
      );
    if (cwd === beta)
      check(pkg.version === baseline, "Version source inattendue.");
    else
      check(
        pkg.version !== baseline,
        "La cible doit être distincte de la bêta 11.",
      );
    delete lock.version;
    delete lock.packages[""].version;
    return lock;
  }
  check(
    isDeepStrictEqual(dependencies(beta), dependencies(target)),
    "Dépendances différentes de la bêta 11. Prévoir des installations npm séparées.",
  );
  for (const cwd of [beta, target])
    symlinkSync(join(source, "node_modules"), join(cwd, "node_modules"), "dir");
  console.log("Bêta 11 authentifiée par SHA-256, dépendances identiques.");
}

function volume(name) {
  const data = at(name);
  writeFileSync(data + ".key", randomBytes(32), { flag: "wx", mode: 0o600 });
  return data;
}
function environment(data) {
  return {
    HOME: work,
    TMPDIR: work,
    PATH: process.env.PATH,
    DATA_DIR: data,
    PERITUMIA_MASTER_FILE: data + ".key",
    PERITUMIA_RECOVERY_FILE: kit,
    QUALIFICATION_NETWORK_AUDIT: audit,
    DOTENV_CONFIG_QUIET: "true",
    BIND_HOST: "127.0.0.1",
  };
}
function cli(cwd, data, args, expectedError, key = data) {
  const result = spawnSync(
    process.execPath,
    [...offline, "scripts/data-maintenance.mjs", ...args],
    {
      cwd,
      env: { ...environment(data), PERITUMIA_MASTER_FILE: key + ".key" },
      encoding: "utf8",
      timeout: 60000,
    },
  );
  check(
    !result.error &&
      result.status === (expectedError ? 1 : 0) &&
      (!expectedError || result.stderr.includes(expectedError)),
    "Résultat inattendu de la commande " +
      args[0] +
      (expectedError ? " (refus attendu)." : "."),
  );
  if (args[0] === "state")
    check(
      result.stdout.trim() === "automatic",
      "Mode automatique non conservé.",
    );
}
function storage(cwd, data) {
  cli(cwd, data, ["state"]);
  cli(cwd, data, ["verify"]);
  cli(cwd, data, ["recovery-check", kit]);
  const db = database(data);
  check(
    !existsSync(join(data, ".temporary-test.key")) &&
      db.length > 4096 &&
      !db.includes(marker) &&
      !db.includes("SQLite format 3\0"),
    "Base SQLCipher attendue.",
  );
  return db.subarray(0, 16);
}
function backup(cwd, data, dest) {
  cli(cwd, data, ["backup", dest]);
  cli(cwd, data, ["check-backup", dest, kit]);
  const bytes = readFileSync(join(dest, "data.ptbackup"));
  check(
    bytes.subarray(0, 8).toString() === "PTBACK01" && !bytes.includes(marker),
    "Sauvegarde chiffrée attendue.",
  );
  return bytes;
}
function restore(cwd, dest, snapshot, original, salt) {
  cli(cwd, dest, ["restore", snapshot, kit, "--automatic"]);
  check(!storage(cwd, dest).equals(salt), "Sel SQLCipher non renouvelé.");
  cli(cwd, dest, ["verify"], "Déverrouillage impossible", original);
}

async function withAPI(cwd, data, run) {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const origin = "http://127.0.0.1:" + port;
  const app = spawn(
    process.execPath,
    [...offline, "--import", "tsx", "server/index.ts"],
    {
      cwd,
      env: { ...environment(data), PORT: String(port) },
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  const closed = once(app, "close").catch(() => undefined);
  let startup = "";
  app.stdout.on("data", (chunk) => (startup = (startup + chunk).slice(-1024)));
  try {
    // Wait for this child's listen callback before addressing the selected port.
    for (
      let i = 0;
      i < 300 &&
      !startup.includes(origin) &&
      app.exitCode === null &&
      app.signalCode === null;
      i++
    )
      await delay(100);
    check(startup.includes(origin), "Démarrage de l’API locale impossible.");
    const health = await fetch(origin + "/healthz", {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    check(health.ok && (await health.json()).ready, "API locale indisponible.");
    await run(api(origin));
    check(
      app.exitCode === null && app.signalCode === null,
      "Arrêt inattendu de l’API.",
    );
  } finally {
    if (app.exitCode === null && app.signalCode === null) app.kill("SIGTERM");
    const timer = setTimeout(() => app.kill("SIGKILL"), 3000);
    try {
      await closed;
    } finally {
      clearTimeout(timer);
    }
    check(!existsSync(audit), "Tentative de connexion sortante.");
  }
}

function api(origin) {
  return async (path, auth, body, expected = [200, 201], extra = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(origin + "/api" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "x-peritumia-client": "local",
        ...(auth.cookie ? { cookie: auth.cookie } : {}),
        ...(auth.token
          ? { authorization: "Bearer " + auth.token + (auth.code ?? "") }
          : {}),
        ...(body && !form ? { "content-type": "application/json" } : {}),
        ...extra,
      },
      body: form ? body : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const route = path.replace(/[^/]{20,}/g, "…");
    check(
      expected.includes(response.status),
      route + " HTTP " + response.status + " au lieu de " + expected.join("/"),
    );
    if (!response.ok) {
      await response.body?.cancel();
      return;
    }
    if (path.startsWith("/auth/") && body)
      auth.cookie = response.headers
        .getSetCookie()
        .map((s) => s.split(";")[0])
        .join("; ");
    return path.endsWith("/file")
      ? Buffer.from(await response.arrayBuffer())
      : response.json();
  };
}

function account(name) {
  return {
    name,
    email: randomUUID() + "@example.test",
    password: randomUUID() + "Fic!09",
  };
}
const owner = account("Camille Fictive"),
  outsider = account("Alexis Fictif");
const receipt = randomUUID();
const pending = Buffer.from("En attente " + marker);
const next = "Audience fictive sans date";
async function identify(request, user) {
  const { email, password, name } = user;
  if (!user.id) {
    const result = await request("/auth/register", user, {
      email,
      password,
      name,
    });
    user.id = result.user.id;
    user.workspace = result.workspace.id;
  } else {
    await request("/auth/me", user, undefined, [401]);
    await request("/auth/login", user, { email, password });
  }
  const me = await request("/auth/me", user);
  check(
    me.user.id === user.id &&
      me.user.email === email &&
      me.workspace.id === user.workspace,
    "Identité ou espace non conservé.",
  );
}
async function seed(request) {
  for (const user of [owner, outsider]) await identify(request, user);
  const matter = await request("/matters", owner, {
    title: "Dossier " + marker,
    client: "Atelier fictif",
    area: "Civil",
    visibility: "private",
  });
  const form = new FormData();
  form.append("matterId", matter.id);
  form.append(
    "file",
    new Blob([marker], { type: "text/markdown" }),
    "preuve.md",
  );
  const piece = await request("/import", owner, form);
  const draft = await request("/drafts", owner, {
    matterId: matter.id,
    title: "Courrier fictif",
    html: "<p>" + marker + "</p>",
  });
  const client = "/matters/" + matter.id + "/client";
  const portal = client + "/portal",
    deposits = client + "/deposits";
  const share = () =>
    request(portal, owner, {
      days: 2,
      requests: [],
      recipient: "Client fictif",
      next,
      instruction: "",
      documents: [],
      fees: null,
      confirmed: true,
    });
  const revoked = await share();
  await request("/client-portal", revoked);
  await request(portal + "/" + revoked.id + "/revoke", owner, {});
  const active = await share();
  const doc = await request(client + "/requests", owner, {
    id: randomUUID(),
    expected: 0,
    label: "Facture fictive",
    provider: "Client fictif",
    received: false,
    pieceId: null,
  });
  const deposit = await request(deposits, owner, {
    days: 2,
    requests: [{ id: doc.id, revision: doc.revision }],
  });
  const [item] = (await request("/client-deposits", deposit)).items;
  const upload = new FormData();
  upload.append(
    "file",
    new Blob([pending], { type: "text/plain" }),
    "attente.txt",
  );
  await request("/client-deposits/" + item.id, deposit, upload, [200, 201], {
    "x-deposit-receipt": receipt,
  });
  return {
    matter,
    piece,
    draft,
    portal,
    deposits,
    revoked,
    active,
    deposit,
    item,
    download: client + "/submissions/" + item.id + "/" + receipt + "/file",
  };
}
async function revoke(request, f) {
  await request(f.portal + "/" + f.active.id + "/revoke", owner, {});
  await request(f.deposits + "/" + f.deposit.id + "/revoke", owner, {});
}

async function verify(request, f, { login = true, links = true, note } = {}) {
  if (login)
    for (const user of [owner, outsider]) await identify(request, user);
  const s = await request("/state", owner);
  const [matter] = s.matters,
    [piece] = s.pieces;
  check(
    s.matters.length === 1 &&
      ["id", "reference", "title", "client", "visibility"].every(
        (k) => matter[k] === f.matter[k],
      ) &&
      matter.visibility === "private",
    "Dossier privé non conservé.",
  );
  check(
    s.pieces.length === 1 &&
      piece.id === f.piece.id &&
      piece.matterId === matter.id &&
      piece.contentHash === sha256(marker) &&
      piece.pages[0].text.includes(marker),
    "Pièce modifiée.",
  );
  check(
    s.drafts.length === (note ? 2 : 1) &&
      s.drafts.some(
        (d) =>
          d.id === f.draft.id &&
          d.matterId === matter.id &&
          d.title === f.draft.title &&
          d.html.includes(marker),
      ),
    "Projet de courrier modifié.",
  );
  if (note) {
    check(
      s.drafts.some(
        (d) =>
          d.id === note.id &&
          d.matterId === matter.id &&
          d.title === note.title &&
          d.internalOnly &&
          d.html.includes(marker),
      ),
      "Note interne non conservée.",
    );
    const summary = await request(f.portal, owner);
    check(
      summary.publishable &&
        summary.documents.some((d) => d.title === f.draft.title && d.available),
      "Courrier témoin indisponible au partage.",
    );
    check(
      !summary.documents.some((d) => d.title === note.title),
      "Note interne proposée au partage.",
    );
  }
  const other = await request("/state", outsider);
  check(
    ["matters", "pieces", "drafts"].every((k) => other[k].length === 0),
    "Cloisonnement des comptes rompu.",
  );
  await request(f.portal, outsider, undefined, [403, 404]);
  await request(f.download, outsider, undefined, [403, 404]);
  check((await request(f.download, owner)).equals(pending), "Dépôt modifié.");
  const deposit = (await request(f.deposits, owner)).find(
    (d) => d.id === f.deposit.id,
  );
  check(
    deposit?.revoked === !links &&
      deposit.items[0].state === "pending" &&
      deposit.items[0].receipt === receipt,
    "État ou reçu du dépôt modifié.",
  );
  await request("/client-portal", f.revoked, undefined, [404]);
  const status = links ? [200] : [404];
  const view = await request("/client-portal", f.active, undefined, status);
  const portal = await request(
    "/client-deposits",
    f.deposit,
    undefined,
    status,
  );
  if (links) {
    check(
      portal.items[0].id === f.item.id && portal.items[0].state === "pending",
      "Dépôt absent.",
    );
    check(
      JSON.stringify(view).includes(next) &&
        !JSON.stringify(view).includes(marker),
      "Publication incorrecte.",
    );
  }
}

async function run() {
  prepare();
  const live = volume("live"),
    control = volume("control"),
    recovered = volume("recovered"),
    rollback = volume("rollback");
  const before = at("before"),
    after = at("after"),
    corrupt = at("corrupt");
  cli(beta, live, ["init", "--automatic"]);
  let f, note;
  await withAPI(beta, live, async (request) => {
    f = await seed(request);
    await verify(request, f, { login: false });
  });
  const salt = storage(beta, live);
  const damaged = backup(beta, live, before);
  console.log(
    "Bêta 11 · deux comptes, dossier privé, pièce, projet et dépôt en attente sauvegardés.",
  );
  cli(
    beta,
    live,
    ["restore", before, kit, "--automatic"],
    "destination doit être vide",
  );
  cli(beta, live, ["verify"], "Déverrouillage impossible", control);
  damaged[damaged.length - 7] ^= 1;
  mkdirSync(corrupt);
  writeFileSync(join(corrupt, "data.ptbackup"), damaged);
  cli(
    target,
    control,
    ["check-backup", corrupt, kit],
    "intégrité de la sauvegarde invalide",
  );
  cli(target, control, ["check-backup", before, kit]);
  console.log(
    "Refus confirmés · destination occupée, mauvaise clé, sauvegarde altérée.",
  );
  restore(target, control, before, live, salt);
  await withAPI(target, control, (request) => verify(request, f));
  console.log(
    "Restauration indépendante du cliché bêta sur la cible vérifiée.",
  );
  await withAPI(target, live, async (request) => {
    await verify(request, f);
    note = await request("/drafts", owner, {
      matterId: f.matter.id,
      title: "Note interne fictive",
      html: "<p>" + marker + "</p>",
      internalOnly: true,
    });
    await revoke(request, f);
    await verify(request, f, { login: false, links: false, note });
  });
  await withAPI(target, live, (request) =>
    verify(request, f, { links: false, note }),
  );
  check(
    storage(target, live).equals(salt),
    "Sel SQLCipher modifié lors de la mise à niveau.",
  );
  backup(target, live, after);
  restore(target, recovered, after, live, salt);
  await withAPI(target, recovered, (request) =>
    verify(request, f, { links: false, note }),
  );
  console.log(
    "Mise à niveau, redémarrage et restauration cible · note interne conservée, accès révoqués en 404.",
  );
  // A rollback uses only the old snapshot on a fresh volume, never the upgraded
  // volume. Its two live links must be revoked again before any reopening.
  const upgraded = sha256(database(live));
  restore(beta, rollback, before, live, salt);
  await withAPI(beta, rollback, async (request) => {
    await verify(request, f);
    await revoke(request, f);
    await verify(request, f, { login: false, links: false });
  });
  await withAPI(beta, rollback, (request) =>
    verify(request, f, { links: false }),
  );
  storage(beta, rollback);
  check(
    sha256(database(live)) === upgraded,
    "Le retour arrière a modifié la base mise à niveau.",
  );
  check(!existsSync(audit), "Tentative de connexion sortante.");
  console.log(
    "Retour bêta 11 isolé · portail et dépôt réactivés par le cliché, révocations rejouées puis vérifiées après redémarrage.",
  );
}
try {
  await run();
} catch (error) {
  console.error(
    "Échec de la qualification.",
    error instanceof Failure ? error.message : (error.code ?? error.name),
  );
  process.exitCode = 1;
} finally {
  rmSync(work, { force: true, recursive: true });
}
