import { useRef, useState, type ReactNode } from "react";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { focusRow } from "./components";
import { api } from "./api";
import type { Piece, Draft, Source } from "./types";
import { documentText } from "./DocumentText";
import { Precedents } from "./Precedents";
import { ScheduledResearch } from "./ResearchInbox";
import { JudilibreReference, JudilibreWatch } from "./JudilibreWatch";
import {
  auditReferences,
  compareCitation,
  decisionText,
  type LegalRef,
  type CheckResult,
} from "../shared/citation-audit";
import { plain } from "../shared/litigation-analysis";
import type { PiecePassage } from "../shared/matter-notes";
import {
  legiReference,
  type LegiArticle,
  type LegiStatus,
  type LegiSummary,
} from "../shared/legi";

import type { JudilibreDecision } from "../shared/judilibre";

type Props = {
  onAttach?: (decision: JudilibreDecision) => void;
  matterId: string;
  pieces: Piece[];
  drafts: Draft[];
  sourceLink: (id: string, passage?: PiecePassage) => ReactNode;
};
type Finding = { ref: LegalRef; result: CheckResult; article?: LegiArticle };
const unavailable = (detail: string): CheckResult => ({
  status: "Non vérifiable",
  detail,
});
export async function checkArticle(
  ref: LegalRef,
  at: string,
): Promise<Finding> {
  try {
    let id = ref.query;
    if (!id.startsWith("LEGIARTI")) {
      if (!ref.code)
        return {
          ref,
          result: unavailable("Le code n’est pas précisé ou reconnu."),
        };
      const titles = await api<{
        items: { title: string; id: string; nature: string }[];
      }>("/legi/texts?query=" + encodeURIComponent(ref.code));
      const matches = titles.items.filter(
        (t) => t.nature === "CODE" && plain(t.title) === plain(ref.code!),
      );
      if (matches.length !== 1)
        return {
          ref,
          result: unavailable("Code absent ou ambigu dans le corpus."),
        };
      const search = await api<{ items: LegiSummary[] }>("/legi/search", {
        textId: matches[0].id,
        query: id,
        at,
        nature: "CODE",
        limit: 2,
      });
      if (search.items.length !== 1)
        return {
          ref,
          result: unavailable("Aucune version unique retrouvée à cette date."),
        };
      id = search.items[0].id;
    }
    const article = await api<LegiArticle>("/legi/articles/" + id);
    const check = compareCitation(ref, article.content, "article");
    const result =
      at < article.start || at >= article.end
        ? {
            ...check,
            status: "Divergence" as const,
            detail:
              "La version citée ne couvre pas la date choisie. " + check.detail,
          }
        : check;
    return { ref, result, article };
  } catch (e) {
    return { ref, result: unavailable((e as Error).message) };
  }
}

function Result({ value }: { value: CheckResult }) {
  return (
    <div>
      <strong className={value.status === "Divergence" ? "case-warning" : ""}>
        {value.status}
      </strong>{" "}
      · {value.detail}
      {value.zone && <p>Section · {value.zone}</p>}
      {value.excerpt && (
        <blockquote className="note-quote">{value.excerpt}</blockquote>
      )}
    </div>
  );
}

export function DecisionReview({
  refItem,
  matterId,
  pieces,
  sourceLink,
}: Pick<Props, "matterId" | "pieces" | "sourceLink"> & { refItem: LegalRef }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [local, setLocal] = useState("");
  const [remote, setRemote] = useState<{
    result: CheckResult;
    text: string;
    sources: Source[];
    identifiers: string[];
    requested: string;
  }>();
  const ref = refItem;
  const direct = /^(JURITEXT|CETATEXT)\d{12}$/.test(ref.query);
  const external =
    (ref.kind === "code" && ref.code) ||
    ref.kind === "judicial" ||
    ref.kind === "administrative";
  async function search(identifier?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setRemote(undefined);
    try {
      const data = await api<{ text: string; sources?: Source[] }>(
        "/matters/" + matterId + "/citation-lookup",
        {
          kind: ref.kind,
          query: identifier ?? ref.query,
          code: ref.code,
          consent: true,
        },
      );
      setRemote({
        result: compareCitation(
          ref,
          data.text,
          direct || identifier ? "decision" : "search",
        ),
        text: decisionText(data.text).text,
        sources: data.sources ?? [],
        requested: identifier ?? ref.query,
        identifiers:
          identifier || direct || ref.kind === "code"
            ? []
            : [
                ...new Set(
                  data.text.match(/(?:JURITEXT|CETATEXT)\d{12}(?!\d)/g) ?? [],
                ),
              ].slice(0, 8),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const piece = pieces.find((p) => p.id === local);
  const localResult = piece
    ? compareCitation(ref, piece.pages.map((p) => p.text).join("\n"), "piece")
    : undefined;
  let highlighted: PiecePassage | undefined;
  if (piece && localResult?.offset !== undefined) {
    let offset = localResult.offset;
    for (const page of piece.pages) {
      if (offset < page.text.length) {
        highlighted = {
          kind: "piece",
          page: page.number,
          pieceId: piece.id,
          offset,
          quote: page.text.slice(
            offset,
            offset + (localResult.end! - localResult.offset),
          ),
        };
        break;
      }
      offset -= page.text.length + 1;
    }
  }
  return (
    <>
      {!!pieces.length && (
        <label>
          Confronter à une pièce du dossier
          <select value={local} onChange={(e) => setLocal(e.target.value)}>
            <option value="">Choisir une source</option>
            {pieces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label || p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {piece && localResult && (
        <>
          <Result value={localResult} />
          {sourceLink(piece.id, highlighted)}
        </>
      )}
      {external && (
        <div className="case-openlegi">
          <small>
            Seule la référence «{" "}
            {[ref.query, ref.code].filter(Boolean).join(" · ")} » sera envoyée
            au serveur Openlegi configuré.
          </small>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => void search()}
          >
            {busy
              ? "Consultation…"
              : direct
                ? "Consulter cette décision via Openlegi"
                : "Rechercher cette référence via Openlegi"}
          </button>
          {error && (
            <p role="alert" tabIndex={-1} ref={focusRow}>
              {error}
            </p>
          )}
          {remote && (
            <>
              <strong role="status" tabIndex={-1} ref={focusRow}>
                Réponse pour {remote.requested}
              </strong>
              <Result value={remote.result} />
              {remote.identifiers.map((identifier) => (
                <button
                  type="button"
                  className="text-button"
                  key={identifier}
                  disabled={busy}
                  onClick={() => void search(identifier)}
                >
                  Consulter {identifier} via Openlegi
                </button>
              ))}
              {remote.sources.map((s) => (
                <a
                  key={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  href={s.url}
                >
                  {s.title}
                </a>
              ))}
              <details>
                <summary>Texte renvoyé par Openlegi</summary>
                <p>{remote.text}</p>
              </details>
            </>
          )}
        </div>
      )}
    </>
  );
}

export default function CitationAudit({
  onAttach,
  matterId,
  pieces,
  drafts,
  sourceLink,
}: Props) {
  const [id, select] = useState(""),
    [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [rows, setRows] = useState<Finding[]>();
  const [limit, setLimit] = useState(8);
  const [revision, setRevision] = useState("");
  const [run, setRun] = useState(0);
  const piece = pieces.find((p) => p.id === id);
  const draft = drafts.find((d) => d.id === id);
  const current = draft?.updatedAt || piece?.contentHash || piece?.id || "";
  const source = useRef<HTMLSelectElement>(null);
  useResumeInput(matterId, (key) => {
    if (key !== "citation-audit") return;
    focusRow(source.current);
    return true;
  });
  const criteria = useInputDraft(
    "citation-audit",
    matterId,
    { id, date },
    (saved) => {
      select(
        [...pieces, ...drafts].some((item) => item.id === saved.id)
          ? saved.id
          : "",
      );
      setDate(saved.date);
      setRows(undefined);
      setNotice("");
    },
  );
  async function scan() {
    const pages = piece?.pages ?? [
      { number: 1, text: documentText(draft?.html ?? "") },
    ];
    const refs = auditReferences(pages);
    setBusy(true);
    setNotice("");
    setRows(undefined);
    setLimit(8);
    try {
      let status: LegiStatus | undefined;
      if (refs.some((ref) => ref.kind === "code")) {
        status = await api<LegiStatus>("/legi/status").catch(() => undefined);
        if (status?.ready)
          setNotice(
            "Corpus LEGI exporté le " +
              status.exportDate +
              ". Contrôle au " +
              (date || status.exportDate) +
              ". Vérifiez les évolutions ultérieures sur Légifrance.",
          );
        else
          setNotice(
            "Corpus LEGI indisponible. Vous pouvez confronter les citations à une pièce.",
          );
      }
      const findings: Finding[] = [];
      const lookup = new Map<string, Finding>();
      for (const ref of refs) {
        if (ref.kind !== "code") {
          findings.push({
            ref,
            result: unavailable("Choisissez la source à consulter."),
          });
          continue;
        }
        const key = JSON.stringify([ref.query, ref.code, ref.quote]);
        const known = lookup.get(key);
        if (known) {
          findings.push({ ...known, ref });
          continue;
        }
        const issue = !status?.ready
          ? "Corpus local indisponible."
          : date > status.exportDate
            ? "La date demandée est postérieure à l’export LEGI."
            : lookup.size >= 50
              ? "Limite de 50 contrôles LEGI distincts atteinte."
              : "";
        const finding = issue
          ? { ref, result: unavailable(issue) }
          : await checkArticle(ref, date || status!.exportDate);
        lookup.set(key, finding);
        findings.push(finding);
      }
      setRun((r) => r + 1);
      setRevision(current);
      setRows(findings);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="dossier-citations"
      className="matter-notebook litigation"
      aria-label="Références juridiques"
    >
      <div className="section-heading piece-heading">
        <h2>Références juridiques</h2>
      </div>
      <p>
        Repérez articles, décisions et citations entre guillemets. Contrôlez les
        rapprochements proposés avant de vous y référer. Les consultations sont
        manuelles sauf en cas de veille programmée avec votre accord. Pour
        consigner une relecture avant visa, ouvrez l’historique de la version
        Word.
      </p>
      <div className="litigation-controls">
        <label>
          Écrit à contrôler
          <select
            ref={source}
            disabled={busy}
            value={id}
            onChange={(e) => {
              select(e.target.value);
              setRows(undefined);
              setNotice("");
            }}
          >
            <option value="">Choisir une pièce ou un document</option>
            {!!pieces.length && (
              <optgroup label="Pièces">
                {pieces.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label || p.name}
                  </option>
                ))}
              </optgroup>
            )}
            {!!drafts.length && (
              <optgroup label="Documents enregistrés">
                {drafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label>
          Date LEGI (par défaut, date de l’export)
          <input
            type="date"
            disabled={busy}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setRows(undefined);
              setNotice("");
            }}
          />
        </label>
        <button
          className="secondary"
          disabled={busy || !(piece || draft)}
          onClick={() => void scan()}
        >
          {busy ? "Vérification…" : "Contrôler localement"}
        </button>
      </div>
      {criteria.status}
      {notice && <p>{notice}</p>}
      {rows && revision !== current && (
        <p>L’écrit a changé. Relancez le contrôle.</p>
      )}
      {rows && revision === current && (
        <>
          <p role="status" key={run} tabIndex={-1} ref={focusRow}>
            {rows.length
              ? rows.length +
                (rows.length === 1 ? " élément repéré" : " éléments repérés") +
                (rows.length === 250 ? " · limite d’affichage atteinte" : "")
              : "Aucune référence reconnue. Vérifiez le texte extrait."}
          </p>
          {rows.slice(0, limit).map(({ ref, result, article }, i) => (
            <article className="matter-note case-audit" key={run + "-" + i}>
              <h3
                tabIndex={-1}
                ref={limit > 8 && i === limit - 8 ? focusRow : undefined}
              >
                {ref.kind === "excerpt"
                  ? "Citation sans référence associée"
                  : ref.label}
              </h3>
              {piece &&
                sourceLink(piece.id, {
                  kind: "piece",
                  pieceId: piece.id,
                  offset: ref.offset,
                  page: ref.page,
                  quote: ref.label,
                })}
              {ref.quote && (
                <blockquote className="note-quote">{ref.quote}</blockquote>
              )}
              <Result value={result} />
              {article && (
                <>
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href={article.url}
                  >
                    {legiReference(article)}
                  </a>
                  <details>
                    <summary>Lire la version du corpus</summary>
                    <p>{article.content}</p>
                  </details>
                </>
              )}
              <JudilibreReference
                onAttach={onAttach}
                matterId={matterId}
                reference={ref}
              />
              <DecisionReview
                refItem={ref}
                matterId={matterId}
                pieces={pieces.filter((p) => p.id !== id)}
                sourceLink={sourceLink}
              />
            </article>
          ))}
          {rows.length > limit && (
            <button className="secondary" onClick={() => setLimit(limit + 8)}>
              Afficher d’autres références
            </button>
          )}
        </>
      )}
      <JudilibreWatch key={matterId} onAttach={onAttach} matterId={matterId} />
      <Precedents key={"table-" + matterId} mid={matterId} />
      <ScheduledResearch key={"alerts-" + matterId} mid={matterId} />
    </section>
  );
}
