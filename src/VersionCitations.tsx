import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { focusRow, useFocusReturn } from "./components";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { DecisionReview, checkArticle } from "./CitationAudit";
import { JudilibreReference } from "./JudilibreWatch";
import {
  reviewStates,
  type CitationReport,
  type CitationReview,
} from "../shared/research";
import { compareJudilibreDecision } from "../shared/judilibre-watch";
import type { JudilibreDecision } from "../shared/judilibre";
import type { LegiStatus } from "../shared/legi";
import { auditReferences } from "../shared/citation-audit";
import "./research.css";
function Past({ r }: { r: CitationReview }) {
  return (
    <blockquote>
      <strong>{r.state}</strong> · {r.context} · applicable au {r.date}
      <p>{r.note}</p>
      {r.check && (
        <p>
          {r.check.status} · {r.check.zone} · {r.check.detail}
          <br />
          {r.check.excerpt}
        </p>
      )}
      {r.url && (
        <a target="_blank" rel="noreferrer" href={r.url}>
          {r.decision?.environment === "sandbox" ? "ESSAI · " : ""}
          {r.decision?.title || "Source renseignée"}
        </a>
      )}
      <small>
        {r.reviewer} · {new Date(r.at).toLocaleString("fr-FR")}
      </small>
    </blockquote>
  );
}
type Props = {
  draftId: string;
  versionId: string;
  text: string;
  readOnly: boolean;
  onReserve?: (text: string) => void;
};
type ReviewDraft = Pick<
  ReturnType<typeof useInputDraft>,
  "flush" | "clearSubmitted"
>;
export default function VersionCitations({
  draftId,
  versionId,
  readOnly,
  text,
  onReserve,
}: Props) {
  const [report, setReport] = useState<CitationReport>();
  const reportDetails = useRef<HTMLDetailsElement>(null);
  const activeButton = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState(false),
    [active, setActive] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  const refreshButton = useFocusReturn(busy);
  const path = "/matters/research/checks/" + draftId + "/" + versionId;
  const [count] = useState(() => auditReferences([{ number: 1, text }]).length);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!count) return;
    const ctrl = new AbortController();
    api<CitationReport>(path, undefined, "GET", ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) {
          setReport(data);
          setError("");
          setActive("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBusy(false);
      });
    return () => ctrl.abort();
  }, [path, count, revision]);
  useResumeInput(report?.matterId ?? "", (key) => {
    const item = report?.entries.find(
      (e) => key === `citation:${versionId}:${e.id}:${e.history.length}`,
    );
    if (!item || readOnly || !reportDetails.current) return;
    // Reveal a resumed draft without closing the report when editing ends.
    reportDetails.current.open = true;
    setActive(item.id);
    return true;
  });
  if (!count) return null;
  const entries = report?.entries || [];
  const pending = entries.filter(
    (e) => e.history[0]?.state !== "Appui confirmé",
  );
  async function save(data: unknown, draft: ReviewDraft) {
    setBusy(true);
    setError("");
    try {
      if (!(await draft.flush()))
        throw new Error(
          "Vérifiez votre brouillon avant d’enregistrer le contrôle.",
        );
      const updated = await api<CitationReport>(path, data);
      await draft.clearSubmitted?.();
      const hidden =
        filter &&
        updated.entries.find((e) => e.id === active)?.history[0]?.state ===
          "Appui confirmé";
      focusRow(
        hidden
          ? (reportDetails.current?.querySelector("summary") ?? null)
          : activeButton.current,
      );
      setReport(updated);
      setActive("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="version-tools research-view">
      <h3>Contrôle avant visa</h3>
      {error && (
        <p
          role="alert"
          ref={report || revision ? focusRow : undefined}
          tabIndex={-1}
        >
          {error}
        </p>
      )}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={(event) => {
          refreshButton.current = event.currentTarget;
          setBusy(true);
          setError("");
          refresh((n) => n + 1);
        }}
      >
        Actualiser le rapport
      </button>
      {report && (
        <details ref={reportDetails}>
          <summary>
            Version {report.version} · {pending.length} référence(s) à examiner
            sur {report.count}
          </summary>
          <p>
            Le visa reste une décision distincte. Revoyez l’attribution des
            propos, leur portée et l’état du droit à la date retenue. La
            relecture d’une version antérieure ne vaut jamais confirmation de
            celle-ci.
          </p>
          {count >= 250 && (
            <p>Analyse limitée aux 250 premières références repérées.</p>
          )}
          <label className="research-consent">
            <input
              type="checkbox"
              disabled={busy}
              checked={filter}
              onChange={(e) => setFilter(e.target.checked)}
            />
            Afficher uniquement les points à examiner
          </label>
          {onReserve && pending.length > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() =>
                onReserve(
                  pending
                    .map(
                      (e) =>
                        e.ref.label +
                        " · " +
                        (e.history[0]?.state || "À vérifier"),
                    )
                    .join("\n")
                    .slice(0, 900),
                )
              }
            >
              Transmettre les réserves du rapport
            </button>
          )}
          {(filter ? pending : entries).map((entry) => (
            <article key={entry.id}>
              <strong>
                {entry.ref.label} · {entry.history[0]?.state || "À vérifier"}
              </strong>
              {entry.changed && (
                <small>
                  Nouvelle référence ou passage modifié depuis la version
                  précédente accessible.
                </small>
              )}
              <blockquote>{entry.excerpt}</blockquote>
              {entry.prior && (
                <details>
                  <summary>Avis sur la version précédente</summary>
                  <Past r={entry.prior} />
                </details>
              )}
              {entry.history[0] && <Past r={entry.history[0]} />}
              {entry.history.length > 1 && (
                <details>
                  <summary>Contrôles antérieurs sur cette version</summary>
                  {entry.history.slice(1).map((r, i) => (
                    <Past key={i} r={r} />
                  ))}
                </details>
              )}
              <button
                type="button"
                className="text-button"
                ref={entry.id === active ? activeButton : undefined}
                aria-expanded={entry.id === active}
                disabled={busy}
                onClick={() => setActive(entry.id === active ? "" : entry.id)}
              >
                {entry.id === active ? "Replier" : "Vérifier la portée"}
              </button>
              {active === entry.id && (
                <Review
                  versionId={versionId}
                  mid={report.matterId}
                  entry={entry}
                  readOnly={readOnly}
                  busy={busy}
                  save={save}
                />
              )}
            </article>
          ))}
        </details>
      )}
    </section>
  );
}
function Review({
  versionId,
  mid,
  entry,
  readOnly,
  busy,
  save,
}: {
  versionId: string;
  mid: string;
  entry: CitationReport["entries"][number];
  readOnly: boolean;
  busy: boolean;
  save: (data: unknown, draft: ReviewDraft) => Promise<void>;
}) {
  const ref = entry.ref;
  const [date, setDate] = useState(""),
    [url, setUrl] = useState(""),
    [context, setContext] = useState("À préciser"),
    [note, setNote] = useState(""),
    [state, setState] = useState("À vérifier");
  const [decision, select] = useState<JudilibreDecision>();
  const manualLink = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState("");
  const [comparing, setComparing] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const draft = useInputDraft(
    readOnly
      ? null
      : `citation:${versionId}:${entry.id}:${entry.history.length}`,
    mid,
    { date, url, context, note, state, ...(suggested ? { suggested } : {}) },
    (saved) => {
      setDate(saved.date);
      setUrl(saved.url);
      setSuggested(!!saved.suggested);
      setContext(saved.context);
      setNote(saved.note);
      setState(saved.state);
      select(undefined);
      setResult("");
    },
    { requireLoaded: true },
  );
  const locked = !draft.ready || busy || comparing;
  const check = decision && compareJudilibreDecision(ref, decision);
  // The Judilibre selection and its proof last only for this open review.
  // Never restore its URL as if the user had supplied a verified link.
  const reviewUrl = decision?.url ?? url;
  async function local() {
    if (locked || !date) return;
    setComparing(true);
    setResult("");
    if (suggested) {
      setUrl("");
      setSuggested(false);
    }
    try {
      const status = await api<LegiStatus>("/legi/status");
      if (!status.ready || date > status.exportDate) {
        setResult(
          "Le corpus local ne couvre pas cette date. Vérifiez la source officielle.",
        );
        return;
      }
      const { result, article } = await checkArticle(ref, date);
      setResult(
        result.status + " · " + result.detail + " " + (result.excerpt || ""),
      );
      if (
        article &&
        date >= article.start &&
        date < article.end &&
        (!url || suggested)
      ) {
        setUrl(article.url);
        setSuggested(true);
      }
    } catch (e) {
      setResult((e as Error).message);
    } finally {
      setComparing(false);
    }
  }
  return (
    <>
      {ref.quote && <blockquote>{ref.quote}</blockquote>}
      {draft.status && <div inert={busy || comparing}>{draft.status}</div>}
      <label>
        Date d’application à vérifier
        <input
          ref={draft.ready ? focusRow : undefined}
          disabled={locked}
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            if (suggested) {
              setUrl("");
              setSuggested(false);
            }
            setResult("");
          }}
        />
      </label>
      {ref.kind === "code" && (
        <>
          <button
            type="button"
            className="secondary"
            disabled={locked || !date}
            onClick={() => void local()}
          >
            {comparing ? "Comparaison…" : "Comparer à la version LEGI"}
          </button>
          {result && (
            <p role="status" tabIndex={-1} ref={focusRow}>
              {result}
            </p>
          )}
        </>
      )}
      {mid && (
        <>
          <JudilibreReference
            reference={ref}
            matterId={mid}
            onSelect={select}
          />
          <DecisionReview
            refItem={ref}
            matterId={mid}
            pieces={[]}
            sourceLink={() => null}
          />
        </>
      )}
      {check && (
        <p tabIndex={-1} ref={focusRow} role="status">
          {check.status} · {check.zone} · {check.detail}
          <br />
          {check.excerpt}
          <br />
          Si vous fermez le contrôle avant de l’enregistrer, vous devrez
          sélectionner de nouveau cette décision.
          <button
            type="button"
            className="text-button"
            onClick={() => {
              select(undefined);
              focusRow(manualLink.current);
            }}
          >
            Dissocier cette décision
          </button>
        </p>
      )}
      {ref.kind === "judicial" && (
        <p>
          Repérage limité aux extraits du tableau de jurisprudence. Vérifiez les
          décisions ultérieures et les nuances apportées par leurs motifs.
        </p>
      )}
      {entry.related.map((h) => (
        <a target="_blank" rel="noreferrer" href={h.url} key={h.id}>
          Référence également citée dans {h.title}
        </a>
      ))}
      {!readOnly && (
        <fieldset disabled={locked}>
          <legend>Appréciation de l’avocat</legend>
          <label>
            Lien vérifié
            <input
              ref={manualLink}
              value={reviewUrl}
              readOnly={!!decision}
              type="url"
              maxLength={1024}
              onChange={(e) => {
                setSuggested(false);
                setUrl(e.target.value);
              }}
              placeholder="https://…"
            />
          </label>
          <label>
            Attribution du passage
            <select
              value={context}
              onChange={(e) => setContext(e.target.value)}
            >
              {[
                "À préciser",
                "Moyen d’une partie",
                "Réponse de la juridiction",
                "Dispositif",
                "Article",
                "Autre extrait",
              ].map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
          <label>
            Portée de la source
            <select value={state} onChange={(e) => setState(e.target.value)}>
              {reviewStates.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
          <label>
            Motifs et limites
            <textarea
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Le passage appuie-t-il la proposition avancée ? Quel élément en limite la portée ?"
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={locked || !note.trim() || !date}
            onClick={async () => {
              await save(
                {
                  id: entry.id,
                  expected: entry.history.length,
                  date,
                  url: reviewUrl,
                  context,
                  state,
                  note,
                  source: decision
                    ? { id: decision.id, token: decision.sourceToken }
                    : undefined,
                },
                draft,
              );
            }}
          >
            Enregistrer le contrôle
          </button>
        </fieldset>
      )}
    </>
  );
}
