import { PublicError } from "./public-error";
import express from "express";
import {
  randomBytes,
  randomUUID,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { consumeInputDraft, initInputDrafts } from "./input-drafts";
import { db, dataDir, list } from "./store";
import { checkAdminTransfer } from "./matter-policy";
import { serverMode } from "./runtime";
import { isTrialWorkspace } from "./trial-status";
import { mailEnabled, sendAccountMail } from "./mail";
import {
  currentAccess,
  requireAdmin,
  runWithAccess,
  type Access,
  type Role,
} from "./access";
import {
  legacyPassword,
  newPassword,
  passwordHash,
  verifyPassword,
} from "./account-password";
import {
  initPasskeys,
  allowFirstKey,
  beginPasskey,
  cancelChallenges,
  finishPasskey,
  hasKey,
  mayEnroll,
  pruneChallenges,
  removeKey,
  userKeys,
} from "./passkeys";
export { securityCoverage } from "./passkeys";
import { recordSecurity } from "./security-log";

const error = (message: string, status = 400) =>
  new PublicError(message, status);
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const TTL = serverMode ? 30 * 60_000 : 4 * 3600000;
const confirmationTTL = 5 * 60_000;
const maximumLifetime = 12 * 3600000;
db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memberships(user_id TEXT NOT NULL REFERENCES users(id),workspace_id TEXT NOT NULL REFERENCES workspaces(id),role TEXT NOT NULL,PRIMARY KEY(user_id,workspace_id));
CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),email TEXT NOT NULL,role TEXT NOT NULL,token_hash TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL);`);
initInputDrafts();
db.exec(`CREATE TABLE IF NOT EXISTS trial_workspaces(
  user_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL UNIQUE,
  FOREIGN KEY(user_id,workspace_id) REFERENCES memberships(user_id,workspace_id) ON DELETE CASCADE
)`);
db.exec(`CREATE TABLE IF NOT EXISTS onboarding(
  user_id TEXT NOT NULL REFERENCES users(id),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  step INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  PRIMARY KEY(user_id,workspace_id)
);`);
// Removing a member or their write access also removes the credentials they
// linked in this workspace, atomically with the membership change.
db.exec(`CREATE TRIGGER IF NOT EXISTS remove_member_credentials AFTER DELETE ON memberships
  BEGIN
    DELETE FROM credentials WHERE workspace_id=OLD.workspace_id AND kind GLOB ('member:' || OLD.user_id || ':*');
  END;
  CREATE TRIGGER IF NOT EXISTS remove_reader_credentials AFTER UPDATE OF role ON memberships
  WHEN NEW.role='reader' AND OLD.role!='reader'
  BEGIN
    DELETE FROM credentials WHERE workspace_id=OLD.workspace_id AND kind GLOB ('member:' || OLD.user_id || ':*');
  END;`);
if (
  !(db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).some(
    (c) => c.name === "email_verified_at",
  )
)
  db.exec("ALTER TABLE users ADD COLUMN email_verified_at INTEGER");
db.exec(`CREATE TABLE IF NOT EXISTS account_tokens(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),purpose TEXT NOT NULL,expires INTEGER NOT NULL,password_version TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_limits(id TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);`);
// Earlier timestamps could also result from manually delivered invitations.
// Their channel cannot be recovered from historical rows.
if (
  !db
    .prepare("PRAGMA table_info(users)")
    .all()
    .some((c) => c.name === "email_proof")
)
  db.exec(
    "BEGIN IMMEDIATE; ALTER TABLE users ADD COLUMN email_proof TEXT; UPDATE users SET email_verified_at=NULL; COMMIT;",
  );
if (
  !db
    .prepare("PRAGMA table_info(invitations)")
    .all()
    .some((c) => c.name === "delivery")
)
  db.exec(
    "ALTER TABLE invitations ADD COLUMN delivery TEXT NOT NULL DEFAULT 'unknown'",
  );
if (
  !db
    .prepare("PRAGMA table_info(invitations)")
    .all()
    .some((c) => c.name === "issued_by")
)
  db.exec("ALTER TABLE invitations ADD COLUMN issued_by TEXT");
// An invitation delegates the issuing administrator's authority. Losing
// that authority permanently retires the invitation, even after re-promotion.
db.exec(`CREATE TRIGGER IF NOT EXISTS retire_admin_invitations
AFTER UPDATE OF role ON memberships
WHEN OLD.role='admin' AND NEW.role<>'admin' BEGIN
  DELETE FROM invitations WHERE workspace_id=OLD.workspace_id AND issued_by=OLD.user_id;
END;
CREATE INDEX IF NOT EXISTS invitations_expiry ON invitations(expires);
DELETE FROM invitations WHERE NOT EXISTS (
  SELECT 1 FROM memberships m WHERE m.user_id=invitations.issued_by
  AND m.workspace_id=invitations.workspace_id AND m.role='admin'
);`);
function expireInvitations() {
  db.prepare("DELETE FROM invitations WHERE expires<=?").run(Date.now());
}
expireInvitations();
initPasskeys();
const firstAccount = () => !db.prepare("SELECT 1 FROM users LIMIT 1").get();
const legacyClaimRequired = () =>
  !serverMode &&
  firstAccount() &&
  !!db
    .prepare("SELECT 1 FROM records WHERE workspace_id IS NULL LIMIT 1")
    .get();
const claimFile = join(dataDir, "legacy-claim.key");
function prepareLegacyClaim() {
  if (!legacyClaimRequired()) return;
  const token = randomBytes(32).toString("base64url");
  const temporary = join(dataDir, "legacy-claim-" + randomUUID() + ".key");
  writeFileSync(temporary, token + "\n", { flag: "wx", mode: 0o600 });
  renameSync(temporary, claimFile);
  return Buffer.from(hash(token));
}
const claimDigest = prepareLegacyClaim();
function emailVerified(user: Record<string, unknown> | undefined) {
  return (
    !!user?.email_verified_at &&
    ["smtp-verification", "smtp-invitation", "smtp-reset"].includes(
      String(user.email_proof),
    )
  );
}
type LoginSession = {
  userId: string;
  workspaceId: string;
  seen: number;
  device: string;
  handle: string;
  created: number;
  confirmedAt: number;
  keyProofAt?: number;
  expires: number;
};
const sessions = new Map<string, LoginSession>();
const attempts = new Map<string, { count: number; until: number }>();
const email = z.string().trim().toLowerCase().email().max(254);
// Only show our own password policy messages. Never return raw validator details.
const password = z
  .string()
  .max(128)
  .transform((value) => {
    const result = newPassword.safeParse(value);
    if (!result.success) throw error(result.error.issues[0].message);
    return result.data;
  });
const roleSchema = z.enum(["admin", "editor", "reader"]);
function member(userId: string, workspaceId: string) {
  return db
    .prepare("SELECT role FROM memberships WHERE user_id=? AND workspace_id=?")
    .get(userId, workspaceId);
}
import { memberEpoch } from "./access";
export function accessFor(sessionId: string): Access | undefined {
  const s = sessions.get(sessionId);
  if (!s || Date.now() - s.seen >= TTL || Date.now() >= s.expires) {
    sessions.delete(sessionId);
    return;
  }
  const m = member(s.userId, s.workspaceId);
  if (!m || !roleSchema.safeParse(m.role).success) return;
  const epoch = memberEpoch(s.workspaceId, s.userId);
  return {
    userId: s.userId,
    workspaceId: s.workspaceId,
    role: String(m.role) as Role,
    sessionId,
    validate: () => {
      const latest = sessions.get(sessionId);
      return (
        latest === s &&
        memberEpoch(s.workspaceId, s.userId) === epoch &&
        latest.workspaceId === s.workspaceId &&
        Date.now() < latest.expires &&
        Date.now() - latest.seen < TTL &&
        member(s.userId, s.workspaceId)?.role === m.role
      );
    },
  };
}
function sessionId(req: express.Request) {
  const cookie = req.headers.cookie?.match(/(?:^|; )pt_auth=([\w-]+)/)?.[1];
  return cookie ? hash(cookie) : "";
}
function setCookie(res: express.Response, token: string, expires: number) {
  res.removeHeader("Set-Cookie");
  res.cookie("pt_auth", token, {
    httpOnly: true,
    secure: serverMode,
    sameSite: "strict",
    path: "/api",
    maxAge: Math.min(TTL, expires - Date.now()),
  });
}
function deviceName(req: express.Request) {
  // Avoid storing raw browser fingerprints, IP addresses, or arbitrary UI labels.
  const agent = req.get("user-agent") || "";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Navigateur";
  const platform = /iPhone|iPad/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /Windows/.test(agent)
        ? "Windows"
        : /Mac OS/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "";
  return browser + (platform ? " · " + platform : "");
}
function login(res: express.Response, userId: string, workspaceId: string) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now(),
    expires = now + maximumLifetime;
  const session = {
    userId,
    workspaceId,
    seen: now,
    expires,
    created: now,
    confirmedAt: now,
    device: deviceName(res.req),
    handle: randomUUID(),
  };
  if (!member(userId, workspaceId)) throw error("Accès révoqué.", 403);
  recordSecurity("login", session);
  sessions.set(hash(token), session);
  setCookie(res, token, expires);
  return accessFor(hash(token))!;
}
function sessionTime(s: LoginSession) {
  const now = Date.now();
  return {
    remaining: Math.max(0, Math.min(s.seen + TTL, s.expires) - now),
    absolute: Math.max(0, s.expires - now),
  };
}
function identifyUser(userId: string) {
  const workspace = db
    .prepare(
      `SELECT w.id FROM workspaces w JOIN memberships m ON m.workspace_id=w.id
       LEFT JOIN trial_workspaces t ON t.workspace_id=w.id
       WHERE m.user_id=? ORDER BY (t.workspace_id IS NOT NULL),w.kind DESC LIMIT 1`,
    )
    .get(userId);
  if (workspace) return { userId, workspaceId: String(workspace.id) };
}
function identity(access: Access) {
  const user = db
    .prepare("SELECT id,email,name FROM users WHERE id=?")
    .get(access.userId)!;
  const workspaces = db
    .prepare(
      "SELECT w.*,m.role,t.workspace_id AS trial FROM workspaces w JOIN memberships m ON m.workspace_id=w.id LEFT JOIN trial_workspaces t ON t.workspace_id=w.id WHERE m.user_id=? ORDER BY w.kind,w.name",
    )
    .all(access.userId)
    .map(({ trial, ...workspace }) => ({
      ...workspace,
      id: String(workspace.id),
      isTrial: !!trial,
    }));
  return {
    user,
    session: sessionTime(sessions.get(access.sessionId)!),
    accessEpoch: memberEpoch(access.workspaceId, access.userId),
    localTrial: !serverMode,
    trialWorkspaceId: db
      .prepare("SELECT workspace_id FROM trial_workspaces WHERE user_id=?")
      .get(access.userId)?.workspace_id,
    workspace: workspaces.find((w) => w.id === access.workspaceId),
    workspaces,
  };
}
function rateLimit(req: express.Request, address: string) {
  const id = `${req.ip}:${address}`;
  const value = attempts.get(id);
  if (
    value &&
    value.until > Date.now() &&
    value.count >= (address === "registration" ? 60 : 10)
  )
    throw error("Trop de tentatives. Réessayez dans quinze minutes.", 429);
  attempts.set(id, {
    count: value && value.until > Date.now() ? value.count + 1 : 1,
    until: Date.now() + 15 * 60000,
  });
  return id;
}
function invitation(token: string) {
  const invite = db
    .prepare(
      `SELECT i.*,w.name FROM invitations i JOIN workspaces w ON w.id=i.workspace_id
       JOIN memberships m ON m.workspace_id=i.workspace_id AND m.user_id=i.issued_by
       WHERE i.token_hash=? AND i.expires>? AND m.role='admin'`,
    )
    .get(hash(token), Date.now());
  if (!invite) throw error("Invitation expirée, utilisée ou révoquée.", 404);
  return invite;
}
function joinInvite(token: string, userId: string, address: string) {
  const i = invitation(token);
  if (i.email !== address)
    throw error(
      "Cette invitation est destinée à une autre adresse e-mail.",
      403,
    );
  db.prepare(
    "INSERT INTO memberships VALUES(?,?,?) ON CONFLICT DO NOTHING",
  ).run(userId, i.workspace_id, i.role);
  db.prepare("DELETE FROM invitations WHERE id=?").run(i.id);
  if (isTrialWorkspace(String(i.workspace_id)))
    db.prepare(
      "INSERT OR IGNORE INTO onboarding VALUES(?,?,4,'completed')",
    ).run(userId, i.workspace_id);
  if (i.delivery === "smtp")
    db.prepare(
      "UPDATE users SET email_verified_at=?, email_proof='smtp-invitation' WHERE id=?",
    ).run(Date.now(), userId);
  return String(i.workspace_id);
}
function limited(key: string, max: number, duration = 15 * 60000) {
  const id = hash(key),
    now = Date.now();
  const value = db
    .prepare("SELECT count,until FROM auth_limits WHERE id=?")
    .get(id);
  if (value && Number(value.until) > now && Number(value.count) >= max)
    return true;
  db.prepare(
    "INSERT INTO auth_limits VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET count=excluded.count,until=excluded.until",
  ).run(
    id,
    value && Number(value.until) > now ? Number(value.count) + 1 : 1,
    value && Number(value.until) > now ? value.until : now + duration,
  );
  return false;
}
function revokeSessions(userId: string, except?: string) {
  cancelChallenges(userId);
  for (const [id, session] of sessions)
    if (session.userId === userId && id !== except) sessions.delete(id);
}
function sendToken(user: any, purpose: "reset" | "verify") {
  const token = randomBytes(32).toString("base64url");
  db.prepare("DELETE FROM account_tokens WHERE user_id=? AND purpose=?").run(
    user.id,
    purpose,
  );
  db.prepare("INSERT INTO account_tokens VALUES(?,?,?,?,?)").run(
    hash(token),
    user.id,
    purpose,
    Date.now() + (purpose === "reset" ? 30 * 60000 : 24 * 3600000),
    hash(String(user.password)),
  );
  // Reply before SMTP completes, identically for known and unknown addresses.
  void sendAccountMail(String(user.email), purpose, token).catch(() => {
    db.prepare("DELETE FROM account_tokens WHERE token_hash=?").run(
      hash(token),
    );
    console.warn(
      "Peritumia : échec d’un envoi de récupération/vérification. Vérifiez SMTP.",
    );
  });
}
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
function recoveryToken(token: string, purpose: string) {
  const row = db
    .prepare(
      "SELECT t.*,u.password FROM account_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=? AND t.purpose=? AND t.expires>?",
    )
    .get(hash(token), purpose, Date.now());
  if (!row || row.password_version !== hash(String(row.password)))
    throw error(
      "Lien expiré, déjà utilisé ou invalide. Demandez un nouveau lien.",
      400,
    );
  return row;
}
export const authApi = express.Router();
authApi.use((req, _res, next) => {
  if (
    serverMode &&
    req.method === "POST" &&
    !/^\/logout\/?$/i.test(req.path) &&
    limited(`auth-ip:${req.ip}`, 60)
  )
    throw error("Trop de tentatives. Réessayez dans quinze minutes.", 429);
  next();
});
for (const purpose of ["reset", "verify"] as const) {
  authApi.post(`/${purpose}/request`, (req, res) => {
    if (!mailEnabled)
      throw error(
        "La récupération par e-mail n’est pas configurée. Contactez l’administrateur de cette installation.",
        503,
      );
    const address = email.parse(req.body.email);
    const ipLimited = limited(`mail-ip:${req.ip}`, 10);
    const addressLimited = limited(`mail-address:${address}`, 3);
    if (!ipLimited && !addressLimited) {
      const user = db.prepare("SELECT * FROM users WHERE email=?").get(address);
      if (
        user &&
        (purpose === "reset" ||
          !emailVerified(user) ||
          (serverMode && !hasKey(String(user.id))))
      )
        sendToken(user, purpose);
    }
    res.json({
      ok: true,
      message:
        "Si un compte correspond à cette adresse, un lien vous sera envoyé. Consultez aussi les courriers indésirables.",
    });
  });
}
authApi.post("/reset/confirm", async (req, res) => {
  const b = z.object({ token: tokenSchema, password }).parse(req.body);
  if (limited(`token-ip:${req.ip}`, 10))
    throw error("Trop de tentatives. Réessayez plus tard.", 429);
  recoveryToken(b.token, "reset");
  const digest = await passwordHash(b.password);
  db.exec("BEGIN IMMEDIATE");
  let userId: string;
  try {
    const row = recoveryToken(b.token, "reset"); // Recheck after scrypt; concurrent use must fail.
    userId = String(row.user_id);
    db.prepare(
      "UPDATE users SET password=?,email_verified_at=?,email_proof='smtp-reset' WHERE id=?",
    ).run(digest, Date.now(), userId);
    db.prepare("DELETE FROM account_tokens WHERE user_id=?").run(userId);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  revokeSessions(userId);
  recordSecurity("recovery", identifyUser(userId));
  res.clearCookie("pt_auth", {
    path: "/api",
    httpOnly: true,
    sameSite: "strict",
    secure: serverMode,
  });
  res.json({ ok: true });
});
authApi.post("/verify/confirm", (req, res) => {
  if (limited(`token-ip:${req.ip}`, 10))
    throw error("Trop de tentatives. Réessayez plus tard.", 429);
  const token = tokenSchema.parse(req.body.token);
  const row = recoveryToken(token, "verify");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE users SET email_verified_at=?,email_proof='smtp-verification' WHERE id=?",
    ).run(Date.now(), row.user_id);
    db.prepare(
      "DELETE FROM account_tokens WHERE user_id=? AND purpose='verify'",
    ).run(row.user_id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  allowFirstKey(res, String(row.user_id), String(row.password));
  res.json({ ok: true });
});
authApi.get("/me", (req, res) => {
  const id = sessionId(req),
    access = accessFor(id);
  if (!access)
    return void res.status(401).json({
      error: "Connectez-vous pour ouvrir votre espace.",
      firstAccount: firstAccount(),
      legacyClaimRequired: legacyClaimRequired(),
      serverMode,
      mailEnabled,
    });
  res.json(identity(access));
});
authApi.post("/register", async (req, res) => {
  const b = z
    .object({
      name: z.string().trim().min(1).max(100),
      email,
      password,
      kind: z.enum(["individual", "team"]).default("individual"),
      workspaceName: z.string().trim().max(120).default(""),
      invitation: z.string().max(100).optional(),
      setupToken: z.string().max(256).optional(),
    })
    .parse(req.body);
  rateLimit(req, "registration");
  function checkRegistration() {
    if (!serverMode) {
      if (b.setupToken && !legacyClaimRequired())
        throw error("Ce code de reprise a déjà été utilisé.", 409);
      if (
        legacyClaimRequired() &&
        (!claimDigest ||
          !timingSafeEqual(Buffer.from(hash(b.setupToken || "")), claimDigest))
      )
        throw error(
          "Le code de reprise de l’installation est nécessaire.",
          403,
        );
      return;
    }
    const first = !db.prepare("SELECT 1 FROM users LIMIT 1").get();
    if (first) {
      if (
        !timingSafeEqual(
          Buffer.from(hash(b.setupToken || "")),
          Buffer.from(hash(process.env.SETUP_TOKEN!)),
        )
      )
        throw error("Code d’installation incorrect.", 403);
    } else if (!b.invitation)
      throw error(
        "Une invitation du cabinet est nécessaire pour créer un compte.",
        403,
      );
    if (b.invitation && invitation(b.invitation).email !== b.email)
      throw error("Invitation invalide pour cette adresse.", 403);
  }
  checkRegistration();
  if (b.kind === "team" && !b.workspaceName)
    throw error("Indiquez le nom du cabinet.");
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(b.email))
    throw error("Un compte existe pour cette adresse. Connectez-vous.", 409);
  const digest = await passwordHash(b.password),
    id = randomUUID(),
    personal = randomUUID();
  db.exec("BEGIN IMMEDIATE");
  let workspaceId: string = personal;
  try {
    checkRegistration();
    const first = !db.prepare("SELECT 1 FROM users LIMIT 1").get();
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      id,
      b.email,
      b.name,
      digest,
    );
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      personal,
      "Espace personnel",
      "individual",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      id,
      personal,
      "admin",
    );
    if (first)
      db.prepare(
        "UPDATE records SET workspace_id=?,owner_id=? WHERE workspace_id IS NULL",
      ).run(personal, id);
    if (b.invitation) workspaceId = joinInvite(b.invitation, id, b.email);
    else if (b.kind === "team") {
      workspaceId = randomUUID();
      db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
        workspaceId,
        b.workspaceName,
        "team",
      );
      db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
        id,
        workspaceId,
        "admin",
      );
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  sessions.delete(sessionId(req));
  if (!serverMode && b.setupToken) {
    try {
      rmSync(claimFile, { force: true });
    } catch {
      console.warn(
        "La reprise a abouti. Supprimez le fichier legacy-claim.key désormais périmé.",
      );
    }
  }
  if (
    serverMode &&
    !emailVerified(
      db
        .prepare("SELECT email_verified_at,email_proof FROM users WHERE id=?")
        .get(id),
    )
  ) {
    sendToken(db.prepare("SELECT * FROM users WHERE id=?").get(id), "verify");
    return void res.status(201).json({ verificationRequired: true });
  }
  if (serverMode) {
    // SMTP-delivered invitation proves control of the address in this browser.
    allowFirstKey(res, id, digest);
    return void res.status(201).json({
      mfa: await beginPasskey(req, { userId: id, workspaceId }, "enroll"),
    });
  }
  res.status(201).json(identity(login(res, id, workspaceId)));
});
authApi.post("/login", async (req, res) => {
  const b = z
    .object({ email, password: z.string().min(1).max(128) })
    .parse(req.body);
  const limit = rateLimit(req, b.email);
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(b.email);
  const invalid = () => error("Adresse e-mail ou mot de passe incorrect.", 401);
  if (
    !(await verifyPassword(b.password, user?.password as string | undefined)) ||
    !user
  ) {
    if (user) recordSecurity("login", identifyUser(String(user.id)), "failure");
    throw invalid();
  }
  const userId = String(user.id);
  const old = String(user.password);
  const replacement = legacyPassword(old)
    ? await passwordHash(b.password)
    : undefined;
  const current = db.prepare("SELECT * FROM users WHERE id=?").get(userId);
  const who = identifyUser(userId);
  if (!current || !who || current.password !== old) throw invalid();
  if (serverMode && !emailVerified(current))
    return void res.status(403).json({
      error:
        "Vérifiez votre adresse e-mail avant de vous connecter. Vous pouvez demander un nouveau lien de vérification.",
      code: "EMAIL_UNVERIFIED",
    });
  const enrolled = hasKey(userId);
  if (serverMode && !enrolled && !mayEnroll(req, userId, old)) {
    if (
      !limited("mail-ip:" + req.ip, 10) &&
      !limited("mail-address:" + b.email, 3)
    )
      sendToken(current, "verify");
    return void res.status(403).json({
      error:
        "Pour inscrire votre première clé d’accès, ouvrez le lien de vérification envoyé par e-mail puis reconnectez-vous dans ce navigateur sous dix minutes. Si nécessaire, demandez un nouveau lien.",
      code: "VERIFY_FOR_MFA",
    });
  }
  if (replacement) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("UPDATE users SET password=? WHERE id=? AND password=?").run(
        replacement,
        userId,
        old,
      );
      db.prepare(
        "UPDATE account_tokens SET password_version=? WHERE user_id=? AND password_version=?",
      ).run(hash(replacement), userId, hash(old));
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    if (!enrolled) allowFirstKey(res, userId, replacement);
  }
  attempts.delete(limit);
  sessions.delete(sessionId(req));
  if (serverMode || enrolled)
    return void res.json({
      mfa: await beginPasskey(req, who, enrolled ? "signin" : "enroll"),
    });
  res.json(identity(login(res, userId, who.workspaceId)));
});
authApi.post("/complete", async (req, res) => {
  const who = await finishPasskey(req, "login", undefined, (actor) =>
    recordSecurity("login", actor, "failure"),
  );
  if (who.purpose === "enroll") {
    revokeSessions(who.userId);
    recordSecurity("enroll", who);
    // Registration alone is not proof of possession. Require an assertion before issuing a session.
    return void res.json({ mfa: await beginPasskey(req, who, "signin") });
  }
  sessions.delete(sessionId(req));
  res.json(identity(login(res, who.userId, who.workspaceId)));
});
authApi.post("/logout", (req, res) => {
  const actor = accessFor(sessionId(req));
  if (actor) recordSecurity("logout", actor);
  res.clearCookie("pt_enroll", {
    path: "/api/auth",
    httpOnly: true,
    sameSite: "strict",
    secure: true,
  });
  sessions.delete(sessionId(req));
  res.clearCookie("pt_auth", {
    path: "/api",
    httpOnly: true,
    sameSite: "strict",
    secure: serverMode,
  });
  res.json({ ok: true });
});
authApi.post("/invitation", (req, res) => {
  const i = invitation(tokenSchema.parse(req.body.token));
  res.json({ workspaceName: i.name, email: i.email, role: i.role });
});
authApi.get("/invitation/:token", (req, res) => {
  if (serverMode)
    return void res.status(404).json({ error: "Route introuvable." });
  const i = invitation(z.string().max(100).parse(req.params.token));
  res.json({ workspaceName: i.name, email: i.email, role: i.role });
});
// Keep the gate before all workspace routers. Match Express' case-insensitive,
// optional trailing slash behavior, including alternative workspace entry points.
function sensitive(req: express.Request) {
  if (req.method === "GET" || req.method === "HEAD") return false;
  const path = req.path.toLowerCase().replace(/\/$/, "");
  return (
    /^\/account\/(?:members|invitations|password|teams|sessions|keys)(?:\/|$)/.test(
      path,
    ) ||
    /^\/(security|connections)(?:\/|$)/.test(path) ||
    /^\/cabinet\/(absences|billing|clients)$/.test(path) ||
    [
      "/keys",
      "/openlegi/config",
      "/inpi/settings",
      "/judilibre/settings",
    ].includes(path) ||
    /^\/matters\/[^/]+\/policy$/.test(path) ||
    (req.method === "DELETE" && /^\/matters\/[^/]+$/.test(path))
  );
}
export const requireAuth: express.RequestHandler = (req, res, next) => {
  const id = sessionId(req),
    access = accessFor(id);
  if (!access)
    return void res
      .status(401)
      .json({ error: "Connectez-vous pour ouvrir votre espace." });
  const session = sessions.get(id)!;
  if (sensitive(req)) {
    const changingKey = /^\/account\/keys(?:\/|$)/i.test(req.path);
    const proof = changingKey ? session.keyProofAt : session.confirmedAt;
    if (!proof || Date.now() - proof >= confirmationTTL)
      return void res.status(428).json({
        code: "REAUTH_REQUIRED",
        error: "Confirmez votre identité avant cette opération.",
      });
  }
  runWithAccess(access, next);
};
export const accountApi = express.Router();
accountApi.post("/activity", (req, res) => {
  const session = sessions.get(currentAccess().sessionId)!;
  session.seen = Date.now();
  const token = req.headers.cookie!.match(/(?:^|; )pt_auth=([\w-]+)/)![1];
  setCookie(res, token, session.expires);
  res.json({ ok: true, session: sessionTime(session) });
});
accountApi.get("/security", (_req, res) => {
  const a = currentAccess();
  const devices = [];
  for (const [id, s] of sessions) {
    if (s.userId !== a.userId || !accessFor(id)) continue;
    devices.push({
      id: s.handle,
      device: s.device,
      created: s.created,
      seen: s.seen,
      current: id === a.sessionId,
    });
  }
  res.json({ mandatory: serverMode, keys: userKeys(a.userId), devices });
});
accountApi.post("/sessions/revoke", (req, res) => {
  const a = currentAccess();
  const target = z.uuid().parse(req.body.id);
  for (const [id, s] of sessions)
    if (s.userId === a.userId && s.handle === target && id !== a.sessionId) {
      sessions.delete(id);
      recordSecurity("revoke", a);
      return void res.json({ ok: true });
    }
  throw error("Cette autre session n’existe plus.", 404);
});
function confirmed(a: Access) {
  currentAccess();
  const s = sessions.get(a.sessionId)!;
  recordSecurity("reauth", a);
  s.confirmedAt = s.keyProofAt = Date.now();
}
accountApi.post("/confirm", async (req, res) => {
  const a = currentAccess();
  if (limited("confirm:" + a.userId, 20))
    throw error("Trop de tentatives. Réessayez plus tard.", 429);
  if (hasKey(a.userId)) {
    return void res.json({
      mfa: await beginPasskey(req, a, "confirm", a.sessionId),
    });
  }
  if (serverMode) throw error("Une clé d’accès est requise.", 403);
  const supplied = z.string().min(1).max(128).parse(req.body.password);
  const user = db
    .prepare("SELECT password FROM users WHERE id=?")
    .get(a.userId)!;
  if (
    !(await verifyPassword(supplied, String(user.password))) ||
    hasKey(a.userId)
  ) {
    recordSecurity("reauth", a, "failure");
    throw error("Mot de passe incorrect.", 403);
  }
  confirmed(a);
  res.json({ ok: true });
});
accountApi.post("/confirm/complete", async (req, res) => {
  const a = currentAccess();
  await finishPasskey(req, "confirm", a, (actor) =>
    recordSecurity("reauth", actor, "failure"),
  );
  confirmed(a);
  res.json({ ok: true });
});
accountApi.post("/keys/options", async (req, res) => {
  const a = currentAccess();
  if (limited("enroll:" + a.userId, 15))
    throw error("Trop de tentatives. Réessayez plus tard.", 429);
  res.json({ mfa: await beginPasskey(req, a, "add", a.sessionId) });
});
accountApi.post("/keys/complete", async (req, res) => {
  const a = currentAccess();
  await finishPasskey(req, "add", a, (actor) =>
    recordSecurity("enroll", actor, "failure"),
  );
  revokeSessions(a.userId, a.sessionId);
  sessions.get(a.sessionId)!.keyProofAt = undefined;
  recordSecurity("enroll", a);
  res.json({ ok: true });
});
accountApi.delete("/keys/:id", (req, res) => {
  const a = currentAccess();
  removeKey(
    a.userId,
    z
      .string()
      .regex(/^[\w-]{1,2048}$/)
      .parse(req.params.id),
  );
  revokeSessions(a.userId, a.sessionId);
  sessions.get(a.sessionId)!.keyProofAt = undefined;
  recordSecurity("removeKey", a);
  res.json({ ok: true });
});
accountApi.get("/onboarding", (_req, res) => {
  const a = currentAccess();
  res.json(
    db
      .prepare(
        "SELECT step,status FROM onboarding WHERE user_id=? AND workspace_id=?",
      )
      .get(a.userId, a.workspaceId) || { step: 0, status: "active" },
  );
});
accountApi.post("/onboarding", (req, res) => {
  // A personal preference, including for readers; never changes workspace rights.
  const a = currentAccess();
  const b = z
    .object({
      step: z.number().int().min(0).max(4),
      status: z.enum(["active", "deferred", "completed"]),
    })
    .strict()
    .parse(req.body);
  db.prepare(
    `INSERT INTO onboarding(user_id,workspace_id,step,status) VALUES(?,?,?,?)
    ON CONFLICT(user_id,workspace_id) DO UPDATE SET step=excluded.step,status=excluded.status`,
  ).run(a.userId, a.workspaceId, b.step, b.status);
  res.json(b);
});
accountApi.post("/teams/trial", async (req, res) => {
  const { workspaceId, confirmed } = z
    .strictObject({
      workspaceId: z.uuid(),
      confirmed: z.literal(true),
    })
    .parse(req.body);
  const { openTrialWorkspace } = await import("./trial-workspace");
  const access = currentAccess(true);
  if (!confirmed || workspaceId !== access.workspaceId)
    throw error("L’espace actif a changé. Actualisez la page.", 409);
  switchWorkspace(res, access, openTrialWorkspace());
});
accountApi.delete("/teams/trial", async (req, res) => {
  const { workspaceId } = z
    .strictObject({
      workspaceId: z.uuid(),
      confirmation: z.literal("EFFACER"),
    })
    .parse(req.body);
  const { eraseTrialWorkspace } = await import("./trial-workspace");
  const actor = requireAdmin();
  const destination = eraseTrialWorkspace(workspaceId);
  for (const [id, session] of sessions)
    if (session.workspaceId === workspaceId && id !== actor.sessionId)
      sessions.delete(id);
  switchWorkspace(res, actor, destination);
});
accountApi.post("/workspace", (req, res) => {
  switchWorkspace(
    res,
    currentAccess(),
    z.string().uuid().parse(req.body.workspaceId),
  );
});
function switchWorkspace(res: express.Response, access: Access, id: string) {
  if (!member(access.userId, id)) throw error("Espace introuvable.", 404);
  // Replace, rather than mutate, to invalidate work and editor capabilities bound to the old context.
  sessions.set(access.sessionId, {
    ...sessions.get(access.sessionId)!,
    workspaceId: id,
    seen: Date.now(),
  });
  res.json(identity(accessFor(access.sessionId)!));
}
accountApi.post("/teams", async (req, res) => {
  const access = currentAccess(),
    name = z.string().trim().min(1).max(120).parse(req.body.name),
    id = randomUUID();
  const inputDraft = z
    .object({
      key: z.enum(["account-new-team", "onboarding-team-name"]),
      userId: z.uuid(),
      workspaceId: z.uuid(),
      revision: z.int().nonnegative(),
    })
    .optional()
    .parse(req.body.inputDraft);
  if (
    inputDraft &&
    (access.userId !== inputDraft.userId ||
      access.workspaceId !== inputDraft.workspaceId)
  )
    throw error("Le compte ou l’espace actif a changé.", 403);
  db.exec("BEGIN");
  try {
    if (inputDraft) consumeInputDraft(inputDraft.key, "", inputDraft.revision);
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(id, name, "team");
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      access.userId,
      id,
      "admin",
    );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  sessions.set(access.sessionId, {
    ...sessions.get(access.sessionId)!,
    workspaceId: id,
    seen: Date.now(),
  });
  res.json(identity(accessFor(access.sessionId)!));
});
accountApi.post("/invitations/accept", (req, res) => {
  const access = currentAccess(),
    user = db.prepare("SELECT email FROM users WHERE id=?").get(access.userId)!;
  const token = z.string().min(1).max(100).parse(req.body.token);
  db.exec("BEGIN");
  let workspaceId: string;
  try {
    workspaceId = joinInvite(token, access.userId, String(user.email));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  sessions.set(access.sessionId, {
    ...sessions.get(access.sessionId)!,
    workspaceId,
    seen: Date.now(),
  });
  recordSecurity("membership", { userId: access.userId, workspaceId });
  res.json(identity(accessFor(access.sessionId)!));
});
accountApi.get("/members", (_req, res) => {
  const a = currentAccess();
  const members = db
    .prepare(
      "SELECT u.id,u.name,u.email,m.role FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.workspace_id=?",
    )
    .all(a.workspaceId);
  const invites =
    a.role === "admin"
      ? db
          .prepare(
            "SELECT id,email,role,expires FROM invitations WHERE workspace_id=? AND expires>?",
          )
          .all(a.workspaceId, Date.now())
      : [];
  res.json({
    members,
    invitations: invites,
    mailEnabled: mailEnabled && !isTrialWorkspace(a.workspaceId),
  });
});
accountApi.post("/invitations", async (req, res) => {
  const a = requireAdmin(),
    b = z.object({ email, role: roleSchema }).parse(req.body),
    sendMail = mailEnabled && !isTrialWorkspace(a.workspaceId);
  if (
    db.prepare("SELECT kind FROM workspaces WHERE id=?").get(a.workspaceId)!
      .kind !== "team"
  )
    throw error("Créez un cabinet pour inviter des membres.");
  if (
    db
      .prepare(
        "SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND u.email=?",
      )
      .get(a.workspaceId, b.email)
  )
    throw error("Cette personne est déjà membre.");
  if (
    sendMail &&
    (limited(`invitation-user:${a.userId}`, 20) ||
      limited(`invitation:${a.workspaceId}`, 20))
  )
    throw error("Trop d’invitations. Réessayez dans quinze minutes.", 429);
  const token = randomBytes(32).toString("base64url"),
    id = randomUUID(),
    expires = Date.now() + 7 * 86400000;
  db.prepare("DELETE FROM invitations WHERE workspace_id=? AND email=?").run(
    a.workspaceId,
    b.email,
  );
  db.prepare(
    "INSERT INTO invitations(id,workspace_id,email,role,token_hash,expires,delivery,issued_by) VALUES(?,?,?,?,?,?,?,?)",
  ).run(
    id,
    a.workspaceId,
    b.email,
    b.role,
    hash(token),
    expires,
    sendMail ? "smtp" : "manual",
    a.userId,
  );
  if (sendMail) {
    try {
      const workspace = db
        .prepare("SELECT name FROM workspaces WHERE id=?")
        .get(a.workspaceId)!;
      await sendAccountMail(
        b.email,
        "invitation",
        token,
        String(workspace.name),
      );
      currentAccess();
    } catch (e) {
      db.prepare("DELETE FROM invitations WHERE id=?").run(id);
      throw e;
    }
    recordSecurity("membership", a);
    return void res.status(201).json({ id, expires, sent: true });
  }
  recordSecurity("membership", a);
  res.status(201).json({ id, token, expires, sent: false });
});
accountApi.delete("/invitations/:id", (req, res) => {
  const a = requireAdmin();
  db.prepare("DELETE FROM invitations WHERE workspace_id=? AND id=?").run(
    a.workspaceId,
    String(req.params.id),
  );
  recordSecurity("membership", a);
  res.json({ ok: true });
});
const issuedLinks = `issued_by=? AND revoked=0 AND matter_id IN
  (SELECT id FROM records WHERE kind='matters' AND workspace_id=?)`;
const issuedInvitations = `workspace_id=? AND (issued_by=? OR email=(SELECT email FROM users WHERE id=?))`;
accountApi.get("/members/:id/departure", (req, res) => {
  const { workspaceId: ws } = requireAdmin();
  const id = z.string().uuid().parse(req.params.id);
  if (!member(id, ws)) throw error("Membre introuvable.", 404);
  // Only count documents attached to shared matters visible to this admin.
  // Never send titles, recipients or owner-only work in the departure summary.
  const matters = new Set(
    list<{ id: string; visibility: string }>("matters")
      .filter((m) => m.visibility === "team")
      .map((m) => m.id),
  );
  const documents = db
    .prepare(
      `SELECT json_extract(data,'$.matterId') matter, count(*) n
    FROM records WHERE workspace_id=? AND owner_id=? AND kind IN ('pieces','drafts')
    GROUP BY matter`,
    )
    .all(ws, id)
    .reduce((n, r) => n + (matters.has(String(r.matter)) ? Number(r.n) : 0), 0);
  res.json({
    documents,
    links: db
      .prepare(
        `SELECT count(*) n FROM client_deposit_links WHERE ${issuedLinks} AND expires_at>?`,
      )
      .get(id, ws, new Date().toISOString())!.n,
    calendars: db
      .prepare(
        "SELECT count(*) n FROM calendar_links WHERE workspace_id=? AND user_id=? AND expires>?",
      )
      .get(ws, id, Date.now())!.n,
    invitations: db
      .prepare(
        `SELECT count(*) n FROM invitations WHERE ${issuedInvitations} AND expires>?`,
      )
      .get(ws, id, id, Date.now())!.n,
  });
});
function changeMember(userId: string, role?: Role) {
  const a = requireAdmin();
  // The trial marker is tied to this membership. Do not turn a demo into an
  // ordinary workspace or orphan its cleanup by deleting/demoting the creator.
  if (
    role !== "admin" &&
    db
      .prepare(
        "SELECT 1 FROM trial_workspaces WHERE user_id=? AND workspace_id=?",
      )
      .get(userId, a.workspaceId)
  )
    throw error(
      "Le créateur reste administrateur jusqu’à la suppression du cabinet d’essai.",
      409,
    );
  const current = member(userId, a.workspaceId);
  if (!current) throw error("Membre introuvable.", 404);
  if (
    db.prepare("SELECT kind FROM workspaces WHERE id=?").get(a.workspaceId)!
      .kind !== "team"
  )
    throw error(
      "Le propriétaire d’un espace personnel ne peut pas être supprimé.",
    );
  if (
    current.role === "admin" &&
    role !== "admin" &&
    Number(
      db
        .prepare(
          "SELECT count(*) n FROM memberships WHERE workspace_id=? AND role='admin'",
        )
        .get(a.workspaceId)!.n,
    ) <= 1
  )
    throw error("Le cabinet doit conserver au moins un administrateur.");
  if (current.role === "admin" && role !== "admin")
    checkAdminTransfer(a.workspaceId, userId);
  if (role)
    db.prepare(
      "UPDATE memberships SET role=? WHERE workspace_id=? AND user_id=?",
    ).run(role, a.workspaceId, userId);
  else {
    db.exec("BEGIN IMMEDIATE");
    try {
      // Re-evaluate the scope at commit time, even if the UI skipped the preview.
      db.prepare(`DELETE FROM invitations WHERE ${issuedInvitations}`).run(
        a.workspaceId,
        userId,
        userId,
      );
      db.prepare(
        `UPDATE client_deposit_links SET revoked=1 WHERE ${issuedLinks}`,
      ).run(userId, a.workspaceId);
      db.prepare(
        "DELETE FROM memberships WHERE workspace_id=? AND user_id=?",
      ).run(a.workspaceId, userId);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  recordSecurity(role ? "role" : "membership", a, "success", {
    reference: userId,
  });
  // Replace session contexts so an old editor/in-flight request cannot revive
  // if the member is later granted the same role again.
  for (const [id, session] of sessions) {
    if (session.userId !== userId || session.workspaceId !== a.workspaceId)
      continue;
    if (role) sessions.set(id, { ...session });
    else sessions.delete(id);
  }
}
accountApi.patch("/members/:id", (req, res) => {
  changeMember(
    z.string().uuid().parse(req.params.id),
    roleSchema.parse(req.body.role),
  );
  res.json({ ok: true });
});
accountApi.delete("/members/:id", (req, res) => {
  changeMember(z.string().uuid().parse(req.params.id));
  res.json({ ok: true });
});
accountApi.post("/password", async (req, res) => {
  const a = currentAccess(),
    b = z
      .object({ currentPassword: z.string().max(128), password })
      .parse(req.body);
  rateLimit(req, `password:${a.userId}`);
  const user = db
    .prepare("SELECT password FROM users WHERE id=?")
    .get(a.userId)!;
  if (!(await verifyPassword(b.currentPassword, String(user.password)))) {
    recordSecurity("password", a, "failure");
    throw error("Mot de passe actuel incorrect.");
  }
  const next = await passwordHash(b.password);
  currentAccess();
  const updated = db
    .prepare("UPDATE users SET password=? WHERE id=? AND password=?")
    .run(next, a.userId, user.password);
  if (!updated.changes)
    throw error("Le mot de passe a changé. Reconnectez-vous.", 409);
  db.prepare("DELETE FROM account_tokens WHERE user_id=?").run(a.userId);
  revokeSessions(a.userId);
  recordSecurity("password", a);
  res.json(identity(login(res, a.userId, a.workspaceId)));
});
setInterval(() => {
  pruneChallenges();
  expireInvitations();
  db.prepare("DELETE FROM account_tokens WHERE expires<=?").run(Date.now());
  db.prepare("DELETE FROM auth_limits WHERE until<=?").run(Date.now());
  for (const [id, s] of sessions)
    if (Date.now() - s.seen >= TTL || Date.now() >= s.expires)
      sessions.delete(id);
  for (const [id, v] of attempts) if (v.until < Date.now()) attempts.delete(id);
}, 60000).unref();
