import { PublicError } from "./public-error";
import { checkedAnswer } from "./assistant-checks";
import { answerText, reviewNotices } from "./response-review";
import { OpenlegiError, type SearchFailure } from "./search-failures";
import { isTrialWorkspace } from "./trial-status";
import { createReviewedCopy } from "./internal-documents";
import { sensitiveValues } from "../shared/sensitive";
import { securityApi } from "./security-center";
import { aiUsageApi, chatUsage } from "./ai-usage";
import { recordSecurity, requireAiEnabled } from "./security-log";
import { appHeaders, clientError } from "./security-http";
import { officeBrowserUrl } from "./office";
import { betaWorkshopApi } from "./beta-workshop";
import { connectionsApi } from "./connections";
import { agentApi, startAgentTimer } from "./agents";
import { proceduresApi } from "./procedures";
import { approvalApi } from "./version-approvals";
import { pendingActions } from "./pending-actions";
import { documentSharingApi } from "./document-sharing";
import { documentToolsApi } from "./document-tools";
import { legalReviewApi } from "./legal-review";
import { cabinetApi } from "./cabinet";
import { litigationApi } from "./litigation";
import { negotiationApi } from "./negotiations";
import {
  clientDepositApi,
  depositNoticeApi,
  publicClientDepositApi,
} from "./client-deposits";
import { matterNotesApi } from "./matter-notes";
import { matterClosureApi } from "./matter-closure";
import { calendarApi, publicCalendar, setupCalendar } from "./calendar";
import { createMatter, openingApi } from "./opening";
import { publicClientPortalApi, clientPortalApi } from "./client-portal";
import { researchApi, startResearchTimer } from "./research";
import { workspaceSearchApi } from "./workspace-search";
import { officialSourcesApi } from "./official-sources";
import { caseAnalysisApi } from "./case-analysis";
import { companySearchApi } from "./company-search";
import { matterCompanyApi } from "./company-api";
import { bodaccApi } from "./bodacc";
import { inpiApi } from "./inpi";
import { hearingApi } from "./hearing-bundle";
import {
  inputDraftApi,
  inputDraftRevision,
  consumeInputDraft,
} from "./input-drafts";
import { findWorkflow } from "../shared/workflows";
import { preflightApi } from "./preflight";
import { clauseGuideApi } from "./clause-guide";
import { initActivity, practiceDashboard } from "./practice-dashboard";
import { signedContractsApi } from "./signed-contracts";
import { feeApi } from "./matter-fees";
import { practiceApi } from "./matter-practice";
import { matterDeliveryApi } from "./matter-delivery";
import { intakeApi } from "./intake";
import { clientFollowupApi } from "./client-followup";
import { deadlineApi } from "./deadlines";
import { exhibitApi } from "./exhibit-api";
import { listClauses, changeClause } from "./clauses";
import { assembleContract } from "./contract-assembly";
import { teamTemplates } from "./team-templates";
import { teamTemplateApi } from "./team-template-api";
import { pieceRegister } from "./piece-register";
import { communicationLabel, safeFilePart } from "../shared/matter-delivery";
import { legiApi, legiTools, callLegiTool } from "./legi-api";
import { legiStatus, requireLegi } from "./legi-index";
import { legiWatchApi } from "./legi-watch";
import { judilibreApi, judilibreRevision } from "./judilibre";
import { judilibreWatchApi } from "./judilibre-watch";
import { legiWarning, legiReference } from "../shared/legi";
import { authorizeChat, prepareChat, reviewChat } from "./chat-review";
import { nameSubstitution } from "../shared/chat-review";
import "dotenv/config";
import { allowedHosts, allowedOrigins, bindHost, serverMode } from "./runtime";
import express from "express";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  list,
  get,
  put,
  remove,
  deleteMatter,
  saveDraft,
  saveImportedPiece,
} from "./store";
import { authApi, accountApi, requireAuth } from "./auth";
import {
  openaiOAuthApi,
  openaiOAuthCallback,
  openaiOAuthStatus,
} from "./openai-oauth";
import { currentAccess, requireAdmin } from "./access";
import {
  getProviderConnection,
  credentialRevision,
  configureProvider,
  openlegiStatus,
  workspaceOpenlegi,
  configureOpenlegi,
  removeOpenlegi,
} from "./credentials";
import { db } from "./store";
import { storageStatus } from "./storage.mjs";
import type { StorageStatus } from "../shared/security";
import { generateTurn, appendResults, listProviderModels } from "./providers";
import {
  selectConnection,
  resolveConnection,
  checkConnectionAfterRequest,
} from "./ai-connection";
import { extractDocument, ocrRevision, previewPdfPage } from "./documents";
import {
  admitDocumentUpload,
  documentRequestSignal,
  receiveImportedDocument,
} from "./document-upload";
import { betaReviewApi } from "./beta-review";
import { betaLitigationApi } from "./beta-litigation";
import {
  requireMatterExport,
  auditMatter,
  matterPolicyApi,
} from "./matter-policy";
import { isRestrictedMatter, policyFor } from "./store";
import { officeApi, officeBridge, invalidateOffice } from "./office";
import type {
  Matter,
  Piece,
  Draft,
  Conversation,
  Provider,
  Message,
  Source,
} from "../src/types";
import {
  providerIds,
  customProvider,
  openaiAuthModes,
} from "../shared/providers";

const app = express();
app.disable("x-powered-by");
// Only the bundled Caddy proxy can expose this port in server mode.
if (serverMode) app.set("trust proxy", 1);
app.use("/office-bridge", officeBridge);
app.use(appHeaders(officeBrowserUrl));
const port = Number(process.env.PORT || 3001);
app.use((req, res, next) => {
  if (serverMode && req.path === "/healthz") return next();
  if (serverMode && !req.secure)
    return void res.status(403).json({ error: "HTTPS requis." });
  const host = req.headers.host || "";
  // OpenAI requires the numeric loopback address even when PUBLIC_APP_URL uses localhost.
  const localOAuthCallback =
    !serverMode &&
    req.path === "/auth/callback" &&
    allowedHosts.has(host.replace(/^127\.0\.0\.1(?=:|$)/, "localhost"));
  if (!allowedHosts.has(host) && !localOAuthCallback)
    return void res.status(403).json({ error: "Hôte non autorisé." });
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
    if (req.headers["x-peritumia-client"] !== "local")
      return void res.status(403).json({ error: "Requête non autorisée." });
    if (req.headers.origin) {
      try {
        const o = new URL(req.headers.origin);
        if (!allowedOrigins.has(o.origin)) throw new Error();
      } catch {
        return void res.status(403).json({ error: "Origine non autorisée." });
      }
    }
  }
  next();
});
app.use(express.json({ limit: "4mb" }));
app.get("/healthz", (_req, res) => {
  db.prepare("SELECT 1").get();
  res.json({ ready: true });
});
setupCalendar();
app.use("/agenda", publicCalendar);
app.use(
  "/api/auth",
  (req, res, next) => {
    if (req.method === "POST" && req.path === "/login")
      res.on("finish", () => {
        if (res.statusCode >= 400)
          recordSecurity("login", undefined, "failure");
      });
    next();
  },
  authApi,
);
app.get("/auth/callback", openaiOAuthCallback);
app.use("/api/client-deposits", publicClientDepositApi);
app.use("/api/client-portal", publicClientPortalApi);
app.use("/api", requireAuth);
app.use("/api", (req, res, next) => {
  const path = req.path.toLowerCase();
  if (
    (/^\/(chat|models|keys|openai\/oauth)(\/|$)/.test(path) ||
      (/^\/connections(\/|$)/.test(path) && req.method !== "GET")) &&
    isTrialWorkspace(currentAccess().workspaceId)
  )
    return void res.status(403).json({ error: "Les connexions à l’IA et à la messagerie sont désactivées pendant l’essai." });
  next();
});
app.use("/api", (req, res, next) => {
  const access = currentAccess();
  const path = req.path.toLowerCase().replace(/\/$/, "");
  const event =
    req.method === "GET"
      ? undefined
      : /^\/matters\/[^/]+\/client\/(portal|deposits|portal\/[^/]+\/signatures\/[^/]+)$/.test(path) ||
        /^\/matters\/contacts\/[^/]+\/questionnaire$/.test(path)
        ? "share"
        : /^\/matters\/contacts\/[^/]+\/questionnaire\/[^/]+\/revoke$/.test(path) ||
          /^\/matters\/[^/]+\/client\/(portal|deposits)\/[^/]+\/revoke$/.test(
              path,
            )
          ? "unshare"
          : /^\/(keys|connections\/(?:imap|device|confirm|disconnect)|openlegi\/config|openai\/oauth(\/start)?|judilibre\/settings|inpi\/settings)$/.test(
                path,
              )
            ? "provider"
            : req.method === "DELETE" && /^\/matters\/[^/]+$/.test(path)
              ? "deletion"
              : undefined;
  res.locals.actor = { workspaceId: access.workspaceId, userId: access.userId };
  if (event)
    res.on("finish", () => {
      try {
        recordSecurity(
          event,
          access,
          res.statusCode < 400 ? "success" : "failure",
        );
      } catch {
        recordSecurity("error", undefined, "failure");
      }
    });
  next();
});
app.use("/api/security", securityApi);
app.use("/api/security/ai-usage", aiUsageApi);
app.use("/api/input-drafts", inputDraftApi);
app.use("/api/matters", preflightApi);
app.use("/api/clause-guides", clauseGuideApi);
initActivity();
app.get("/api/practice-dashboard", (_req, res) =>
  res.json(practiceDashboard()),
);
app.use("/api/calendar", calendarApi);
app.use("/api", agentApi);
app.use("/api/connections", connectionsApi);
app.use("/api", workspaceSearchApi);
app.use("/api/official-sources", officialSourcesApi);
app.use(
  "/api/matters",
  openingApi,
  clientPortalApi,
  researchApi,
  caseAnalysisApi,
);
app.use("/api", betaWorkshopApi);
app.use(
  "/api/matters",
  matterPolicyApi(invalidateOffice),
  proceduresApi,
  betaReviewApi,
  betaLitigationApi,
);
app.get("/api/pending-actions", (_req, res) => res.json(pendingActions()));
app.use("/api/account/deposit-notice", depositNoticeApi);
app.use("/api/office", documentSharingApi);
app.use("/api/office", approvalApi);
app.use("/api", documentToolsApi);
app.use("/api/cabinet", cabinetApi);
app.use("/api/matters", legalReviewApi);
app.use("/api/matters", litigationApi);
app.use("/api", negotiationApi);
app.use("/api/matters", clientDepositApi);
app.use("/api/openai/oauth", openaiOAuthApi);
app.use("/api/account", accountApi);
app.use("/api/office", officeApi);
app.use("/api/matters", matterNotesApi);
app.use("/api/matters", matterClosureApi);
app.use("/api/matters", feeApi);
app.use("/api/matters", hearingApi);
app.use("/api", signedContractsApi);
app.use("/api", practiceApi);
app.use("/api/matters", matterDeliveryApi);
app.use("/api/intake", intakeApi);
app.use("/api/companies", companySearchApi);
app.use("/api/matters", matterCompanyApi, bodaccApi);
app.use("/api", inpiApi);
app.use("/api/matters", clientFollowupApi);
app.use("/api/matters", exhibitApi);
app.use("/api", deadlineApi);
app.use("/api/judilibre", judilibreApi);
app.use("/api/matters", judilibreWatchApi);
app.use("/api/legi/watch", legiWatchApi);
app.use("/api/legi", legiApi);
const providers = z.enum(providerIds);
const now = () => new Date().toISOString();
const uuid = z.string().uuid();
const matterId = z.union([uuid, z.literal("")]);
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
function requireMatter(id: string) {
  if (id && !get("matters", id)) throw fail("Dossier introuvable.", 404);
}

app.get("/api/security/storage", (_req, res) => {
  requireAdmin();
  try {
    // Keep an explicit allowlist even if the storage module later gains fields.
    const report = storageStatus();
    res.json({
      encrypted: report.encrypted,
      engine: report.engine,
      profile: report.profile,
      recoveryId: report.recoveryId,
      initializedAt: report.initializedAt,
      rotatedAt: report.rotatedAt,
      mode: report.mode,
    } satisfies StorageStatus);
  } catch {
    // Local file errors may contain private installation paths.
    res.status(503).json({ error: "État du chiffrement indisponible." });
  }
});
app.get("/api/status", (_req, res) => {
  const access = currentAccess();
  const workspace = db
    .prepare("SELECT kind,name FROM workspaces WHERE id=?")
    .get(access.workspaceId)!;
  res.json({
    localOnly: !serverMode,
    openlegi: openlegiStatus(),
    legi: legiStatus(),
    credentialScope: workspace.kind === "team" ? "team" : "personal",
    canManageCredentials: access.role === "admin" && !isTrialWorkspace(access.workspaceId),
    openaiOAuth: openaiOAuthStatus(),
    keys: Object.fromEntries(
      providerIds.map((p) => [
        p,
        {
          personal:
            workspace.kind === "individual" && !!getProviderConnection(p),
          team: workspace.kind === "team" && !!getProviderConnection(p),
        },
      ]),
    ),
    connections:
      access.role === "admin"
        ? Object.fromEntries(
            providerIds.filter(customProvider).flatMap((p) => {
              const value = getProviderConnection(p);
              return value
                ? [[p, { baseUrl: value.baseUrl, hasKey: !!value.key }]]
                : [];
            }),
          )
        : {},
  });
});
// A second tab can change the session cookie before the first tab refreshes
// its identity. Never apply the first tab's settings to the new member.
// The authenticated session alone grants access. This optional precondition
// is discarded by the route schemas and never passed to a provider.
const memberAtSelection = z.object({ userId: uuid, workspaceId: uuid });
app.post(
  ["/api/keys", "/api/models", "/api/chat/preview", "/api/chat"],
  (req, _res, next) => {
    if (req.body?.expectedMember !== undefined) {
      const expected = memberAtSelection.parse(req.body.expectedMember);
      const active = currentAccess();
      if (
        expected.userId !== active.userId ||
        expected.workspaceId !== active.workspaceId
      )
        throw fail(
          "Le compte ou l’espace actif a changé. Actualisez cet onglet et vérifiez le modèle choisi.",
          409,
        );
    }
    next();
  },
);
app.post("/api/keys", (req, res) => {
  requireAdmin();
  const b = z
    .object({
      provider: providers,
      key: z
        .string()
        .trim()
        .max(8192)
        .regex(/^[^\r\n\x00]*$/)
        .optional(),
      baseUrl: z.string().max(2048).optional(),
      remove: z.boolean().optional(),
    })
    .parse(req.body);
  configureProvider(b.provider, b);
  res.json({ ok: true });
});
app.post("/api/models", async (req, res) => {
  const b = z
    .object({
      provider: providers,
      openaiAuthMode: z.enum(openaiAuthModes).default("apiKey"),
      openaiAccountId: z.uuid().optional(),
    })
    .parse(req.body);
  requireAiEnabled(currentAccess().workspaceId, b.provider);
  const connection = selectConnection(
    b.provider,
    b.openaiAuthMode,
    b.openaiAccountId,
  );
  if (!connection)
    throw fail(
      b.openaiAuthMode === "oauth"
        ? "Connectez votre compte ChatGPT dans Paramètres → Connexions IA."
        : "La connexion IA de cet espace n’est pas configurée.",
    );
  const { key, baseUrl } = await resolveConnection(connection);
  const models = await listProviderModels(
    b.provider,
    key,
    baseUrl,
    connection.authMode,
  );
  currentAccess();
  checkConnectionAfterRequest(connection);
  res.json({ models });
});
app.get("/api/clauses", (_req, res) => res.json(listClauses()));
app.post("/api/clauses/drafts", (req, res) =>
  res.json(changeClause(req.body, false)),
);
app.post("/api/clauses/publish", (req, res) =>
  res.json(changeClause(req.body, true)),
);
app.use("/api/team-templates", teamTemplateApi);
app.get("/api/state", (_req, res) =>
  res.json({
    teamTemplates: teamTemplates(),
    matters: list<Matter>("matters").map((m) =>
      isRestrictedMatter(m.id) ? { ...m, restricted: true } : m,
    ),
    pieces: list<Piece>("pieces"),
    drafts: list<Draft>("drafts"),
    conversations: list<Conversation>("conversations"),
  }),
);
app.post("/api/matters", (req, res) => {
  res.status(201).json(createMatter(req.body));
});
app.delete("/api/matters/:id", (req, res) => {
  currentAccess(true);
  const id = uuid.parse(req.params.id);
  for (const d of list<Draft>("drafts"))
    if (d.matterId === id) invalidateOffice(d.id);
  deleteMatter(id);
  res.json({ ok: true });
});
app.post("/api/drafts/assemble", async (req, res) => {
  res.status(201).json(await assembleContract(req.body));
});
app.post("/api/drafts/:id/reviewed-copy", (req, res) => {
  res.status(201).json(createReviewedCopy(uuid.parse(req.params.id), req.body));
});
app.post("/api/drafts", (req, res) => {
  currentAccess(true);
  const { workflowDraft, ...b } = z
    .object({
      id: uuid.optional(),
      workflowDraft: inputDraftRevision
        .extend({ templateId: z.string().min(1).max(80) })
        .optional(),
      internalOnly: z.literal(true).optional(),
      matterId,
      title: z.string().trim().min(1).max(200),
      html: z.string().max(1000000),
    })
    .parse(req.body);
  requireMatter(b.matterId);
  if (b.internalOnly && b.id && get("drafts", b.id))
    throw fail("Créez une note interne distincte.");
  const draft = { ...b, id: b.id || randomUUID(), updatedAt: now() };
  if (workflowDraft) {
    const template = findWorkflow(workflowDraft.templateId, teamTemplates());
    if (
      b.id ||
      b.internalOnly ||
      !template ||
      template.kind !== "draft" ||
      template.wordFile ||
      b.title !== template.title + " — trame"
    )
      throw fail("Vérifiez le modèle de la trame à créer.");
  }
  saveDraft(
    draft,
    undefined,
    workflowDraft
      ? () =>
          consumeInputDraft(
            "workflow:" + workflowDraft.templateId,
            draft.matterId,
            workflowDraft.revision,
            workflowDraft,
          )
      : undefined,
  );
  invalidateOffice(draft.id);
  res.json(get<Draft>("drafts", draft.id));
});
app.delete("/api/drafts/:id", (req, res) => {
  remove("drafts", uuid.parse(req.params.id));
  invalidateOffice(uuid.parse(req.params.id));
  res.json({ ok: true });
});
app.delete("/api/conversations/:id", (req, res) => {
  remove("conversations", uuid.parse(req.params.id));
  res.json({ ok: true });
});

app.post(
  ["/api/import", "/api/import/page"],
  (req, _res, next) => {
    currentAccess(true);
    next();
  },
  admitDocumentUpload,
  receiveImportedDocument,
  async (req, res) => {
    if (!req.file) throw fail("Choisissez un fichier.");
    const mid = matterId.parse(req.body.matterId || "");
    requireMatter(mid);
    const temporary = req.body.temporary === "true";
    const signal = documentRequestSignal(res);
    const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const contentHash = createHash("sha256").update(req.file.buffer).digest("hex");
    if (req.path.endsWith("/page")) {
      if (!name.toLowerCase().endsWith(".pdf"))
        throw fail("Choisissez un PDF.");
      const number = z.coerce
        .number()
        .int()
        .min(1)
        .max(150)
        .parse(req.body.page);
      const preview = await previewPdfPage(
        req.file.buffer,
        number,
        req.body.ocr === "true",
        signal,
      );
      currentAccess(true);
      requireMatter(mid);
      return void res.json({ ...preview, contentHash });
    }
    const ocrPages = z
      .array(z.coerce.number().int().min(1).max(150))
      .max(150)
      .parse(req.body.ocrPages ? String(req.body.ocrPages).split(",") : []);
    const sourceId = uuid.optional().parse(req.body.ocrSourceId);
    if (sourceId && (temporary || !mid || !ocrPages.length))
      throw fail("Choisissez une pièce du dossier et les pages à corriger.");
    const pages = await extractDocument(
      req.file.buffer,
      name,
      ocrPages,
      signal,
    );
    if (!pages.some((p) => p.text.trim()))
      throw fail("Aucun texte exploitable détecté dans ce document.");
    const piece = {
      id: randomUUID(),
      matterId: mid,
      name,
      pages,
      size: req.file.size,
      contentHash,
      createdAt: now(),
    };
    currentAccess(true);
    requireMatter(mid);
    const imported = sourceId
      ? ocrRevision(piece, get<Piece>("pieces", sourceId), ocrPages)
      : piece;
    res.json(temporary ? imported : saveImportedPiece(imported));
  },
);
app.patch("/api/pieces/:id", (req, res) => {
  currentAccess(true);
  const metadata = z.object({
    label: z.string().trim().min(1).max(240),
    communicationLabel: z.string().trim().min(1).max(160).refine(
      (label) => safeFilePart(label) === label,
      "Choisissez un intitulé sans caractères réservés ni chemin.",
    ).nullable().optional(),
    date: z.union([z.iso.date(), z.literal("")]),
    opponentNumber: z.number().int().min(1).max(999999).nullable().optional(),
  });
  const { expected, ...changes } = metadata
    .extend({ expected: metadata.extend({ label: z.string() }) })
    .parse(req.body);
  db.exec("BEGIN IMMEDIATE");
  try {
    const piece = get<Piece>("pieces", uuid.parse(req.params.id));
    if (!piece?.matterId) throw fail("Pièce introuvable.", 404);
    if (
      expected.label !== (piece.label || piece.name) ||
      expected.date !== (piece.date || "") ||
      (changes.communicationLabel !== undefined && expected.communicationLabel !== piece.communicationLabel) ||
      (changes.opponentNumber !== undefined &&
        (expected.opponentNumber ?? null) !== (piece.opponentNumber ?? null))
    )
      throw fail(
        "Cette pièce a été modifiée. Rechargez la page avant de réessayer.",
        409,
      );
    if (
      changes.opponentNumber &&
      db
        .prepare(
          "SELECT 1 FROM records WHERE kind='pieces' AND id != ? AND json_extract(data,'$.matterId')=? AND json_extract(data,'$.opponentNumber')=?",
        )
        .get(piece.id, piece.matterId, changes.opponentNumber)
    )
      throw fail(
        "Ce numéro du bordereau adverse est déjà attribué à une autre pièce.",
        409,
      );
    if (changes.communicationLabel !== undefined && changes.communicationLabel !== piece.communicationLabel) {
      if (get<Matter>("matters", piece.matterId)?.closedAt)
        throw fail("Rouvrez le dossier pour modifier la communication.", 409);
      auditMatter(piece.matterId, (changes.communicationLabel ? "Pièce ouverte à la sélection pour communication · n° " : "Pièce réservée au cabinet · n° ") + piece.number);
    }
    const updated = { ...piece, ...changes };
    put("pieces", updated);
    db.exec("COMMIT");
    res.json(updated);
  } catch (e) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw e;
  }
});
app.post("/api/matters/:id/piece-register.docx", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const matter = get<Matter>("matters", id);
  if (!matter) throw fail("Dossier introuvable.", 404);
  const chosen = z.array(z.object({
    id: z.uuid(), label: z.string(), number: z.number().int().positive(), date: z.string(),
  })).min(1).max(500).parse(req.body.items);
  if (new Set(chosen.map((item) => item.id)).size !== chosen.length)
    throw fail("Une pièce est sélectionnée plusieurs fois.");
  const selection = () => chosen.map((item) => {
    const piece = get<Piece>("pieces", item.id);
    if (!piece || piece.matterId !== id || piece.opponentNumber ||
        communicationLabel(piece) !== item.label || piece.number !== item.number ||
        (piece.date || "") !== item.date)
      throw fail("Une pièce est interne, indisponible ou modifiée. Actualisez le dossier.", 409);
    return piece;
  });
  const buffer = await pieceRegister(matter, selection());
  requireMatter(id);
  selection();
  requireMatterExport(id);
  res.attachment(`bordereau-${matter.reference}.docx`).send(buffer);
});
app.delete("/api/pieces/:id", (req, res) => {
  remove("pieces", uuid.parse(req.params.id));
  res.json({ ok: true });
});
app.post("/api/openlegi/config", async (req, res) => {
  res.json(await configureOpenlegi(req.body));
});
app.delete("/api/openlegi/config", async (_req, res) => {
  res.json(await removeOpenlegi());
});
app.post("/api/openlegi/connect", async (_req, res) => {
  const connection = await workspaceOpenlegi();
  if (!connection)
    throw fail("La connexion Openlegi de cet espace n’est pas configurée.");
  await connection.getTools();
  currentAccess();
  res.json(openlegiStatus());
});
app.post("/api/openlegi/search", async (req, res) => {
  const b = z
    .object({
      query: z.string().trim().min(1).max(1000),
      code: z.string().max(100).default("Code civil"),
      kind: z
        .enum(["code", "judicial", "administrative", "collective", "jorf"])
        .default("code"),
    })
    .parse(req.body);
  const names = {
    code: "rechercher_code",
    judicial: "rechercher_jurisprudence_judiciaire",
    administrative: "rechercher_jurisprudence_administrative",
    collective: "rechercher_conventions_collectives",
    jorf: "recherche_journal_officiel",
  };
  const args: Record<string, unknown> = { search: b.query };
  if (b.kind === "code") {
    args.code_name = b.code;
    args.page_size = 5;
  }
  if (b.kind === "jorf") args.max_results = 5;
  const revision = credentialRevision("openlegi");
  function assertCurrent() {
    currentAccess();
    if (credentialRevision("openlegi") !== revision)
      throw fail("La connexion Openlegi a changé. Relancez la recherche.", 409);
  }
  const connection = await workspaceOpenlegi();
  if (!connection)
    throw fail("La connexion Openlegi de cet espace n’est pas configurée.");
  assertCurrent();
  const text = await connection.callTool(names[b.kind], args, assertCurrent);
  assertCurrent();
  res.json({ text, sources: extractSources(text) });
});

export function extractSources(text: string): Source[] {
  const urls = [
    ...new Set(
      text.match(/https:\/\/(?:www\.)?legifrance\.gouv\.fr\/[^\s<>"\])]+/g) ||
        [],
    ),
  ];
  return urls.map((url) => ({
    url,
    title: url.includes("article_lc")
      ? "Article — Légifrance"
      : url.includes("juri")
        ? "Décision — Légifrance"
        : "Texte — Légifrance",
  }));
}
app.post("/api/chat/preview", (req, res) => {
  res.json(prepareChat(req.body).preview);
});
app.post("/api/chat", async (req, res) => {
  const {
    b,
    stored,
    workflow,
    documentStage,
    serviceContract,
    selectedLegi,
    selectedJudilibre,
    decisionRevision,
    localAvailable,
    openlegiConfigured,
    researchDestination,
    audience,
    connection,
    context,
    preview,
    policy,
    securityRevision,
  } = prepareChat(req.body);
  if (!connection) {
    // An already confirmed send must still detect a rotation or revocation.
    if (req.body.review) reviewChat(preview, req.body.review);
    throw fail(
      "Configurez votre connexion dans Paramètres → Connexions IA pour lancer cette demande.",
    );
  }
  const {
    review,
    blocks,
    system,
    history: reviewedHistory,
    research,
  } = reviewChat(preview, req.body.review);
  const assertCurrent = () => {
    requireAiEnabled(currentAccess().workspaceId, b.provider, securityRevision);
    if (
      authorizeChat(b) !== audience ||
      (policy && policyFor(b.matterId).revision !== policy.revision)
    )
      throw fail(
        "Les droits de partage du dossier ont changé. Rouvrez l’aperçu.",
        409,
      );
    checkConnectionAfterRequest(connection);
    if (selectedJudilibre.length && judilibreRevision() !== decisionRevision)
      throw fail(
        "La connexion Judilibre a changé. Rouvrez les décisions jointes.",
        409,
      );
    if (
      research &&
      researchDestination &&
      credentialRevision("openlegi") !== researchDestination.revision
    )
      throw fail(
        "La connexion Openlegi a changé. Rouvrez l’aperçu avant l’envoi.",
        409,
      );
  };
  assertCurrent();
  if (b.matterId)
    auditMatter(b.matterId, "Demande IA confirmée · " + b.provider);
  const searchFailures = new Set<SearchFailure>();
  let openlegi: Awaited<ReturnType<typeof workspaceOpenlegi>>;
  let onlineUnavailable = false;
  let onlineTools: Awaited<
    ReturnType<NonNullable<typeof openlegi>["getTools"]>
  > = [];
  try {
    if (research && openlegiConfigured) {
      openlegi = await workspaceOpenlegi();
      assertCurrent();
      if (openlegi) onlineTools = await openlegi.getTools();
    }
  } catch (error) {
    if (!localAvailable) throw error;
    if (error instanceof OpenlegiError) searchFailures.add(error.reason);
    else if (openlegi) onlineUnavailable = true;
    else throw error; // Never bypass workspace access and destination checks.
  }
  assertCurrent();
  const tools = [
    ...(research && localAvailable ? legiTools : []),
    ...onlineTools,
  ];
  res.setHeader("Content-Type", "application/x-ndjson");
  res.flushHeaders();
  const send = (event: unknown) => {
    if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
  };
  const history: any[] = [...reviewedHistory];
  const maskedName = nameSubstitution(review.aliases);
  const includedBlocks = new Set(
    blocks.filter((block) => block.text.trim()).map((block) => block.id),
  );
  const pages = new Map<string, number[]>();
  context.excerpts.forEach((item, index) => {
    if (!item.id || !includedBlocks.has("piece-" + index)) return;
    if (!pages.has(item.id)) pages.set(item.id, []);
    pages.get(item.id)!.push(item.page);
  });
  const toolNames: string[] = [];
  let sourceText = "";
  const localSources = new Map(
    selectedLegi
      .filter((a) => includedBlocks.has(a.id))
      .map((a) => [
        a.id,
        { title: legiReference(a), url: a.url, origin: "legi" as const },
      ]),
  );
  try {
    send({
      type: "status",
      text: context.partial
        ? `Analyse ciblée : ${context.pagesIncluded}/${context.pagesTotal} pages sélectionnées.`
        : "Analyse de votre demande…",
    });
    const trackCall = chatUsage(b.provider, b.model, connection.authMode);
    const logTransmission = () =>
      recordSecurity("ai", currentAccess(), "success", {
        reference: b.matterId || undefined,
        transmission: {
          provider: b.provider,
          model: b.model,
          mode: connection.authMode,
          references: [
            ...pages.keys(),
            ...selectedLegi
              .filter((a) => includedBlocks.has(a.id))
              .map((a) => a.id),
            ...selectedJudilibre
              .filter((d) => includedBlocks.has(d.id))
              .map((d) => d.id),
            ...blocks
              .filter((block) => !!block.text.trim() && !!block.fingerprint)
              .map((block) =>
                createHash("sha256").update(block.text).digest("hex"),
              ),
          ],
        },
      });
    for (let step = 0; step < 7; step++) {
      if (res.destroyed) return;
      const { key, baseUrl } = await resolveConnection(connection);
      assertCurrent();
      const turn = await trackCall(logTransmission, (meter) =>
        generateTurn(
          b.provider,
          key,
          b.model,
          system,
          history,
          step < 6 ? tools : [],
          baseUrl,
          connection.authMode,
          meter,
        ),
      );
      assertCurrent();
      if (!turn.calls.length) {
        if (!turn.text)
          throw fail(
            "Le modèle n’a pas produit de réponse textuelle. Essayez un autre modèle.",
          );
        const excerpts = blocks.filter((block) => block.id.startsWith("piece-"));
        const evidence = context.excerpts.map((item, index) => ({
          id: item.id,
          page: item.page,
          number: stored.find((p) => p.id === item.id)?.number,
          block: !/\.pdf$/i.test(item.fileName),
          fileName: excerpts[index].fileName,
          text: excerpts[index].text.replace(/^\[Pièce : [^\n]*\]\n/, ""),
        }));
        const content = b.fileCheck
          ? checkedAnswer(b.fileCheck, turn.text, evidence, context.partial || turn.truncated)
          : turn.text;
        const sources = [
          ...localSources.values(),
          ...selectedJudilibre
            .filter((d) => includedBlocks.has(d.id))
            .map((d) => d.source),
          ...extractSources(sourceText).filter(
            (s) => ![...localSources.values()].some((l) => l.url === s.url),
          ),
        ];
        const pieceReferences = (
          workflow?.documents ?? [...stored, ...b.temporaryPieces]
        )
          .filter((p) => p.id && pages.has(p.id))
          .map((p) => {
            const originalName = [...stored, ...b.temporaryPieces].find(
              (original) => original.id === p.id,
            )?.name;
            return {
              id: p.id!,
              number: stored.find((original) => original.id === p.id)?.number,
              name: maskedName(p.name),
              pages: pages.get(p.id!)!,
              ...(originalName && originalName !== maskedName(p.name)
                ? { originalName }
                : {}),
            };
          });
        const answer: Message = {
          role: "assistant",
          ...answerText(content, {
            editor: b.temporary && b.editorText !== undefined,
            reviewed: b.fileCheck ? undefined : blocks,
            document: documentStage
              ? {
                  stage: documentStage,
                  references: pieceReferences,
                  wordLimit: blocks.find((block) => block.drafting)?.wordLimit,
                  serviceContract: serviceContract
                    ? {
                        sheet: blocks.find((block) => block.id === "workflow")?.text ?? "",
                        pages: evidence,
                      }
                    : undefined,
                }
              : undefined,
            partial: context.partial && excerpts.some((e) => e.text.trim()),
            unreadImage: excerpts.some((e) => e.mixedPdf && e.text.trim()),
            truncated: turn.truncated,
            onlineUnavailable,
            localWarning: localSources.size
              ? legiWarning(legiStatus().exportDate)
              : undefined,
            review: b.fileCheck
              ? undefined
              : (body) =>
                  reviewNotices(turn.text, pieceReferences, evidence, sources, {
                    documentBody: body,
                    question: blocks.at(-1)?.text,
                    research,
                    failed: searchFailures,
                    attempted: toolNames.length > 0,
                    legal: b.task === "Recherche juridique",
                  }),
          }),
          sources,
          pieceReferences,
          ...(review.aliases.length ? { privateAliases: review.aliases } : {}),
          ...(Object.keys(review.edits).length
            ? {
                privateEdits: preview.blocks
                  .filter(
                    (block) =>
                      !block.id.startsWith("judilibre-") &&
                      Object.hasOwn(review.edits, block.id),
                  )
                  .map((block) => ({
                    fingerprint: block.fingerprint!,
                    text: review.edits[block.id],
                  })),
              }
            : {}),
          tools: toolNames,
          provider: b.provider,
          model: b.model,
        };
        let conversationId = b.conversationId;
        if (!b.temporary && !res.destroyed) {
          conversationId ||= randomUUID();
          const previous = b.conversationId
            ? get<Conversation>("conversations", b.conversationId)
            : undefined;
          const savedHistory = b.messages.map((message, index) => {
            const old =
              previous?.matterId === b.matterId
                ? previous.messages[index]
                : undefined;
            return old?.role === message.role && old.content === message.content
              ? old
              : message;
          });
          put("conversations", {
            id: conversationId,
            title: b.messages[0].content.slice(0, 90),
            matterId: previous?.matterId ?? b.matterId,
            task: b.task,
            workflow: b.workflow,
            legiIds: b.legiIds,
            pieceIds: workflow
              ? b.workflow!.documentIds.filter((id) =>
                  stored.some((p) => p.id === id),
                )
              : b.pieceIds,
            guided: b.guided,
            messages: [...savedHistory, answer],
            updatedAt: now(),
          } as Conversation);
        }
        send({ type: "done", message: answer, conversationId });
        res.end();
        return;
      }
      if (!research || step >= 6)
        throw fail(
          "Le modèle a demandé une recherche non autorisée pour cet envoi.",
        );
      if (turn.calls.length > 10)
        throw fail(
          "Le modèle demande trop de recherches simultanées. Précisez votre question.",
        );
      const results = [];
      for (const call of turn.calls) {
        if (res.destroyed) return;
        assertCurrent();
        if (!tools.some((tool) => tool.name === call.name))
          throw fail(
            "Le modèle a demandé un outil hors du périmètre approuvé.",
          );
        const local =
          localAvailable && legiTools.some((t) => t.name === call.name);
        send({
          type: "status",
          text: `Recherche ${local ? "LEGI local" : "Openlegi"} : ${call.name.replaceAll("_", " ")}…`,
        });
        let text: string;
        try {
          if (local) {
            text = callLegiTool(call.name, call.arguments);
            if (call.name === "lire_article_legi_local") {
              const a = requireLegi().article(String(call.arguments.id));
              localSources.set(a.id, {
                title: legiReference(a),
                url: a.url,
                origin: "legi",
              });
            }
          } else {
            if (!openlegi) throw fail("Aucune connexion Openlegi personnelle.");
            if (
              sensitiveValues([{ text: JSON.stringify(call.arguments) }]).length
            )
              throw new OpenlegiError("blockedQuery", 403);
            text = await openlegi.callTool(
              call.name,
              call.arguments,
              assertCurrent,
            );
            if (sensitiveValues([{ text }]).length)
              throw new OpenlegiError("blockedResult", 403);
            sourceText += "\n" + text;
          }
          toolNames.push(call.name);
        } catch (error) {
          assertCurrent();
          searchFailures.add(
            local
              ? "local"
              : error instanceof OpenlegiError
                ? error.reason
                : "unavailable",
          );
          // Neither the remote diagnostic nor the local cause belongs in the
          // model history. Keep the instruction to abstain for every failure.
          text =
            "Échec de la recherche. Source indisponible : ne pas inventer de référence.";
        }
        results.push({ id: call.id, name: call.name, text });
      }
      appendResults(b.provider, history, turn, results);
    }
    throw fail(
      "La recherche a atteint la limite de 6 étapes. Posez une question plus ciblée.",
    );
  } catch (error) {
    const problem = clientError(error);
    if (problem.incident)
      recordSecurity("error", res.locals.actor, "failure", {
        incident: problem.incident,
      });
    send({ type: "error", error: problem.error });
    res.end();
  }
});
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Route introuvable." }),
);
if (existsSync(resolve("dist"))) {
  app.use(express.static(resolve("dist")));
  app.get("/{*path}", (_req, res) => res.sendFile(resolve("dist/index.html")));
}
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const problem = clientError(err);
    try {
      if (problem.incident)
        recordSecurity("error", res.locals.actor, "failure", {
          incident: problem.incident,
        });
      else if (problem.status === 403 && res.locals.actor)
        recordSecurity(
          _req.originalUrl.startsWith("/api/chat") ? "aiDenied" : "denied",
          res.locals.actor,
          "failure",
        );
    } catch {
      recordSecurity("error", undefined, "failure");
    }
    res.status(problem.status).json({ error: problem.error });
  },
);
app.listen(port, bindHost, () => {
  startResearchTimer();
  startAgentTimer();
  console.log(
    `Peritumia : ${process.env.PUBLIC_APP_URL || `http://127.0.0.1:${port}`}`,
  );
});
