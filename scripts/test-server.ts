// Isolated HTTPS + SMTP integration test. No public DNS, ACME request or real mail.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  appendFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  rmSync,
  chmodSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import mammoth from "mammoth";
import { chromium, expect, type Page } from "@playwright/test";
import { smtpFixture } from "../tests/helpers/smtp";
const exec = promisify(execFile);
mkdirSync(".data", { recursive: true, mode: 0o700 });
const dir = mkdtempSync(resolve(".data/server-validation-"));
const project = `pt-https-test-${process.pid}-${randomBytes(4).toString("hex")}`;
const restored = project + "-restore";
let active = project;
const envFile = join(dir, "test.env"),
  configFile = join(dir, "compose.json");
const setup = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const appPort = Number(process.env.SERVER_TEST_APP_PORT || 18444),
  officePort = Number(process.env.SERVER_TEST_OFFICE_PORT || 18445);
const base = `https://localhost:${appPort}`;
let binary = "docker",
  prefix = ["compose"];
try {
  await exec(binary, [...prefix, "version"]);
} catch {
  binary = "docker-compose";
  prefix = [];
}
const composeArgs = (name: string, ...args: string[]) => [
  ...prefix,
  "-p",
  name,
  "-f",
  configFile,
  ...args,
];
const dc = (...args: string[]) =>
  exec(binary, composeArgs(active, ...args), {
    // Include a cold Go build and leave time for Compose to return the
    // diagnostics from its own 600-second readiness deadline.
    timeout: (args[0] === "build" ? 1800 : 660) * 1000,
    maxBuffer: 16 * 1024 * 1024,
  });
const smtpDir = join(dir, "smtp");
async function prepare() {
  mkdirSync(smtpDir);
  const fixture = smtpFixture(smtpDir);
  fixture.server.close();
  const fixtureDir = join(dir, "fixture");
  mkdirSync(fixtureDir, { mode: 0o755 });
  copyFileSync("tests/helpers/smtp.ts", join(fixtureDir, "smtp.ts"));
  writeFileSync(
    join(fixtureDir, "start.ts"),
    `import { createSMTPServer } from './smtp.ts'; import {writeFileSync} from 'node:fs'; const s=createSMTPServer('/mail/smtp.key','/mail/smtp.pem'); s.server.listen(2465,'0.0.0.0'); setInterval(()=>writeFileSync('/mail/messages.json',JSON.stringify(s.messages)),50);`,
  );
  const caddyFile = join(dir, "Caddyfile");
  writeFileSync(
    caddyFile,
    readFileSync("deploy/Caddyfile", "utf8").replace(
      "email {$ACME_EMAIL}",
      "local_certs",
    ),
  );
  chmodSync(caddyFile, 0o644);
  writeFileSync(
    envFile,
    `COMPOSE_PROJECT_NAME=${project}\nAPP_DOMAIN=localhost:${appPort}\nOFFICE_DOMAIN=localhost:${officePort}\nACME_EMAIL=test@example.test\nEURO_OFFICE_JWT_SECRET=${secret}\nSETUP_TOKEN=${setup}\nSMTP_HOST=smtp\nSMTP_PORT=2465\nSMTP_TLS=implicit\nSMTP_FROM=test@example.test\n`,
    { mode: 0o600 },
  );
  const rendered = JSON.parse(
    (
      await exec(
        binary,
        [
          ...prefix,
          "-p",
          project,
          "--profile",
          "maintenance",
          "--env-file",
          envFile,
          "-f",
          "compose.server.yaml",
          "config",
          "--format",
          "json",
        ],
        {
          // Do not let an operator's shell override the fixture's domains or SMTP.
          env: Object.fromEntries(
            Object.entries(process.env).filter(([key]) =>
              /^(PATH|HOME|TMPDIR|DOCKER_.*)$/.test(key),
            ),
          ),
        },
      )
    ).stdout,
  );
  // "compose config" expands the original project's resource names. Let
  // Compose derive them again from -p, including the recovery project's keys,
  // database, scanner, editor caches, proxy certificates and networks.
  delete rendered.name;
  for (const resource of [
    ...Object.values(rendered.volumes),
    ...Object.values(rendered.networks),
  ] as { name?: string; external?: boolean }[]) {
    if (resource.external) throw new Error("Ressource externe interdite");
    delete resource.name;
  }
  rendered.services.app.image = project + "-app:local";
  rendered.services.documents.image = rendered.services.app.image;
  rendered.services.maintenance.image = rendered.services.app.image;
  // Emulate an external secret store with a separate, disposable volume.
  // Only the test fixture has write access. No key passes through logs or argv.
  rendered.volumes["fixture-master"] = {};
  rendered.services["fixture-key"] = {
    image: rendered.services.app.image,
    network_mode: "none",
    read_only: true,
    cap_drop: ["ALL"],
    profiles: ["maintenance"],
    volumes: ["fixture-master:/data"],
    command: [
      "node",
      "-e",
      "require('node:fs').writeFileSync('/data/peritumia-master', require('node:crypto').randomBytes(32), {flag: 'wx',mode: 0o400})",
    ],
  };
  for (const service of [
    rendered.services.maintenance,
    rendered.services.app,
  ]) {
    service.environment.PERITUMIA_MASTER_FILE = "/run/secrets/peritumia-master";
    service.volumes.push("fixture-master:/run/secrets:ro");
  }
  rendered.services.app.environment.NODE_EXTRA_CA_CERTS = "/smtp-ca.pem";
  rendered.services.app.volumes.push({
    type: "bind",
    source: join(smtpDir, "smtp.pem"),
    target: "/smtp-ca.pem",
    read_only: true,
  });
  rendered.services.proxy.ports = [appPort, officePort].map((p) => ({
    target: p,
    published: String(p),
    host_ip: "127.0.0.1",
    protocol: "tcp",
  }));
  rendered.services.proxy.volumes = rendered.services.proxy.volumes.filter(
    (v: any) => v.target !== "/etc/caddy/Caddyfile",
  );
  rendered.services.proxy.volumes.push({
    type: "bind",
    source: caddyFile,
    target: "/etc/caddy/Caddyfile",
    read_only: true,
  });
  rendered.services.smtp = {
    image: rendered.services.app.image,
    user: "0:0",
    command: ["node", "--import", "tsx", "/fixture/start.ts"],
    volumes: [`${fixtureDir}:/fixture:ro`, `${smtpDir}:/mail`],
    networks: ["default"],
  };
  writeFileSync(configFile, JSON.stringify(rendered), { mode: 0o600 });
  return rendered;
}
const messages = () => {
  try {
    return JSON.parse(readFileSync(join(smtpDir, "messages.json"), "utf8")) as {
      to: string;
      text: string;
    }[];
  } catch {
    return [];
  }
};
async function mailLink(index: number, kind: string) {
  const pattern = new RegExp(`#${kind}=([A-Za-z0-9_-]{43})`);
  let token: string | undefined;
  await expect
    .poll(
      () => {
        token = messages()[index]?.text.match(pattern)?.[1];
        return Boolean(token);
      },
      { timeout: 15000 },
    )
    .toBe(true);
  return `${base}/app#${kind}=${token}`;
}
// Use a disposable authenticator in Chromium, never bypass the server's WebAuthn checks.
async function virtualKey(page: Page) {
  page.on("requestfailed", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /^\/api\/(auth\/(register|login|complete)|account\/onboarding)$/.test(
        path,
      )
    )
      console.error(`${path} — ${request.failure()?.errorText}`);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "usb",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  return { cdp, authenticatorId };
}
// Check each transition before clicking the next button. Never print the
// response body, which contains the challenge or the signed-in identity.
async function authStep(
  page: Page,
  button: string,
  action: "register" | "login" | "complete",
  next: "create" | "get" | "session",
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === `${base}/api/auth/${action}` &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: button, exact: true }).click(),
  ]);
  if (!response.ok())
    throw new Error(
      `${button} — HTTP ${response.status()} sur /auth/${action}`,
    );
  const result = await response.json();
  const valid =
    next === "session"
      ? !result.mfa && !!result.user?.id && !!result.workspace?.id
      : result.mfa?.mode === next && !!result.mfa.ticket;
  expect(valid, `${button} — étape attendue : ${next}`).toBe(true);
}
async function enroll(page: Page) {
  await authStep(page, "Inscrire ma clé", "complete", "get");
  const [onboarding] = await Promise.all([
    page.waitForResponse(`${base}/api/account/onboarding`),
    authStep(page, "Utiliser ma clé", "complete", "session"),
  ]);
  expect(onboarding.status()).toBe(200);
  expect((await onboarding.json()).status).toBe("active");
  await page.getByRole("button", { name: "Reprendre plus tard" }).click();
}
// Follow the launcher's binary maintenance protocol. The one-off container
// has neither networking nor a log driver. The recovery kit and archive stay
// in this process only, never on a shared volume or in an argument.
async function maintenance(
  action:
    | "keygen"
    | "init"
    | "backup"
    | "check-backup"
    | "restore"
    | "verify"
    | "recovery-check",
  kit?: Buffer,
  archive?: Buffer,
) {
  const options =
    action === "keygen"
      ? ["--output-pipe"]
      : ["init", "restore"].includes(action)
        ? ["--pipe", "--automatic"]
        : ["--pipe"];
  const task = exec(
    binary,
    composeArgs(
      active,
      "run",
      "--rm",
      "--no-deps",
      "-T",
      "maintenance",
      action,
      ...options,
    ),
    { encoding: "buffer", timeout: 120_000, maxBuffer: 32 * 1024 * 1024 },
  );
  const input = task.child.stdin!;
  // A failed container may close its pipe early. Check the process status too.
  let writeFailed = false;
  input.on("error", () => {
    writeFailed = true;
  });
  if (action !== "keygen")
    input.write("\n" + (kit?.toString("base64") ?? "") + "\n");
  input.end(archive);
  const { stdout } = await task;
  if (writeFailed || !stdout.length)
    throw new Error("Échec du transfert de maintenance");
  return stdout;
}
async function startServer() {
  await dc("up", "-d", "--no-build", "smtp");
  await dc(
    "up",
    "-d",
    "--no-build",
    "--wait",
    "--wait-timeout",
    "600",
    "scanner",
  );
  await dc(
    "up",
    "-d",
    "--no-build",
    "--wait",
    "--wait-timeout",
    "600",
    "app",
    "editor",
  );
  await dc(
    "exec",
    "-T",
    "app",
    "node",
    "--import",
    "tsx",
    "server/check-documents.ts",
  );
  await dc("up", "-d", "--no-build", "proxy");
}
async function checkHttps(page: Page) {
  // Only retry readiness, never an action that can change application state.
  let healthy = 0;
  let probe = 0;
  await expect
    .poll(
      async () => {
        const response = await page
          .goto(`${base}/healthz?probe=${++probe}`, { timeout: 3000 })
          .catch(() => null);
        healthy = response?.status() === 200 ? healthy + 1 : 0;
        return healthy;
      },
      { intervals: [1000], timeout: 30000, message: "Accès HTTPS stable" },
    )
    .toBe(5);
}
const headers = { "x-peritumia-client": "local" };
async function signIn(page: Page, email: string, password: string) {
  await page.goto(base + "/app");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await authStep(page, "Se connecter", "login", "get");
  await authStep(page, "Utiliser ma clé", "complete", "session");
  const response = await page.request.get("/api/auth/me", { headers });
  expect(response.status()).toBe(200);
  const identity = await response.json();
  expect(identity.user?.email === email).toBe(true);
  return identity.workspace;
}
async function checkRevocation(page: Page, token: string, status: number) {
  const res = await page.request.post("/api/auth/invitation", {
    headers,
    data: { token },
  });
  expect(res.status()).toBe(status);
}
async function revokeInvitation(page: Page, index: number, email: string) {
  const res = await page.request.post("/api/account/invitations", {
    headers,
    data: { email, role: "reader" },
  });
  expect(res.status()).toBe(201);
  const { id, sent } = await res.json();
  expect(sent).toBe(true);
  const token = (await mailLink(index, "invitation")).split("#invitation=")[1];
  await checkRevocation(page, token, 200);
  const revoked = await page.request.delete("/api/account/invitations/" + id, {
    headers,
  });
  expect(revoked.status()).toBe(200);
  await checkRevocation(page, token, 404);
  return token;
}
async function openWord(page: Page) {
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Ouvrir Document HTTPS fictif", exact: true })
    .click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
}
async function downloadWord(page: Page, versions: string) {
  const response = await page.request.get(versions, { headers });
  expect(response.status()).toBe(200);
  const [last] = await response.json();
  const doc = await page.request.get(versions + "/" + last.id + "/docx", {
    headers,
  });
  expect(doc.status()).toBe(200);
  const buffer = await doc.body();
  expect(
    (await mammoth.extractRawText({ buffer })).value.includes("Ajout TLS."),
  ).toBe(true);
  return buffer;
}
let phase = "configuration du banc";
let configured = false;
let kit: Buffer | undefined;
let archive: Buffer | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  const rendered = await prepare();
  configured = true;
  phase = "construction";
  console.log("Construction et démarrage du projet HTTPS isolé…");
  await dc("build", "app", "editor", "scanner-updates", "proxy");
  phase = "initialisation";
  await dc("run", "--rm", "--no-deps", "-T", "fixture-key");
  kit = await maintenance("keygen");
  await maintenance("init", kit);
  phase = "démarrage HTTPS";
  await startServer();
  await dc(
    "run",
    "--rm",
    "--no-deps",
    "-T",
    "app",
    "node",
    "--import",
    "tsx",
    "scripts/check-server.ts",
  );
  phase = "création des comptes";
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROME ||
      (process.platform === "darwin"
        ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        : undefined),
  });
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: base,
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  await checkHttps(page);
  const adminKey = await virtualKey(page);
  await page.goto(base + "/app");
  const password = "server-browser-test-password-123";
  await page
    .getByRole("button", { name: "Créer un compte", exact: true })
    .click();
  await page.getByLabel("Nom complet").fill("Admin fictif");
  await page.getByLabel("Adresse e-mail").fill("admin@example.test");
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByLabel("Type de compte").selectOption("team");
  await page.getByLabel("Nom du cabinet").fill("Cabinet HTTPS fictif");
  await page.getByLabel("Code d’installation").fill(setup);
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("status")).toContainText("Compte créé");
  await page.goto(await mailLink(0, "verify"));
  await page
    .getByRole("button", { name: "Confirmer mon adresse e-mail" })
    .click();
  await expect(page.getByRole("status")).toContainText("vérifiée");
  await page.getByLabel("Adresse e-mail").fill("admin@example.test");
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await authStep(page, "Se connecter", "login", "create");
  await enroll(page);
  await expect(
    page.getByRole("heading", { name: "Votre espace de travail" }),
  ).toBeVisible();
  expect(
    (await context.cookies()).find((c) => c.name === "pt_auth")?.secure,
  ).toBe(true);
  await page.getByRole("button", { name: "Paramètres", exact: true }).click();
  await page
    .getByRole("button", { name: "Compte & équipe", exact: true })
    .click();
  await page.getByLabel("E-mail du membre").fill("member@example.test");
  await page.locator('select[name="role"]').selectOption("reader");
  await page
    .getByRole("button", { name: "Envoyer l’invitation par e-mail" })
    .click();
  await expect(page.getByRole("status")).toContainText("Invitation confiée");
  const guest = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: base,
  });
  const member = await guest.newPage();
  await virtualKey(member);
  await member.goto(await mailLink(1, "invitation"));
  await member
    .getByRole("button", { name: "Créer un compte", exact: true })
    .click();
  await member.getByLabel("Nom complet").fill("Membre fictif");
  await member.getByLabel("Mot de passe", { exact: true }).fill(password);
  await authStep(member, "Créer mon compte", "register", "create");
  await enroll(member);
  phase = "édition Word";
  console.log(
    "Comptes vérifiés et invitation SMTP acceptée ; ouverture d’Euro-Office HTTPS…",
  );
  // Real Office behind the second TLS origin: cookies, iframe, sockets and callbacks.
  const draft = await (
    await context.request.post("/api/drafts", {
      headers,
      data: {
        title: "Document HTTPS fictif",
        matterId: "",
        html: "<p>Texte via HTTPS.</p>",
      },
    })
  ).json();
  await page.reload();
  await openWord(page);
  await page.frameLocator(".office-frame iframe").locator("#area_id").focus();
  await page.keyboard.insertText("Ajout TLS. ");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(
    page.getByText("Document enregistré", { exact: true }),
  ).toBeVisible({ timeout: 95000 });
  const versions = `/api/office/drafts/${draft.id}/versions`;
  const original = await downloadWord(page, versions);
  expect((await guest.request.get(versions, { headers })).status()).toBe(404);
  phase = "récupération du mot de passe";
  console.log("Édition et sauvegarde HTTPS validées ; récupération mobile…");
  const recoveryContext = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: base,
    viewport: { width: 320, height: 740 },
  });
  const recovery = await recoveryContext.newPage();
  const recoveryKey = await virtualKey(recovery);
  const { credentials } = await adminKey.cdp.send("WebAuthn.getCredentials", {
    authenticatorId: adminKey.authenticatorId,
  });
  for (const credential of credentials)
    await recoveryKey.cdp.send("WebAuthn.addCredential", {
      authenticatorId: recoveryKey.authenticatorId,
      credential,
    });
  await recovery.goto(base + "/app");
  await recovery.getByRole("button", { name: "Mot de passe oublié ?" }).click();
  await recovery.getByLabel("Adresse e-mail").fill("admin@example.test");
  await recovery.getByRole("button", { name: "Envoyer le lien" }).click();
  const resetLink = await mailLink(2, "reset");
  await recovery.goto(resetLink);
  await expect.poll(() => recovery.evaluate(() => location.hash)).toBe("");
  await recovery
    .getByLabel("Nouveau mot de passe", { exact: true })
    .fill(password + "-new");
  await recovery
    .getByLabel("Confirmer le mot de passe")
    .fill(password + "-new");
  mkdirSync("test-results/server-installation", { recursive: true });
  await recovery.screenshot({
    path: "test-results/server-installation/reset-mobile.png",
  });
  expect(
    await recovery.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await recovery
    .getByRole("button", { name: "Enregistrer le nouveau mot de passe" })
    .click();
  await expect(recovery.getByRole("status")).toContainText(
    "anciennes sessions",
  );
  expect(
    (await context.request.get("/api/auth/me", { headers })).status(),
  ).toBe(401);
  expect((await guest.request.get("/api/auth/me", { headers })).status()).toBe(
    200,
  );
  await recovery.getByLabel("Adresse e-mail").fill("admin@example.test");
  await recovery
    .getByLabel("Mot de passe", { exact: true })
    .fill(password + "-new");
  await authStep(recovery, "Se connecter", "login", "get");
  await authStep(recovery, "Utiliser ma clé", "complete", "session");
  await expect(
    recovery.getByRole("heading", { name: "Votre espace de travail" }),
  ).toBeVisible();
  phase = "révocation avant sauvegarde";
  const revoked = await revokeInvitation(recovery, 3, "retire@example.test");
  console.log("Sauvegarde hors ligne et restauration sur des volumes neufs…");
  phase = "arrêt du premier projet";
  await context.close();
  await Promise.all([member.goto("about:blank"), recovery.goto("about:blank")]);
  await dc(
    "exec",
    "-T",
    "editor",
    "/usr/bin/documentserver-prepare4shutdown.sh",
  );
  await dc("stop");
  // Keep the original volumes untouched until both installations are removed.
  phase = "sauvegarde";
  archive = await maintenance("backup");
  rmSync(join(smtpDir, "messages.json"), { force: true });
  const start = Date.now();
  active = restored;
  phase = "vérification de la sauvegarde";
  await dc("run", "--rm", "--no-deps", "-T", "fixture-key");
  const state = await dc(
    "run",
    "--rm",
    "--no-deps",
    "-T",
    "maintenance",
    "state",
  );
  expect(state.stdout.trim()).toBe("new");
  await maintenance("check-backup", kit, archive);
  phase = "restauration et intégrité";
  await maintenance("restore", kit, archive);
  await maintenance("verify");
  await maintenance("recovery-check", kit);
  phase = "démarrage HTTPS sur la copie";
  await startServer();
  await checkHttps(recovery);
  for (const previous of [guest, recoveryContext])
    expect(
      (await previous.request.get("/api/auth/me", { headers })).status(),
    ).toBe(401);
  phase = "reconnexion WebAuthn des deux comptes";
  await recovery.setViewportSize({ width: 1440, height: 1000 });
  const admin = await signIn(recovery, "admin@example.test", password + "-new");
  const reader = await signIn(member, "member@example.test", password);
  expect(admin.role).toBe("admin");
  expect(reader.role).toBe("reader");
  expect(admin.id === reader.id && admin.kind === "team").toBe(true);
  phase = "révocation et SMTP après restauration";
  await checkRevocation(recovery, revoked, 404);
  await revokeInvitation(recovery, 0, "apres-reprise@example.test");
  phase = "document privé et intégrité Word";
  expect((await guest.request.get(versions, { headers })).status()).toBe(404);
  expect((await downloadWord(recovery, versions)).equals(original)).toBe(true);
  await openWord(recovery);
  await recovery
    .frameLocator(".office-frame iframe")
    .locator("#area_id")
    .focus();
  console.log(
    `Reprise HTTPS validée en ${Math.ceil((Date.now() - start) / 1000)} s, avec WebAuthn, SMTP, révocation, rôles, DOCX identique et Euro-Office.`,
  );
  phase = "contrôle des images";
  if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_OUTPUT) {
    // Bind the audit to the images used by this run, even after Compose down.
    for (const [service, name] of [
      ["scanner", "clamav"],
      ["scanner-updates", "clamav"],
      ["editor", "euro-office"],
      ["proxy", "caddy"],
    ]) {
      const container = (await dc("ps", "-q", service)).stdout.trim();
      const image = rendered.services[service].image;
      expect(image).toBe(`${project}-${name}:local`);
      const actual = await exec("docker", [
        "inspect",
        "--format",
        "{{.Image}}",
        container,
      ]);
      const expected = await exec("docker", [
        "image",
        "inspect",
        "--format",
        "{{.Id}}",
        image,
      ]);
      expect(actual.stdout.trim()).toBe(expected.stdout.trim());
    }
    appendFileSync(process.env.GITHUB_OUTPUT, `project=${project}\n`);
  }
  console.log(
    "HTTPS, WebAuthn, cookie Secure, SMTP TLS, invitation, Euro-Office, récupération mobile et reprise validés.",
  );
} catch (e) {
  // Neither Compose's diagnostics nor Playwright call logs are safe to print.
  const line =
    e instanceof Error && e.stack?.match(/test-server\.ts:(\d+)/)?.[1];
  console.error(
    `Validation HTTPS échouée pendant la phase « ${phase} »${line ? " (ligne " + line + ")" : ""}.`,
  );
  process.exitCode = 1;
} finally {
  kit?.fill(0);
  archive?.fill(0);
  await browser?.close().catch(() => {
    process.exitCode = 1;
  });
  if (configured) {
    for (const name of active === project ? [project] : [restored, project]) {
      active = name;
      await dc("down", "--volumes", "--remove-orphans").catch(() => {
        console.error(`Nettoyage Docker à contrôler pour ${name}.`);
        process.exitCode = 1;
      });
    }
  }
  rmSync(dir, { recursive: true, force: true });
}
