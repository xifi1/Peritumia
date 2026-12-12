import { test } from "node:test";
import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { testDatabase } from "./store-db";
import { smtpFixture } from "./helpers/smtp";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
test(
  "Serveur : premier compte protégé, SMTP TLS, invitations, vérification et récupération à usage unique",
  { timeout: 60000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "peritumia-server-test-"));
    const smtp = smtpFixture(dir);
    await new Promise<void>((r) => smtp.server.listen(0, "127.0.0.1", r));
    const port = 3448,
      setup = "test-setup-code-".repeat(4),
      password = "test-original-password-123";
    const base = `http://127.0.0.1:${port}`;
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "server/index.ts"],
      {
        env: {
          ...process.env,
          DOTENV_CONFIG_PATH: join(dir, "absent"),
          DATA_DIR: dir,
          PORT: String(port),
          DEPLOYMENT_MODE: "server",
          PUBLIC_APP_URL: "https://app.cabinet.test",
          EURO_OFFICE_URL: "https://office.cabinet.test",
          EURO_OFFICE_INTERNAL_URL: "http://127.0.0.1:9",
          EURO_OFFICE_CALLBACK_BASE: base,
          EURO_OFFICE_JWT_SECRET: "office-test-secret-".repeat(3),
          SETUP_TOKEN: setup,
          // Match the fixture binding and avoid host DNS fallback delays.
          SMTP_HOST: "127.0.0.1",
          SMTP_PORT: String((smtp.server.address() as any).port),
          SMTP_TLS: "implicit",
          SMTP_FROM: "noreply@cabinet.test",
          SMTP_USER: "",
          SMTP_PASSWORD: "",
          NODE_EXTRA_CA_CERTS: smtp.cert,
        },
        stdio: ["ignore", "ignore", "pipe"],
      },
    );
    let logs = "";
    child.stderr!.on("data", (b) => {
      logs += b;
    });
    type Client = { cookie?: string };
    const admin: Client = {},
      invited: Client = {};
    async function call(
      c: Client,
      path: string,
      body?: unknown,
      extra: Record<string, string> = {},
    ) {
      return await new Promise<{ status: number; data: any; cookie?: string }>(
        (resolve, reject) => {
          const r = httpRequest(
            `${base}/api${path.startsWith("/account/") || path.startsWith("/openai/") ? path : "/auth" + path}`,
            {
              method: body === undefined ? "GET" : "POST",
              headers: {
                host: "app.cabinet.test",
                "x-forwarded-proto": "https",
                "x-forwarded-for": "192.0.2.10",
                "x-peritumia-client": "local",
                "content-type": "application/json",
                ...(c.cookie ? { cookie: c.cookie } : {}),
                ...extra,
              },
            },
            (response) => {
              let text = "";
              response.setEncoding("utf8");
              response.on("data", (b) => (text += b));
              response.on("end", () => {
                const cookie = response.headers["set-cookie"]?.[0];
                if (cookie) c.cookie = cookie.split(";")[0];
                resolve({
                  status: response.statusCode!,
                  data: JSON.parse(text),
                  cookie,
                });
              });
            },
          );
          r.on("error", reject);
          r.end(body === undefined ? undefined : JSON.stringify(body));
        },
      );
    }

    async function mail(n: number, purpose: string) {
      for (let i = 0; i < 200 && smtp.messages.length < n; i++) await pause(25);
      assert.equal(smtp.messages.length, n);
      const text = smtp.messages[n - 1].text;
      const token = text.match(
        new RegExp(`#${purpose}=([A-Za-z0-9_-]{43})`),
      )?.[1];
      assert(token, `Expected ${purpose} link`);
      assert(text.includes("https://app.cabinet.test/app#"));
      return token;
    }
    let database: DatabaseSync | undefined;
    try {
      for (let i = 0; i < 200; i++) {
        try {
          if ((await fetch(base + "/healthz")).ok) break;
        } catch {}
        await pause(25);
      }
      assert.equal((await call({}, "/me")).status, 401);
      assert.equal(
        (await call({}, "/me", undefined, { "x-forwarded-proto": "http" }))
          .status,
        403,
      );
      assert.equal(
        (await call({}, "/me", undefined, { host: "attacker.test" })).status,
        403,
      );
      assert.equal(
        (await call({}, "/me", undefined, { origin: "https://attacker.test" }))
          .status,
        403,
      );
      const details = {
        name: "Administrateur test",
        email: "admin@cabinet.test",
        password,
        kind: "team",
        workspaceName: "Cabinet fictif",
      };
      assert.equal((await call({}, "/register", details)).status, 403);
      const created = await call(admin, "/register", {
        ...details,
        setupToken: setup,
      });
      assert.equal(created.status, 201);
      assert(created.data.verificationRequired);
      assert(!created.cookie);
      const verify = await mail(1, "verify");
      database = testDatabase(join(dir, "peritumia.sqlite"));
      assert(
        !readFileSync(join(dir, "peritumia.sqlite")).includes(
          Buffer.from(verify),
        ),
      );
      assert.equal(
        (await call({}, "/login", details)).data.code,
        "EMAIL_UNVERIFIED",
      );
      assert.equal(
        (await call({}, "/verify/confirm", { token: verify })).status,
        200,
      );
      assert.equal(
        (await call({}, "/verify/confirm", { token: verify })).status,
        400,
      );
      const logged = await call(admin, "/login", details);
      assert.equal(logged.status, 200);
      assert.match(logged.cookie!, /Secure/);
      assert.match(logged.cookie!, /HttpOnly/);
      const plan = await call(admin, "/openai/oauth");
      assert.equal(plan.status, 200);
      assert.equal(plan.data.available, false);
      assert.match(plan.data.unavailableReason, /locale/);
      assert.equal((await call(admin, "/openai/oauth/start", {})).status, 403);
      assert.equal(
        (
          await call({}, "/register", {
            ...details,
            email: "other@cabinet.test",
            setupToken: setup,
          })
        ).status,
        403,
      );
      const invite = await call(admin, "/account/invitations", {
        email: "member@cabinet.test",
        role: "reader",
      });
      assert.equal(invite.status, 201);
      assert(invite.data.sent);
      assert(!invite.data.token);
      const invitation = await mail(2, "invitation");
      assert.equal(
        (
          await call({}, "/register", {
            ...details,
            email: "wrong@cabinet.test",
            invitation,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await call(invited, "/register", {
            name: "Membre",
            email: "member@cabinet.test",
            password,
            invitation,
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await call(invited, "/account/invitations", {
            email: "denied@cabinet.test",
            role: "admin",
          })
        ).status,
        403,
      );
      const before = await call(admin, "/me");
      assert.equal(before.data.workspace.kind, "team");
      const missing = await call({}, "/reset/request", {
        email: "missing@cabinet.test",
      });
      const known = await call(
        {},
        "/reset/request",
        { email: details.email },
        { host: "app.cabinet.test", "x-forwarded-host": "attacker.test" },
      );
      assert.deepEqual(known.data, missing.data);
      assert.equal(known.status, missing.status);
      const reset = await mail(3, "reset");
      const newPassword = "test-new-password-456";
      const results = await Promise.all([
        call({}, "/reset/confirm", { token: reset, password: newPassword }),
        call({}, "/reset/confirm", { token: reset, password: newPassword }),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
      assert.equal((await call(admin, "/me")).status, 401);
      assert.equal((await call({}, "/login", details)).status, 401);
      assert.equal(
        (
          await call(admin, "/login", {
            email: details.email,
            password: newPassword,
          })
        ).status,
        200,
      );
      await call({}, "/reset/request", { email: details.email });
      const expired = await mail(4, "reset");
      database
        .prepare("UPDATE account_tokens SET expires=0 WHERE purpose='reset'")
        .run();
      assert.equal(
        (await call({}, "/reset/confirm", { token: expired, password })).status,
        400,
      );
      await call({}, "/reset/request", { email: details.email });
      const stale = await mail(5, "reset");
      assert.equal(
        (
          await call(admin, "/account/password", {
            currentPassword: newPassword,
            password,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await call({}, "/reset/confirm", {
            token: stale,
            password: newPassword,
          })
        ).status,
        400,
      );
      await call({}, "/reset/request", { email: details.email });
      await pause(100);
      assert.equal(smtp.messages.length, 5); // persisted per-address throttle
      smtp.state.reject = true;
      assert.equal(
        (
          await call(admin, "/account/invitations", {
            email: "smtp-failure@cabinet.test",
            role: "editor",
          })
        ).status,
        400,
      );
      assert(
        !database
          .prepare("SELECT 1 FROM invitations WHERE email=?")
          .get("smtp-failure@cabinet.test"),
      );
      assert.equal(
        database
          .prepare("SELECT email_proof FROM users WHERE email=?")
          .get("member@cabinet.test")?.email_proof,
        "smtp-invitation",
      );
      database
        .prepare("UPDATE users SET email_proof=NULL WHERE email=?")
        .run("member@cabinet.test");
      const memberLogin = { email: "member@cabinet.test", password };
      assert.equal(
        (await call({}, "/login", memberLogin)).data.code,
        "EMAIL_UNVERIFIED",
      );
      smtp.state.reject = false;
      assert.equal(
        (await call({}, "/verify/request", { email: memberLogin.email }))
          .status,
        200,
      );
      const renewed = await mail(6, "verify");
      assert.equal(
        (await call({}, "/verify/confirm", { token: renewed })).status,
        200,
      );
      assert.equal((await call({}, "/login", memberLogin)).status, 200);
      const oldCookie = admin.cookie;
      database
        .prepare("INSERT OR REPLACE INTO auth_limits VALUES(?,?,?)")
        .run(
          createHash("sha256").update("auth-ip:192.0.2.10").digest("hex"),
          60,
          Date.now() + 60_000,
        );
      assert.equal((await call({}, "/login", memberLogin)).status, 429);
      assert.equal((await call(admin, "/logout", {})).status, 200);
      assert.equal((await call({ cookie: oldCookie }, "/me")).status, 401);
      for (const secret of [setup, verify, reset, invitation, password])
        assert(!logs.includes(secret));
    } finally {
      database?.close();
      child.kill();
      await new Promise<void>((r) =>
        child.exitCode !== null ? r() : child.once("exit", () => r()),
      );
      await new Promise<void>((r) => smtp.server.close(() => r()));
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("La migration retire les preuves de provenance inconnue et préserve ensuite celles de la messagerie", () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-email-proof-"));
  const file = join(dir, "peritumia.sqlite");
  let database = testDatabase(file);
  const migrate = () =>
    execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        "await import('./server/auth.ts')",
      ],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          DEPLOYMENT_MODE: "local",
          PUBLIC_APP_URL: "",
          SMTP_HOST: "",
        },
      },
    );
  try {
    database.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,name TEXT,password TEXT,email_verified_at INTEGER);
      INSERT INTO users VALUES('historique','ancienne@example.test','Ancien','inutilisé',123);
      CREATE TABLE invitations(id TEXT PRIMARY KEY,workspace_id TEXT,email TEXT,role TEXT,token_hash TEXT,expires INTEGER);
      INSERT INTO invitations VALUES('ancienne','cabinet','ancienne@example.test','editor','empreinte',0);`);
    database.close();
    migrate();
    database = testDatabase(file);
    assert.equal(
      database.prepare("SELECT email_verified_at FROM users").get()
        ?.email_verified_at,
      null,
    );
    assert.equal(
      database.prepare("SELECT delivery FROM invitations").get()?.delivery,
      "unknown",
    );
    database
      .prepare(
        "UPDATE users SET email_verified_at=456,email_proof='smtp-verification'",
      )
      .run();
    database.close();
    migrate();
    database = testDatabase(file);
    assert.equal(
      database.prepare("SELECT email_verified_at FROM users").get()
        ?.email_verified_at,
      456,
    );
  } finally {
    if (database.isOpen) database.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
