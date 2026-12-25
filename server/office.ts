import { isInternalDocument } from "./internal-documents";
import { PublicError } from "./public-error";
import {
  auditMatter,
  mayExport,
  requireMatterExport,
  requireDraftExport,
} from "./matter-policy";
import { assertMatterTransfer, policyFor } from "./store";
import {
  citedArticles,
  reviewsForVersion,
  recordReview,
} from "./source-reviews";
import express from "express";
import { currentAccess, runWithAccess, type Access } from "./access";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { parseDocument, DomUtils } from "htmlparser2";
import {
  Document,
  BuilderElement,
  FileChild,
  NumberValueElement,
  Packer,
  Paragraph,
  StringValueElement,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
} from "docx";
import { convertWordDocument } from "./documents";
import { screenDocument } from "./document-security";
import {
  dataDir,
  recordExists,
  get,
  put,
  saveOfficeDraft,
  draftVersions,
  getDraftVersion,
  restoreDraftVersion,
} from "./store";
import type { Draft } from "../src/types";
import { allowedOrigins } from "./runtime";
import { workflowSchema } from "./workflows";
import { officePluginSdk } from "./office-sdk";
import { officeDownloadUrl } from "./office-urls";
export { officeDownloadUrl } from "./office-urls";

const configPath = resolve(dataDir, "euro-office.json");
const cfg:
  | {
      url: string;
      internalUrl?: string;
      callbackBase: string;
      jwtSecret: string;
    }
  | undefined = process.env.EURO_OFFICE_URL
  ? z
      .object({
        url: z.string().url(),
        internalUrl: z.string().url(),
        callbackBase: z.string().url(),
        jwtSecret: z.string().min(32),
      })
      .parse({
        url: process.env.EURO_OFFICE_URL,
        internalUrl: process.env.EURO_OFFICE_INTERNAL_URL,
        callbackBase: process.env.EURO_OFFICE_CALLBACK_BASE,
        jwtSecret: process.env.EURO_OFFICE_JWT_SECRET,
      })
  : existsSync(configPath)
    ? JSON.parse(readFileSync(configPath, "utf8"))
    : undefined;
export const officeBrowserUrl = cfg?.url;
const pluginGuid = "asc.{187C3752-C1B9-49A1-902A-E4E9B73B1146}";
const draftSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  matterId: z.union([z.string().uuid(), z.literal("")]),
  html: z.string().max(1000000),
  updatedAt: z.string(),
});
type OfficeSession = {
  access: Access;
  mapKey: string;
  readOnly: boolean;
  head?: string;
  id: string;
  draftId: string;
  matterId: string;
  key: string;
  capability: string;
  buffer: Buffer;
  expires: number;
  absoluteExpiry: number;
  temporary: boolean;
  revision: number;
  closed: boolean;
  saving?: { nonce: string; receive: (buffer: Buffer | null) => void };
};
const idleLifetime = 4 * 3600000;
const absoluteLifetime = 12 * 3600000;
const finalCallbackWindow = 30000;
const sessions = new Map<string, OfficeSession>();
const latest = new Map<string, string>();
const epochs = new Map<string, number>();
const creating = new Map<string, Promise<OfficeSession>>();
setInterval(() => {
  for (const [id, s] of sessions)
    if (s.expires <= Date.now()) {
      sessions.delete(id);
      if (latest.get(s.mapKey) === id) latest.delete(s.mapKey);
    }
}, 60000).unref();
const failure = (text: string, status = 400) => new PublicError(text, status);
function configured() {
  if (!cfg)
    throw failure(
      "Euro-Office n’est pas configuré. Lancez npm run office:setup puis redémarrez Peritumia.",
      503,
    );
  return cfg;
}
function session(id: string) {
  const s = sessions.get(id);
  if (!s || s.expires <= Date.now())
    throw failure("La session Euro-Office a expiré. Rouvrez le document.", 410);
  if (!s.access.validate()) {
    sessions.delete(id);
    if (latest.get(s.mapKey) === id) latest.delete(s.mapKey);
    throw failure("Vos droits sur cette session ont changé.", 410);
  }
  return s;
}

function renew(s: OfficeSession) {
  if (!s.closed)
    s.expires = Math.min(Date.now() + idleLifetime, s.absoluteExpiry);
}

function ownedSession(id: string, write = false) {
  const access = currentAccess(write),
    s = session(id);
  if (
    s.access.sessionId !== access.sessionId ||
    s.access.workspaceId !== access.workspaceId
  )
    throw failure("Session introuvable.", 404);
  if (write && s.readOnly) throw failure("Document en lecture seule.", 403);
  if (!s.temporary && !get("drafts", s.draftId))
    throw failure("Document introuvable.", 404);
  if (s.closed || latest.get(s.mapKey) !== id)
    throw failure(
      "La session Euro-Office est fermée. Rouvrez le document.",
      410,
    );
  return s;
}
// A block-level content control exposes its paragraphs and revision tag to the Office plugin.
class WordClause extends FileChild {
  constructor(id: number, tag: string, title: string, paragraphs: Paragraph[]) {
    super("w:sdt");
    this.root.push(
      new BuilderElement({
        name: "w:sdtPr",
        children: [
          new StringValueElement("w:alias", title),
          new NumberValueElement("w:id", id),
          new StringValueElement("w:tag", tag),
          new BuilderElement({ name: "w:richText" }),
        ],
      }),
      new BuilderElement({ name: "w:sdtContent", children: paragraphs }),
    );
  }
}

// Existing drafts contain basic HTML. Convert it once; subsequent editing preserves the original DOCX binary.
export async function htmlToWord(
  html: string,
  clauseTitles?: ReadonlyMap<string, string>,
) {
  const dom = parseDocument(html);
  const runs = (node: any, bold = false, italic = false): TextRun[] => {
    if (node.type === "text")
      return [new TextRun({ text: node.data, bold, italics: italic })];
    if (node.name === "br") return [new TextRun({ break: 1 })];
    if (["script", "style"].includes(node.name)) return [];
    return (node.children || []).flatMap((n: any) =>
      runs(
        n,
        bold || ["b", "strong"].includes(node.name),
        italic || ["i", "em"].includes(node.name),
      ),
    );
  };
  const paragraphs: FileChild[] = [];
  for (const el of dom.children as any[]) {
    const tag = el.attribs?.["data-peritumia-clause"];
    const title = clauseTitles?.get(tag);
    if (el.name === "div" && title) {
      const lines = el.children
        .filter((child: any) => child.name === "p")
        .map((child: any) => new Paragraph({ children: runs(child) }));
      paragraphs.push(new WordClause(paragraphs.length + 1, tag, title, lines));
    } else if (el.name === "table") {
      const rows = DomUtils.findAll(
        (node: any) => node.name === "tr",
        el.children || [],
      );
      const tableRows = rows
        .map((row: any) => {
          const cells = (row.children || []).filter((cell: any) =>
            ["td", "th"].includes(cell.name),
          );
          return cells.length
            ? new TableRow({
                tableHeader: cells.every((cell: any) => cell.name === "th")
                  ? true
                  : undefined,
                children: cells.map(
                  (cell: any) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: runs(cell, cell.name === "th"),
                          spacing: { after: 100 },
                        }),
                      ],
                    }),
                ),
              })
            : undefined;
        })
        .filter((row): row is TableRow => !!row);
      if (tableRows.length)
        paragraphs.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          }),
        );
    } else if (el.name === "ul" || el.name === "ol") {
      (el.children || [])
        .filter((n: any) => n.name === "li")
        .forEach((li: any, i: number) =>
          paragraphs.push(
            new Paragraph({
              children:
                el.name === "ol"
                  ? [new TextRun(`${i + 1}. `), ...runs(li)]
                  : runs(li),
              bullet: el.name === "ul" ? { level: 0 } : undefined,
              spacing: { after: 120 },
            }),
          ),
        );
    } else if (el.type !== "text" || DomUtils.textContent(el).trim()) {
      const heading = (
        {
          h1: HeadingLevel.HEADING_1,
          h2: HeadingLevel.HEADING_2,
          h3: HeadingLevel.HEADING_3,
        } as Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]>
      )[el.name];
      // Markdown leaves whitespace between blocks. Link only the introduction
      // to the first list item so longer lists can still break across pages.
      const next = DomUtils.nextElementSibling(el);
      const introducesList =
        (el.name === "p" || heading) &&
        (next?.name === "ul" || next?.name === "ol") &&
        DomUtils.getElementsByTagName("li", next.children, false, 1).length > 0;
      paragraphs.push(
        new Paragraph({
          children: runs(el),
          heading,
          keepNext: introducesList || undefined,
          spacing: { after: 160 },
        }),
      );
    }
  }
  return Packer.toBuffer(
    new Document({
      styles: {
        default: {
          document: {
            run: {
              font: "Times New Roman",
              size: 24,
              language: { value: "fr-FR" },
            },
          },
        },
      },
      sections: [
        { children: paragraphs.length ? paragraphs : [new Paragraph("")] },
      ],
    }),
  );
}

async function download(
  s: OfficeSession,
  value: string,
  format: "docx" | "pdf" = "docx",
) {
  const c = configured();
  const url = officeDownloadUrl(value, c.url, s.key, c.internalUrl);
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok || !response.body)
    throw failure("Euro-Office n’a pas transmis le document.", 502);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 25 * 1024 * 1024) throw failure("Document supérieur à 25 Mo.");
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  if (
    format === "docx"
      ? buffer.subarray(0, 2).toString() !== "PK"
      : buffer.subarray(0, 4).toString() !== "%PDF"
  )
    throw failure("Le document reçu est invalide.");
  await screenDocument(buffer);
  return buffer;
}
async function persist(
  s: OfficeSession,
  draft: Draft,
  buffer: Buffer,
  signedCallback = false,
) {
  currentAccess(true);
  if (s.readOnly || !s.access.validate())
    throw failure("Enregistrement non autorisé.", 403);
  if (draft.id !== s.draftId) throw failure("Document incohérent.");
  if (draft.matterId && !get("matters", draft.matterId))
    throw failure("Dossier introuvable.", 404);
  if (!s.temporary && !get("drafts", s.draftId))
    throw failure("Ce document a été supprimé.", 410);
  const html = await convertWordDocument(buffer, true);
  if (
    session(s.id) !== s ||
    latest.get(s.mapKey) !== s.id ||
    (s.closed && !signedCallback)
  )
    throw failure("Cette session a été remplacée. Rouvrez le document.", 410);
  currentAccess(true);
  if (draftVersions(s.draftId)[0]?.id !== s.head)
    throw failure(
      "Ce document a été enregistré par une autre session. Rouvrez-le avant de poursuivre.",
      409,
    );
  const saved = { ...draft, html, updatedAt: new Date().toISOString() };
  assertMatterTransfer(s.matterId, saved.matterId);
  saveOfficeDraft(saved, buffer);
  s.head = draftVersions(saved.id)[0]?.id;
  s.buffer = buffer;
  s.matterId = draft.matterId;
  s.temporary = false;
  s.revision++;
  return get<Draft>("drafts", saved.id)!;
}

export const officeApi = express.Router();
officeApi.get("/status", async (_req, res) => {
  let ready = false;
  if (cfg)
    try {
      ready =
        (await (
          await fetch(`${cfg.internalUrl || cfg.url}/healthcheck`, {
            signal: AbortSignal.timeout(3000),
          })
        ).text()) === "true";
    } catch {}
  res.json({ configured: !!cfg, ready, url: cfg?.url });
});
officeApi.post("/sessions", async (req, res) => {
  const access = currentAccess();
  const c = configured();
  const { draft, origin, templateSource } = z
    .object({
      draft: draftSchema,
      origin: z.string().url(),
      templateSource: workflowSchema
        .pick({ templateId: true, answers: true })
        .extend({ contentHtml: z.string().min(1).max(1_000_000).optional() })
        .optional(),
    })
    .parse(req.body);
  if (!allowedOrigins.has(origin)) throw failure("Origine non autorisée.", 403);
  try {
    if (
      (await (
        await fetch(`${c.internalUrl || c.url}/healthcheck`, {
          signal: AbortSignal.timeout(5000),
        })
      ).text()) !== "true"
    )
      throw new Error();
  } catch {
    throw failure(
      "Le serveur Euro-Office est indisponible ou démarre encore. Relancez npm run office:setup, puis réessayez.",
      503,
    );
  }
  const stored = get<Draft>("drafts", draft.id);
  if (!stored && recordExists("drafts", draft.id))
    throw failure("Document introuvable.", 404);
  if (!stored) currentAccess(true);
  if (draft.matterId && !get("matters", draft.matterId))
    throw failure("Dossier introuvable.", 404);
  const mapKey = `${access.sessionId}:${draft.id}`;
  let s = sessions.get(latest.get(mapKey) || "");
  if (
    !s ||
    !s.access.validate() ||
    s.closed ||
    s.expires <= Date.now() ||
    s.head !== draftVersions(draft.id)[0]?.id
  ) {
    let pending = creating.get(mapKey);
    if (!pending) {
      pending = (async () => {
        const epoch = epochs.get(draft.id) ?? 0;
        const head = draftVersions(draft.id)[0]?.id;
        const binary = get<{ base64: string }>("office", `office:${draft.id}`);
        let buffer: Buffer;
        if (binary) buffer = Buffer.from(binary.base64, "base64");
        else if (!stored && templateSource) {
          const { renderTemplateWordBuffer } =
            await import("./team-template-render");
          buffer = await renderTemplateWordBuffer(
            templateSource.templateId,
            templateSource.answers,
            templateSource.contentHtml,
          );
        } else buffer = await htmlToWord(stored?.html || draft.html);
        await screenDocument(buffer);
        if (
          (epochs.get(draft.id) ?? 0) !== epoch ||
          head !== draftVersions(draft.id)[0]?.id
        )
          throw failure("Le document a changé. Rouvrez-le.", 409);
        currentAccess();
        const created: OfficeSession = {
          access,
          mapKey,
          readOnly: access.role === "reader",
          head,
          id: randomUUID(),
          draftId: draft.id,
          matterId: stored?.matterId ?? draft.matterId,
          key: randomUUID(),
          capability: randomBytes(32).toString("hex"),
          buffer,
          expires: Date.now() + idleLifetime,
          absoluteExpiry: Date.now() + absoluteLifetime,
          temporary: !stored,
          revision: 0,
          closed: false,
        };
        sessions.set(created.id, created);
        latest.set(mapKey, created.id);
        return created;
      })();
      creating.set(mapKey, pending);
    }
    try {
      s = await pending;
    } finally {
      if (creating.get(mapKey) === pending) creating.delete(mapKey);
    }
  }
  renew(ownedSession(s.id));
  const mid = stored?.matterId ?? s.matterId;
  const allowDownload =
    !isInternalDocument(s.draftId) && (!mid || (mayExport(mid) && !policyFor(mid).doubleApproval));
  if (mid) auditMatter(mid, "Ouverture du document Word");
  const path = `/office-bridge/${s.id}/${s.capability}`;
  const config = {
    documentType: "word",
    width: "100%",
    height: "100%",
    type: "desktop",
    document: {
      fileType: "docx",
      key: s.key,
      title: `${draft.title}.docx`,
      url: `${c.callbackBase}${path}/document.docx`,
      permissions: {
        edit: !s.readOnly,
        download: allowDownload,
        print: allowDownload,
        review: !s.readOnly,
        comment: !s.readOnly,
        chat: false,
      },
    },
    editorConfig: {
      mode: s.readOnly ? "view" : "edit",
      lang: "fr",
      region: "fr-FR",
      callbackUrl: `${c.callbackBase}${path}/callback`,
      user: { id: access.userId, name: "Membre Peritumia" },
      customization: {
        forcesave: true,
        autosave: true,
        compactHeader: true,
        hideRightMenu: true,
        features: { featuresTips: false },
        zoom: 80,
        help: false,
        feedback: false,
        macrosMode: "disable",
        unit: "cm",
      },
      plugins: {
        autostart: [pluginGuid],
        pluginsData: [`${origin}${path}/config.json`],
      },
    },
  };
  res.json({
    sessionId: s.id,
    channel: s.capability,
    url: c.url,
    config: {
      ...config,
      token: jwt.sign(config, c.jwtSecret, {
        algorithm: "HS256",
        expiresIn: "4h",
      }),
    },
  });
});
// Editors without download permission save through a signed server callback.
// Each pending command is bound to the existing session and a one-use nonce.
async function protectedBuffer(s: OfficeSession, changed: boolean) {
  if (s.saving) throw failure("Un enregistrement est déjà en cours.", 409);
  const c = configured();
  const nonce = randomUUID();
  const command = { c: "forcesave", key: s.key, userdata: nonce };
  const token = jwt.sign(command, c.jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1m",
  });
  const authorization = jwt.sign({ payload: command }, c.jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1m",
  });
  let receive!: (data: Buffer | null) => void;
  const result = new Promise<Buffer | null>((resolve) => {
    receive = resolve;
  });
  s.saving = { nonce, receive };
  const timer = setTimeout(() => receive(null), 40000);
  try {
    for (let i = 0; i < 5; i++) {
      ownedSession(s.id, true);
      const response = await fetch(
        new URL("/command", c.internalUrl || c.url),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + authorization,
          },
          body: JSON.stringify({ ...command, token }),
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok)
        throw failure(
          "La sauvegarde interne Euro-Office est indisponible.",
          502,
        );
      const info = (await response.json()) as { error?: number };
      if (info.error === 4) {
        if (!changed) return s.buffer;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      if (info.error !== 0)
        throw failure(
          "Euro-Office a refusé la sauvegarde interne (" + info.error + ").",
          502,
        );
      const bytes = await result;
      if (!bytes)
        throw failure(
          "La confirmation Euro-Office a expiré. Vérifiez la connexion puis réessayez.",
          504,
        );
      return bytes;
    }
    throw failure(
      "Les modifications sont encore en cours de synchronisation. Réessayez dans quelques instants.",
      409,
    );
  } finally {
    clearTimeout(timer);
    delete s.saving;
  }
}
officeApi.post("/sessions/:id/save", async (req, res) => {
  const s = ownedSession(String(req.params.id), true);
  const b = z
    .object({
      draft: draftSchema,
      url: z.string().url().optional(),
      changed: z.boolean().optional(),
    })
    .refine((x) => x.url !== undefined || x.changed !== undefined)
    .parse(req.body);
  const before = s.matterId;
  if (
    !b.url && !isInternalDocument(s.draftId) &&
    (!s.matterId ||
      (mayExport(s.matterId) && !policyFor(s.matterId).doubleApproval))
  )
    throw failure("Enregistrement interne indisponible.", 409);
  const source = b.url
    ? await download(s, b.url)
    : await protectedBuffer(s, b.changed!);
  const saved = await persist(ownedSession(s.id, true), b.draft, source);
  if (before !== saved.matterId) invalidateOffice(saved.id);
  else renew(s);
  res.json(saved);
});
officeApi.post("/sessions/:id/export", async (req, res) => {
  const s = ownedSession(String(req.params.id));
  const b = z
    .object({ url: z.string().url(), format: z.enum(["docx", "pdf"]) })
    .parse(req.body);
  if (isInternalDocument(s.draftId)) throw failure("Document interne au cabinet. Préparez une copie revue.", 403);
  const buffer = await download(s, b.url, b.format);
  renew(ownedSession(String(req.params.id)));
  requireMatterExport(
    get<Draft>("drafts", s.draftId)?.matterId ?? s.matterId,
    "",
  );
  res
    .type(
      b.format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    .send(buffer);
});
officeApi.get("/sessions/:id/state", (req, res) => {
  const s = ownedSession(String(req.params.id));
  renew(s);
  res.json({
    revision: s.revision,
    draft: s.temporary ? null : get("drafts", s.draftId),
  });
});
export function invalidateOffice(draftId: string) {
  epochs.set(draftId, (epochs.get(draftId) ?? 0) + 1);
  for (const [key] of creating)
    if (key.endsWith(`:${draftId}`)) creating.delete(key);
  for (const [id, s] of sessions)
    if (s.draftId === draftId) {
      sessions.delete(id);
      latest.delete(s.mapKey);
    }
}
officeApi.post("/drafts/:id/discard", (req, res) => {
  const a = currentAccess(true),
    id = z.string().uuid().parse(req.params.id);
  if (recordExists("drafts", id) && !get("drafts", id))
    throw failure("Document introuvable.", 404);
  for (const [sid, s] of sessions)
    if (s.draftId === id && s.access.sessionId === a.sessionId) {
      sessions.delete(sid);
      latest.delete(s.mapKey);
    }
  res.json({ ok: true });
});

officeApi.get("/drafts/:id/versions", (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  if (!get("drafts", id)) throw failure("Document introuvable.", 404);
  res.json(draftVersions(id));
});
officeApi.get("/drafts/:id/versions/:versionId", (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const version = getDraftVersion(
    id,
    z.string().uuid().parse(req.params.versionId),
  );
  if (!get("drafts", id) || !version)
    throw failure("Version introuvable.", 404);
  const text = DomUtils.innerText(
    parseDocument(version.draft.html.replace(/<\/(p|h[1-6]|li|tr)>/gi, "$&\n"))
      .children,
  );
  res.json({
    id: version.id,
    title: version.title,
    text,
    citedArticles: citedArticles(version.draft.html),
    reviews: reviewsForVersion(id, version.id),
  });
});
officeApi.post("/drafts/:id/versions/:versionId/reviews", (req, res) => {
  res.json(
    recordReview(
      z.uuid().parse(req.params.id),
      z.uuid().parse(req.params.versionId),
      req.body,
    ),
  );
});
officeApi.get("/drafts/:id/versions/:versionId/docx", async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const version = getDraftVersion(
    id,
    z.string().uuid().parse(req.params.versionId),
  );
  if (!get("drafts", id) || !version)
    throw failure("Version introuvable.", 404);
  const buffer = version.base64
    ? Buffer.from(version.base64, "base64")
    : await htmlToWord(version.draft.html);
  await screenDocument(buffer);
  if (!getDraftVersion(id, version.id))
    throw failure("Version introuvable.", 404);
  requireDraftExport(id, version.id);
  res.attachment(`version-${version.number}.docx`).send(buffer);
});
officeApi.post("/drafts/:id/versions/:versionId/restore", (req, res) => {
  currentAccess(true);
  const id = z.string().uuid().parse(req.params.id);
  const versionId = z.string().uuid().parse(req.params.versionId);
  const { expectedHead } = z
    .object({ expectedHead: z.string().uuid() })
    .parse(req.body);
  const draft = restoreDraftVersion(id, versionId, expectedHead);
  invalidateOffice(id);
  res.json(draft);
});

// Capability-protected endpoints accessible to the document server, before the main local-only API guard.
export const officeBridge = express.Router();
function checkBridgeAccess(s: OfficeSession) {
  if (session(s.id) !== s || (!s.temporary && !get("drafts", s.draftId)))
    throw failure("Session ou document indisponible.", 410);
}

officeBridge.use("/:id/:capability", (req, res, next) => {
  try {
    const s = session(String(req.params.id));
    if (s.capability !== req.params.capability) return void res.sendStatus(403);
    const callback = req.method === "POST" && req.path === "/callback";
    if ((s.closed || latest.get(s.mapKey) !== s.id) && !callback)
      return void res.sendStatus(410);
    res.locals.officeSession = s;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Access-Control-Allow-Origin", configured().url);
    runWithAccess(s.access, () => {
      if (!s.temporary && !get("drafts", s.draftId))
        throw failure("Document introuvable.", 410);
      next();
    });
  } catch {
    res.sendStatus(410);
  }
});
// The SDK loads both files even for a nonvisual plugin with no translation keys.
const pluginTranslations = {
  "translations/langs.json": ["fr-FR"],
  "translations/fr-FR.json": {},
};
// A matched and successful read is activity. The bridge prefix also handles
// unmatched URLs, so its authorization middleware must never renew a lease.
officeBridge.get(
  [
    "document.docx",
    "config.json",
    "index.html",
    "plugin.js",
    "sdk.js",
    ...Object.keys(pluginTranslations),
  ].map((file) => "/:id/:capability/" + file),
  (_req, res, next) => {
    const s: OfficeSession = res.locals.officeSession;
    res.once("finish", () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      try {
        runWithAccess(s.access, () => {
          checkBridgeAccess(s);
          if (latest.get(s.mapKey) === s.id) renew(s);
        });
      } catch {
        /* The lease or the account may have expired while serving the file. */
      }
    });
    next();
  },
);
officeBridge.get("/:id/:capability/document.docx", (_req, res) =>
  res
    .type(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    .send((res.locals.officeSession as OfficeSession).buffer),
);
officeBridge.post(
  "/:id/:capability/callback",
  express.json({ limit: "1mb" }),
  async (req, res) => {
    try {
      const s: OfficeSession = res.locals.officeSession;
      const token =
        req.body.token || req.headers.authorization?.replace(/^Bearer /, "");
      const decoded = jwt.verify(token, configured().jwtSecret, {
        algorithms: ["HS256"],
      }) as any;
      const data = decoded.payload || decoded;
      if (data.key !== s.key || typeof data.status !== "number")
        return void res.status(403).json({ error: 1 });
      // Body parsing and JWT verification occur after admission to the bridge.
      checkBridgeAccess(s);
      const terminal = data.status === 2 || data.status === 4;
      if (s.closed && terminal) return void res.json({ error: 0 });
      if (latest.get(s.mapKey) !== s.id || (s.closed && data.status !== 6))
        return void res.status(410).json({ error: 1 });
      if (terminal) {
        s.closed = true;
        s.expires = Math.min(s.expires, Date.now() + finalCallbackWindow);
        // The final close is acknowledged but never persists an implicit save.
        // A signed force-save already in flight can finish during this window.
        return void res.json({ error: 0 });
      }
      if (data.status === 6) {
        currentAccess(true);
        if (s.readOnly) throw failure("Document en lecture seule.", 403);
        const buffer = await download(s, data.url);
        checkBridgeAccess(s);
        if (latest.get(s.mapKey) !== s.id)
          return void res.status(410).json({ error: 1 });
        currentAccess(true);
        if (data.forcesavetype === 0) {
          if (s.saving && data.userdata === s.saving.nonce)
            s.saving.receive(buffer);
        } else if (data.forcesavetype === 1 && !s.temporary) {
          const draft = get<Draft>("drafts", s.draftId);
          if (!draft) throw failure("Document introuvable.", 410);
          await persist(s, draft, buffer, true);
        } else s.buffer = buffer;
      }
      if (data.status === 1 || data.status === 6) renew(s);
      res.json({ error: 0 });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      res
        .status(
          status === 410 ? 410 : status === 401 || status === 403 ? 403 : 400,
        )
        .json({ error: 1 });
    }
  },
);
officeBridge.get("/:id/:capability/config.json", (req, res) => {
  res.json({
    name: "Assistant Peritumia",
    guid: pluginGuid,
    version: "1.0.0",
    variations: [
      {
        description: "Connexion à l’assistant de rédaction Peritumia",
        url: "index.html",
        icons: [],
        isViewer: false,
        EditorsSupport: ["word"],
        isVisual: false,
        isSystem: true,
        initDataType: "none",
        initData: "",
        buttons: [],
      },
    ],
  });
});
officeBridge.get("/:id/:capability/index.html", (_req, res) => {
  const s: OfficeSession = res.locals.officeSession;
  const c = configured();
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self' ${c.url}`,
  );
  res
    .type("html")
    .send(
      `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Assistant Peritumia</title></head><body data-channel="${s.capability}"><script src="sdk.js"></script><script src="plugin.js"></script></body></html>`,
    );
});
officeBridge.get("/:id/:capability/plugin.js", (_req, res) =>
  res.sendFile(resolve("server/office-plugin.js")),
);
officeBridge.get("/:id/:capability/sdk.js", (_req, res) =>
  res.type("js").send(officePluginSdk),
);
for (const [file, content] of Object.entries(pluginTranslations)) {
  officeBridge.get(`/:id/:capability/${file}`, (_req, res) =>
    res.json(content),
  );
}
officeBridge.use((_req, res) => res.sendStatus(404));
