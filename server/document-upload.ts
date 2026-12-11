import multer from "multer";
import type { Request, RequestHandler, Response } from "express";
import { documentError } from "./document-zip";

const signals = new WeakMap<Response, AbortSignal>();
export const documentRequestSignal = (res: Response) => signals.get(res);

// No body is buffered before admission. A disconnect cancels downstream work;
// the compute queue retains its separate slot until the child process exits.
export function uploadAdmission(
  maximum: number,
  durationMs = 180_000,
  requestBytes = 21 * 1024 * 1024,
): RequestHandler {
  let active = 0;
  return (req: Request, res: Response, next) => {
    if (Number(req.headers["content-length"]) > requestBytes)
      return next(
        documentError("Le volume total du transfert dépasse la limite admise."),
      );
    if (active >= maximum)
      return next(
        documentError(
          "Plusieurs imports sont en cours. Réessayez dans un instant.",
          429,
        ),
      );
    active++;
    const controller = new AbortController();
    signals.set(res, controller.signal);
    let finished = false;
    let received = 0;
    const count = (data: Buffer) => {
      received += data.length;
      if (received <= requestBytes) return;
      abort();
      req.unpipe();
      req.pause();
      res.once("finish", () => req.destroy());
      res.setHeader("Connection", "close");
      res.status(413).json({
        error: "Le volume total du transfert dépasse la limite admise.",
      });
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      req.off("data", count);
      clearTimeout(timer);
      req.off("aborted", abort);
      res.off("close", abort);
      res.off("finish", finish);
      active--;
    };
    const abort = () => {
      controller.abort();
      finish();
    };
    const timer = setTimeout(() => {
      abort();
      res.destroy();
    }, durationMs).unref();
    req.on("data", count);
    req.once("aborted", abort);
    res.once("close", abort);
    res.once("finish", finish);
    next();
  };
}
export const admitDocumentUpload = uploadAdmission(2);

export const receiveImportedDocument = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 1,
    fields: 3,
    fieldNameSize: 32,
    fieldSize: 1024,
    parts: 5,
  },
}).single("file");
