import { Router } from "express";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { currentAccess } from "./access";
import { get } from "./store";
import { linkOutlook, outlookLinks } from "./outlook-links";
import {
  readPersonalCredential as read,
  writePersonalCredential as write,
  personalCredentialForRotation,
} from "./credentials";
import { PublicError } from "./public-error";
import { limitedResponse } from "./response-limits";
import { allowedImapHosts, imap, mailLimit, type Mailbox } from "./imap";
import { listDeadlines, calendarCode } from "./deadlines";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import type { Matter } from "../src/types";
import type {
  CalendarPreview,
  MailPreview,
  ConnectionState,
} from "../shared/connections";

const ms = "microsoft-graph",
  pending = "microsoft-device",
  im = "imap";
const client = () =>
  z.uuid().safeParse(process.env.PERITUMIA_MICROSOFT_CLIENT_ID?.trim()).data;
type Grant = {
  clientId: string;
  mail: boolean;
  calendar: boolean;
  revision: string;
};
type Device = Grant & {
  code: string;
  expires: number;
  next: number;
  interval: number;
  session: string;
};
type Token = Grant & { token: string; refresh: string; expires: number };
const changed = () =>
  new PublicError(
    "Connexion modifiée ou expirée. Actualisez les connexions.",
    409,
  );
const unavailable = () =>
  new PublicError(
    "Connexion à Microsoft impossible. Vérifiez les autorisations et reconnectez le compte si nécessaire.",
    502,
  );
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const localId = (s: string) =>
  sha(s).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-5$3-8$4-$5");
const scopes = (v: Pick<Grant, "mail" | "calendar">) =>
  [
    "offline_access",
    v.mail ? "https://graph.microsoft.com/Mail.Read" : "",
    v.calendar ? "https://graph.microsoft.com/Calendars.ReadWrite" : "",
  ]
    .filter(Boolean)
    .join(" ");
function state(): ConnectionState {
  currentAccess(true);
  const box = read<Mailbox>(im),
    g = read<Token>(ms);
  return {
    hosts: allowedImapHosts(),
    microsoft: !!client(),
    imap: box && {
      host: box.host,
      folder: box.folder,
      login: box.login,
      revision: box.revision,
    },
    outlook: g && { mail: g.mail, calendar: g.calendar, revision: g.revision },
  };
}
async function request(url: string, init: RequestInit, max?: number) {
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(25000),
      redirect: "error",
    });
    currentAccess(true);
    return limitedResponse(response, max);
  } catch (e) {
    if (e instanceof PublicError) throw e;
    throw unavailable();
  }
}
async function oauth(
  path: "token" | "devicecode",
  params: Record<string, string>,
) {
  const r = await request(
    "https://login.microsoftonline.com/common/oauth2/v2.0/" + path,
    { method: "POST", body: new URLSearchParams(params) },
    65536,
  );
  const result = (await r.json().catch(() => {
    throw unavailable();
  })) as Record<string, unknown>;
  currentAccess(true);
  if (
    !r.ok &&
    result?.error !== "authorization_pending" &&
    result?.error !== "slow_down"
  )
    throw unavailable();
  return result;
}
function token(g: Grant, v: Record<string, unknown>, fallback?: string): Token {
  const access = z.string().min(1).safeParse(v.access_token).data,
    refresh = z
      .string()
      .min(1)
      .safeParse(v.refresh_token ?? fallback).data;
  if (!access || !refresh || typeof v.expires_in !== "number")
    throw unavailable();
  return {
    calendar: g.calendar,
    mail: g.mail,
    revision: g.revision,
    clientId: g.clientId,
    token: access,
    refresh,
    expires: Date.now() + 1000 * v.expires_in,
  };
}
function active(revision: string, scope: "mail" | "calendar") {
  currentAccess(true);
  const g = read<Token>(ms);
  if (!g || g.clientId !== client() || !g[scope] || revision !== g.revision)
    throw changed();
  return g;
}
async function graph(
  revision: string,
  scope: "mail" | "calendar",
  path: string,
  body?: object,
  beforeWrite?: () => void,
) {
  let g = active(revision, scope);
  if (g.expires <= Date.now() + 60000) {
    const version = personalCredentialForRotation<Token>(ms);
    if (!version || version.value.revision !== revision) throw changed();
    const v = await oauth("token", {
      client_id: g.clientId,
      grant_type: "refresh_token",
      refresh_token: g.refresh,
      scope: scopes(g),
    });
    active(revision, scope);
    g = token(g, v, g.refresh);
    if (!version.replace(g).changes) throw changed();
  }
  beforeWrite?.();
  const r = await request(
    "https://graph.microsoft.com/v1.0/me/" + path,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + g.token,
        Prefer:
          'IdType="ImmutableId", outlook.timezone="Romance Standard Time"',
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
    path.endsWith("$value") ? mailLimit : 2 * 1024 * 1024,
  );
  if (!r.ok) {
    await r.body?.cancel();
    throw unavailable();
  }
  const bytes = await r.arrayBuffer().catch(() => {
    throw new PublicError(
      "Réponse Outlook interrompue ou trop volumineuse.",
      502,
    );
  });
  active(revision, scope);
  return Buffer.from(bytes);
}
function decode<T extends z.ZodType>(bytes: Buffer, schema: T): z.output<T> {
  try {
    return schema.parse(JSON.parse(bytes.toString("utf8")));
  } catch {
    throw unavailable();
  }
}
function openMatter(mid: string) {
  currentAccess(true);
  const m = get<Matter>("matters", mid);
  if (!m || m.closedAt) throw new PublicError("Dossier indisponible.", 404);
}
const graphId = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[A-Za-z0-9+_=-]+$/);
const subject = z.string().nullish();
const preview = z.object({
  id: graphId,
  subject,
  receivedDateTime: z.string(),
  from: z
    .object({ emailAddress: z.object({ address: z.string().optional() }) })
    .nullish(),
});
const event = z.object({
  id: graphId,
  subject,
  start: z.object({ dateTime: z.string(), timeZone: z.string() }),
  isAllDay: z.boolean(),
  isCancelled: z.boolean().optional(),
});
const options = z.object({ revision: z.uuid() });
const mailInput = options.extend({
  source: z.enum(["imap", "outlook"]),
  id: z.string().max(2048).optional(),
});
export const connectionsApi = Router();
connectionsApi.use((req, res, next) => {
  const { workspaceId, userId } = currentAccess(true);
  if (req.query.workspaceId !== workspaceId || req.query.userId !== userId)
    throw changed();
  res.set("Cache-Control", "no-store");
  next();
});
connectionsApi.get("/", (_, res) => res.json(state()));
connectionsApi.post("/disconnect", (req, res) => {
  const { source, revision } = options
    .extend({ source: z.enum(["imap", "outlook"]) })
    .parse(req.body);
  if (state()[source]?.revision !== revision) throw changed();
  if (source === "outlook") {
    write(pending, undefined);
    write(ms, undefined);
  } else write(im, undefined);
  res.json(state());
});
connectionsApi.post("/imap", async (req, res) => {
  const input = z
    .object({
      host: z.string().max(253),
      login: z.string().trim().min(1).max(254),
      password: z.string().min(1).max(512),
      folder: z.string().trim().min(1).max(150),
    })
    .parse(req.body);
  const original = read<Mailbox>(im)?.revision;
  if (original) throw changed();
  const box: Mailbox = { ...input, revision: randomUUID() };
  await imap(box, "check");
  if (read<Mailbox>(im)?.revision !== original) throw changed();
  write(im, box);
  res.json(state());
});
connectionsApi.post("/device", async (req, res) => {
  const { mail, calendar, previous } = z
    .object({
      mail: z.boolean(),
      calendar: z.boolean(),
      previous: z.uuid().optional(),
    })
    .parse(req.body);
  if (previous !== read<Token>(ms)?.revision) throw changed();
  const clientId = client(),
    revision = randomUUID(),
    session = currentAccess(true).sessionId;
  if (!clientId || !(mail || calendar))
    throw new PublicError("Choisissez une autorisation Microsoft disponible.");
  const old = read<Device>(pending)?.revision;
  const v = await oauth("devicecode", {
    client_id: clientId,
    scope: scopes({ mail, calendar }),
  });
  if (
    typeof v.device_code !== "string" ||
    typeof v.user_code !== "string" ||
    typeof v.expires_in !== "number"
  )
    throw unavailable();
  if (
    read<Device>(pending)?.revision !== old ||
    read<Token>(ms)?.revision !== previous
  )
    throw changed();
  const interval = 1000 * Math.max(5, Number(v.interval) || 5);
  const d: Device = {
    clientId,
    mail,
    calendar,
    revision,
    session,
    code: v.device_code,
    interval,
    expires: Date.now() + v.expires_in * 1000,
    next: Date.now() + interval,
  };
  write(pending, d);
  res.json({ revision, code: v.user_code, expires: d.expires });
});
connectionsApi.post("/cancel", (req, res) => {
  const { revision } = options.parse(req.body);
  const d = read<Device>(pending);
  if (
    !d ||
    d.session !== currentAccess(true).sessionId ||
    d.revision !== revision
  )
    throw changed();
  write(pending, undefined);
  res.json(state());
});
connectionsApi.post("/confirm", async (req, res) => {
  const { revision } = options.parse(req.body);
  const d = read<Device>(pending);
  if (
    !d ||
    d.session !== currentAccess(true).sessionId ||
    d.revision !== revision ||
    d.clientId !== client() ||
    Date.now() >= d.expires
  )
    throw changed();
  if (Date.now() < d.next) return void res.json({ waiting: true });
  d.next = Date.now() + d.interval;
  write(pending, d);
  const v = await oauth("token", {
    client_id: d.clientId,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: d.code,
  });
  if (read<Device>(pending)?.revision !== revision) throw changed();
  if (v.error) {
    if (v.error === "slow_down") {
      d.interval += 5000;
      d.next = Date.now() + d.interval;
      write(pending, d);
    }
    return void res.json({ waiting: true });
  }
  write(ms, token(d, v));
  write(pending, undefined);
  res.json({ state: state() });
});
connectionsApi.post("/mail", async (req, res) => {
  const { source, revision, id } = mailInput.parse(req.body);
  let data: MailPreview[] | Buffer;
  if (source === "imap") {
    const box = read<Mailbox>(im);
    if (!box || box.revision !== revision) throw changed();
    data = await imap(box, id ? { id } : "list");
    if (read<Mailbox>(im)?.revision !== revision) throw changed();
  } else if (id) {
    data = await graph(
      revision,
      "mail",
      "messages/" + encodeURIComponent(graphId.parse(id)) + "/$value",
    );
  } else {
    const result = await graph(
      revision,
      "mail",
      "mailFolders/inbox/messages?$top=20&$orderby=receivedDateTime%20desc&$select=id,subject,from,receivedDateTime",
    );
    data = decode(
      result,
      z.object({ value: z.array(preview).max(20) }),
    ).value.map((r) => ({
      id: r.id,
      subject: r.subject?.slice(0, 240) || "Sans objet",
      from: r.from?.emailAddress.address || "",
      date: r.receivedDateTime,
    }));
  }
  res.json(
    Buffer.isBuffer(data)
      ? { eml: data.toString("base64") }
      : { messages: data },
  );
});
async function calendarKey(revision: string, mid: string) {
  const calendar = decode(
    await graph(revision, "calendar", "calendar?$select=id"),
    z.object({ id: graphId }),
  );
  openMatter(mid);
  return sha(mid + "/" + calendar.id);
}
connectionsApi.post("/calendar", async (req, res) => {
  const { mid, revision } = options.extend({ mid: z.uuid() }).parse(req.body);
  openMatter(mid);
  const now = Date.now();
  const range = new URLSearchParams({
    startDateTime: new Date(now - 86400000).toISOString(),
    endDateTime: new Date(now + 90 * 86400000).toISOString(),
    $top: "100",
    $orderby: "start/dateTime",
    $select: "id,subject,start,isAllDay,isCancelled",
  });
  const result = decode(
    await graph(revision, "calendar", "calendarView?" + range),
    z.object({
      value: z.array(event).max(100),
      "@odata.nextLink": z.string().optional(),
    }),
  );
  openMatter(mid);
  const calendar = await calendarKey(revision, mid);
  const copies = outlookLinks(mid, calendar);
  const events: CalendarPreview[] = result.value
    .filter((e) => !e.isCancelled)
    .map((e) => {
      const id = localId(calendar + "/" + e.id);
      const local = copies.find((c) => c.external === id);
      return {
        id,
        calendar,
        label: e.subject?.slice(0, 240) || "Rendez-vous Outlook",
        date: e.start.dateTime.slice(0, 10),
        time: e.isAllDay
          ? "Journée entière"
          : e.start.dateTime.slice(11, 16) + " · " + e.start.timeZone,
        localId: local ? String(local.deadline) : undefined,
      };
    });
  res.json({
    events,
    more: !!result["@odata.nextLink"],
    eligible: mayExport(mid)
      ? listDeadlines(mid)
          .filter(
            (d) => !d.completed && d.assigneeId === currentAccess().userId,
          )
          .map((d) => d.id)
      : [],
    copied: copies.map((r) => String(r.deadline)),
  });
});
connectionsApi.post("/export", async (req, res) => {
  const { mid, revision, id, expected } = options
    .extend({ mid: z.uuid(), id: z.uuid(), expected: z.int().positive() })
    .parse(req.body);
  const { workspaceId, userId } = currentAccess(true);
  let calendar = "";
  function check() {
    openMatter(mid);
    requireMatterExport(mid);
    const d = listDeadlines(mid).find(
      (r) =>
        r.id === id &&
        r.revision === expected &&
        !r.completed &&
        r.assigneeId === userId,
    );
    if (
      !d ||
      (calendar && outlookLinks(mid, calendar).some((c) => c.deadline === id))
    )
      throw new PublicError(
        "Échéance modifiée, déjà copiée ou attribuée à un autre responsable.",
        409,
      );
    return d;
  }
  check();
  calendar = await calendarKey(revision, mid);
  const d = check();
  const next = new Date(Date.parse(d.dueDate) + 86400000)
    .toISOString()
    .slice(0, 10);
  const at = (date: string) => ({
    dateTime: date + "T00:00:00",
    timeZone: "Romance Standard Time",
  });
  const body = {
    subject: "Échéance Peritumia · " + calendarCode(mid, id).slice(0, 6),
    isAllDay: true,
    start: at(d.dueDate),
    end: at(next),
    showAs: "free",
    sensitivity: "private",
    isReminderOn: false,
    transactionId: localId(workspaceId + userId + mid + id + calendar),
  };
  const created = decode(
    await graph(revision, "calendar", "events", body, check),
    z.object({ id: graphId }),
  );
  openMatter(mid);
  linkOutlook(mid, calendar, id, localId(calendar + "/" + created.id));
  auditMatter(mid, "Copie manuelle d’une date dans Outlook");
  res.json({ ok: true });
});
