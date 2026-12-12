import type { ExhibitOccurrence } from "./exhibits";

export type ActFinding = ExhibitOccurrence & {
  kind: "article" | "annex" | "field" | "range" | "quality";
  missingTargets?: string[];
  reason?: string;
  related?: string;
};
const articleId = String.raw`(?:1er|\d+(?:[.-]\d+)*)(?:\s+(?:bis|ter|quater))?`;
const annexId = String.raw`(?:\d+(?:[.-]\d+)*|[IVXLCDM]+|[A-Z])`;
const endId = String.raw`(?![\p{L}\p{N}'’])`;
const marker = String.raw`(?:n(?:[°ºo]|uméro)\s*)?`;
const headingEnd = String.raw`(?:\s*$|\s*[:–—)]|\s*[-.]\s+|\s+[A-ZÀ-ÖØ-Þ](?!\s*$))`;
const heading = (kind: string, id: string) =>
  new RegExp(String.raw`^\s*(?:${kind})\s+${marker}(${id})${endId}`, "iu");
const articleHead = heading("article|art\\.", articleId);
const annexHead = heading("annexe", annexId);
const headingTail = new RegExp(`^${headingEnd}`, "u");
const externalText =
  /^\s*(?:du\s+(?:code|décret|règlement|traité|contrat\s+(?:du|de))|de\s+(?:la\s+(?:loi|directive|convention\s+(?:collective|européenne|internationale|de|du|relative))|l[’'](?:ordonnance|accord\s+(?:collectif|du|de))|ce\s+code))\b/iu;
const normalizeId = (id: string) =>
  id.toLocaleUpperCase("fr").replace(/^1ER$/, "1").replace(/\s+/gu, " ");
const missingField =
  /\{\{[^{}\r\n]*\}\}|\[\s*(?:[àa]\s+(?:compl[ée]ter|renseigner|pr[ée]ciser|remplir)(?:\s*[:–-][^\]\n]*)?|[•…]+|\.{3,}|_{2,})\s*\]|_{3,}/giu;

function headingId(line: string, pattern: RegExp) {
  const match = pattern.exec(line);
  if (!match) return;
  const tail = line.slice(match[0].length);
  if (headingTail.test(tail) && !/^\s+(?:de|du|des)\s/iu.test(tail))
    return normalizeId(match[1]);
}
// Only expand comparable numeric identifiers; report other intervals for manual review.
function missingInRange(start: string, end: string, targets: Set<string>) {
  const suffix = /^(.*?)(\d+)$/;
  const a = suffix.exec(normalizeId(start)),
    b = suffix.exec(normalizeId(end));
  if (!a || !b || a[1] !== b[1]) return;
  const from = Number(a[2]),
    to = Number(b[2]);
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    to < from ||
    to - from > 150
  )
    return;
  const missing: string[] = [];
  for (let n = from + 1; n < to; n++) {
    const target = a[1] + n;
    if (!targets.has(target)) missing.push(target);
  }
  return missing;
}
export function checkAct(
  text: string,
  annexFiles: string[] = [],
): ActFinding[] {
  const lines = text.split(/\r\n|[\r\n]/);
  const articles = new Set<string>();
  const annexes = new Set<string>();
  let inAnnexList = false;
  // Numbered headings such as "2.1 Résiliation" are also used as internal article targets.
  for (const line of lines) {
    if (
      /^\s*(?:liste|bordereau|inventaire)\s+des\s+annexes\s*[:.]?\s*$/iu.test(
        line,
      )
    ) {
      inAnnexList = true;
      continue;
    }
    // A heading repeated in the inventory does not establish that the annex is present.
    if (inAnnexList && /^\s*(?:[-–•]\s*)?annexe\s+/iu.test(line)) continue;
    if (line.trim()) inAnnexList = false;
    const article =
      headingId(line, articleHead) ??
      /^\s*(\d+(?:\.\d+)*)(?:\.\s+|\s*[-–—)]\s+|\s+(?=[A-ZÀ-ÖØ-Þ]))/u.exec(
        line,
      )?.[1];
    if (article) articles.add(article);
    const annex = headingId(line, annexHead);
    if (annex) annexes.add(annex);
  }
  for (const name of annexFiles) {
    const file = name.replace(/\.[^.]+$/, "").replace(/_/g, " ");
    const id = annexHead.exec(file)?.[1];
    if (id) annexes.add(normalizeId(id));
  }
  const findings: ActFinding[] = [];
  const scan = (
    kind: "article" | "annex",
    label: string,
    id: string,
    targets: Set<string>,
  ) => ({
    kind,
    targets,
    first: new RegExp(
      String.raw`\b(?:${label})\s+${marker}(${id})${endId}`,
      "giu",
    ),
    next: new RegExp(
      String.raw`^\s*(,\s*(?:et\s+)?|et\s+|ou\s+|à\s+)${marker}(${id})${endId}`,
      "iu",
    ),
  });
  const scans = [
    scan("article", "articles?|art\\.", articleId, articles),
    scan("annex", "annexes?", annexId, annexes),
  ];
  for (const [paragraphIndex, paragraph] of lines.entries()) {
    const add = (kind: ActFinding["kind"], offset: number, reference: string) =>
      findings.push({ kind, paragraphIndex, paragraph, offset, reference });
    for (const match of paragraph.matchAll(missingField))
      add("field", match.index!, match[0]);
    for (const { kind, first, next, targets } of scans) {
      for (
        let match = first.exec(paragraph);
        match;
        match = first.exec(paragraph)
      ) {
        const ids = [
          {
            id: match[1],
            offset: match.index,
            reference: match[0],
            range: false,
          },
        ];
        let end = first.lastIndex;
        for (
          let more = next.exec(paragraph.slice(end));
          more;
          more = next.exec(paragraph.slice(end))
        ) {
          end += more[0].length;
          ids.push({
            id: more[2],
            offset: end - more[2].length,
            reference: more[2],
            range: more[1].trim() === "à",
          });
        }
        first.lastIndex = end;
        if (externalText.test(paragraph.slice(end))) continue;
        for (const [index, token] of ids.entries()) {
          if (!targets.has(normalizeId(token.id)))
            add(kind, token.offset, token.reference);
          if (token.range) {
            const previous = ids[index - 1];
            const missing = missingInRange(previous.id, token.id, targets);
            if (!missing || missing.length) {
              const offset =
                previous.offset +
                previous.reference.length -
                previous.id.length;
              findings.push({
                kind: "range",
                paragraph,
                paragraphIndex,
                offset,
                reference: paragraph.slice(
                  offset,
                  token.offset + token.reference.length,
                ),
                missingTargets: missing,
              });
            }
          }
        }
      }
    }
  }
  return findings.sort(
    (a, b) => a.paragraphIndex - b.paragraphIndex || a.offset - b.offset,
  );
}
