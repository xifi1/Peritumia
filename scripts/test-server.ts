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
import { chromium, expect, type Page } from "@playwright/test";
import { smtpFixture } from "../tests/helpers/smtp";
const exec = promisify(execFile);
mkdirSync(".data", { recursive: true, mode: 0o700 });
const dir = mkdtempSync(resolve(".data/server-validation-"));
const project = `pt-https-test-${process.pid}`;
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
const dc = (...args: string[]) =>
  exec(binary, [...prefix, "-p", project, "-f", configFile, ...args], {
    // Include a cold Go build and leave time for Compose to return the
    // diagnostics from its own 600-second readiness deadline.
    timeout: (args[0] === "build" ? 1800 : 660) * 1000,
    maxBuffer: 16 * 1024 * 1024,
  });
const smtpDir = join(dir, "smtp");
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
    await exec(binary, [
      ...prefix,
      "--profile",
      "maintenance",
      "--env-file",
      envFile,
      "-f",
      "compose.server.yaml",
      "config",
      "--format",
      "json",
    ])
  ).stdout,
);
rendered.services.app.image = "peritumia-server-check:local";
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
for (const service of [rendered.services.maintenance, rendered.services.app]) {
  service.environment.PERITUMIA_MASTER_FILE = "/run/secrets/peritumia-master";
  service.volumes.push("fixture-master:/run/secrets:ro");
}
rendered.services.maintenance.environment.PERITUMIA_RECOVERY_FILE =
  "/tmp/fictif.recovery.key";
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
  image: "peritumia-server-check:local",
  user: "0:0",
  command: ["node", "--import", "tsx", "/fixture/start.ts"],
  volumes: [`${fixtureDir}:/fixture:ro`, `${smtpDir}:/mail`],
  networks: ["default"],
};
writeFileSync(configFile, JSON.stringify(rendered), { mode: 0o600 });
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
let success = false;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  console.log("Construction et démarrage du projet HTTPS isolé…");
  await dc("build", "app", "editor", "scanner-updates", "proxy");
  await dc("run", "--rm", "--no-deps", "-T", "fixture-key");
  await dc(
    "run",
    "--rm",
    "--no-deps",
    "-T",
    "maintenance",
    "init",
    "--automatic",
  );
  await dc("up", "-d", "smtp");
  await dc("up", "-d", "--wait", "--wait-timeout", "600", "scanner");
  await dc("up", "-d", "--wait", "--wait-timeout", "600", "app", "editor");
  await dc(
    "exec",
    "-T",
    "app",
    "node",
    "--import",
    "tsx",
    "server/check-documents.ts",
  );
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
  await dc("up", "-d", "proxy");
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
  // Docker can still be bringing up the proxy's interfaces when the first
  // request succeeds. Probe HTTPS in Chromium until the network settles.
  // Only retry the read-only health check, never the account operations.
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
  const adminKey = await virtualKey(page);
  await page.goto(base + "/app");
  const headers = { "x-peritumia-client": "local" };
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
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Ouvrir Document HTTPS fictif", exact: true })
    .click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  await page.frameLocator(".office-frame iframe").locator("#area_id").focus();
  await page.keyboard.insertText("Ajout TLS. ");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(
    page.getByText("Document enregistré", { exact: true }),
  ).toBeVisible({ timeout: 95000 });
  expect(
    (
      await context.request.get(`/api/office/drafts/${draft.id}/versions`, {
        headers,
      })
    ).ok(),
  ).toBe(true);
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
  success = true;
  console.log(
    "HTTPS, WebAuthn, cookie Secure, SMTP TLS, vérification, invitation, Euro-Office réel et récupération mobile : validés.",
  );
} catch (e) {
  for (const [i, context] of (browser?.contexts() || []).entries()) {
    for (const [j, page] of context.pages().entries()) {
      await page
        .screenshot({ path: join(dir, `failure-${i}-${j}.png`) })
        .catch(() => {});
    }
  }
  const officeLogs = await dc(
    "exec",
    "-T",
    "editor",
    "sh",
    "-c",
    "cat /var/log/euro-office/documentserver/docservice/out.log /var/log/euro-office/documentserver/converter/out.log",
  ).catch(() => ({ stdout: "Office logs unavailable" }));
  writeFileSync(join(dir, "private-office.log"), officeLogs.stdout, {
    mode: 0o600,
  });
  const logs = await dc("logs", "--no-color").catch(() => ({
    stdout: "Logs indisponibles",
  }));
  writeFileSync(join(dir, "private-debug.log"), logs.stdout, { mode: 0o600 });
  console.error(`Validation échouée. Diagnostic privé : ${dir}`);
  throw e;
} finally {
  await browser?.close();
  await dc("down", "--volumes", "--remove-orphans");
  if (success) rmSync(dir, { recursive: true, force: true });
  // Keep private diagnostics outside Git on failure; no services remain.
}
