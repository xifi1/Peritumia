import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import { currentAccess } from "./access";
import { PublicError } from "./public-error";
import { db, get, policyFor } from "./store";
import { requestedPieces } from "./client-followup";
import { deliverySources, sourceBytes } from "./matter-delivery";
import { mayExport, requireMatterExport } from "./matter-policy";
import { DocumentQueue } from "./document-queue";
import { preflightWord } from "./documents";
import { approvalChecks, dossierChecks, wordChecks } from "./preflight-rules";
import type { Matter, Piece } from "../src/types";
import {
  preflightAdvice,
  preflightGroups,
  preflightLimits,
  preflightTargets,
  type PreflightIssue,
  type PreflightReport,
} from "../shared/preflight";

const queues = new DocumentQueue(2, 2);
const schema = z.strictObject({
  target: z.enum(["client", "successor", "court"]),
  recipientSet: z.boolean().optional(),
  items: z
    .array(
      z.strictObject({
        id: z.uuid(),
        revision: z.string().min(1).max(200),
        redacted: z.boolean().optional(),
        filing: z
          .strictObject({
            number: z.int().min(0).max(999999),
            label: z.string().max(512),
          })
          .optional(),
      }),
    )
    .max(500)
    .refine(
      (items) => new Set(items.map((item) => item.id)).size === items.length,
    ),
});
const digest = (data: unknown) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const changed = () =>
  new PublicError(
    "Le dossier ou la sélection a changé. Actualisez les fichiers et relancez le contrôle.",
    409,
  );

function context(id: string) {
  currentAccess();
  const matter = get<Matter>("matters", z.uuid().parse(id));
  if (!matter) throw new PublicError("Dossier introuvable.", 404);
  const files = deliverySources(id);
  const policy = policyFor(id);
  const requests = requestedPieces(id);
  const stamp = digest([matter, files, policy.revision, requests]);
  return { matter, files, requests, stamp };
}

// Keep the approved versions and citation checks tied to a single dossier
// snapshot, including changes made while the isolated parser was running.
function reviewStamp(files: ReturnType<typeof deliverySources>) {
  const versions = files
    .filter((f) => f.kind === "document" && !f.revision.startsWith("legacy-"))
    .map((f) => f.revision);
  if (!versions.length) return "";
  const ids = JSON.stringify(versions);
  return digest([
    db
      .prepare(
        "SELECT id,state FROM version_approvals WHERE versionId IN (SELECT value FROM json_each(?)) ORDER BY id",
      )
      .all(ids),
    db
      .prepare(
        "SELECT id FROM source_reviews WHERE version_id IN (SELECT value FROM json_each(?)) ORDER BY version_id,id",
      )
      .all(ids),
    db
      .prepare(
        "SELECT version_id,ref,max(seq) last FROM research_citation_checks WHERE version_id IN (SELECT value FROM json_each(?)) GROUP BY version_id,ref ORDER BY version_id,ref",
      )
      .all(ids),
  ]);
}

export async function reviewTransmission(
  id: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<PreflightReport> {
  const { matter, files, requests, stamp } = context(id);
  const selection = schema.parse(input);
  const byId = new Map(files.map((file) => [file.id, file]));
  const selected = selection.items.map((item) => {
    const file = byId.get(item.id);
    if (!file || file.revision !== item.revision) throw changed();
    return file;
  });
  const register = files.filter((file) => file.kind === "piece");
  const included = new Set(selected.map((file) => file.id));
  const history = reviewStamp(selected);
  const issues: PreflightIssue[] = [];
  const checked: PreflightReport["files"] = [];
  const addFor =
    (fileId?: string) =>
    (
      level: PreflightIssue["level"],
      group: PreflightIssue["group"],
      message: string,
    ) => {
      issues.push({ level, group, message, fileId });
    };
  dossierChecks(matter, selection, selected, requests, addFor());
  let documentIndex = 0,
    pieceIndex = 0,
    total = 0,
    wordFiles = 0;
  const hashes = new Set<string>();
  for (const [index, file] of selected.entries()) {
    signal?.throwIfAborted();
    const add = addFor(file.id);
    const isDocument = file.kind === "document";
    const version = isDocument ? approvalChecks(matter, file, add) : undefined;
    const alias = isDocument
      ? "Document " + ++documentIndex + (version ? " · version " + version : "")
      : "Pièce " + ++pieceIndex + (file.number ? " · n° " + file.number : "");
    const entry = { id: file.id, alias, word: false };
    checked.push(entry);
    if (!isDocument && !file.number)
      add("fix", "pieces", "Attribuez un numéro à la pièce dans le dossier.");
    if (file.state === "missing" || file.state === "legacy") {
      add(
        "fix",
        "pieces",
        file.state === "missing"
          ? "Original manquant. Rattachez le fichier dans la préparation de la remise."
          : "Ancienne pièce sans empreinte. Réimportez son original.",
      );
      continue;
    }
    if (selection.items[index].redacted)
      add(
        "review",
        "pieces",
        "Seul l’original a été contrôlé. Relisez la copie expurgée pour ce destinataire.",
      );
    const word = isDocument || /\.docx$/i.test(file.name);
    if ((word && ++wordFiles > 40) || total + file.size > 128 * 1024 * 1024)
      throw new PublicError(
        "Scindez la sélection en lots de 40 DOCX et 128 Mo au maximum.",
        413,
      );
    let bytes: Buffer;
    try {
      bytes = await sourceBytes(id, file, signal);
    } catch (e) {
      if (!(e instanceof PublicError) || ![400, 413, 422].includes(e.status))
        throw e;
      add(
        "fix",
        "pieces",
        "Original non contrôlable. Vérifiez le fichier avant de poursuivre.",
      );
      continue;
    }
    total += bytes.length;
    if (total > 128 * 1024 * 1024)
      throw new PublicError(
        "Scindez la sélection en lots de 128 Mo au maximum.",
        413,
      );
    if (!isDocument) {
      const piece = get<Piece>("pieces", file.id);
      if (!piece || piece.matterId !== id) throw changed();
      const hash = createHash("sha256").update(bytes).digest("hex");
      if (hash !== piece.contentHash || bytes.length !== piece.size) {
        add(
          "fix",
          "pieces",
          "Empreinte ou taille incohérente. Vérifiez l’original et réimportez une copie fiable.",
        );
        continue;
      }
      if (hashes.has(hash))
        add(
          "review",
          "pieces",
          "Deux pièces sélectionnées contiennent le même fichier. Vérifiez le doublon.",
        );
      hashes.add(hash);
    }
    if (!word) continue;
    let inspection;
    try {
      inspection = await preflightWord(bytes, signal);
    } catch (e) {
      if (!(e instanceof PublicError) || ![400, 413, 422].includes(e.status))
        throw e;
      add(
        "fix",
        "word",
        "Analyse DOCX impossible. Vérifiez le format et la taille, puis contrôlez les commentaires et les révisions dans Word.",
      );
      continue;
    }
    currentAccess();
    entry.word = true;
    wordChecks(file, inspection, register, included, add);
  }
  if (stamp !== context(id).stamp || history !== reviewStamp(selected))
    throw changed();
  const snapshot = digest([stamp, history, selection, checked, issues]);
  return {
    at: new Date().toISOString(),
    target: selection.target,
    mayExport: mayExport(id),
    files: checked,
    issues,
    snapshot,
  };
}

// The export contains only controlled messages and server-generated aliases.
// No party name, file title, excerpt, comment, recipient, internal ID or URL.
function reportDocument(report: PreflightReport) {
  const alias = new Map(report.files.map((file) => [file.id, file.alias]));
  const lines = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      text: "Revue avant transmission",
    }),
    new Paragraph(
      "Contrôle interne · " +
        preflightTargets[report.target] +
        " · " +
        new Date(report.at).toLocaleString("fr-FR", {
          timeZone: "Europe/Paris",
        }) +
        " (Paris)",
    ),
    new Paragraph(
      "Ne pas joindre à la transmission. Ce contrôle ne vaut ni visa ni autorisation d’envoi.",
    ),
    new Paragraph(preflightAdvice[report.target]),
    new Paragraph(preflightLimits),
    new Paragraph(
      `${report.files.length} fichier(s) sélectionné(s) · ${report.files.filter((file) => file.word).length} DOCX analysé(s)`,
    ),
  ];
  for (const level of ["fix", "review"] as const) {
    const group = report.issues.filter((issue) => issue.level === level);
    lines.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        text:
          (level === "fix" ? "À corriger" : "À vérifier") +
          " · " +
          group.length,
      }),
    );
    for (const issue of group)
      lines.push(
        new Paragraph({
          bullet: { level: 0 },
          text: [
            issue.fileId && alias.get(issue.fileId),
            preflightGroups[issue.group],
            issue.message,
          ]
            .filter(Boolean)
            .join(" · "),
        }),
      );
  }
  lines.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      text: "Périmètre du contrôle",
    }),
  );
  for (const file of report.files)
    lines.push(
      new Paragraph(file.alias + (file.word ? " · DOCX analysé" : "")),
    );
  return Packer.toBuffer(
    new Document({
      creator: "Peritumia",
      title: "Revue avant transmission",
      sections: [{ children: lines }],
    }),
  );
}

export async function exportPreflight(
  id: string,
  input: unknown,
  snapshot: string,
  signal?: AbortSignal,
) {
  if (!mayExport(id))
    throw new PublicError(
      "Export réservé au responsable désigné pour ce dossier.",
      403,
    );
  const report = await reviewTransmission(id, input, signal);
  if (report.snapshot !== snapshot) throw changed();
  const before = context(id);
  const selected = before.files.filter((file) =>
    report.files.some((f) => f.id === file.id),
  );
  const history = reviewStamp(selected);
  const data = await reportDocument(report);
  if (before.stamp !== context(id).stamp || history !== reviewStamp(selected))
    throw changed();
  requireMatterExport(id);
  return data;
}

export const preflightApi = Router();
preflightApi.post("/:id/preflight", async (req, res) => {
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const request = z
    .strictObject({
      selection: schema,
      exportSnapshot: z.hash("sha256").optional(),
    })
    .parse(req.body);
  const id = z.uuid().parse(req.params.id);
  res.setHeader("Cache-Control", "no-store");
  if (request.exportSnapshot) {
    const data = await queues.run(
      (signal) =>
        exportPreflight(id, request.selection, request.exportSnapshot!, signal),
      controller.signal,
    );
    res.attachment("Revue-avant-transmission.docx").send(data);
  } else {
    res.json(
      await queues.run(
        (signal) => reviewTransmission(id, request.selection, signal),
        controller.signal,
      ),
    );
  }
});
