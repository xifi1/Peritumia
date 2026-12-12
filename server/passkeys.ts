import { PublicError } from "./public-error";
import type { Request, Response } from "express";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { isIP } from "node:net";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { z } from "zod";
import { db } from "./store";
import { publicAppUrl, allowedOrigins, serverMode } from "./runtime";
import type { Access } from "./access";

type Subject = Pick<Access, "userId" | "workspaceId">;
type Purpose = "enroll" | "signin" | "add" | "confirm";
type Pending = Subject & {
  sessionId?: string;
  passwordVersion: string;
  expires: number;
  origin: string;
  rpID: string;
  challenge: string;
  purpose: Purpose;
};
const open = new Map<string, Pending>();
const expiresIn = 2 * 60_000;
const maxKeys = 10;
const invalid = () =>
  new PublicError(
    "Vérification de la clé impossible ou expirée. Recommencez.",
    403,
  );
const digest = (raw: string) =>
  createHash("sha256").update(raw).digest("base64url");
const originFor = (req: Request) => {
  const origin = serverMode ? publicAppUrl : req.headers.origin || "";
  if (!allowedOrigins.has(origin)) return;
  const rpID = new URL(origin).hostname;
  if (
    isIP(rpID.replace(/^\[|\]$/g, "")) ||
    (!serverMode && rpID !== "localhost")
  )
    return;
  return { origin, rpID };
};
export function initPasskeys() {
  if (
    serverMode &&
    isIP(new URL(publicAppUrl).hostname.replace(/^\[|\]$/g, ""))
  )
    throw new Error(
      "Un nom de domaine HTTPS est nécessaire pour les clés d’accès du cabinet.",
    );
  db.exec(
    "CREATE TABLE IF NOT EXISTS passkeys(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), public_key BLOB NOT NULL, counter INTEGER NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, last_used INTEGER); CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);",
  );
}
export function securityCoverage(workspaceId: string) {
  const rows = db
    .prepare(
      "SELECT role, EXISTS(SELECT 1 FROM passkeys k WHERE k.user_id=m.user_id) enrolled FROM memberships m WHERE m.workspace_id=?",
    )
    .all(workspaceId);
  const admins = rows.filter((m) => m.role === "admin");
  return {
    members: rows.length,
    enrolled: rows.filter((m) => m.enrolled).length,
    admins: admins.length,
    securedAdmins: admins.filter((m) => m.enrolled).length,
  };
}
export function userKeys(userId: string) {
  return db
    .prepare(
      "SELECT id,name,created,last_used lastUsed FROM passkeys WHERE user_id=? ORDER BY created",
    )
    .all(userId) as {
    id: string;
    name: string;
    created: number;
    lastUsed: number | null;
  }[];
}
export function hasKey(userId: string) {
  return !!db
    .prepare("SELECT 1 FROM passkeys WHERE user_id=? LIMIT 1")
    .get(userId);
}

// A password alone must not be enough to claim an existing account's first key.
// A verified e-mail link authorizes setup in this browser only, never login or key replacement.
const proofSecret = randomBytes(32);
function receipt(id: string, password: string, until: number) {
  return createHmac("sha256", proofSecret)
    .update(JSON.stringify([id, password, until]))
    .digest("base64url");
}
export function allowFirstKey(res: Response, id: string, password: string) {
  if (!serverMode || hasKey(id)) return;
  const maxAge = 10 * 60_000;
  const until = Date.now() + maxAge;
  res.cookie("pt_enroll", until + "." + receipt(id, password, until), {
    path: "/api/auth",
    secure: true,
    httpOnly: true,
    sameSite: "strict",
    maxAge,
  });
}
export function mayEnroll(req: Request, id: string, password: string) {
  const cookie = req.headers.cookie?.match(
    /(?:^|;\s*)pt_enroll=(\d{13})\.([\w-]{43})(?:;|$)/,
  );
  if (!cookie || Number(cookie[1]) <= Date.now()) return false;
  return timingSafeEqual(
    Buffer.from(cookie[2]),
    Buffer.from(receipt(id, password, Number(cookie[1]))),
  );
}

export function pruneChallenges() {
  for (const [id, p] of open) if (p.expires <= Date.now()) open.delete(id);
}
export function cancelChallenges(userId: string) {
  for (const [id, p] of open) if (p.userId === userId) open.delete(id);
}
export async function beginPasskey(
  req: Request,
  who: Subject,
  purpose: Purpose,
  sessionId?: string,
) {
  const rp = originFor(req);
  if (!rp)
    throw new PublicError(
      "Ouvrez Peritumia avec localhost pour utiliser votre clé d’accès en mode local.",
      400,
    );
  const user = db
    .prepare("SELECT id,password,email FROM users WHERE id=?")
    .get(who.userId);
  if (!user) throw invalid();
  const keys = userKeys(who.userId).map((k) => ({ id: k.id }));
  const create = purpose === "enroll" || purpose === "add";
  if ((purpose === "enroll" && keys.length) || (!create && !keys.length))
    throw invalid();
  if (create && keys.length >= maxKeys)
    throw new PublicError("Vous avez déjà dix clés d’accès.", 409);
  const options = create
    ? await generateRegistrationOptions({
        rpID: rp.rpID,
        rpName: "Peritumia",
        userName: String(user.email),
        userID: new TextEncoder().encode(who.userId),
        timeout: expiresIn,
        attestationType: "none",
        excludeCredentials: keys,
        authenticatorSelection: {
          residentKey: "preferred",
          userVerification: "required",
        },
      })
    : await generateAuthenticationOptions({
        rpID: rp.rpID,
        timeout: expiresIn,
        userVerification: "required",
        allowCredentials: keys,
      });
  pruneChallenges();
  if (open.size >= 512)
    throw new PublicError(
      "Trop de vérifications simultanées. Réessayez plus tard.",
      429,
    );
  const ticket = randomBytes(32).toString("base64url");
  open.set(digest(ticket), {
    userId: who.userId,
    workspaceId: who.workspaceId,
    sessionId,
    passwordVersion: digest(String(user.password)),
    expires: Date.now() + expiresIn,
    ...rp,
    purpose,
    challenge: options.challenge,
  });
  return { ticket, mode: create ? "create" : "get", options };
}
const keyName = z.string().trim().min(1).max(64).default("Clé principale");
export async function finishPasskey(
  req: Request,
  expected: "login" | "add" | "confirm",
  access: Access | undefined,
  onFailure: (who: Subject) => void,
) {
  const key = digest(
    z
      .string()
      .regex(/^[\w-]{43}$/)
      .parse(req.body?.ticket),
  );
  const pending = open.get(key);
  open.delete(key); // Single-use, including duplicate or racing submissions.
  if (!pending) throw invalid();
  const { purpose, userId } = pending;
  const assertCurrent = () => {
    if (
      (expected === "login"
        ? !["enroll", "signin"].includes(purpose)
        : purpose !== expected) ||
      access?.sessionId !== pending.sessionId ||
      (access &&
        (!access.validate() ||
          access.userId !== userId ||
          access.workspaceId !== pending.workspaceId)) ||
      pending.expires <= Date.now() ||
      pending.origin !== originFor(req)?.origin
    )
      throw invalid();
    const user = db
      .prepare(
        "SELECT password FROM users JOIN memberships ON user_id=users.id WHERE users.id=? AND workspace_id=?",
      )
      .get(userId, pending.workspaceId);
    if (!user || digest(String(user.password)) !== pending.passwordVersion)
      throw invalid();
  };
  try {
    assertCurrent();
    const response = req.body.response;
    if (!response || JSON.stringify(response).length > 65536) throw invalid();
    const common = {
      expectedChallenge: pending.challenge,
      expectedOrigin: pending.origin,
      expectedRPID: pending.rpID,
      requireUserVerification: true,
    };
    if (purpose === "enroll" || purpose === "add") {
      const name = keyName.parse(req.body.name);
      const result = await verifyRegistrationResponse({
        ...common,
        response: response as RegistrationResponseJSON,
      });
      assertCurrent();
      if (
        !result.verified ||
        !result.registrationInfo.userVerified ||
        userKeys(userId).length >= maxKeys ||
        (purpose === "enroll" && hasKey(userId))
      )
        throw invalid();
      const cred = result.registrationInfo.credential;
      db.prepare(
        "INSERT INTO passkeys (id,user_id,public_key,counter,name,created) VALUES(?,?,?,?,?,?)",
      ).run(
        cred.id,
        userId,
        Buffer.from(cred.publicKey),
        cred.counter,
        name,
        Date.now(),
      );
      cancelChallenges(userId);
    } else {
      const k = db
        .prepare(
          "SELECT public_key,counter FROM passkeys WHERE id=? AND user_id=?",
        )
        .get(response.id, userId);
      if (
        !k ||
        (response.response?.userHandle &&
          response.response.userHandle !==
            Buffer.from(userId).toString("base64url"))
      )
        throw invalid();
      const result = await verifyAuthenticationResponse({
        ...common,
        response: response as AuthenticationResponseJSON,
        credential: {
          id: response.id,
          counter: Number(k.counter),
          publicKey: Uint8Array.from(k.public_key as Uint8Array),
        },
      });
      assertCurrent();
      if (!result.verified || !result.authenticationInfo.userVerified)
        throw invalid();
      const updated = db
        .prepare(
          "UPDATE passkeys SET last_used=?, counter=? WHERE user_id=? AND id=? AND counter=? AND public_key=?",
        )
        .run(
          Date.now(),
          result.authenticationInfo.newCounter,
          userId,
          response.id,
          k.counter,
          k.public_key,
        );
      if (!updated.changes) throw invalid();
    }
    return { userId, workspaceId: pending.workspaceId, purpose };
  } catch {
    onFailure(pending);
    throw invalid();
  }
}
export function removeKey(userId: string, credentialId: string) {
  if (userKeys(userId).length <= 1)
    throw new PublicError(
      "Ajoutez une clé de secours avant de retirer la dernière clé.",
      409,
    );
  if (
    !db
      .prepare("DELETE FROM passkeys WHERE user_id=? AND id=?")
      .run(userId, credentialId).changes
  )
    throw invalid();
  cancelChallenges(userId);
}
