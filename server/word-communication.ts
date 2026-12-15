import { createHash } from "node:crypto";
import { preflightWord } from "./documents";
import { PublicError } from "./public-error";

// Do not return or log comment text, deleted passages or extracted content
// in the inspection summary. A permitted review still receives the original.
export async function inspectCommunication(
  bytes: Buffer,
  signal?: AbortSignal,
) {
  const { comments, changes, hidden } = await preflightWord(bytes, signal);
  const annotations = [
    ...(comments ? ["commentaires Word, même résolus"] : []),
    ...(changes ? ["modifications suivies"] : []),
  ];
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { sha256, annotations, hidden };
}

export function requireCleanWord(
  inspection: Awaited<ReturnType<typeof inspectCommunication>>,
) {
  const issues = [
    ...inspection.annotations,
    ...(inspection.hidden ? ["texte masqué"] : []),
  ];
  if (issues.length)
    throw new PublicError(
      "Le fichier contient des éléments à vérifier (" +
        issues.join(", ") +
        "). Préparez une copie nettoyée, faites viser cette version si nécessaire et sélectionnez-la.",
      422,
    );
}
