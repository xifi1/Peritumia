import type { Source } from "../src/types";

const legalId = /\b(?:LEGIARTI|JURITEXT|JORFTEXT|CETATEXT|KALITEXT)\d{12}\b/g;
const urlPattern = /https:\/\/[^\s<>"\])]+/g;
export function classifySources(content: string, sources: Source[]) {
  // Identifiers in URLs on unrelated domains do not establish attribution.
  const urls = new Set(
    Array.from(content.matchAll(urlPattern), (m) =>
      m[0].replace(/[.,;:!?]+$/, ""),
    ),
  );
  const ids = new Set(content.replace(urlPattern, "").match(legalId) ?? []);
  const cited: Source[] = [],
    other: Source[] = [];
  for (const s of sources) {
    const named = s.url.match(legalId)?.some((id) => ids.has(id));
    if (urls.has(s.url) || named) cited.push(s);
    else other.push(s);
  }
  const unseen = [...urls].filter(
    (u) =>
      /^https:\/\/(?:www\.)?(?:legifrance\.gouv\.fr|courdecassation\.fr)\//i.test(
        u,
      ) && !sources.some((s) => s.url === u),
  );
  return { cited, other, unseen };
}

const inclusivePrefixes = [
  /\b(?:au plus|pas plus de|(?:max\.?|maxi(?:mum)?|plafond|limite)(?: de)?|jusqu[’']à) ?:? ?$/u,
  /\b(?:sans|pas) (?:dépasser|excéder) $|\b(?:dépass|exc[èé]d)(?:e|ez|era|ent|ant) pas $/u,
  /\b(?:limite[rz]?(?:-toi|-vous)?|limitée?|plafonnée?)(?: (?:le|la) (?:projet|document|texte|note|longueur))? à $|(?:≤|<=) ?$/u,
];
const strictPrefix =
  /\b(?:moins de|en dessous de|inférieure? à|sous les) $|< ?$/u;
const inclusiveSuffix =
  /^ (?:(?:au )?(?:grand )?max(?:i(?:mum)?)?|(?:tout )?au plus|ou moins)\b/u;
// Match only a limit attached to the outline itself. "Je valide le plan.
// Rédige en moins de 300 mots." still constrains the finished document.
const planPrefix =
  /\b(?:pour (?:le |ce )?plan(?: de travail)?,|plan(?: de travail)?(?: (?:bref|court|succinct|(?:plus )?détaillé))?(?: (?:de|en|à))?(?: ?:)?)(?: (?:moins de|au moins|au plus|maximum|limité à|\d{1,6} à))? $/u;

export const defaultPlanLimit = 120;

// Only inspect the reviewed user requests, in chronological order. A generic
// plan approval leaves the previous request in force. Return an inclusive cap.
export function documentWordLimit(
  prompts: string[],
  stage: "draft" | "plan" = "draft",
): number | undefined {
  const plan = stage === "plan";
  let limit: number | undefined = plan ? defaultPlanLimit : undefined;
  for (const prompt of prompts) {
    const text = prompt
      .normalize("NFC")
      .toLocaleLowerCase("fr")
      .replace(/^[ \t]*>.*$|«[^«»]*»|“[^“”]*”|"[^"]*"|`[^`]*`|⟦[^⟦⟧]*⟧/gmu, " ")
      .replace(/\*\*/gu, "")
      .replace(/\s+/gu, " ");
    // The short outline is a default only. A matching numeric instruction
    // can still set a target for a detailed outline in the same request.
    if (
      plan &&
      /\bplan (?:de travail )?(?:plus )?(?:détaillé|développé|exhaustif|long)(?!\p{L})|\bdétaille[rz]? (?:le|ce|mon) plan\b/u.test(
        text,
      )
    )
      limit = undefined;
    const directives =
      /\b(?:sans|aucune|pas de|plus de|(?:supprime|retire|ignore)[rz]? la) limite (?:de |en )(?:[\d ]{1,10})?(?:mots|longueur)\b|(?<![\p{L}\p{N}.,-])(\d{1,3} \d{3}|\d{1,6}) mots?(?![\p{L}\p{N}-])/gu;
    for (const match of text.matchAll(directives)) {
      const before = text.slice(Math.max(0, match.index - 70), match.index);
      const end = match.index + match[0].length;
      const after = text.slice(end, end + 60);
      const suffix = after.match(inclusiveSuffix)?.[0] ?? "";
      const scope = after.slice(suffix.length);
      const forPlan =
        planPrefix.test(before) || /^\.? pour (?:le |ce )?plan\b/u.test(scope);
      if (plan !== forPlan) continue;
      if (!match[1]) {
        limit = undefined;
        continue;
      }
      const count = Number(match[1].replace(" ", ""));
      if (!count) continue;
      // A limit per section is not a limit on the complete document.
      if (/^\.? (?:par |pour chaque |chacun)/u.test(scope)) continue;
      if (
        plan &&
        (/\bau moins $/u.test(before) ||
          /^ (?:minimum|au moins)\b/u.test(scope))
      ) {
        limit = undefined;
        continue;
      }
      if (
        /\b(?:pas|jamais|ni|plus) (?:(?:en |écrire |rédiger )?moins de|(?:limitée?|plafonnée?) à) $/u.test(
          before,
        )
      )
        continue;
      if (strictPrefix.test(before)) limit = count - 1;
      else if (plan || suffix || inclusivePrefixes.some((p) => p.test(before)))
        limit = count;
    }
  }
  return limit;
}
