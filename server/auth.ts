import express from "express";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { db } from "./store";
import {
  currentAccess,
  requireAdmin,
  runWithAccess,
  type Access,
  type Role,
} from "./access";
const derive = (value: string, salt: string, length: number) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      value,
      salt,
      length,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
const error = (message: string, status = 400) =>
  Object.assign(new Error(message), { status });
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const TTL = 4 * 3600000;
db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memberships(user_id TEXT NOT NULL REFERENCES users(id),workspace_id TEXT NOT NULL REFERENCES workspaces(id),role TEXT NOT NULL,PRIMARY KEY(user_id,workspace_id));
CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),email TEXT NOT NULL,role TEXT NOT NULL,token_hash TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL);`);
db.exec(`CREATE TABLE IF NOT EXISTS onboarding(
  user_id TEXT NOT NULL REFERENCES users(id),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  step INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  PRIMARY KEY(user_id,workspace_id)
);`);
type LoginSession = { userId: string; workspaceId: string; seen: number };
const sessions = new Map<string, LoginSession>();
const attempts = new Map<string, { count: number; until: number }>();
const email = z.string().trim().toLowerCase().email().max(254);
const password = z
  .string()
  .min(12, "Utilisez au moins 12 caractères.")
  .max(128);
const roleSchema = z.enum(["admin", "editor", "reader"]);
function member(userId: string, workspaceId: string) {
  return db
    .prepare("SELECT role FROM memberships WHERE user_id=? AND workspace_id=?")
    .get(userId, workspaceId);
}
export function accessFor(sessionId: string): Access | undefined {
  const s = sessions.get(sessionId);
  if (!s || Date.now() - s.seen >= TTL) {
    sessions.delete(sessionId);
    return;
  }
  const m = member(s.userId, s.workspaceId);
  if (!m || !roleSchema.safeParse(m.role).success) return;
  return {
    ...s,
    role: String(m.role) as Role,
    sessionId,
    validate: () => {
      const latest = sessions.get(sessionId);
      return (
        latest === s &&
        latest.workspaceId === s.workspaceId &&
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
function setCookie(res: express.Response, token: string) {
  res.removeHeader("Set-Cookie");
  res.cookie("pt_auth", token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/api",
    maxAge: TTL,
  });
}
function login(res: express.Response, userId: string, workspaceId: string) {
  const token = randomBytes(32).toString("base64url");
  sessions.set(hash(token), { userId, workspaceId, seen: Date.now() });
  setCookie(res, token);
  return accessFor(hash(token))!;
}
function identity(access: Access) {
  const user = db
    .prepare("SELECT id,email,name FROM users WHERE id=?")
    .get(access.userId)!;
  const workspaces = db
    .prepare(
      "SELECT w.*,m.role FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.kind,w.name",
    )
    .all(access.userId);
  return {
    user,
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
async function passwordHash(value: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await derive(value, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}
async function verifyPassword(value: string, stored?: string) {
  const [salt, expected] = (
    stored || "00000000000000000000000000000000:" + "00".repeat(64)
  ).split(":");
  const derived = (await derive(value, salt, 64)) as Buffer;
  return timingSafeEqual(derived, Buffer.from(expected, "hex")) && !!stored;
}
function invitation(token: string) {
  const invite = db
    .prepare(
      "SELECT i.*,w.name FROM invitations i JOIN workspaces w ON w.id=i.workspace_id WHERE token_hash=? AND expires>?",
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
  return String(i.workspace_id);
}
export const authApi = express.Router();
authApi.get("/me", (req, res) => {
  const id = sessionId(req),
    access = accessFor(id);
  if (!access)
    return void res.status(401).json({
      error: "Connectez-vous pour ouvrir votre espace.",
      firstAccount: !db.prepare("SELECT 1 FROM users LIMIT 1").get(),
    });
  sessions.get(id)!.seen = Date.now();
  const token = req.headers.cookie!.match(/(?:^|; )pt_auth=([\w-]+)/)![1];
  setCookie(res, token);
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
    })
    .parse(req.body);
  rateLimit(req, "registration");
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
    const first = !db.prepare("SELECT 1 FROM users LIMIT 1").get();
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(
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
  res.status(201).json(identity(login(res, id, workspaceId)));
});
authApi.post("/login", async (req, res) => {
  const b = z
    .object({ email, password: z.string().min(1).max(128) })
    .parse(req.body);
  const limit = rateLimit(req, b.email);
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(b.email);
  if (!(await verifyPassword(b.password, user?.password as string | undefined)))
    throw error("Adresse e-mail ou mot de passe incorrect.", 401);
  if (
    db.prepare("SELECT password FROM users WHERE id=?").get(user!.id)
      ?.password !== user!.password
  )
    throw error("Adresse e-mail ou mot de passe incorrect.", 401);
  attempts.delete(limit);
  const workspace = db
    .prepare(
      "SELECT w.id FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.kind DESC LIMIT 1",
    )
    .get(user!.id)!;
  sessions.delete(sessionId(req));
  res.json(identity(login(res, String(user!.id), String(workspace.id))));
});
authApi.post("/logout", (req, res) => {
  sessions.delete(sessionId(req));
  res.clearCookie("pt_auth", { path: "/api" });
  res.json({ ok: true });
});
authApi.get("/invitation/:token", (req, res) => {
  const i = invitation(z.string().max(100).parse(req.params.token));
  res.json({ workspaceName: i.name, email: i.email, role: i.role });
});
export const requireAuth: express.RequestHandler = (req, res, next) => {
  const id = sessionId(req),
    access = accessFor(id);
  if (!access)
    return void res
      .status(401)
      .json({ error: "Connectez-vous pour ouvrir votre espace." });
  sessions.get(id)!.seen = Date.now();
  const token = req.headers.cookie!.match(/(?:^|; )pt_auth=([\w-]+)/)![1];
  setCookie(res, token);
  runWithAccess(access, next);
};
export const accountApi = express.Router();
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
accountApi.post("/workspace", (req, res) => {
  const access = currentAccess(),
    id = z.string().uuid().parse(req.body.workspaceId);
  if (!member(access.userId, id)) throw error("Espace introuvable.", 404);
  // Replace, rather than mutate, to invalidate work and editor capabilities bound to the old context.
  sessions.set(access.sessionId, {
    userId: access.userId,
    workspaceId: id,
    seen: Date.now(),
  });
  res.json(identity(accessFor(access.sessionId)!));
});
accountApi.post("/teams", (req, res) => {
  const access = currentAccess(),
    name = z.string().trim().min(1).max(120).parse(req.body.name),
    id = randomUUID();
  db.exec("BEGIN");
  try {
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
    userId: access.userId,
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
    userId: access.userId,
    workspaceId,
    seen: Date.now(),
  });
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
  res.json({ members, invitations: invites });
});
accountApi.post("/invitations", (req, res) => {
  const a = requireAdmin(),
    b = z.object({ email, role: roleSchema }).parse(req.body);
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
  const token = randomBytes(32).toString("base64url"),
    id = randomUUID(),
    expires = Date.now() + 7 * 86400000;
  db.prepare("DELETE FROM invitations WHERE workspace_id=? AND email=?").run(
    a.workspaceId,
    b.email,
  );
  db.prepare("INSERT INTO invitations VALUES(?,?,?,?,?,?)").run(
    id,
    a.workspaceId,
    b.email,
    b.role,
    hash(token),
    expires,
  );
  res.status(201).json({ id, token, expires });
});
accountApi.delete("/invitations/:id", (req, res) => {
  const a = requireAdmin();
  db.prepare("DELETE FROM invitations WHERE workspace_id=? AND id=?").run(
    a.workspaceId,
    String(req.params.id),
  );
  res.json({ ok: true });
});
function changeMember(userId: string, role?: Role) {
  const a = requireAdmin();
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
  if (role)
    db.prepare(
      "UPDATE memberships SET role=? WHERE workspace_id=? AND user_id=?",
    ).run(role, a.workspaceId, userId);
  else
    db.prepare(
      "DELETE FROM memberships WHERE workspace_id=? AND user_id=?",
    ).run(a.workspaceId, userId);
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
  if (!(await verifyPassword(b.currentPassword, String(user.password))))
    throw error("Mot de passe actuel incorrect.");
  const next = await passwordHash(b.password);
  currentAccess();
  db.prepare("UPDATE users SET password=? WHERE id=?").run(next, a.userId);
  for (const [id, s] of sessions)
    if (s.userId === a.userId) sessions.delete(id);
  res.json(identity(login(res, a.userId, a.workspaceId)));
});
setInterval(() => {
  for (const [id, s] of sessions)
    if (Date.now() - s.seen >= TTL) sessions.delete(id);
  for (const [id, v] of attempts) if (v.until < Date.now()) attempts.delete(id);
}, 60000).unref();
