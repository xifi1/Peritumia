import { randomUUID } from "node:crypto";
import { z } from "zod";
import { currentAccess } from "./access";
import { judilibreIdSchema, type JudilibreDecision } from "../shared/judilibre";
import {
  judilibreExcerptLimit,
  judilibreSelectionLimit,
} from "../shared/chat-review";

type Revision = string | number | undefined;
type Entry = {
  userId: string;
  sessionId: string;
  workspaceId: string;
  revision: Revision;
  decision: JudilibreDecision;
  expires: number;
  size: number;
};

// Keep canonical decisions briefly in this process only. Neither a search query
// nor credentials, case information or the user's selection belong here.
const cache = new Map<string, Entry>();
const ttl = 60 * 60_000;
const budget = 32 * 1024 * 1024;
let cacheSize = 0;
function forget(token: string) {
  const entry = cache.get(token);
  if (!entry) return;
  cacheSize -= entry.size;
  cache.delete(token);
}
export function rememberJudilibreDecision(
  decision: JudilibreDecision,
  revision: Revision,
) {
  const { userId, workspaceId, sessionId } = currentAccess();
  const token = randomUUID();
  const size = Buffer.byteLength(JSON.stringify(decision));
  for (const [key, entry] of cache) {
    if (
      cache.size < 256 &&
      cacheSize + size <= budget &&
      entry.expires > Date.now()
    )
      break;
    forget(key);
  }
  cache.set(token, {
    userId,
    workspaceId,
    sessionId,
    revision,
    decision: { ...decision },
    expires: Date.now() + ttl,
    size,
  });
  cacheSize += size;
  setTimeout(forget, ttl, token).unref();
  return token;
}

export const judilibreSelections = z
  .array(
    z.strictObject({
      id: judilibreIdSchema,
      sourceToken: z.uuid(),
      text: z
        .string()
        .min(1)
        .max(judilibreExcerptLimit)
        .refine((s) => !!s.trim()),
    }),
  )
  .max(judilibreSelectionLimit)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
  );

export function retainedDecision(
  id: string,
  token: string,
  revision: Revision,
) {
  const { userId, workspaceId, sessionId } = currentAccess(true);
  const entry = cache.get(token);
  if (
    !entry ||
    entry.expires <= Date.now() ||
    revision === undefined ||
    entry.revision !== revision ||
    entry.userId !== userId ||
    entry.workspaceId !== workspaceId ||
    entry.sessionId !== sessionId ||
    entry.decision.id !== id
  )
    throw Object.assign(
      new Error(
        "Source Judilibre expirée ou modifiée. Retirez-la et rouvrez la décision avant de la joindre à nouveau.",
      ),
      { status: 409 },
    );
  return entry.decision;
}

export function resolveJudilibreSelections(
  items: z.infer<typeof judilibreSelections>,
  revision: Revision,
) {
  currentAccess(true);
  return items.map(({ id, sourceToken, text }) => {
    const d = retainedDecision(id, sourceToken, revision);
    if (!d.text.includes(text))
      throw Object.assign(
        new Error(
          "Source Judilibre expirée ou modifiée. Retirez-la et rouvrez la décision avant de la joindre à nouveau.",
        ),
        { status: 409 },
      );
    const label =
      d.environment === "sandbox"
        ? "Judilibre · bac à sable (essai uniquement)"
        : "Judilibre";
    const extent = text === d.text ? "texte intégral" : "extrait";
    const citation = [
      d.title,
      d.ecli && !d.title.includes(d.ecli) ? d.ecli : "",
      d.url,
    ]
      .filter(Boolean)
      .join("\n");
    return {
      id: "judilibre-" + id,
      label: label + " · " + extent,
      content: citation + "\n\n" + text,
      source: {
        title: label + " · " + d.title,
        url: d.url,
        origin: "judilibre" as const,
      },
    };
  });
}
