import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import type { Matter, Piece } from "../src/types";
import { stampPositions } from "../shared/exhibit-stamp";
import type { PiecePassage } from "../shared/matter-notes";
import { factWarnings } from "../shared/litigation-analysis";
import { pointChange } from "../shared/litigation";
import { currentAccess } from "./access";
import { get } from "./store";
import { requireMatterExport, mayExport } from "./matter-policy";
import { matterNotes } from "./matter-notes";
import { litigationState } from "./litigation";
import { deliverySources, sourceBytes } from "./matter-delivery";
import { redactionPage, stampExhibit } from "./documents";
import { communicationLabel } from "../shared/matter-delivery";
import { pieceRegister } from "./piece-register";
import { credentialRevision, workspaceOpenlegi } from "./credentials";
import { codes } from "../shared/citation-audit";

export const betaLitigationApi = Router();
// Build tool arguments from a closed set of public identifiers. Never forward a document or a quotation.
export function citationLookup(input: unknown) {
  const consent = z.literal(true);
  const identifier = z.string().regex(/^(?:JURITEXT|CETATEXT)\d{12}$/);
  const ecli = z
    .string()
    .regex(/^ECLI:FR:[A-Z0-9]{2,12}:\d{4}:[A-Z0-9.]{3,48}$/);
  const request = z
    .discriminatedUnion("kind", [
      z.strictObject({
        consent,
        kind: z.literal("code"),
        query: z.string().regex(/^[LRD]?\d{1,8}(?:-\d{1,8}){0,5}$/),
        code: z.enum(codes),
      }),
      z.strictObject({
        consent,
        kind: z.literal("judicial"),
        query: z.union([
          identifier,
          ecli,
          z.string().regex(/^\d{2}-\d{2}\.\d{3}$/),
        ]),
      }),
      z.strictObject({
        consent,
        kind: z.literal("administrative"),
        query: z.union([
          identifier,
          ecli,
          z.string().regex(/^(?:\d{2}[A-Z]{2}\d{4,5}|\d{5,7})$/),
        ]),
      }),
    ])
    .parse(input);
  if (request.kind === "code")
    return {
      tool: "rechercher_code",
      args: { search: request.query, code_name: request.code, page_size: 5 },
    };
  if (identifier.safeParse(request.query).success)
    return {
      tool: request.query.startsWith("JURI")
        ? "get_decision_judiciaire"
        : "get_decision_administrative",
      args: { identifiant: request.query },
    };
  return {
    tool:
      request.kind === "judicial"
        ? "rechercher_jurisprudence_judiciaire"
        : "rechercher_jurisprudence_administrative",
    args: { search: request.query },
  };
}
betaLitigationApi.post("/:id/citation-lookup", async (req, res) => {
  const mid = z.uuid().parse(req.params.id);
  const { tool, args } = citationLookup(req.body);
  const revision = credentialRevision("openlegi");
  function checkAccess() {
    currentAccess();
    if (!get("matters", mid)) fail("Dossier introuvable.", 404);
    if (credentialRevision("openlegi") !== revision)
      fail("La connexion Openlegi a changé. Relancez la recherche.");
  }
  checkAccess();
  const openlegi = await workspaceOpenlegi();
  if (!openlegi)
    fail("La connexion Openlegi de cet espace n’est pas configurée.", 400);
  checkAccess();
  const text = await openlegi.callTool(tool, args, checkAccess);
  checkAccess();
  const urls = [
    ...new Set(
      text.match(/https:\/\/(?:www\.)?legifrance\.gouv\.fr\/[^\s<>"\])]+/g) ??
        [],
    ),
  ];
  res.json({
    text,
    sources: urls.map((url, i) => ({
      url,
      title: "Légifrance · source " + (i + 1),
    })),
  });
});
function fail(message: string, status = 409): never {
  throw new PublicError(message, status);
}
function exportMatter(matterId: string) {
  currentAccess();
  const matter = get<Matter>("matters", z.uuid().parse(matterId));
  if (!matter) fail("Dossier introuvable.", 404);
  if (!mayExport(matterId))
    fail(
      "Seul le responsable désigné peut exporter les fichiers de ce dossier.",
      403,
    );
  return matter;
}

const ref = z.object({ id: z.uuid(), revision: z.number().int().positive() });
const heading = (text: string) =>
  new Paragraph({ heading: HeadingLevel.HEADING_2, text });
const line = (text: string) => new Paragraph({ text, spacing: { after: 100 } });
const dateLabel = (date: string) =>
  date ? date.split("-").reverse().join("/") : "Date à préciser";
function cite(
  mid: string,
  passage: PiecePassage | null,
  id = passage?.pieceId,
) {
  const piece = id ? get<Piece>("pieces", id) : undefined;
  const valid = piece?.matterId === mid;
  if (valid && !communicationLabel(piece))
    fail(
      "Le document cite une pièce interne au cabinet. Vérifiez la communication de la pièce avant de poursuivre.",
    );
  const label = valid
    ? [
        piece.opponentNumber
          ? "Pièce adverse n° " + piece.opponentNumber
          : "Pièce n° " + piece.number,
        communicationLabel(piece),
      ].join(" · ")
    : "Pièce indisponible";
  if (!passage) return [line(label)];
  const page = valid && piece.pages.find((p) => p.number === passage.page);
  const stale =
    !page ||
    page.text.slice(passage.offset, passage.offset + passage.quote.length) !==
      passage.quote;
  return [
    line(
      label +
        " · page / bloc " +
        passage.page +
        (stale ? " · extrait conservé, source indisponible" : ""),
    ),
    line("« " + passage.quote + " »"),
  ];
}
function word(matter: Matter, title: string, children: Paragraph[]) {
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({ heading: HeadingLevel.TITLE, text: title }),
            line([matter.reference, matter.title].filter(Boolean).join(" · ")),
            line("Document de travail à relire avant diffusion."),
            ...children,
          ],
        },
      ],
    }),
  );
}

export async function chronologyWord(mid: string, input: unknown) {
  const matter = exportMatter(mid);
  const selection = z.array(ref).min(1).max(1000).parse(input);
  function checkedFacts() {
    const facts = matterNotes(mid).filter((n) => n.kind === "fact");
    const chosen = new Map(selection.map((s) => [s.id, s.revision]));
    const found = facts.filter((n) => chosen.get(n.id) === n.revision);
    if (found.length !== selection.length)
      fail("La chronologie a changé. Rechargez le dossier.");
    return found.sort((a, b) =>
      (a.date || "9999~").localeCompare(b.date || "9999~"),
    );
  }
  const bytes = await word(
    matter,
    "Chronologie du dossier",
    checkedFacts().flatMap((n) => {
      const warnings = factWarnings(n);
      return [
        heading(dateLabel(n.date) + " · " + n.status),
        line(n.text),
        ...(n.people ? [line("Personnes concernées · " + n.people)] : []),
        ...(warnings.length
          ? [line("À confronter · " + warnings.join(" · "))]
          : []),
        ...(n.source ? cite(mid, n.source) : [line("Sans justificatif")]),
        ...(n.evidence ?? []).flatMap((e) => [
          line(e.role),
          ...cite(mid, e.source),
        ]),
      ];
    }),
  );
  checkedFacts();
  requireMatterExport(mid);
  return bytes;
}
export async function replyWord(mid: string, input: unknown) {
  const matter = exportMatter(mid);
  const { id, revision } = ref.parse(input);
  const { sets } = litigationState(mid);
  const set = sets.find((s) => s.id === id && s.revision === revision);
  if (!set?.points.length) fail("Jeu vide ou modifié. Rechargez le dossier.");
  const previous = sets[sets.indexOf(set) - 1];
  const bytes = await word(matter, "Projet de réponse aux conclusions", [
    line(set.title + " · " + dateLabel(set.date)),
    ...set.points.flatMap((p, index) => [
      heading(index + 1 + ". " + p.title),
      line([p.status, pointChange(p, previous)].filter(Boolean).join(" · ")),
      ...(p.source
        ? cite(mid, p.source)
        : [line("Passage à retrouver dans ce jeu")]),
      line("Réponse"),
      line(p.reply || "À compléter"),
      ...(p.evidenceId
        ? [
            line("Pièce d’appui"),
            ...cite(mid, p.evidenceSource ?? null, p.evidenceId),
          ]
        : []),
    ]),
  ]);
  if (
    !litigationState(mid).sets.some(
      (s) => s.id === id && s.revision === revision,
    )
  )
    fail("Les réponses ont changé. Rechargez le dossier.");
  requireMatterExport(mid);
  return bytes;
}
betaLitigationApi.post("/:id/chronologie.docx", async (req, res) => {
  res
    .attachment("Chronologie.docx")
    .send(await chronologyWord(req.params.id, req.body));
});
betaLitigationApi.post("/:id/reply.docx", async (req, res) => {
  res
    .attachment("Projet-de-reponse.docx")
    .send(await replyWord(req.params.id, req.body));
});

const stampInput = z.object({
  stamp: z.object({
    office: z
      .string()
      .trim()
      .max(55)
      .regex(/^[^\x00-\x1f\x7f]*$/),
    position: z.enum(stampPositions),
    opacity: z.number().int().min(20).max(100),
    allPages: z.boolean(),
  }),
  files: z
    .array(z.object({ id: z.uuid(), revision: z.string().length(64) }))
    .min(1)
    .max(30),
  previewPage: z.number().int().min(1).max(150).optional(),
});
export async function stampSelection(
  mid: string,
  body: unknown,
  signal?: AbortSignal,
) {
  const matter = exportMatter(mid);
  const { stamp, files, previewPage } = stampInput.parse(body);
  if (previewPage && files.length !== 1)
    fail("Choisissez une seule pièce pour l’aperçu.", 400);
  function selection() {
    const available = deliverySources(mid);
    const chosen = files.map((f) => {
      const match = available.find(
        (a) => a.id === f.id && a.revision === f.revision,
      );
      if (
        !match ||
        match.kind !== "piece" ||
        !match.number ||
        match.opponentNumber ||
        !/[.]pdf$/i.test(match.name) ||
        !(match.state === "attached" || match.state === "barreau")
      )
        fail("Pièce PDF modifiée ou indisponible. Actualisez le bordereau.");
      return match;
    });
    if (new Set(chosen.map((f) => f.number)).size !== files.length)
      fail("Vérifiez les numéros de pièces en double.", 400);
    return chosen.sort((a, b) => a.number! - b.number!);
  }
  const zip = new JSZip();
  const selected: Piece[] = [];
  const max = 50 * 1024 * 1024;
  const list = selection();
  if (list.reduce((sum, f) => sum + f.size, 0) > max)
    fail("Limitez chaque lot à 50 Mo.", 413);
  let length = 0;
  for (const file of list) {
    const piece = get<Piece>("pieces", file.id);
    if (!piece || piece.matterId !== mid) fail("Pièce indisponible.");
    const raw = await sourceBytes(mid, file);
    if (length + raw.length > max) fail("Limitez chaque lot à 50 Mo.", 413);
    const copy = await stampExhibit(raw, file.number!, stamp, signal);
    if (previewPage) {
      const page = await redactionPage(copy, previewPage);
      selection();
      requireMatterExport(mid);
      return page;
    }
    length += copy.length;
    if (length > max) fail("Limitez chaque lot à 50 Mo.", 413);
    zip.file("Piece-" + file.number + ".pdf", copy);
    selected.push(piece);
  }
  zip.file("Bordereau.docx", await pieceRegister(matter, selected));
  const result = await zip.generateAsync({ type: "nodebuffer" });
  selection();
  requireMatterExport(mid);
  return result;
}
betaLitigationApi.post("/:id/stamp", async (req, res) => {
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const result = await stampSelection(
    req.params.id,
    req.body,
    controller.signal,
  );
  if (Buffer.isBuffer(result))
    res.attachment("Pieces-tamponnees.zip").send(result);
  else res.json(result);
});
