import { useEffect, useRef, useState } from "react";
import { api } from "./api";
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
export default function VersionCitations({
  draftId,
  versionId,
  readOnly,
  text,
  onReserve,
}: Props) {
  const [report, setReport] = useState<CitationReport>();
  const reportDetails = useRef<HTMLDetailsElement>(null);
  const [filter, setFilter] = useState(false),
    [active, setActive] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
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
  async function save(data: unknown) {
    setBusy(true);
    setError("");
    try {
      setReport(await api<CitationReport>(path, data));
      setActive("");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="version-tools research-view">
      <h3>Contrôle avant visa</h3>
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => refresh((n) => n + 1)}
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
  save: (data: unknown) => Promise<boolean>;
}) {
  const ref = entry.ref;
  const [date, setDate] = useState(""),
    [url, setUrl] = useState(""),
    [context, setContext] = useState("À préciser"),
    [note, setNote] = useState(""),
    [state, setState] = useState("À vérifier");
  const [decision, select] = useState<JudilibreDecision>();
  const [result, setResult] = useState("");
  const draft = useInputDraft(
    readOnly
      ? null
      : `citation:${versionId}:${entry.id}:${entry.history.length}`,
    mid,
    { date, url, context, note, state },
    (saved) => {
      setDate(saved.date);
      setUrl(saved.url);
      setContext(saved.context);
      setNote(saved.note);
      setState(saved.state);
      select(undefined);
      setResult("");
    },
  );
  const check = decision && compareJudilibreDecision(ref, decision);
  async function local() {
    setResult("");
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
      if (article) setUrl(article.url);
    } catch (e) {
      setResult((e as Error).message);
    }
  }
  return (
    <>
      {ref.quote && <blockquote>{ref.quote}</blockquote>}
      {draft.status}
      <label>
        Date d’application à vérifier
        <input
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setResult("");
          }}
        />
      </label>
      {ref.kind === "code" && (
        <>
          <button
            type="button"
            className="secondary"
            disabled={!date}
            onClick={() => void local()}
          >
            Comparer à la version LEGI
          </button>
          {result && <p>{result}</p>}
        </>
      )}
      {mid && (
        <>
          <JudilibreReference
            reference={ref}
            matterId={mid}
            onSelect={(d) => {
              select(d);
              setUrl(d.url);
            }}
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
        <p>
          {check.status} · {check.zone} · {check.detail}
          <br />
          {check.excerpt}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              select(undefined);
              setUrl("");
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
        <fieldset disabled={busy}>
          <legend>Appréciation de l’avocat</legend>
          <label>
            Lien vérifié
            <input
              value={url}
              readOnly={!!decision}
              type="url"
              maxLength={1024}
              onChange={(e) => setUrl(e.target.value)}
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
            disabled={!draft.ready || !note.trim() || !date}
            onClick={async () => {
              const saved = await save({
                id: entry.id,
                expected: entry.history.length,
                date,
                url,
                context,
                state,
                note,
                source: decision
                  ? { id: decision.id, token: decision.sourceToken }
                  : undefined,
              });
              if (saved) await draft.clear();
            }}
          >
            Enregistrer le contrôle
          </button>
        </fieldset>
      )}
    </>
  );
}
