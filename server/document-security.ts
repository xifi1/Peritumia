import { createHash } from "node:crypto";
import { createConnection } from "node:net";
import { isAbsolute } from "node:path";
import { currentAccess } from "./access";
import { DocumentQueue } from "./document-queue";
import { documentError } from "./document-zip";
import { serverMode } from "./runtime";
import { PublicError } from "./public-error";

type ScanResult = "clean" | "blocked" | "unavailable";
export const scannerRefusalMessage =
  "Le contrôle de sécurité a refusé le fichier. Conservez l’original à part et contactez le cabinet.";
const pending = new DocumentQueue(2, 4, 45_000);
// Administrators of unrelated workspaces must not be able to infer the time
// or outcome of another team's uploads. The journal holds durable alerts.
const observations = new Map<
  string,
  { lastCheck: number; lastResult: ScanResult }
>();
function actor(workspaceId?: string) {
  if (workspaceId) return { workspaceId, userId: "" };
  try {
    return currentAccess();
  } catch {
    return undefined;
  }
}

function scannerAddress() {
  // clamd has neither TLS nor authentication. Never accept arbitrary destinations.
  const value = process.env.PERITUMIA_CLAMD_URL;
  const match = /^tcp:\/\/(127\.0\.0\.1|scanner):([1-9]\d{0,4})$/.exec(
    value ?? "",
  );
  if (!match || Number(match[2]) > 65535) return null;
  return { host: match[1], port: Number(match[2]) };
}

export function documentSecurityStatus() {
  const socket = process.env.PERITUMIA_DOCUMENT_SOCKET;
  const scanner = scannerAddress()
    ? serverMode
      ? "required"
      : "enabled"
    : serverMode || process.env.PERITUMIA_CLAMD_URL
      ? "unconfigured"
      : "disabled";
  const worker =
    socket && isAbsolute(socket)
      ? "isolated"
      : serverMode || socket
        ? "unconfigured"
        : "local";
  const recent = observations.get(actor()?.workspaceId ?? "");
  return {
    scanner,
    worker,
    lastCheck: recent?.lastCheck ?? null,
    lastResult: recent?.lastResult ?? null,
  } as const;
}

// zINSTREAM transfers bytes only. One length-delimited chunk, a zero length,
// and one NUL-terminated verdict. No path, filename, token or matter ID.
async function verdict(bytes: Buffer, signal: AbortSignal) {
  const address = scannerAddress();
  if (!address) return "unavailable" as const;
  return new Promise<ScanResult>((resolve) => {
    const socket = createConnection(address);
    const stop = () => finish("unavailable");
    function finish(result: ScanResult) {
      signal.removeEventListener("abort", stop);
      socket.destroy();
      resolve(result);
    }
    let reply = "";
    let sent = false;
    signal.addEventListener("abort", stop, { once: true });
    socket.once("error", stop);
    socket.once("close", stop);
    socket.on("data", (chunk: Buffer) => {
      if (!sent || reply.length + chunk.length > 1024) return stop();
      reply += chunk.toString("latin1");
      if (!reply.includes("\0")) return;
      finish(
        reply === "stream: OK\0"
          ? "clean"
          : /^stream: [^\0\r\n]+ FOUND\0$/.test(reply)
            ? "blocked"
            : "unavailable",
      );
    });
    socket.once("connect", () => {
      const header = Buffer.alloc(14);
      header.write("zINSTREAM\0");
      header.writeUInt32BE(bytes.length, 10);
      socket.write(header);
      if (bytes.length) {
        socket.write(bytes);
        socket.write(Buffer.alloc(4));
      }
      sent = true;
    });
  });
}

const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
// Several steps in the same request may inspect the very same in-memory buffer.
// Never persist an approval or apply it to a new upload or a modified buffer.
const approved = new WeakMap<
  Buffer,
  { hash: string; until: number; scanner: string }
>();

export async function screenDocument(
  bytes: Buffer,
  signal?: AbortSignal,
  workspaceId?: string,
) {
  if (signal?.aborted)
    throw documentError("Traitement du document interrompu.", 408);
  const scanner = process.env.PERITUMIA_CLAMD_URL;
  if (!serverMode && !scanner) return;
  if (bytes.length > 25 * 1024 * 1024)
    throw documentError("Le fichier dépasse la limite de traitement.");
  const hash = digest(bytes);
  const check = approved.get(bytes);
  if (
    check &&
    check.scanner === scanner &&
    check.until > Date.now() &&
    check.hash === hash
  )
    return;
  const result = await pending.run((active) => verdict(bytes, active), signal);
  if (signal?.aborted)
    throw documentError("Traitement du document interrompu.", 408);
  const lastResult = hash === digest(bytes) ? result : "unavailable";
  const lastCheck = Date.now();
  const access = actor(workspaceId);
  if (access) {
    observations.delete(access.workspaceId);
    if (observations.size >= 512)
      observations.delete(observations.keys().next().value!);
    observations.set(access.workspaceId, { lastCheck, lastResult });
  }
  if (lastResult === "clean" && scanner) {
    approved.set(bytes, { hash, scanner, until: lastCheck + 120_000 });
    return;
  }
  const blocked = lastResult === "blocked";
  if (access) {
    const { recordSecurity } = await import("./security-log");
    recordSecurity("scan", access, "failure");
  } else if (serverMode) {
    // An operator's standalone service check has no authenticated context.
    // Do not open the application's database when checking the containers.
    process.stderr.write(
      JSON.stringify({
        channel: "peritumia.security",
        event: "scan",
        outcome: "failure",
        alert: true,
        at: new Date(lastCheck).toISOString(),
      }) + "\n",
    );
  }
  throw blocked
    ? documentError(scannerRefusalMessage, 422)
    : new PublicError(
        "Contrôle de sécurité indisponible. Le traitement est suspendu. Réessayez dans quelques instants.",
        503,
      );
}
