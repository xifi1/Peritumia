import { fork } from "node:child_process";
import type { DocumentJob, DocumentReply } from "./document-child";
import { documentError } from "./document-zip";

// This module must not depend on the application or its database. It is
// used by the isolated parser service as well as local development.
export function runParser<T>(
  job: DocumentJob,
  buffer: Buffer,
  active: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    // Native PDF, XML and OCR code may not yield. A process boundary makes the
    // deadline enforceable and also stops the OCR library’s nested workers.
    const child = fork(new URL("./document-child.ts", import.meta.url), [], {
      serialization: "advanced",
      env: {
        PATH: process.env.PATH,
        TMPDIR: process.env.TMPDIR,
        NODE_ENV: process.env.NODE_ENV,
        PERITUMIA_OCR_DIR: process.env.PERITUMIA_OCR_DIR,
        PERITUMIA_LOCAL_OCR_CACHE: process.env.PERITUMIA_DOCUMENT_SOCKET
          ? undefined
          : process.env.DATA_DIR,
      },
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      execArgv: ["--max-old-space-size=320", "--import", "tsx"],
    });
    let response: DocumentReply | undefined;
    let error: Error | undefined;
    const stop = () => child.kill("SIGKILL");
    active.addEventListener("abort", stop, { once: true });
    child.once("error", (e) => {
      error = e;
      stop();
    });
    child.once("message", (msg: DocumentReply) => {
      response = msg;
    });
    child.once("close", () => {
      active.removeEventListener("abort", stop);
      if (active.aborted)
        return reject(
          documentError(
            "Traitement du document interrompu ou délai dépassé.",
            408,
          ),
        );
      if (!response)
        return reject(
          error ||
            documentError(
              "Le traitement a dépassé les capacités disponibles.",
              413,
            ),
        );
      if (!response.ok)
        return reject(
          response.status === undefined
            ? new Error(response.message)
            : documentError(response.message, response.status),
        );
      resolve(response.value as T);
    });
    child.send({ job, buffer }, (e) => {
      if (e) {
        error = e;
        stop();
      }
    });
  });
}
