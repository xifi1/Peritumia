import { classifySources, documentWordLimit } from "../shared/response-review";
import type { ChatBlock } from "../shared/chat-review";
import { factReminders, hasUnverifiedDeliveryCitation } from "./fact-review";
import { searchFailures, type SearchFailure } from "./search-failures";
import { splitPieceCitations } from "../shared/citations";
import {
  commitmentIssues,
  type ServiceContractEvidence,
} from "./contract-commitments";
import { documentWordCount } from "./document-length";
import type { Message, PieceReference, Source } from "../src/types";
import {
  normalizeQuote as norm,
  reviewQuotes,
  type QuotePage,
} from "./quote-review";
export { quoteIssues, type QuotePage } from "./quote-review";

// Surface the exact sentence instead of trying to decide which legal
// interpretation is right. Only read passages that survived the review.
function proofReminder(
  text: string,
  refs: PieceReference[],
  pages: QuotePage[],
) {
  const answer = norm(text).toLowerCase();
  if (
    !/\b(?:retard|préjudice|dommage)\b/u.test(answer) ||
    !/(?:motifs?|dispositif|prouv|preuve|démontr|établi)/u.test(answer)
  )
    return;
  for (const page of pages) {
    const ref = refs.find(
      (r) => r.id === page.id && r.pages.includes(page.page),
    );
    if (!ref || /[\[\]<>\n`]|https?:/i.test(ref.name)) continue;
    for (const part of page.text.split(/(?<=[.!?])\s+|[\r\n]+/u)) {
      const sentence = part.trim();
      if (
        sentence.length > 300 ||
        !/^(?:le|un) (?:retard|préjudice|dommage)\b/iu.test(sentence) ||
        !/\b(?:n[’']est (?:donc )?pas|demeure non) (?:démontré|établi|prouvé|justifié|examiné)/iu.test(
          sentence,
        )
      )
        continue;
      if (
        answer.includes(
          norm(sentence)
            .toLowerCase()
            .replace(/[.!?]$/, ""),
        ) ||
        /[\[\]<>\r\n`]|https?:/i.test(sentence)
      )
        continue;
      return (
        "Vérifiez sur quoi porte le défaut de preuve avant de reprendre cette réponse. La pièce indique « " +
        sentence.replace(/[\\*_~|]/g, "\\$&") +
        " » [" +
        ref.name +
        ", " +
        (page.block ? "bloc " : "p. ") +
        page.page +
        "]. Distinguez le fait allégué du préjudice invoqué."
      );
    }
  }
}
export function reviewNotices(
  text: string,
  refs: PieceReference[],
  pages: QuotePage[],
  sources: Source[],
  options: {
    question?: string;
    // Keep source and quotation checks on the full reply, including comments.
    documentBody?: string;
    research: boolean;
    failed: boolean | ReadonlySet<SearchFailure>;
    attempted: boolean;
    legal: boolean;
  },
) {
  const warnings: string[] = [];
  if (
    pages.some((p) => p.text.trim()) &&
    /(?:calcul|chiffr|solde|reste.t.il à régler|moins.disant|écart|coût|jours? ouvr)/iu.test(
      options.question ?? "",
    ) &&
    /\d/.test(text)
  )
    warnings.push(
      "Les chiffres de cette réponse libre proviennent du modèle. Pour recalculer une facture, des forfaits, deux devis ou un planning interne, utilisez « Contrôle sur pièces » en mode direct.",
    );
  const proof = proofReminder(text, refs, pages);
  if (proof) warnings.push(proof);
  if (hasUnverifiedDeliveryCitation(options.documentBody ?? text, refs, pages))
    warnings.push(
      "Vérifiez la preuve d’envoi ou de réception. Le contrôle n’a pas retrouvé cette transmission à la date indiquée dans le passage cité. Si seul le cabinet la déclare, placez le renvoi après le titre de la pièce et mentionnez la transmission dans une phrase séparée, sans renvoi.",
    );
  const { missing, shortened } = reviewQuotes(text, refs, pages);
  if (missing.length)
    warnings.push(
      "Citation littérale non retrouvée dans l’extrait cité. Vérifiez le texte original avant toute reprise. " +
        missing.slice(0, 4).join(" "),
    );
  if (shortened.length)
    warnings.push(
      "Citation abrégée. Vérifiez dans la pièce que la coupure ne change pas le sens du passage. " +
        shortened.slice(0, 4).join(" "),
    );
  if (classifySources(text, sources).unseen.length)
    warnings.push(
      "Au moins un lien juridique de la réponse ne figure pas dans les sources obtenues. Vérifiez-le sur le site officiel.",
    );
  if (options.failed && (options.failed === true || options.failed.size)) {
    warnings.push(
      "Une recherche complémentaire a échoué. Les résultats peuvent être incomplets.",
    );
    if (options.failed !== true)
      for (const reason of options.failed)
        warnings.push(searchFailures[reason]);
  } else if (!sources.length) {
    if (options.attempted)
      warnings.push(
        "La recherche n’a fourni aucun lien juridique consultable. Vérifiez les références.",
      );
    else if (
      options.legal ||
      /\b(?:LEGIARTI\d+|JURITEXT\d+|article\s+(?:[LRD][. -]*\d|\d[\d-]*\s+(?:du code|de la loi|du décret))|pourvoi\s+n)/i.test(
        text,
      )
    )
      warnings.push(
        options.research
          ? "Aucune source juridique consultée. Vérifiez les références."
          : "Recherche complémentaire désactivée pour cet envoi. Vérifiez les références juridiques.",
      );
  }
  return warnings.map((s) => "\n\n> " + s).join("");
}

type DraftChecks = {
  wordLimit?: number;
  serviceContract?: ServiceContractEvidence;
};
type ReviewedAnswer = Pick<
  Message,
  "content" | "notices" | "documentStage" | "documentRetry"
>;

function draftChecks(
  text: string,
  references: PieceReference[],
  checks: DraftChecks,
) {
  const issues: string[] = [];
  const corrections: string[] = [];
  if (checks.wordLimit !== undefined) {
    const words = documentWordCount(text);
    if (words > checks.wordLimit) {
      issues.push(
        `Le projet contient ${words} mots pour un maximum de ${checks.wordLimit}, titres et renvois compris. Le texte est conservé en entier.`,
      );
      corrections.push(
        `Raccourcis le projet à ${checks.wordLimit} mots maximum, titres et renvois compris. Conserve les faits, les calculs, les réserves et les références utiles.`,
      );
    }
  }
  if (checks.serviceContract) {
    const terms = commitmentIssues(text, references, checks.serviceContract);
    if (terms.length) {
      const subject = new Intl.ListFormat("fr").format(terms);
      issues.push(
        `Le contrôle n’a trouvé aucun appui explicite pour ${subject} dans la fiche ou le passage cité. Vérifiez les sources avant de retenir ces conditions.`,
      );
      corrections.push(
        `Pour ${subject}, reprends seulement les conditions explicitement établies, dans les termes exacts de la fiche ou de la pièce citée. À défaut, laisse le point à confirmer et place les propositions hors du projet.`,
      );
    }
  }
  return {
    issues,
    documentRetry: corrections.length
      ? [
          "Rédige une nouvelle version complète du document.",
          ...corrections,
        ].join(" ")
      : undefined,
  };
}

// Only an explicitly delimited draft can move to Word. Never guess where a
// signature, substantive reservation or reviewer comment starts or ends.
export function documentAnswer(
  raw: string,
  references: PieceReference[],
  truncated: boolean,
  checks: DraftChecks = {},
): ReviewedAnswer {
  const invalid = (notices: string) => ({
    documentStage: "invalid" as const,
    content: raw,
    notices,
  });
  if (truncated)
    return invalid(
      "Le projet est incomplet. Demandez une nouvelle version intégrale avant l’ouverture dans Word.",
    );
  const markers = [...raw.matchAll(/<<<(?:FIN_)?DOCUMENT>>>/g)];
  const [start, end] = markers;
  if (
    markers.length === 2 &&
    start[0] === "<<<DOCUMENT>>>" &&
    end[0] === "<<<FIN_DOCUMENT>>>"
  ) {
    const before = raw.slice(0, start.index);
    const body = raw.slice(start.index + start[0].length, end.index);
    const after = raw.slice(end.index + end[0].length);
    if (
      /(?:^|\n)[ \t]*$/.test(before) &&
      /^[ \t]*(?:\r?\n|$)/.test(after) &&
      /^[ \t]*\r?\n/.test(body) &&
      /\n[ \t]*$/.test(body) &&
      body.trim()
    ) {
      if (
        splitPieceCitations(body, references).some(
          (part) => part.citation?.reason,
        )
      )
        return invalid(
          "Le projet cite une pièce ou un passage introuvable. Vérifiez les renvois et demandez une version corrigée avant l’ouverture dans Word.",
        );
      const { issues, documentRetry } = draftChecks(
        body.trim(),
        references,
        checks,
      );
      const notices = [...issues, before.trim(), after.trim()]
        .filter(Boolean)
        .join("\n\n");
      return {
        documentStage: issues.length ? "invalid" : "draft",
        content: body.trim(),
        ...(documentRetry && { documentRetry }),
        ...(notices && { notices }),
      };
    }
  }
  return invalid(
    "Impossible de distinguer le projet des commentaires. Demandez à l’assistant de rédiger à nouveau le document complet avant de l’ouvrir dans Word.",
  );
}

// A long plan remains usable. Offer a separate, editable follow-up without
// modifying the response, approving the plan or sending a second request.
function planAnswer(
  content: string,
  reviewed: ChatBlock[],
  truncated: boolean,
): ReviewedAnswer {
  const plan = { content, documentStage: "plan" as const };
  if (truncated) return plan;
  const limit = documentWordLimit(
    reviewed.filter((b) => b.role === "user").map((b) => b.text),
    "plan",
  );
  if (!limit) return plan;
  const words = documentWordCount(content);
  if (words <= limit) return plan;
  return {
    ...plan,
    notices: `Le plan contient ${words} mots pour une cible de ${limit} mots au plus, titres et renvois compris. Vous pouvez le raccourcir ou le valider tel quel.`,
    documentRetry: `Limite le plan à ${limit} mots, titres et renvois compris. Regroupe les rubriques proches et supprime les répétitions. Conserve les références, les réserves et les informations de diffusion. Attends ma validation avant de rédiger.`,
  };
}

// Only content is copied, sent as history or transferred to Word. Keep notices
// separate at creation, never by guessing which lines of a reply to remove.
export function answerText(
  content: string,
  options: {
    editor: boolean;
    reviewed?: ChatBlock[];
    document?: DraftChecks & {
      stage: "plan" | "draft";
      references: PieceReference[];
    };
    partial?: boolean;
    unreadImage?: boolean;
    truncated?: boolean;
    onlineUnavailable?: boolean;
    localWarning?: string;
    review?: string | ((body: string) => string);
  },
): ReviewedAnswer {
  const document = options.editor ? undefined : options.document;
  const result: ReviewedAnswer =
    document?.stage === "draft"
      ? documentAnswer(
          content,
          document.references,
          !!options.truncated,
          document,
        )
      : document?.stage === "plan"
        ? planAnswer(content, options.reviewed ?? [], !!options.truncated)
        : { content };
  const notices = [
    options.partial &&
      (options.unreadImage
        ? "> Analyse partielle. Certaines pages contiennent des images non lues. Vérifiez le PDF et relancez l’OCR."
        : "> Analyse partielle. Seuls les extraits retenus ont été transmis."),
    result.notices,
    ...(options.reviewed
      ? factReminders(result.content, options.reviewed).map((s) => "> " + s)
      : []),
    options.truncated &&
      "**Réponse interrompue par la limite du modèle. Demandez une continuation avant de l’utiliser.**",
    options.onlineUnavailable &&
      "*Openlegi était indisponible pour cette demande.*",
    options.localWarning && "*" + options.localWarning + "*",
    (typeof options.review === "function"
      ? options.review(result.content)
      : options.review
    )?.trim(),
  ]
    .filter(Boolean)
    .join("\n\n");
  return notices ? { ...result, notices } : result;
}
