import { documentWordLimit } from "./response-review";

export const judilibreExcerptLimit = 40_000;
export const judilibreSelectionLimit = 3;

export type ChatBlock = {
  fileName?: string;
  mixedPdf?: boolean;
  id: string;
  label: string;
  role: "context" | "system" | "user" | "assistant";
  text: string;
  fixed?: boolean;
  drafting?: boolean;
  wordLimit?: number;
  fingerprint?: string;
};
export type PassageEdit = { fingerprint: string; text: string };
export type Alias = { original: string; alias: string };
export type ChatPreview = {
  fileCheck?: string;
  localOnly?: boolean;
  ollamaCloud?: boolean;
  requiredMask?: string;
  blocks: ChatBlock[];
  digest: string;
  hasTools: boolean;
  providerOrigin?: string;
  researchOrigin?: string;
};
export type ChatReview = {
  digest: string;
  edits: Record<string, string>;
  aliases: Alias[];
  research: boolean;
  sensitiveConfirmed?: boolean;
};
export const noResearchInstruction =
  "Les recherches complémentaires sont désactivées. Travaille uniquement avec les éléments fournis. Dans une analyse juridique, signale les références restant à vérifier.";

export function aliasError(aliases: Alias[]) {
  const sources = new Set<string>();
  const targets = new Set<string>();
  for (const { original, alias } of aliases) {
    const source = original.trim().normalize("NFC").toLocaleLowerCase("fr");
    const target = alias.trim().normalize("NFC").toLocaleLowerCase("fr");
    if (!source || !target || /[⟦⟧\r\n]/u.test(original + alias))
      return "Indiquez un texte à masquer et un pseudonyme sur une seule ligne.";
    if (sources.has(source) || targets.has(target))
      return "Chaque texte et chaque pseudonyme doivent être uniques.";
    sources.add(source);
    targets.add(target);
  }
  if (
    [...targets].some((target) =>
      [...sources].some((source) => target.includes(source)),
    )
  )
    return "Choisissez un pseudonyme qui ne contient aucun texte à masquer.";
  return "";
}

export const aliasToken = (alias: string) => "⟦" + alias + "⟧";
function escapePattern(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function nameSubstitution(aliases: Alias[], restore = false) {
  const replacements = new Map<string, string>();
  for (const { original, alias } of aliases) {
    const token = aliasToken(alias);
    const from = (restore ? token : original).normalize("NFC");
    const to = restore ? original : token;
    replacements.set(from.toLocaleLowerCase("fr"), to);
    // Fiches and legal extracts can contain JSON-escaped values.
    if (!restore) {
      replacements.set(
        JSON.stringify(from).slice(1, -1).toLocaleLowerCase("fr"),
        to,
      );
    }
  }
  if (!replacements.size) return (value: string) => value;
  const keys = [...replacements.keys()].sort((a, b) => b.length - a.length);
  const source = keys.map(escapePattern).join("|");
  const pattern = new RegExp(source, "giu");
  return (value: string) =>
    value
      .normalize("NFC")
      .replace(
        pattern,
        (match) => replacements.get(match.toLocaleLowerCase("fr")) ?? match,
      );
}

// Older saved edits can still contain the generated inventory. Filenames
// belong only to the excerpts that survive the review, never to the form.
export function workflowSheetText(text: string) {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("Documents dans l’ordre de travail : ["))
    .join("\n");
}

export function reviewedBlocks(
  blocks: ChatBlock[],
  review: Pick<ChatReview, "edits" | "aliases">,
): ChatBlock[] {
  const mask = nameSubstitution(review.aliases);
  const reviewed = blocks.map((block) => {
    if (block.fixed) return block;
    const source = review.edits[block.id] ?? block.text;
    const text = mask(block.id === "workflow" ? workflowSheetText(source) : source);
    // The label also travels in documents_et_contexte. Never reintroduce a name
    // removed by an edit to the excerpt, even when no alias was used.
    let label = block.label;
    const edited = Object.hasOwn(review.edits, block.id);
    if (block.id.startsWith("judilibre-") && edited)
      label = label.replace(/(texte intégral|extrait)$/, "passage modifié");
    if (block.fileName && edited)
      label = label.replace(block.fileName, "extrait modifié");
    return {
      ...block,
      text,
      label: mask(label),
      ...(block.fileName && { fileName: mask(block.fileName) }),
    };
  });
  // Compute this after review so an edited or withdrawn request cannot
  // silently constrain the draft. The preview and the provider see the same text.
  const system = reviewed.findIndex((b) => b.fixed && b.drafting);
  if (system !== -1) {
    const wordLimit = documentWordLimit(
      reviewed.filter((b) => b.role === "user").map((b) => b.text),
    );
    if (wordLimit !== undefined) {
      const target = Math.max(1, Math.floor(wordLimit * 0.7));
      reviewed[system] = {
        ...reviewed[system],
        wordLimit,
        text: reviewed[system].text +
          `\nLe projet entier doit tenir en ${wordLimit} mots maximum, titres, nombres et renvois compris. Vise ${target} mots. Raccourcis les formulations, conserve les renvois utiles et les réserves. Ne répète ni le plan ni les calculs. Vérifie la longueur avant de répondre.`,
      };
    }
  }
  return reviewed;
}

// Fold only for detection. A variant may refer to a different person, so the
// reviewer chooses how to edit it instead of silently rewriting quoted evidence.
export function requiredMaskIssue(
  required: string | undefined,
  blocks: ChatBlock[],
  aliases: Alias[],
) {
  if (!required) return "";
  const norm = (value: string) =>
    value.normalize("NFC").toLocaleLowerCase("fr");
  const fold = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[\p{M}\p{Cf}]/gu, "")
      .toLocaleLowerCase("fr")
      .replaceAll("œ", "oe")
      .replaceAll("æ", "ae")
      .replace(/[\s\p{P}]+/gu, " ")
      .trim();
  const client = norm(required);
  if (!aliases.some((a) => norm(a.original) === client))
    return "Le nom du client doit être masqué avant l’envoi. Rétablissez le pseudonyme du dossier.";
  const escaped = JSON.stringify(client).slice(1, -1);
  const target = fold(client);
  for (const block of blocks) {
    if (block.fixed || !block.text.trim()) continue;
    const text = norm(
      block.role === "context" ? block.label + "\n" + block.text : block.text,
    );
    if (
      text.includes(client) ||
      text.includes(escaped) ||
      (target && (" " + fold(text) + " ").includes(" " + target + " "))
    )
      return (
        "Nom du client ou variante encore visible dans « " +
        block.label +
        " ». Masquez cette forme ou modifiez le passage avant l’envoi."
      );
  }
  return "";
}

export function allowsResearch(
  hasTools: boolean,
  review: Pick<ChatReview, "edits" | "aliases" | "research">,
) {
  return (
    hasTools &&
    review.research &&
    !review.aliases.length &&
    !Object.keys(review.edits).length
  );
}

export function providerContent(blocks: ChatBlock[], research: boolean) {
  const populated = blocks.filter((b) => b.text.trim());
  const instructions = populated
    .filter((b) => b.role === "system")
    .map((b) => b.text);
  if (
    populated.some((b) =>
      /⟦[^⟦⟧\n]+⟧/u.test(b.text + (b.role === "context" ? b.label : "")),
    )
  )
    instructions.push(
      "Reprends chaque pseudonyme à l’identique, avec ses délimiteurs ⟦ et ⟧. Ne cherche pas à identifier les personnes.",
    );
  if (!research) instructions.push(noResearchInstruction);
  const history = populated
    .filter((b) => b.role === "user" || b.role === "assistant")
    .map((b) => ({
      role: b.role as "user" | "assistant",
      content: b.text,
    }));
  const context = populated.filter((b) => b.role === "context");
  if (context.length) {
    history.unshift({
      role: "user",
      content: JSON.stringify({
        documents_et_contexte: context.map((b) => ({
          rubrique: b.label,
          contenu: b.text,
        })),
      }),
    });
  }
  // Some providers require a conversation to start with a user message.
  if (history[0]?.role === "assistant")
    history.unshift({
      role: "user",
      content: "[Demande antérieure retirée de cet envoi.]",
    });
  return { system: instructions.join("\n\n"), history };
}
