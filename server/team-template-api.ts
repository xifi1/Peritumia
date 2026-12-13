import { PublicError } from "./public-error";
import express from "express";
import multer from "multer";
import { admitDocumentUpload, documentRequestSignal } from "./document-upload";
import { requireAdmin } from "./access";
import { screenDocument } from "./document-security";
import {
  getTeamTemplate,
  getTemplateWordFile,
  inspectTemplateUpload,
  maxTemplateBytes,
  publishTemplate,
} from "./team-templates";
import { createTemplateWordDraft } from "./team-template-render";

export const teamTemplateApi = express.Router();
const receive = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxTemplateBytes,
    files: 1,
    fields: 1,
    fieldSize: 1_000_000,
    parts: 3,
  },
}).single("file");

const adminUpload: express.RequestHandler = (req, res, next) => {
  requireAdmin();
  if (!req.is("multipart/form-data")) return next();
  admitDocumentUpload(req, res, (admissionError) => {
    if (admissionError) return next(admissionError);
    receive(req, res, (error) => {
      if (
        error instanceof multer.MulterError &&
        error.code === "LIMIT_FILE_SIZE"
      )
        return next(new PublicError("Le modèle Word dépasse 10 Mo.", 413));
      next(error);
    });
  });
};

function inspect(file: Express.Multer.File, res: express.Response) {
  // Busboy decodes multipart filename bytes as Latin-1. Browsers send UTF-8.
  const decoded = Buffer.from(file.originalname, "latin1").toString("utf8");
  return inspectTemplateUpload(
    decoded.includes("\uFFFD") ? file.originalname : decoded,
    file.buffer,
    documentRequestSignal(res),
  );
}

teamTemplateApi.post("/inspect", adminUpload, async (req, res) => {
  if (!req.file) throw new PublicError("Choisissez un fichier Word.");
  const upload = await inspect(req.file, res);
  res.json({ ...upload.meta, digest: upload.digest });
});

teamTemplateApi.post("/", adminUpload, async (req, res) => {
  let input = req.body;
  if (req.is("multipart/form-data")) {
    if (!req.file)
      throw new PublicError("Choisissez un fichier Word à importer.");
    try {
      input = JSON.parse(req.body.template);
    } catch {
      throw new PublicError("Les données du modèle sont illisibles.");
    }
  }
  const upload = req.file ? await inspect(req.file, res) : undefined;
  res.status(201).json(publishTemplate(input, upload));
});

teamTemplateApi.get("/:id/file", async (req, res) => {
  const template = getTeamTemplate(req.params.id);
  if (!template?.wordFile)
    throw new PublicError("Modèle Word introuvable.", 404);
  const buffer = getTemplateWordFile(template.id)!;
  await screenDocument(buffer);
  if (!getTeamTemplate(req.params.id)?.wordFile)
    throw new PublicError("Modèle Word introuvable.", 404);
  res.attachment(template.wordFile.name).send(buffer);
});

teamTemplateApi.post("/:id/render", async (req, res) => {
  const result = await createTemplateWordDraft(req.params.id, req.body);
  res.status("base64" in result ? 200 : 201).json(result);
});
