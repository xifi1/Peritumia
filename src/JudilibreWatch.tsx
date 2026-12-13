import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useRef, useState } from "react";
import { focusRow } from "./components";
import { api } from "./api";
import {
  judilibreChambers,
  judilibreJurisdictions,
  judilibreQueryMax,
  judilibreSolutions,
  judilibreResultLimit,
  type JudilibreDecision,
  type JudilibreHit,
  type JudilibreResults,
} from "../shared/judilibre";
import {
  describeWatch,
  compareJudilibreDecision,
  docketPattern,
  matchesDocket,
  watchLocalPageSize,
  watchRemotePageSize,
  type WatchView,
  type WatchCriteria,
  type CaseWatch,
  type WatchRun,
  type WatchEnvironment,
} from "../shared/judilibre-watch";
import type { LegalRef } from "../shared/citation-audit";
import { AddPrecedent } from "./Precedents";
import { JudilibreReader } from "./JudilibreSearch";
import "./judilibre-watch.css";

const stamp = (time: string) =>
  new Date(time).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const environmentName = (value: WatchEnvironment) =>
  value === "sandbox" ? "bac à sable" : "production";
const hitsLabel = (n: number) => (n === 1 ? "1 décision" : n + " décisions");
const newLabel = (n: number) =>
  n === 1 ? "1 nouvelle décision" : n + " nouvelles décisions";
function Metadata({ item }: { item: JudilibreHit }) {
  return (
    <>
      <strong>{item.title}</strong>
      <small>
        {[
          item.date?.split("-").reverse().join("/"),
          item.number,
          item.ecli,
          item.solution,
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
    </>
  );
}

function CitationComparison({
  reference,
  decision,
}: {
  reference: LegalRef;
  decision: JudilibreDecision;
}) {
  const comparison = compareJudilibreDecision(reference, decision);
  if (!comparison)
    return (
      <p className="case-warning">
        Le numéro ou l’ECLI de la décision ne confirme pas la référence
        demandée. Vérifiez la décision avant de la citer.
      </p>
    );
  return (
    <div className="case-review">
      <strong>
        Référence concordante · {reference.query}
        {decision.environment === "sandbox" ? " · données de test" : ""}
      </strong>
      {reference.quote && (
        <>
          <blockquote className="note-quote">{reference.quote}</blockquote>
          <p>
            <strong>{comparison.status}</strong> · {comparison.detail}
          </p>
          {comparison.zone && <small>Section · {comparison.zone}</small>}
          {comparison.excerpt && (
            <blockquote className="note-quote">{comparison.excerpt}</blockquote>
          )}
        </>
      )}
      {!reference.quote && (
        <p>
          Aucune citation adjacente. Vérifiez la portée de la décision dans son
          texte intégral.
        </p>
      )}
    </div>
  );
}

type MatterProps = {
  matterId: string;
  onAttach?: (decision: JudilibreDecision) => void;
};

export function JudilibreReference({
  matterId,
  reference,
  onSelect,
  onAttach,
}: MatterProps & {
  reference: LegalRef;
  onSelect?: (d: JudilibreDecision) => void;
}) {
  const [results, setResults] = useState<
    JudilibreResults & { environment: WatchEnvironment }
  >();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState("");
  if (reference.kind !== "judicial" || !docketPattern.test(reference.query))
    return null;
  async function search() {
    if (busy) return;
    setBusy(true);
    setError("");
    setResults(undefined);
    try {
      setResults(
        await api<JudilibreResults & { environment: WatchEnvironment }>(
          "/matters/" + matterId + "/judilibre/reference",
          { reference: reference.query, consent: true },
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const exact =
    results?.results.filter((hit) => matchesDocket(reference.query, hit)) ?? [];
  const hits = exact.length ? exact : (results?.results ?? []);
  return (
    <div className="judilibre-reference">
      <small>
        Seul l’identifiant « {reference.query} » sera transmis à Judilibre.
      </small>
      <button
        className="text-button"
        disabled={busy}
        onClick={() => void search()}
      >
        {busy ? "Recherche dans Judilibre…" : "Contrôler sur Judilibre"}
      </button>
      {error && <p role="alert">{error}</p>}
      {results && (
        <>
          <p role="status">
            Judilibre · {environmentName(results.environment)} ·{" "}
            {exact.length
              ? hitsLabel(exact.length) + " avec cet identifiant"
              : "Aucun identifiant concordant sur cette page."}
          </p>
          {results.hasMore && (
            <small>
              Résultats partiels · {hitsLabel(results.total)} au total. Affinez
              la recherche dans Judilibre.
            </small>
          )}
          {hits.map((hit) => (
            <div key={hit.id} className="watch-item">
              <Metadata item={hit} />
              <button
                className="text-button"
                onClick={() => setDecision(hit.id)}
              >
                Lire et comparer dans Judilibre
              </button>
            </div>
          ))}
        </>
      )}
      {decision && (
        <JudilibreReader
          onAttach={onAttach}
          id={decision}
          expectedEnvironment={results?.environment}
          onClose={() => setDecision("")}
          renderCheck={(value) => (
            <>
              <CitationComparison decision={value} reference={reference} />
              {onSelect && matchesDocket(reference.query, value) && (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    onSelect(value);
                    setDecision("");
                  }}
                >
                  Retenir pour le contrôle de cette version
                </button>
              )}
            </>
          )}
        />
      )}
    </div>
  );
}

function WatchForm({
  matterId,
  watch,
  busy,
  save,
  close,
}: {
  matterId: string;
  watch?: CaseWatch;
  busy: boolean;
  save: (title: string, criteria: WatchCriteria) => Promise<boolean>;
  close: () => void;
}) {
  const [title, setTitle] = useState(watch?.title ?? "");
  const [criteria, setCriteria] = useState<WatchCriteria>(
    watch?.criteria ?? { query: "", jurisdiction: "cc" },
  );
  const autosave = useInputDraft(
    watch
      ? "judilibre-watch-" + watch.id + "-" + watch.revision
      : "judilibre-watch-new",
    matterId,
    { title, criteria },
    (saved) => {
      setTitle(saved.title);
      setCriteria(saved.criteria);
    },
  );
  function update(field: keyof WatchCriteria, value: string) {
    setCriteria({ ...criteria, [field]: value || undefined });
  }
  const invalid = !!(
    criteria.dateStart &&
    criteria.dateEnd &&
    criteria.dateStart > criteria.dateEnd
  );
  return (
    <form
      className="watch-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          !busy &&
          !invalid &&
          (await save(title.trim(), {
            ...criteria,
            query: criteria.query.trim(),
          }))
        )
          await autosave.clear();
      }}
    >
      {autosave.status}
      <h3>{watch ? "Modifier les critères" : "Nouvelle veille"}</h3>
      <p>
        L’intitulé reste dans le dossier. Dans les mots-clés, évitez les noms
        des parties et toute information confidentielle. L’enregistrement est
        local.
      </p>
      <label>
        Intitulé de la veille
        <input
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Mots-clés à transmettre à Judilibre
        <input
          required
          maxLength={judilibreQueryMax}
          value={criteria.query}
          onChange={(e) => setCriteria({ ...criteria, query: e.target.value })}
          placeholder="Ex. rupture brutale des relations commerciales"
        />
      </label>
      <div className="litigation-controls">
        <label>
          Juridiction
          <select
            value={criteria.jurisdiction ?? "cc"}
            onChange={(e) => {
              const jurisdiction = e.target.value;
              setCriteria({
                ...criteria,
                jurisdiction,
                chamber: jurisdiction === "cc" ? criteria.chamber : undefined,
                solution: jurisdiction === "cc" ? criteria.solution : undefined,
              });
            }}
          >
            {Object.entries(judilibreJurisdictions).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {(criteria.jurisdiction ?? "cc") === "cc" && (
          <>
            <label>
              Chambre
              <select
                value={criteria.chamber ?? ""}
                onChange={(e) => update("chamber", e.target.value)}
              >
                <option value="">Toutes les chambres</option>
                {Object.entries(judilibreChambers).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Solution
              <select
                value={criteria.solution ?? ""}
                onChange={(e) => update("solution", e.target.value)}
              >
                <option value="">Toutes les solutions</option>
                {Object.entries(judilibreSolutions).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          Décisions depuis le
          <input
            type="date"
            value={criteria.dateStart ?? ""}
            onChange={(e) => update("dateStart", e.target.value)}
          />
        </label>
        <label>
          Décisions jusqu’au
          <input
            type="date"
            value={criteria.dateEnd ?? ""}
            onChange={(e) => update("dateEnd", e.target.value)}
          />
        </label>
      </div>
      {invalid && (
        <p role="alert">
          La date de début doit précéder ou égaler la date de fin.
        </p>
      )}
      <div className="matter-work-actions">
        <button
          className="secondary"
          disabled={busy}
          type="button"
          onClick={close}
        >
          Annuler
        </button>
        <button
          className="primary"
          disabled={busy || invalid || !title.trim() || !criteria.query.trim()}
        >
          Enregistrer la veille
        </button>
      </div>
    </form>
  );
}

function Paging({
  page,
  total,
  go,
  busy,
}: {
  page: number;
  total: number;
  go: (index: number) => void;
  busy: boolean;
}) {
  if (total <= watchLocalPageSize) return null;
  return (
    <div className="matter-work-actions">
      <button
        className="text-button"
        disabled={busy || !page}
        onClick={() => go(page - 1)}
      >
        Précédente
      </button>
      <small>
        Page {page + 1} sur {Math.ceil(total / watchLocalPageSize)}
      </small>
      <button
        className="text-button"
        disabled={busy || (page + 1) * watchLocalPageSize >= total}
        onClick={() => go(page + 1)}
      >
        Suivante
      </button>
    </div>
  );
}
function Report({ run }: { run: WatchRun }) {
  return (
    <div className="watch-report">
      <strong>
        {stamp(run.at)} · {newLabel(run.added)}
      </strong>
      <small>
        Judilibre · {environmentName(run.environment)} · page {run.page + 1} ·{" "}
        {hitsLabel(run.returned)} sur {run.total}
        {run.hasMore &&
        (run.page + 2) * watchRemotePageSize <= judilibreResultLimit
          ? " · résultats partiels, une autre page est disponible"
          : run.total > judilibreResultLimit
            ? " · limite atteinte, affinez les critères"
            : run.page > 0
              ? " · dernière page"
              : run.total > run.returned
                ? " · résultats partiels"
                : ""}
      </small>
    </div>
  );
}

type Display = {
  watchId?: string;
  unread?: string;
  page?: string;
  historyPage?: string;
  runId?: string;
};
function WatchPanel({ matterId, onAttach }: MatterProps) {
  const [view, setView] = useState<WatchView>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<"new" | "edit">();
  const [decision, setDecision] = useState("");
  const path = "/matters/" + matterId + "/judilibre/watches";
  useEffect(() => {
    const controller = new AbortController();
    api<WatchView>(path, undefined, "GET", controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setView(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path]);
  const selected = view?.selected;
  const watch = view?.watches.find((w) => w.id === selected?.id);
  const writable = !!view && !view.readOnly;
  useResumeInput(matterId, (key) => {
    if (
      !view ||
      !writable ||
      busy ||
      error ||
      editor ||
      !key.startsWith("judilibre-watch-")
    )
      return;
    if (key === "judilibre-watch-new") {
      setEditor("new");
      return true;
    }
    const item = view.watches.find(
      (row) =>
        !row.archived &&
        key === "judilibre-watch-" + row.id + "-" + row.revision,
    );
    if (!item) return;
    if (watch?.id !== item.id) {
      void load({ watchId: item.id });
      return;
    }
    setEditor("edit");
    return true;
  });
  const latest = watch?.latest;
  const sameCriteria =
    JSON.stringify(latest?.criteria) === JSON.stringify(watch?.criteria);
  const version = { id: watch?.id, expected: watch?.revision };
  const filters: Display = {
    watchId: watch?.id,
    ...(selected?.unreadOnly ? { unread: "1" } : {}),
    ...(selected?.run ? { runId: selected.run.id } : {}),
    page: String(selected?.page ?? 0),
    historyPage: String(selected?.historyPage ?? 0),
  };
  async function load(params: Display = {}, change?: unknown) {
    if (busy) return false;
    setError("");
    setBusy(true);
    try {
      const data = await api<WatchView>(
        path + "?" + new URLSearchParams(params),
        change,
      );
      setView(data);
      setEditor(undefined);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function search(page: number) {
    if (!view || !watch) return;
    void load(
      {},
      {
        action: "run",
        ...version,
        environment: view.environment,
        criteria: watch.criteria,
        consent: true,
        page,
      },
    );
  }
  return (
    <div className="watch-panel">
      {view && (
        <>
          <p>
            Enregistrez plusieurs recherches dans ce dossier. Les recherches
            sont manuelles par défaut. Une veille programmée peut aussi
            consulter la première page. Les résultats et les marques de lecture
            sont communs aux membres autorisés du dossier.
          </p>
          {!view.configured && (
            <p>
              Configurez Judilibre dans les connexions de l’espace pour
              rechercher et lire les décisions. L’historique reste disponible.
            </p>
          )}
          {editor ? (
            <WatchForm
              matterId={matterId}
              watch={editor === "edit" ? watch : undefined}
              busy={busy}
              save={(title, criteria) =>
                load(
                  {},
                  {
                    action: "save",
                    ...(editor === "edit"
                      ? version
                      : { id: crypto.randomUUID(), expected: 0 }),
                    title,
                    criteria,
                  },
                )
              }
              close={() => setEditor(undefined)}
            />
          ) : (
            <>
              <div className="litigation-controls">
                {watch && (
                  <label>
                    Veille du dossier
                    <select
                      disabled={busy}
                      value={watch.id}
                      onChange={(e) => void load({ watchId: e.target.value })}
                    >
                      {view.watches.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.title} ·{" "}
                          {w.archived ? "Archivée" : w.unread + " à lire"}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {writable && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setEditor("new")}
                  >
                    Créer une veille
                  </button>
                )}
                {writable && watch && (
                  <>
                    {!watch.archived && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => setEditor("edit")}
                      >
                        Modifier les critères
                      </button>
                    )}
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        void load(
                          {},
                          {
                            ...version,
                            action: "archive",
                            archived: !watch.archived,
                          },
                        )
                      }
                    >
                      {watch.archived
                        ? "Réactiver la veille"
                        : "Archiver la veille"}
                    </button>
                  </>
                )}
              </div>
              {!watch && <p>Aucune veille enregistrée pour ce dossier.</p>}
              {watch && selected && (
                <>
                  <div className="watch-query">
                    <strong>{describeWatch(watch.criteria)}</strong>
                    {writable && !watch.archived && view.configured && (
                      <>
                        <small>
                          Seuls les critères ci-dessus seront transmis à
                          Judilibre ({environmentName(view.environment)}), par
                          pages de {watchRemotePageSize} résultats, du plus
                          récent au plus ancien.
                        </small>
                        <div className="matter-work-actions">
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={() => search(0)}
                          >
                            Interroger Judilibre
                          </button>
                          {latest?.hasMore &&
                            sameCriteria &&
                            latest.environment === view.environment &&
                            (latest.page + 2) * watchRemotePageSize <=
                              judilibreResultLimit && (
                              <button
                                className="secondary"
                                disabled={busy}
                                onClick={() => search(latest.page + 1)}
                              >
                                Interroger la page {latest.page + 2}
                              </button>
                            )}
                        </div>
                      </>
                    )}
                    {latest && (
                      <>
                        <h3>Dernière interrogation</h3>
                        <Report run={latest} />
                        {!sameCriteria && (
                          <small>
                            Les critères ont changé depuis cette interrogation.
                            Les décisions déjà repérées restent dans la veille.
                          </small>
                        )}
                      </>
                    )}
                  </div>
                  {selected.historyCount > 0 && (
                    <details className="litigation-history">
                      <summary>
                        Historique des interrogations ({selected.historyCount})
                      </summary>
                      {selected.history.map((run) => (
                        <div key={run.id} className="watch-item">
                          <Report run={run} />
                          <span>{describeWatch(run.criteria)}</span>
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() =>
                              void load({
                                watchId: watch.id,
                                runId: run.id,
                                historyPage: String(selected.historyPage),
                              })
                            }
                          >
                            Afficher ces résultats
                          </button>
                        </div>
                      ))}
                      <Paging
                        busy={busy}
                        total={selected.historyCount}
                        page={selected.historyPage}
                        go={(page) =>
                          void load({ ...filters, historyPage: String(page) })
                        }
                      />
                    </details>
                  )}
                  {latest && (
                    <>
                      <div className="litigation-controls">
                        <h3>Décisions repérées · {watch.count}</h3>
                        <label>
                          État de lecture
                          <select
                            disabled={busy}
                            value={selected.unreadOnly ? "unread" : "all"}
                            onChange={(e) => {
                              const next = { ...filters, page: "0" };
                              if (e.target.value === "unread")
                                next.unread = "1";
                              else delete next.unread;
                              void load(next);
                            }}
                          >
                            <option value="all">Toutes</option>
                            <option value="unread">
                              À lire ({watch.unread})
                            </option>
                          </select>
                        </label>
                      </div>
                      {selected.run && (
                        <div className="watch-query">
                          <span>
                            {describeWatch(selected.run.criteria)} ·{" "}
                            {stamp(selected.run.at)} · page{" "}
                            {selected.run.page + 1}
                          </span>
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => void load({ watchId: watch.id })}
                          >
                            Revenir à toute la veille
                          </button>
                        </div>
                      )}
                      {!selected.items.length && (
                        <p>Aucune décision dans cette sélection.</p>
                      )}
                      {selected.items.map((item) => (
                        <div
                          className="watch-item"
                          key={item.environment + item.decision.id}
                        >
                          <small>
                            {item.firstRun === (selected.run ?? latest).id
                              ? "Nouvelle lors de cette interrogation · "
                              : ""}
                            {item.readAt
                              ? "Lue le " + stamp(item.readAt)
                              : "À lire"}{" "}
                            · {environmentName(item.environment)}
                          </small>
                          <Metadata item={item.decision} />
                          {item.decision.snippet && (
                            <p>{item.decision.snippet}</p>
                          )}
                          <small>
                            Première détection le {stamp(item.firstSeen)} ·
                            Dernière détection le {stamp(item.lastSeen)}
                          </small>
                          <div className="matter-work-actions">
                            {item.environment !== view.environment ? (
                              <small>
                                Lecture disponible en{" "}
                                {environmentName(item.environment)}.
                              </small>
                            ) : (
                              <button
                                className="text-button"
                                disabled={!view.configured || busy}
                                onClick={() => setDecision(item.decision.id)}
                              >
                                Lire la décision via Judilibre
                              </button>
                            )}
                            {writable && !watch.archived && (
                              <button
                                className="secondary"
                                disabled={busy}
                                onClick={() =>
                                  void load(filters, {
                                    action: "read",
                                    ...version,
                                    decisionId: item.decision.id,
                                    environment: item.environment,
                                    read: !item.readAt,
                                  })
                                }
                              >
                                {item.readAt
                                  ? "Marquer à lire"
                                  : "Marquer comme lue"}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      <Paging
                        busy={busy}
                        total={selected.total}
                        page={selected.page}
                        go={(page) =>
                          void load({ ...filters, page: String(page) })
                        }
                      />
                    </>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {busy && <p role="status">Chargement de la veille…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className="text-button"
            disabled={busy}
            onClick={() => void load()}
          >
            Actualiser la veille
          </button>
        </p>
      )}
      {decision && (
        <JudilibreReader
          onAttach={onAttach}
          id={decision}
          expectedEnvironment={view?.environment}
          renderCheck={(value) =>
            writable ? <AddPrecedent mid={matterId} decision={value} /> : null
          }
          onClose={() => setDecision("")}
        />
      )}
    </div>
  );
}

export function JudilibreWatch({ matterId, onAttach }: MatterProps) {
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDetailsElement>(null);
  useResumeInput(matterId, (key) => {
    if (
      !key.startsWith("judilibre-watch-") ||
      !panel.current ||
      panel.current.open
    )
      return;
    panel.current.open = true;
    focusRow(panel.current.querySelector("summary"));
  });
  return (
    <details
      ref={panel}
      className="judilibre-watch"
      onToggle={(e) => {
        if (e.currentTarget.open) setShown(true);
      }}
    >
      <summary>Veille jurisprudentielle du dossier</summary>
      {shown && <WatchPanel matterId={matterId} onAttach={onAttach} />}
    </details>
  );
}
