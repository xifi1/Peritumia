import { citationPages, splitPieceCitations } from "../shared/citations";
import { fieldValues } from "./fact-review";
import type { PieceReference } from "../src/types";
import type { QuotePage } from "./response-review";

export type ServiceContractEvidence = { sheet: string; pages: QuotePage[] };

function wording(s: string) {
  return s
    .normalize("NFC")
    .toLocaleLowerCase("fr")
    .replace(/[’‘]/gu, "'")
    .replace(/[*_`]/gu, "")
    .replace(/^[\s#>•-]+/u, "")
    .replace(/\s+/gu, " ")
    .trim();
}

// A decimal point belongs to the price or percentage being verified.
const boundary = /(?:[!?;\n]|(?<!\d)\.|\.(?!\d))+/u;
function statements(text: string) {
  return text.split(boundary).map(wording).filter(Boolean);
}

function writtenApproval(sentence: string) {
  const approval =
    /(?:accord|avenant|autorisation|validation|acceptation|consentement|devis)\b.{0,48} écrit|\b(?:par écrit|un écrit)\b/u;
  const extra =
    /supplémentaire|additionnel|hors (?:du |le )?(?:forfait|périmètre|contrat)|excédant|exclu|distinct|dépassement|au-delà|(?:non|pas) (?:compris|inclu|prévu)|dépassant le périmètre/u;
  return approval.test(sentence) && extra.test(sentence);
}

function conditionalDelivery(sentence: string) {
  // A payment or acceptance contingent on delivery is not itself a
  // condition on when the provider must deliver.
  const delivery =
    /(?:^|, )(?:la |une )?(?:livraison|remise)\b|\b(?:date|délai|calendrier) de (?:livraison|remise)\b|\b(?:remet(?:tra)?|livre(?:ra)?)\b|livrables? (?:sera|seront) (?:remis|livré)/u;
  const condition =
    /sous réserve|à (?:la )?condition|(?:conditionné|subordonné|soumis)\p{L}* (?:à|au)\s/u;
  return delivery.test(sentence) && condition.test(sentence);
}

function contractEnd(sentence: string) {
  const end =
    /\b(?:contrat|convention)\b.{0,40}\b(?:prend(?:ra)? fin|s'achève|s'achèvera|expire|expirera|cessera de produire|(?:est|sera) (?:résilié|résolu))|(?:met|mettra) fin (?:au contrat|à la convention)/u;
  // An empty date field by itself does not specify a termination event.
  return (
    end.test(sentence) &&
    !/(?:prend(?:ra)? fin|s'achève|s'achèvera|expire|expirera)(?: le| au)?\s*:?\s*\[à compléter\]$/u.test(
      sentence,
    )
  );
}

function penalty(sentence: string) {
  return (
    /pénalités?/u.test(sentence) &&
    /\b(?:devra|doit|paiera|versera|entraîne|s'appliqu|applicable|exigible|redevable|encourt|dues?\b)|\d\s*(?:%|€|euros?\b|eur\b)/u.test(
      sentence,
    )
  );
}

// Target recurring additions to service contracts. Check the actual
// sentence against the form or its cited page, not a keyword anywhere in the
// file. A paraphrase which cannot be matched needs review, never automatic deletion.
export function commitmentIssues(
  body: string,
  references: PieceReference[],
  { sheet, pages }: ServiceContractEvidence,
) {
  const declared = new Set(fieldValues(sheet).flatMap(statements));
  const byPage = new Map(
    pages
      .filter((p) => p.id && p.text.trim())
      .map((p) => [p.id + ":" + p.page, new Set(statements(p.text))]),
  );
  const targets: string[][] = [];
  // Hide citation punctuation (in particular ".pdf" and "p.") before
  // splitting sentences, retaining an index for each genuine reference.
  const prose = splitPieceCitations(
    body.replace(/[\u0000\u0001]/gu, " "),
    references,
  )
    .map(({ text, citation }) => {
      if (!citation?.reference || citation.reason) return text;
      const { id } = citation.reference;
      targets.push(citationPages(citation).map((page) => id + ":" + page));
      return "\u0000" + (targets.length - 1) + "\u0001";
    })
    .join("")
    .replace(/\u0001\s*;\s*\u0000/gu, "\u0001 \u0000")
    // A reference placed after a full stop at the end of the line is
    // attached only to the sentence immediately before it.
    .replace(
      /\.([ \t]*\[?\u0000\d+\u0001(?: +\u0000\d+\u0001)*\]?)[ \t]*$/gmu,
      "$1.",
    );
  const issues = new Set<string>();
  for (const fragment of prose.split(boundary)) {
    const cited: string[] = [];
    const sentence = wording(
      fragment
        .replace(/\u0000(\d+)\u0001/gu, (_, i) => {
          for (const key of targets[Number(i)]) cited.push(key);
          return "";
        })
        .replace(/\[\s*\]/gu, ""),
    );
    if (
      declared.has(sentence) ||
      cited.some((key) => byPage.get(key)?.has(sentence))
    )
      continue;
    // A heading with an empty value is not a promise. A trailing placeholder
    // after an actual undertaking does not excuse the rest of the sentence.
    if (
      /(?:reste(?:nt)?|est|sont|:) à (?:confirmer|négocier|définir|préciser|valider)$/u.test(
        sentence,
      ) ||
      (/^(?:l')?accord écrit (?:pour|sur) .{0,80} \[à compléter\]$/u.test(
        sentence,
      ) &&
        !/\b(?:est|sera|doit|requis|nécessaire|obligatoire)\b/u.test(sentence))
    )
      continue;
    // An exception can add a new condition even in an otherwise negative clause.
    if (
      /sauf accord (?:ultérieur )?exprès/u.test(sentence) &&
      /inclu|compris|option|exclu/u.test(sentence)
    )
      issues.add("l’accord exprès pour modifier le périmètre");
    // Excluding a service from the price does not negate an approval
    // requirement imposed elsewhere in the same sentence.
    const negated = sentence.replace(
      /\b(?:n'est|ne sont) pas (?:compris|inclu|prévu)\p{L}*/gu,
      "",
    );
    if (
      /^(?:aucune? (?:clause|obligation|accord|date|pénalité)|pas d[e']|sans (?:accord|obligation))|\bn'(?:est|ont|impose|a) (?:été )?pas\b|\bne (?:sont|sera|requiert|suppose) pas\b/u.test(
        negated,
      )
    )
      continue;
    const binding =
      /\b(?:conviennent|convenue?s?|engag\p{L}*|tenue?s?|devr\w*|doit|doivent|obligations?|garanti\w*|respect\w*|gard\w*|assur\w*|demeur\w*|soumis\w*|impos\p{L}*|exig\p{L}*)\b|(?:sont|est|seront|sera) (?:strictement )?confidentiel/u;
    const confidential =
      /confidenti(?:alité|el)|non-divulgation/u.test(sentence) &&
      binding.test(sentence);
    if (confidential) issues.add("l’obligation de confidentialité");
    if (writtenApproval(sentence))
      issues.add("l’accord écrit pour les prestations supplémentaires");
    if (conditionalDelivery(sentence))
      issues.add("la réserve sur la date de remise");
    if (contractEnd(sentence)) issues.add("la condition de fin du contrat");
    if (penalty(sentence)) issues.add("la pénalité");
  }
  return [...issues];
}
