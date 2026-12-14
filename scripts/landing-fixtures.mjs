// Fixed, fictional cabinet. The same dossiers and vocabulary appear in /demo.
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";
import { matters } from "../src/demo/data.ts";

const { brumes, rivage, searches, findExhibits, demoBill, instruments } =
  await tsImport("../src/demo/journeyData.ts", import.meta.url);
export const searchExample = searches.find((s) => s.id === rivage.id);

export const today = new Date("2026-12-12T10:00:00+01:00");
const workspace = {
  id: "alizes",
  name: "Cabinet des Alizés",
  kind: "team",
  role: "admin",
};
const user = {
  id: "demo",
  name: "Camille Laurent",
  email: "camille@example.test",
};
const state = {
  matters: matters.map(
    ({ pieces, works, questions, deadlines, requests, issues, ...m }) => ({
      ...m,
      visibility: "team",
      createdAt: m.updatedAt,
    }),
  ),
  pieces: matters.flatMap((m) =>
    m.pieces.map(({ title, date, body }, i) => ({
      id: m.id + i,
      name: title + ".pdf",
      label: title,
      createdAt: date,
      date,
      number: i + 1,
      size: 42180,
      matterId: m.id,
      pages: [{ number: 1, text: body }],
    })),
  ),
  drafts: matters.flatMap((m) =>
    m.works.map(({ title, date }, i) => ({
      id: m.id + i,
      title,
      matterId: m.id,
      updatedAt: date,
      html: "",
    })),
  ),
  conversations: [],
};
const deadlines = matters.flatMap((m) =>
  m.deadlines.map((d, i) => ({
    id: m.id + i,
    kind: "deadline",
    title: d.title,
    matterId: m.id,
    matterTitle: m.title,
    dueDate: d.date,
    assigneeName: d.assignee,
  })),
);
const pending = [
  {
    id: "review",
    kind: "procedure",
    title: "Préparer la réponse à Solance",
    matterId: brumes.id,
    matterTitle: brumes.title,
  },
  ...deadlines
    .filter((d) => d.dueDate >= "2026-12-12")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 2),
];
const missing = brumes.requests.filter((row) => !row.received);
const checked = Date.parse("2026-12-12T09:00:00+01:00");
const instruction =
  "Vérifier les {{nombre}} justificatifs manquants pour {{client}} et identifier qui relancer.";
const agents = {
  currentUserId: user.id,
  members: [user],
  templates: [
    {
      id: "collecte",
      title: "Relance des justificatifs",
      revision: 1,
      steps: [{ title: "Relire les demandes" }],
    },
  ],
  agents: [
    {
      id: "collecte",
      version: 1,
      active: true,
      checked,
      due: checked + 24 * 3600000,
      history: [],
      plan: {
        name: "Justificatifs manquants",
        source: "missing",
        rhythm: "daily",
        terms: "",
        instruction,
        template: "collecte",
        revision: 1,
        assignee: user.id,
        automatic: false,
      },
      report: {
        at: checked,
        count: missing.length,
        text: [
          instruction
            .replace("{{nombre}}", String(missing.length))
            .replace("{{client}}", brumes.client),
          ...missing.map(
            (row) => "• Attendu · " + row.provider + " · " + row.label,
          ),
        ].join("\n"),
        reviewed: false,
        started: false,
      },
    },
  ],
};
const { lines } = demoBill("charge", true, false, 0);
const fees = {
  revision: 3,
  scope: "Litige relatif à la livraison de douze tables",
  terms: "240 € TTC par heure",
  convention: "Convention du 27 novembre 2026",
  entries: lines.map(({ id, date, kind, label, cents, approval }) => ({
    id,
    date,
    kind,
    label,
    cents,
    approval,
  })),
};
const billing = {
  revision: 0,
  statementRevision: fees.revision,
  minutes: Object.fromEntries(
    lines.filter((l) => l.minutes).map((l) => [l.id, l.minutes]),
  ),
  mayExport: true,
  exports: {},
  batches: [],
};
// These two signed instruments are a later, hypothetical continuation of Rivage.
const [contract, amendment] = instruments;
const notice = (instrument) => "Le préavis est de " + instrument.period + ".";
const amendmentDate = "2027-06-01";
assert.equal(amendment.effect, "Avenant signé le 1er juin 2027");
// The comparison view extracts one sentence at a time. Preserve the scope
// of the notice in the title and the application date in the document name.
const amendmentScope = "Notifications à compter du 1er juillet 2027";
assert.ok(
  amendment.context.startsWith("Pour les " + amendmentScope.toLowerCase()),
);
assert.ok(
  contract.context.includes("reconduction du contrat à son échéance annuelle"),
);
const originalPages = [
  contract.effect,
  "Objet de la prestation · Maintenance du logiciel Rivage",
  "Interlocuteurs · Epsilon et Services Zêta",
  contract.context + " " + notice(contract),
].map((text, index) => ({ number: index + 1, text }));
assert.equal(contract.page, "p. " + originalPages.length);
assert.equal(amendment.page, "p. 1");
const agreement = {
  id: "maintenance",
  matterId: rivage.id,
  revision: 1,
  title: "Maintenance du logiciel Rivage · Non-reconduction annuelle",
  signedName: contract.effect + ".pdf",
  proofName: "",
  clause: notice(contract),
  page: originalPages.length,
  renewalOn: "",
  noticeBy: "",
  owner: user.name,
  decision: "pending",
  notifiedOn: "",
};
const tracking = {
  documents: [
    {
      id: "agreement",
      name: agreement.signedName,
      date: null,
      pages: originalPages.length,
    },
    {
      id: "amendment",
      name: amendment.title + " · " + amendmentScope + ".pdf",
      date: amendmentDate,
      pages: 1,
    },
  ],
  obligations: [],
  interpretations: [],
};
const base = "/matters/rivage/signed-contracts/maintenance/tracking";
const hits = findExhibits(searchExample.query, true, searchExample.id).map(
  ({ matter, index, title, excerpt, signals }) => ({
    kind: "piece",
    mid: matter.id,
    matter: matter.title,
    page: 1,
    id: matter.id + index,
    title,
    excerpt,
    signals,
  }),
);
const portal = {
  documents: [],
  messages: [],
  labels: [],
  contactOnly: true,
  publishedAt: "2026-12-11T09:00:00+01:00",
  expiresAt: "2026-12-21T09:00:00+01:00",
  questionnaire: {
    kind: "delivery",
    extra: "Les plateaux ont-ils été remplacés ?",
  },
  progress: { revision: 0 },
  privacyNotice: {
    controllerName: workspace.name,
    contact: user.email,
    retention: "Durée du dossier",
  },
};
const responses = new Map([
  ["/auth/me", { user, workspace, workspaces: [workspace] }],
  ["/account/onboarding", { step: 0, status: "completed" }],
  ["/account/activity", { session: { remaining: 3600000, absolute: 7200000 } }],
  ["/state", state],
  [
    "/status",
    {
      localOnly: true,
      credentialScope: "team",
      canManageCredentials: true,
      openlegi: { configured: false, connected: false, tools: 0 },
      keys: { openai: {}, anthropic: {}, mistral: {} },
    },
  ],
  ["/agents/inbox", [{ id: brumes.id, title: brumes.title, total: 1 }]],
  ["/matters/research/inbox", []],
  [
    "/input-drafts/index",
    {
      drafts: [
        {
          key: "prebill:validate:",
          matterId: brumes.id,
          updatedAt: Date.parse("2026-12-12T09:00:00+01:00"),
          revision: 1,
        },
      ],
      accessible: matters.map((m) => m.id),
    },
  ],
  ["/input-drafts", { drafts: [], revision: 1 }],
  ["/time", { now: today.getTime(), timer: null }],
  ["/pending-actions", pending],
  ["/deadlines/reminders", []],
  [
    "/search",
    {
      hits,
      total: hits.length,
      partial: false,
      coverage: {
        items: 1 + rivage.works.length,
        pages: rivage.pieces.length,
        unreadable: 0,
      },
    },
  ],
  [
    "/matters/brumes/time",
    {
      revision: 1,
      canManage: true,
      currentUserId: user.id,
      members: [user],
      rates: [{ userId: user.id, cents: 24000 }],
      suggestions: [],
      statement: fees,
      budget: 72000,
    },
  ],
  ["/matters/brumes/fees", fees],
  ["/matters/brumes/fees/prebilling", billing],
  ["/matters/brumes/agents", agents],
  ["/matters/rivage/reviews/policy", { rules: [] }],
  ["/matters/rivage/signed-contracts", [agreement]],
  [base, tracking],
  [base + "/sources/agreement/pages", originalPages],
  [
    base + "/sources/amendment/pages",
    [{ number: 1, text: amendment.context + " " + notice(amendment) }],
  ],
  ["/client-portal", portal],
  ["/client-portal/questionnaire", { revision: 1 }],
]);
for (const m of matters) {
  responses.set("/matters/" + m.id + "/client", {
    requests: m.requests.map((r, i) => ({ ...r, id: m.id + i })),
  });
  responses.set(
    "/matters/" + m.id + "/deadlines",
    deadlines.filter((d) => d.matterId === m.id),
  );
  responses.set("/matters/" + m.id + "/policy", {
    policy: { revision: 1 },
    members: [user],
    ownerId: user.id,
  });
}
export { responses };
