import {
  useDraftNavigation,
  useInputDraft,
  useResumeInput,
} from "./inputDrafts";
import { useEffect, useRef, useState } from "react";
import { focusRow } from "./components";
import type { LegiArticle } from "../shared/legi";
import { legiReference } from "../shared/legi";
import type {
  WatchAlert,
  WatchComparison,
  WatchDecision,
} from "../shared/legi-watch";
import { api } from "./api";

function ArticleText({
  article,
  heading,
}: {
  article: LegiArticle;
  heading: string;
}) {
  return (
    <section>
      <h4>{heading}</h4>
      <p>{legiReference(article)}</p>
      <p className="watch-content">{article.content}</p>
      {article.nota && <p className="watch-content">{article.nota}</p>}
      <a href={article.url} target="_blank" rel="noreferrer">
        Consulter cette version sur Légifrance
      </a>
    </section>
  );
}

function AlertComparison({
  item,
  readOnly,
  onDecided,
  onOpen,
}: {
  item: WatchAlert;
  readOnly: boolean;
  onDecided: (d: WatchDecision) => void;
  onOpen: () => void;
}) {
  const path = `/legi/watch/${item.draftId}/${item.versionId}/${item.changeId}`;
  const [detail, setDetail] = useState<WatchComparison>();
  const [choice, setChoice] = useState("");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inspect, setInspect] = useState("");
  const [successor, setSuccessor] = useState<LegiArticle>();
  const comparison = useRef<HTMLDivElement>(null);
  useResumeInput(item.matterId, (key) => {
    if (
      !detail ||
      item.decision ||
      readOnly ||
      key !==
        [
          "legi-alert",
          item.versionId,
          item.changeId,
          detail.corpusRevision,
        ].join("-")
    )
      return;
    focusRow(comparison.current);
    return true;
  });
  const autosave = useInputDraft(
    detail && !item.decision && !readOnly
      ? "legi-alert-" +
          item.versionId +
          "-" +
          item.changeId +
          "-" +
          detail.corpusRevision
      : null,
    item.matterId,
    { choice, date, reason },
    (saved) => {
      setChoice(saved.choice);
      setDate(saved.date);
      setReason(saved.reason);
    },
  );
  useEffect(() => {
    const controller = new AbortController();
    api<WatchComparison>(path, undefined, undefined, controller.signal)
      .then(setDetail)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path]);
  useEffect(() => {
    setSuccessor(undefined);
    if (!inspect) return;
    const controller = new AbortController();
    api<LegiArticle>(
      "/legi/articles/" + inspect,
      undefined,
      undefined,
      controller.signal,
    )
      .then(setSuccessor)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [inspect]);
  return (
    <div className="watch-comparison" ref={comparison} tabIndex={-1}>
      <button className="secondary" onClick={onOpen}>
        Ouvrir la version {item.versionNumber} du document
      </button>
      {detail && (
        <>
          <ArticleText
            article={detail.before}
            heading="Référence dans le précédent corpus"
          />
          {detail.after ? (
            <ArticleText
              article={detail.after}
              heading="Référence dans le nouvel export"
            />
          ) : (
            <p>
              Cette référence est absente du nouvel export. Son statut doit être
              vérifié sur la source officielle.
            </p>
          )}
          {detail.successors.length > 0 && (
            <section>
              <h4>Versions suivantes référencées</h4>
              {detail.successors.map((v) => (
                <p key={v.id}>
                  {v.id} · {v.state} · prise d’effet {v.start || "inconnue"}{" "}
                  {v.available ? (
                    <button
                      className="text-button"
                      onClick={() => setInspect(v.id)}
                    >
                      Lire la version du {v.start}
                    </button>
                  ) : (
                    "· Texte absent du corpus"
                  )}
                </p>
              ))}
              {successor && (
                <ArticleText
                  article={successor}
                  heading="Texte de la version suivante"
                />
              )}
            </section>
          )}
          {item.decision ? (
            <section>
              <h4>Décision consignée</h4>
              <p>
                {item.decision.choice === "previous"
                  ? "Version du précédent corpus"
                  : item.decision.choice === "current"
                    ? "Version du nouvel export"
                    : item.decision.choice}{" "}
                · Date retenue pour le dossier {item.decision.applicableDate}
              </p>
              <p>{item.decision.reason}</p>
              <small>
                {item.decision.reviewer} ·{" "}
                {new Date(item.decision.decidedAt).toLocaleString("fr-FR")}
              </small>
            </section>
          ) : (
            !readOnly && (
              <form
                className="piece-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    const decision = await api<WatchDecision>(path, {
                      choice,
                      corpusRevision: detail.corpusRevision,
                      applicableDate: date,
                      reason,
                    });
                    await autosave.clear();
                    onDecided(decision);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {autosave.status}
                <label>
                  Version retenue pour les faits
                  <select
                    required
                    value={choice}
                    onChange={(e) => {
                      setChoice(e.target.value);
                      if (e.target.value.startsWith("LEGIARTI"))
                        setInspect(e.target.value);
                    }}
                  >
                    <option value="">Choisir la version applicable</option>
                    <option value="previous">
                      Conserver la version du précédent corpus
                    </option>
                    {detail.after && (
                      <option value="current">
                        Retenir la référence du nouvel export
                      </option>
                    )}
                    {detail.successors
                      .filter((v) => v.available)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} · du {v.start}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Date retenue pour le dossier
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label>
                  Motif de la décision
                  <textarea
                    required
                    maxLength={4000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    (choice.startsWith("LEGIARTI") && successor?.id !== choice)
                  }
                >
                  Consigner la décision
                </button>
              </form>
            )
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function LegiWatch({
  indexedAt,
  readOnly,
  onOpen,
}: {
  indexedAt?: string;
  readOnly: boolean;
  onOpen: (draftId: string, versionId: string) => void;
}) {
  const [alerts, setAlerts] = useState<WatchAlert[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState("");
  const { request } = useDraftNavigation();
  useResumeInput(request?.matterId ?? "", (key) => {
    if (readOnly || loading || error || !key.startsWith("legi-alert-")) return;
    const item = alerts.find(
      (alert) =>
        !alert.decision &&
        alert.matterId === request?.matterId &&
        key.startsWith(`legi-alert-${alert.versionId}-${alert.changeId}-`),
    );
    if (item) setExpanded(item.versionId + item.changeId);
  });
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<WatchAlert[]>("/legi/watch", undefined, undefined, controller.signal)
      .then(setAlerts)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [indexedAt, revision]);
  return (
    <section className="legi-watch" aria-label="Veille des articles cités">
      <div className="watch-heading">
        <h2>Veille des articles cités</h2>
        <button
          className="text-button"
          onClick={() => setRevision((v) => v + 1)}
        >
          Actualiser la veille
        </button>
      </div>
      <p>
        Changements relevés entre deux imports dans les références des documents
        de vos dossiers.
      </p>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">Lecture des références…</p>
      ) : (
        !error &&
        !alerts.length && (
          <p>Aucun changement détecté pour les articles cités.</p>
        )
      )}
      {alerts.map((item) => {
        const key = item.versionId + item.changeId;
        return (
          <article key={key} className="legi-watch-alert">
            <div className="watch-heading">
              <div>
                <h3>{item.reference}</h3>
                <p>
                  {item.matter} · {item.document} · Version {item.versionNumber}
                </p>
                <p>
                  {item.unavailable
                    ? "Référence absente"
                    : "Référence modifiée"}{" "}
                  dans l’export du {item.exportDate} ·{" "}
                  {item.decision ? "Décision consignée" : "À examiner"}
                </p>
              </div>
              <button
                className="secondary"
                aria-expanded={key === expanded}
                onClick={() => setExpanded(key === expanded ? "" : key)}
              >
                {key === expanded
                  ? "Fermer la comparaison"
                  : "Comparer les versions"}
              </button>
            </div>
            {key === expanded && (
              <AlertComparison
                key={String(indexedAt) + "-" + revision}
                item={item}
                readOnly={readOnly}
                onOpen={() => onOpen(item.draftId, item.versionId)}
                onDecided={(decision) =>
                  setAlerts((rows) =>
                    rows.map((r) =>
                      r.versionId === item.versionId &&
                      r.changeId === item.changeId
                        ? { ...r, decision }
                        : r,
                    ),
                  )
                }
              />
            )}
          </article>
        );
      })}
    </section>
  );
}
