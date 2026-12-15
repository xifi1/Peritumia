import { inspectCommunication, requireCleanWord } from "./word-communication";
import { PublicError } from "./public-error";
import { approvalCount, requireMatterExport } from "./matter-policy";
import { policyFor } from "./store";
import { Router } from "express";
import { z } from "zod";
import JSZip from "jszip";
import "./pdf-fonts";
import { PDFDocument } from "@napi-rs/canvas";
import { get, db, draftVersions, getDraftVersion } from "./store";
import { currentAccess } from "./access";
import "./version-approvals";
import { deliverySources, sourceBytes } from "./matter-delivery";
import { combineHearingPdfs } from "./documents";
import { screenDocument } from "./document-security";
import { saveHearingReport } from "./hearing-report";
import { htmlToWord } from "./office";
import { safeFilePart } from "../shared/matter-delivery";
import {
  hearingPieceIssue,
  type HearingOptions,
  type HearingVersion,
} from "../shared/hearing-bundle";
import type { Matter } from "../src/types";
import { DocumentQueue } from "./document-queue";

const maxBytes = 96 * 1024 * 1024;
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const selectionSchema = z.object({
  rg: z.string().trim().min(1).max(100),
  toque: z.string().trim().max(100),
  court: z.string().trim().min(1).max(220),
  draftId: z.uuid(),
  versionId: z.uuid(),
  confirmed: z.literal(true),
  combined: z.boolean(),
  pieces: z
    .array(z.object({ id: z.uuid(), revision: z.string().max(120) }))
    .min(1)
    .max(500)
    .refine(
      (items) => new Set(items.map((item) => item.id)).size === items.length,
      "Une pièce est sélectionnée deux fois.",
    ),
});
function requireMatter(id: string) {
  const matter = get<Matter>("matters", z.uuid().parse(id));
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}
function approval(versionId: string, id: string) {
  const state = (db
    .prepare(
      "SELECT state FROM version_approvals WHERE versionId=? AND state <> 'cancelled' ORDER BY rowid DESC LIMIT 1",
    )
    .get(versionId)?.state ?? null) as HearingVersion["approval"];
  return state === "approved" &&
    policyFor(id).doubleApproval &&
    approvalCount(versionId) < 2
    ? "pending"
    : state;
}
export function hearingOptions(id: string): HearingOptions {
  requireMatter(id);
  const sources = deliverySources(id);
  return {
    pieces: sources.filter((s) => s.kind === "piece" && !s.opponentNumber),
    versions: sources
      .filter((s) => s.kind === "document")
      .flatMap((s) =>
        draftVersions(s.id).map((v) => ({
          ...v,
          approval: approval(v.id, id),
        })),
      ),
  };
}

function frontPages(title: string, lines: string[]) {
  const pdf = new PDFDocument({ title, creator: "Peritumia" });
  let page = pdf.beginPage(595, 842),
    y = 68;
  function line(text: string, size: number, bold = false) {
    if (y > 780) {
      pdf.endPage();
      page = pdf.beginPage(595, 842);
      y = 54;
    }
    page.font = size + (bold ? "px PeritumiaSemibold" : "px PeritumiaRegular");
    page.fillStyle = "#183e38";
    page.fillText(text, 46, y);
    y += size * 1.6;
  }
  line(title, 22, true);
  y += 14;
  for (const entry of lines) {
    let current = "";
    for (const word of entry.replace(/\s+/gu, " ").split(" ")) {
      page.font = "13px PeritumiaRegular";
      if (current && page.measureText(current + " " + word).width > 500) {
        line(current, 13);
        current = "";
      }
      for (const char of (current ? " " : "") + word) {
        if (current && page.measureText(current + char).width > 500) {
          line(current, 13);
          current = "";
        }
        current += char;
      }
    }
    line(current, 13);
    y += 5;
  }
  pdf.endPage();
  return pdf.close();
}

const assemblyQueue = new DocumentQueue(1, 3);
export async function hearingArchive(
  id: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<Buffer> {
  const form = selectionSchema.parse(input);
  const matter = requireMatter(id);
  function checkedSelection() {
    const sources = deliverySources(id);
    const draft = sources.find(
      (s) => s.kind === "document" && s.id === form.draftId,
    );
    const version = draft && getDraftVersion(draft.id, form.versionId);
    if (!version) throw fail("La version choisie est indisponible.", 409);
    const state = approval(version.id, id);
    if (state === "pending" || state === "corrections")
      throw fail(
        "Le visa de cette version est en attente ou demande des corrections.",
        409,
      );
    if (currentAccess().role === "reader" && state !== "approved")
      throw fail(
        "Choisissez une version visée pour l’export en lecture seule.",
        403,
      );
    const byId = new Map(
      sources
        .filter((s) => s.kind === "piece" && !s.opponentNumber)
        .map((s) => [s.id, s]),
    );
    const pieces = form.pieces
      .map((item) => {
        const source = byId.get(item.id);
        if (!source || item.revision !== source.revision)
          throw fail(
            "La liste des pièces a changé. Rouvrez la préparation.",
            409,
          );
        const issue = hearingPieceIssue(source);
        if (issue) throw fail(source.label + " · " + issue, 409);
        return source;
      })
      .sort((a, b) => a.number! - b.number!);
    if (new Set(pieces.map((p) => p.number)).size !== pieces.length)
      throw fail("Plusieurs pièces ont le même numéro.");
    return { version, pieces };
  }
  return assemblyQueue.run(async (active) => {
    const { version, pieces } = checkedSelection();
    const total = pieces.reduce((n, p) => n + p.size, 0);
    if (total > maxBytes) throw fail("Le dossier à imprimer dépasse 96 Mo.");
    if (
      form.combined &&
      (total > 24 * 1024 * 1024 ||
        pieces.some((p) => !p.name.toLowerCase().endsWith(".pdf")))
    )
      throw fail(
        "Le cahier PDF accepte 24 Mo de pièces PDF. Choisissez les fichiers séparés.",
      );
    const archive = new JSZip();
    const refs = [
      matter.title,
      form.court,
      "N° RG " + form.rg,
      ...(form.toque ? ["Toque " + form.toque] : []),
    ];
    archive.file(
      "01 - Page de garde.pdf",
      frontPages("Dossier de plaidoirie", refs),
    );
    const exact = version.base64
      ? Buffer.from(version.base64, "base64")
      : await htmlToWord(version.draft.html);
    await screenDocument(exact, active);
    requireCleanWord(await inspectCommunication(exact, active));
    archive.file(
      "02 - Écritures/" +
        (safeFilePart(version.title).slice(0, 120) || "Écritures") +
        " - v" +
        version.number +
        ".docx",
      exact,
    );
    const register = frontPages("Bordereau · Projet à finaliser", [
      "Avant communication relevant du RIN, vérifier numérotation et cachet des pièces, date et signature du bordereau.",
      ...refs,
      ...pieces.map((p) => "Pièce n° " + p.number + " — " + p.exportLabel),
    ]);
    const pdfs = new JSZip();
    if (form.combined) pdfs.file("0000000.pdf", register);
    else archive.file("03 - Pièces/0000000 - Bordereau.pdf", register);
    let bytes = exact.length;
    for (const p of pieces) {
      if (active.aborted) throw fail("Préparation interrompue.", 408);
      const data = await sourceBytes(id, p, active);
      if (/\.docx$/i.test(p.name))
        requireCleanWord(await inspectCommunication(data, active));
      bytes += data.length;
      if (bytes > maxBytes) throw fail("Le dossier à imprimer dépasse 96 Mo.");
      const index = String(p.number).padStart(7, "0");
      if (form.combined) pdfs.file(index + ".pdf", data);
      else
        archive.file(
          "03 - Pièces/" + index + " - " + (p.exportName || "Pièce"),
          data,
        );
    }
    if (form.combined) {
      try {
        archive.file(
          "03 - Bordereau et pièces.pdf",
          await combineHearingPdfs(
            await pdfs.generateAsync({ type: "nodebuffer" }),
            active,
          ),
        );
      } catch (error) {
        throw fail(
          "Le cahier PDF n’a pas pu être assemblé. " +
            (error instanceof PublicError ? error.message : "") +
            " Vous pouvez exporter les fichiers séparés.",
        );
      }
    }
    const result = await archive.generateAsync({ type: "nodebuffer" });
    if (active.aborted) throw fail("Préparation interrompue.", 408);
    checkedSelection();
    requireMatterExport(id, form.versionId);
    return result;
  }, signal);
}
export const hearingApi = Router();
hearingApi.post("/:id/hearing/report", async (req, res) => {
  res.json(await saveHearingReport(req.params.id, req.body));
});
hearingApi.get("/:id/hearing", (req, res) =>
  res.json(hearingOptions(req.params.id)),
);
hearingApi.post("/:id/hearing", async (req, res) => {
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const bytes = await hearingArchive(
    req.params.id,
    req.body,
    controller.signal,
  );
  res
    .attachment("Dossier-de-plaidoirie.zip")
    .type("application/zip")
    .send(bytes);
});
