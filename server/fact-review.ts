import type { ChatBlock } from "../shared/chat-review";
import { citationPages, splitPieceCitations } from "../shared/citations";
import { datesOf } from "../shared/litigation-analysis";
import type { PieceReference } from "../src/types";
import type { QuotePage } from "./quote-review";

// Only the reviewed field values count. A section title, example, prior
// assistant answer or withdrawn field cannot substantiate a commitment.
export function fieldValues(sheet: string): string[] {
  const prefix = "Fiche (JSON) : ";
  const line = sheet.split("\n").find((s) => s.startsWith(prefix));
  if (!line) return [];
  try {
    const fields = JSON.parse(line.slice(prefix.length));
    if (!fields || typeof fields !== "object" || Array.isArray(fields))
      return [];
    return Object.values(fields).filter(
      (v): v is string => typeof v === "string",
    );
  } catch {
    return [];
  }
}

// A question or an explicit reservation is neither a new assertion in the
// answer nor confirmation in the input. Keep unrelated sentences independent.
function statements(text: string) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[*_\x60]/gu, "")
    .split(/(?<=[.!?;])\s+|[\r\n]+/u)
    .map((s) => s.replace(/\s+/gu, " ").trim())
    .filter(
      (s) =>
        s &&
        !s.endsWith("?") &&
        !/\bsi |(?:ne |n['’])(?:suffit|permet|prouve|démontre|confirme|établit|peut) (?:pas |plus |guère |à |de |d['’]|que )|(?:à vérifier|à confirmer|sous réserve|sans preuve)/u.test(
          s,
        ),
    );
}

// Restrict "avoir" to positive declarations. "Nie avoir transmis" and
// "indique ne pas avoir transmis" must not substantiate a delivery.
const activeDelivery =
  /\b(?:a|ont|avons|(?:indique|déclare|confirme|précise|affirme|atteste)(?:nt)? avoir) (?:déjà )?(communiqué|transmis|envoyé|adressé|reçu) (?:le |la |les |l['’])(?:dit )?(prérapport|rapport|mission|document|pièce|annexe)s?(?!\p{L})/gu;

// Do not use the communication of an estimate to infer that a report was
// delivered. Even for the same kind of document, dispatch differs from receipt.
function deliveries(text: string) {
  const events = new Set<string>();
  const add = (item: string, action: string) =>
    events.add(
      item +
        (action === "reçu" || action === "réception" ? ":received" : ":sent"),
    );
  const passive =
    /(?<!\p{L})(prérapport|rapport|mission|document|pièce|annexe)s?(?: ?[:,–—-])? (?:a |ont |est |sont )?(?:déjà )?(?:été )?(communiqué|transmis|envoyé|adressé|reçu)e?s?(?!\p{L})/gu;
  for (const [, item, action] of text.matchAll(passive)) add(item, action);
  for (const [, action, item] of text.matchAll(activeDelivery))
    add(item, action);
  // Require an assertion, not a mere reference to "la preuve de l’envoi".
  const nominal =
    /(?:^|(?<!\p{L})(?:consigne|atteste|confirme|établit|mentionne|relate) )(?:la |l['’])?(transmission|communication|envoi|réception) (?:du |de la |de l['’]|des )(prérapport|rapport|mission|document|pièce|annexe)s?(?!\p{L})/gu;
  for (const match of text.matchAll(nominal)) {
    // "La réception du rapport reste sans confirmation" is a reservation.
    // Restrict it to this clause, not to an earlier affirmative dispatch.
    const start = match.index + match[0].length;
    const tail = text.slice(start, start + 200).split(/[,;]/u, 1)[0];
    if (
      /n['’](?:est|a) (?:pas|plus|jamais)|ne peut être|(?:est|reste|demeure) (?:contest|incertain|non |sans (?:confirmation|justificatif))|doit être (?:confirm|vérifi)/u.test(
        tail,
      )
    )
      continue;
    add(match[2], match[1]);
  }
  return events;
}

// The date in "le prérapport du 16 décembre" identifies the document.
function withoutTitleDate(text: string) {
  return text.replace(
    /(?<!\p{L})(prérapport|rapport|mission|document|pièce|annexe) du (?:\d{4}-\d\d-\d\d|\d{1,2}(?:er)?[ ./-](?:\d{1,2}|\p{L}{3,9})[ ./-]\d{4})\b/giu,
    "$1",
  );
}

// Never pair a delivery with a date found elsewhere on the page.
function datedDeliveries(text: string) {
  const keys = new Set<string>();
  for (const statement of statements(text).map(withoutTitleDate)) {
    const events = deliveries(statement);
    if (!events.size) continue;
    const dates = datesOf(statement);
    if (dates.length === 1)
      for (const event of events) keys.add(event + ":" + dates[0]);
  }
  return keys;
}

// Only skip a short piece status. A new list item or another statement
// must break the link to the previous title.
function afterStatus(text: string) {
  return text
    .replace(/[*_]/gu, "")
    .replace(/[^\S\r\n]+/gu, " ")
    .replace(
      /^ ?[.,:]? ?(?:(?:citée?(?:, | mais ))?(?:non annexée?|non jointe?|citée?) ?[.;] ?)?/iu,
      "",
    );
}

// Resolve a pronoun only in the continuation of the title. These normalized
// fragments are used for matching only, never for display or transfer.
function afterTitle(previous: string, next: string) {
  const title = withoutTitleDate(
    previous.replace(/[*_]/gu, "").trimEnd().toLowerCase(),
  ).replace(/(?:,? (?:citée?|non annexée?|non jointe?)){1,2}$/u, "");
  const item = title.match(
    /(?<!\p{L})(prérapport|rapport|mission|document|pièce|annexe)$/u,
  )?.[1];
  if (!item) return next;
  const continuation = afterStatus(next);
  const direct = continuation.match(
    /^(?:le |notre )?cabinet (?:indique |confirme |déclare |précise )?l['’](?:a|avoir) (transmis|communiqué|envoyé|adressé|reçu)(?!\p{L})/iu,
  );
  if (direct)
    return item + " " + direct[1] + continuation.slice(direct[0].length);
  const possessive = continuation.match(
    /^(?:de |(?:le |ce )?bordereau(?:, (?:cité(?: mais )?)?(?:non annexé|non joint),)? (?:consigne|atteste|confirme|mentionne) )?(?:sa |son )(transmission|communication|envoi|réception)(?!\p{L})/iu,
  );
  if (possessive)
    return (
      possessive[1] + " du " + item + continuation.slice(possessive[0].length)
    );
  const active = title.match(activeDelivery)?.at(-1);
  return (active && title.endsWith(active) ? active : item) + next;
}

// A leading reference can also support "Bordereau [B] : il consigne …".
// Never apply it to a separate declaration by the cabinet.
function sourceStatement(title: string, following: string) {
  if (
    !/\bbordereau(?: (?:de transmission|d['’]envoi))?$/iu.test(
      title.replace(/[*_]/gu, "").trimEnd(),
    )
  )
    return "";
  const first = afterStatus(following).split(/(?<=[.!?;])\s+|[\r\n]+/u, 1)[0];
  return /^(?:il )?(?:consigne|atteste|confirme|établit|mentionne|relate) /iu.test(
    first,
  )
    ? first
    : "";
}

// A declaration in the form may justify the wording but cannot turn the
// referenced document into a receipt. Only look at the cited, reviewed pages.
export function hasUnverifiedDeliveryCitation(
  text: string,
  refs: PieceReference[],
  pages: QuotePage[],
) {
  if (!refs.length || !text.includes("[")) return false;
  const byPage = new Map(pages.map((p) => [p.id + "#" + p.page, p]));
  const cache = new Map<QuotePage, Set<string>>();
  const cited: string[] = [];
  let preceding = "";
  function unsupported(following = "") {
    if (!cited.length) return false;
    const claim =
      preceding
        .trimEnd()
        .split(/(?<=[.!?])\s+|[\r\n]+/u)
        .at(-1) ?? "";
    if (/^[^\S\r\n]*\?/u.test(following)) return false;
    const linked = sourceStatement(claim, following);
    for (const event of datedDeliveries(claim + "\n" + linked)) {
      if (
        !cited.some((key) => {
          const page = byPage.get(key);
          if (!page) return false;
          const events = cache.get(page) ?? datedDeliveries(page.text);
          cache.set(page, events);
          return events.has(event);
        })
      )
        return true;
    }
    return false;
  }
  for (const { text: part, citation } of splitPieceCitations(text, refs)) {
    if (citation) {
      if (citation.reason || !citation.reference) continue;
      const { id } = citation.reference;
      for (const number of citationPages(citation))
        cited.push(id + "#" + number);
      continue;
    }
    // Consecutive references, including [A, p. 1 ; B, bloc 2], support
    // the same statement. A new sentence starts a new group.
    if (/^[ \t\[\];,()]*(?:et[ \t]*)?$/iu.test(part)) continue;
    if (unsupported(part)) return true;
    preceding = cited.length ? afterTitle(preceding, part) : part;
    cited.length = 0;
  }
  return unsupported();
}

// These are prompts for human review, never a decision on proof or a rewrite.
// Compare the proposed wording to what survived the preview, not to an
// earlier assistant's paraphrase, template instructions or filenames.
export function factReminders(content: string, reviewed: ChatBlock[]) {
  const parts = statements(content);
  const text = parts.join("\n");
  const plural =
    /\b(?:nos|vos|les|ces|des|plusieurs|deux|trois|\d+) relevés(?!\p{L})/u;
  const ours = /\b(?:notre relevé|nos (?:\w+ )?relevés)(?!\p{L})/u;
  const theirs = /\b(?:votre relevé|vos (?:\w+ )?relevés)(?!\p{L})/u;
  const due =
    /\b(?:solde|montant|facture|somme)(?: de (?:cette|la) facture)?(?: de \d[\d .,]{0,20} ?(?:€|euros?|eur)(?: ttc| ht)?)? (?:est |demeure )?(?:restant |reste )?(?:dû|due|exigible)(?!\p{L})/u;
  const events = new Set(parts.flatMap((part) => [...deliveries(part)]));
  const bank = plural.test(text) || ours.test(text) || theirs.test(text);
  const payable = due.test(text);
  if (!events.size && !bank && !payable) return [];

  const facts = reviewed
    .flatMap((block) => {
      if (block.role === "user") return [block.text];
      if (block.role !== "context") return [];
      if (block.id === "workflow") return fieldValues(block.text);
      if (block.id.startsWith("piece-"))
        return [block.text.replace(/^\[Pièce : [^\n]*\]\n/u, "")];
      if (block.id === "editor") return [block.text];
      return [];
    })
    .flatMap(statements);
  const mentions = (pattern: RegExp) =>
    facts.some((fact) => pattern.test(fact));
  const reminders: string[] = [];
  if (
    events.size &&
    mentions(
      /(?:\bdéjà|(?:prérapport|rapport|mission|document|pièce|annexe)s? (?:est|sont)) connue?s?\b/u,
    )
  ) {
    for (const fact of facts) {
      for (const event of deliveries(fact)) events.delete(event);
    }
    if (events.size)
      reminders.push(
        "Vérifiez la communication de chaque pièce. La mention « déjà connu » ne suffit pas à établir un envoi ou une réception.",
      );
  }
  // Several statements can substantiate a count without naming the holder.
  if (
    bank &&
    (mentions(plural) ||
      mentions(/\b(?:un|le|ce|notre|votre) (?:seul )?relevé(?!\p{L})/u)) &&
    mentions(
      /\b(?:bancaire|compte|facture|virement|encaissement|règlement|paiement)s?\b/u,
    ) &&
    [plural, ours, theirs].some((claim) => claim.test(text) && !mentions(claim))
  )
    reminders.push(
      "Vérifiez le nombre de relevés et le titulaire du compte. Si ces précisions manquent, indiquez simplement le règlement constaté.",
    );
  if (
    payable &&
    mentions(/\bfacture\b/u) &&
    mentions(/\b(?:encaissement|règlement|virement|paiement)\b/u) &&
    !mentions(due)
  )
    reminders.push(
      "Vérifiez l’exigibilité de la somme avant de la présenter comme due. Si seul le calcul est établi, indiquez le solde de la facture.",
    );
  return reminders;
}
