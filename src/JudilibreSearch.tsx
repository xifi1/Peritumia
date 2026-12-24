import { judilibreExcerptLimit } from "../shared/chat-review";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Copy,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { api } from "./api";
import { Busy, Modal, focusRow, useFocusReturn } from "./components";
import { useInputDraft } from "./inputDrafts";
import { environments, useJudilibreStatus } from "./JudilibreSettings";
import {
  judilibreChambers,
  judilibreSolutions,
  judilibreJurisdictions,
  judilibreQueryMax,
  judilibreIdSchema,
  judilibreResultLimit,
  type JudilibreDecision,
  type JudilibreHit,
  type JudilibreResults,
  type JudilibreQuery,
  type JudilibreEnvironment,
} from "../shared/judilibre";
import "./judilibre.css";

type Attach = (decision: JudilibreDecision) => void;
type SearchProps = {
  onAttach?: Attach;
  onSettings: () => void;
  matterId?: string;
  temporary?: boolean;
};
type ReaderProps = {
  id: string;
  onClose: () => void;
  onAttach?: Attach;
  expectedEnvironment?: JudilibreEnvironment;
  renderCheck?: (decision: JudilibreDecision) => ReactNode;
  renderExcerpt?: (decision: JudilibreDecision, selection: string) => ReactNode;
};

const defaults = {
  query: "",
  jurisdiction: "cc",
  chamber: "",
  solution: "",
  dateStart: "",
  dateEnd: "",
  sort: "score",
};
const formatNumber = (value: number) => value.toLocaleString("fr-FR");
function options(items: Record<string, string>) {
  return Object.entries(items).map(([v, label]) => (
    <option key={v} value={v}>
      {label}
    </option>
  ));
}
function label(items: Record<string, string>, value?: string) {
  return value && Object.hasOwn(items, value) ? items[value] : value;
}
function DecisionMeta({ hit }: { hit: JudilibreHit }) {
  const source = [
    label(judilibreJurisdictions, hit.jurisdiction),
    label(judilibreChambers, hit.chamber),
    label(judilibreSolutions, hit.solution),
  ];
  const date = hit.date?.split("-").reverse().join("/");
  const meta = [
    ...source,
    date,
    hit.number && "n° " + hit.number,
    hit.ecli,
  ].filter((s) => s && !hit.title.includes(s));
  return meta.length ? <p className="judi-meta">{meta.join(" · ")}</p> : null;
}
function SourceLink({ hit }: { hit: JudilibreHit }) {
  if (
    !judilibreIdSchema.safeParse(hit.id).success ||
    hit.url !== "https://www.courdecassation.fr/decision/" + hit.id
  )
    return null;
  return (
    <a
      className="judi-link"
      target="_blank"
      rel="noopener noreferrer"
      href={hit.url}
    >
      Source officielle <ArrowUpRight aria-hidden="true" size={14} />
    </a>
  );
}
function Pagination({
  results,
  onPage,
}: {
  results: JudilibreResults;
  onPage: (page: number) => void;
}) {
  const { page, hasMore } = results;
  if (!page && !hasMore) return null;
  return (
    <nav className="judi-actions" aria-label="Pages des décisions">
      <button
        type="button"
        className="secondary"
        disabled={!page}
        onClick={() => onPage(page - 1)}
      >
        Précédente
      </button>
      <span>Page {formatNumber(page + 1)}</span>
      <button
        type="button"
        className="secondary"
        disabled={!hasMore}
        onClick={() => onPage(page + 1)}
      >
        Suivante
      </button>
    </nav>
  );
}

export default function JudilibreSearch({
  onSettings,
  onAttach,
  matterId = "",
  temporary = false,
}: SearchProps) {
  const { status, placeholder } = useJudilibreStatus();
  const [values, setValues] = useState(defaults);
  const [reading, setReading] = useState("");
  const [results, setResults] = useState<JudilibreResults>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const query = useRef<HTMLInputElement>(null);
  const returnToQuery = useFocusReturn(busy);
  useEffect(() => () => request.current?.abort(), []);
  function edit(patch: Partial<typeof defaults>) {
    request.current?.abort();
    setValues((v) => ({ ...v, ...patch }));
    setError("");
    setResults(undefined);
  }
  const draft = useInputDraft(
    !temporary && status?.configured
      ? "search:judilibre:" + status.environment
      : null,
    matterId,
    values,
    edit,
  );
  const invalidDates =
    !!values.dateStart && !!values.dateEnd && values.dateStart > values.dateEnd;
  async function search(page = 0) {
    if (busy || !status?.configured || invalidDates || !values.query.trim())
      return;
    const body: JudilibreQuery = {
      query: values.query.trim(),
      page,
      pageSize: 10,
      jurisdiction: values.jurisdiction,
      chamber: values.chamber || undefined,
      solution: values.solution || undefined,
      dateStart: values.dateStart || undefined,
      dateEnd: values.dateEnd || undefined,
      sort: values.sort === "score" ? "score" : "date",
      order: values.sort === "asc" ? "asc" : "desc",
    };
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await api<JudilibreResults>(
        "/judilibre/search",
        body,
        "POST",
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (
        response.results.some(
          (hit) => hit.environment && hit.environment !== status.environment,
        )
      ) {
        setResults(undefined);
        throw new Error(
          "L’environnement Judilibre a changé. Rouvrez l’onglet pour reprendre la recherche.",
        );
      }
      setResults(response);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void search();
  }
  return (
    <section className="judi-search" aria-label="Jurisprudence Judilibre">
      {!status ? (
        placeholder
      ) : !status.configured ? (
        <div className="sources-connection-prompt">
          <div>
            <h2>Accéder à Judilibre</h2>
            <p>
              Pour rechercher des décisions judiciaires, configurez l’accès
              PISTE de cet espace ou contactez son administrateur.
            </p>
          </div>
          <button className="primary" onClick={onSettings}>
            Paramètres Judilibre
          </button>
        </div>
      ) : (
        <>
          <header className="judi-line">
            <h2>Décisions judiciaires</h2>
            <button className="text-button" onClick={onSettings}>
              Paramètres Judilibre · {environments[status.environment]}
            </button>
          </header>
          {status.environment === "sandbox" && (
            <p className="judi-notice">
              Bac à sable actif. Les résultats servent aux essais.
            </p>
          )}
          <form
            className="source-search"
            role="search"
            aria-label="Décisions Judilibre"
            onSubmit={submit}
          >
            <fieldset disabled={busy || !draft.ready}>
              <legend className="judi-hidden">
                Critères de recherche Judilibre
              </legend>
              <div className="judi-filters">
                <label>
                  Juridiction
                  <select
                    value={values.jurisdiction}
                    onChange={(e) =>
                      edit({
                        jurisdiction: e.target.value,
                        chamber: "",
                        solution: "",
                      })
                    }
                  >
                    {options(judilibreJurisdictions)}
                  </select>
                </label>
                <label>
                  Chambre
                  <select
                    value={values.chamber}
                    disabled={values.jurisdiction !== "cc"}
                    onChange={(e) => edit({ chamber: e.target.value })}
                  >
                    <option value="">Toutes les chambres</option>
                    {options(judilibreChambers)}
                  </select>
                </label>
                <label>
                  Solution
                  <select
                    value={values.solution}
                    disabled={values.jurisdiction !== "cc"}
                    onChange={(e) => edit({ solution: e.target.value })}
                  >
                    <option value="">Toutes les solutions</option>
                    {options(judilibreSolutions)}
                  </select>
                </label>
                <label>
                  Décisions du
                  <input
                    type="date"
                    value={values.dateStart}
                    onChange={(e) => edit({ dateStart: e.target.value })}
                  />
                </label>
                <label>
                  Au
                  <input
                    type="date"
                    value={values.dateEnd}
                    onChange={(e) => edit({ dateEnd: e.target.value })}
                  />
                </label>
                <label>
                  Tri des décisions
                  <select
                    value={values.sort}
                    onChange={(e) => edit({ sort: e.target.value })}
                  >
                    <option value="score">Pertinence</option>
                    <option value="desc">Plus récentes d’abord</option>
                    <option value="asc">Plus anciennes d’abord</option>
                  </select>
                </label>
              </div>
              {values.jurisdiction !== "cc" && (
                <p className="judi-hint">
                  Les filtres de chambre et de solution concernent la Cour de
                  cassation.
                </p>
              )}
              {invalidDates && (
                <p role="alert" className="judi-alert">
                  La date de début ne peut pas être postérieure à la date de
                  fin.
                </p>
              )}
              <div className="source-query">
                <MagnifyingGlass size={20} aria-hidden="true" />
                <input
                  ref={query}
                  aria-label="Recherche Judilibre"
                  type="search"
                  value={values.query}
                  maxLength={judilibreQueryMax}
                  onChange={(e) => edit({ query: e.target.value })}
                  placeholder="Notion, expression ou numéro de décision…"
                  required
                />
                <button
                  className="primary"
                  disabled={!values.query.trim() || invalidDates}
                >
                  Rechercher <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="judi-line judi-hint">
                <p>
                  Seul le lancement d’une recherche transmet vos termes et
                  filtres à Judilibre. Évitez les noms et renseignements
                  confidentiels.
                </p>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    edit(defaults);
                    query.current?.focus();
                  }}
                >
                  Réinitialiser
                </button>
              </div>
              {draft.status}
            </fieldset>
          </form>
          {busy ? (
            <div className="judi-actions">
              <Busy text="Recherche dans Judilibre…" />
              <button
                className="secondary"
                onClick={() => {
                  returnToQuery.current = query.current;
                  request.current?.abort();
                }}
              >
                Annuler
              </button>
            </div>
          ) : (
            <>
              {error && (
                <p
                  className="judi-alert"
                  role="alert"
                  ref={focusRow}
                  tabIndex={-1}
                >
                  {error}
                </p>
              )}
              {results && (
                <section aria-label="Résultats Judilibre">
                  <div className="judi-line">
                    <h3 ref={focusRow} tabIndex={-1}>
                      {results.total
                        ? formatNumber(results.total) +
                          " décision" +
                          (results.total > 1 ? "s" : "") +
                          " pour « " +
                          values.query.trim() +
                          " »"
                        : "Aucune décision trouvée"}
                    </h3>
                    <Pagination
                      results={results}
                      onPage={(page) => void search(page)}
                    />
                  </div>
                  {!results.results.length && (
                    <p>
                      Essayez une expression plus courte ou élargissez la
                      période.
                    </p>
                  )}
                  {results.total > judilibreResultLimit && (
                    <p className="judi-hint">
                      Seuls les {formatNumber(judilibreResultLimit)} premiers
                      résultats sont consultables. Affinez les filtres pour
                      réduire la liste.
                    </p>
                  )}
                  {results.results.map((hit) => (
                    <article key={hit.id} className="judi-hit">
                      <h4>
                        <button
                          type="button"
                          onClick={() => setReading(hit.id)}
                        >
                          {hit.title}
                        </button>
                      </h4>
                      <DecisionMeta hit={hit} />
                      {hit.snippet && <p>{hit.snippet}</p>}
                      <div className="judi-actions">
                        <button
                          className="text-button"
                          onClick={() => setReading(hit.id)}
                        >
                          Lire la décision
                        </button>
                        <SourceLink hit={hit} />
                      </div>
                    </article>
                  ))}
                  {results.results.length > 3 && (
                    <Pagination
                      results={results}
                      onPage={(page) => void search(page)}
                    />
                  )}
                </section>
              )}
            </>
          )}
          {reading && (
            <JudilibreReader
              key={reading}
              id={reading}
              expectedEnvironment={status.environment}
              onClose={() => setReading("")}
              onAttach={onAttach}
            />
          )}
        </>
      )}
    </section>
  );
}

export function JudilibreReader(props: ReaderProps) {
  return (
    <Modal title="Décision Judilibre" wide onClose={props.onClose}>
      <LoadDecision
        key={props.id + "-" + props.expectedEnvironment}
        {...props}
      />
    </Modal>
  );
}

export function LoadDecision({
  id,
  expectedEnvironment,
  ...actions
}: ReaderProps) {
  const [decision, setDecision] = useState<JudilibreDecision>();
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    const valid = judilibreIdSchema.safeParse(id);
    if (!valid.success) {
      setError("Cette référence Judilibre n’est pas valide.");
      return;
    }
    // Do not spend a PISTE request if this reader is unmounted immediately
    // (including React's development effect replay).
    queueMicrotask(() => {
      if (request.signal.aborted) return;
      api<JudilibreDecision>(
        "/judilibre/decisions/" + valid.data,
        undefined,
        "GET",
        request.signal,
      )
        .then((result) => {
          if (result.id !== valid.data)
            throw new Error(
              "La décision reçue ne correspond pas à la référence demandée.",
            );
          if (expectedEnvironment && result.environment !== expectedEnvironment)
            throw new Error(
              "L’environnement Judilibre a changé. Rouvrez la recherche ou la veille.",
            );
          if (!request.signal.aborted) setDecision(result);
        })
        .catch((e) => {
          if (!request.signal.aborted) setError(e.message);
        });
    });
    return () => request.abort();
  }, [id, expectedEnvironment, attempt]);
  return (
    <div className="judi-reader">
      {error ? (
        <p role="alert" className="judi-alert">
          {error}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setError("");
              retry((n) => n + 1);
            }}
          >
            Réessayer
          </button>
        </p>
      ) : decision ? (
        <DecisionBody decision={decision} {...actions} />
      ) : (
        <Busy text="Ouverture de la décision…" />
      )}
    </div>
  );
}

// Text areas count CRLF as one character. Preserve the exact source string
// used by the server to check that a selected excerpt belongs to this decision.
function extractRange(raw: string, start: number, end: number) {
  if (!raw.includes("\r\n")) return raw.slice(start, end);
  let first = start,
    last = end;
  for (const match of raw.matchAll(/\r\n/g)) {
    if (match.index! >= last) break;
    if (match.index! < first) first++;
    last++;
  }
  return raw.slice(first, last);
}

function DecisionBody({
  decision: d,
  onClose,
  onAttach,
  renderCheck,
  renderExcerpt,
}: Omit<ReaderProps, "id"> & { decision: JudilibreDecision }) {
  const body = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [selection, setSelection] = useState("");
  const citation = [
    d.title,
    d.ecli && !d.title.includes(d.ecli) && d.ecli,
    d.url,
  ]
    .filter(Boolean)
    .join(" · ");
  const text = selection || d.text;
  const overLimit = text.length > judilibreExcerptLimit;
  const attachable = !!(onAttach && d.sourceToken && d.text.trim());
  const selectable = attachable || !!renderExcerpt;
  // Native selection events cover keyboard, touch and selection handles in
  // read-only textareas, even when React's synthetic select event is absent.
  useEffect(() => {
    const field = body.current;
    if (!field || !selectable) return;
    const update = () =>
      setSelection(
        extractRange(d.text, field.selectionStart, field.selectionEnd),
      );
    field.addEventListener("select", update);
    field.addEventListener("selectionchange", update);
    return () => {
      field.removeEventListener("select", update);
      field.removeEventListener("selectionchange", update);
    };
  }, [d.text, selectable]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(citation);
      setManual(false);
      setCopied(true);
    } catch {
      setManual(true);
      setCopied(false);
    }
  }
  return (
    <>
      <header>
        <h3>{d.title}</h3>
        <DecisionMeta hit={d} />
      </header>
      {d.environment === "sandbox" && (
        <p className="judi-notice">
          Cette décision provient du bac à sable Judilibre.
        </p>
      )}
      <div className="judi-actions">
        <SourceLink hit={d} />
        <button className="text-button" onClick={() => void copy()}>
          <Copy size={15} aria-hidden="true" /> Copier la référence
        </button>
        {copied && <span role="status">Référence copiée.</span>}
      </div>
      {manual && (
        <label>
          Référence à copier manuellement
          <textarea
            readOnly
            rows={2}
            value={citation}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
      {renderCheck?.(d)}
      {renderExcerpt && d.text.trim() && (
        <p className="judi-hint">
          Sélectionnez le passage à citer dans le texte intégral. Distinguez les
          arguments des parties des motifs retenus par la juridiction.
        </p>
      )}
      {attachable && (
        <p className="judi-hint">
          Sélectionnez un passage dans le texte pour ne joindre que cet extrait
          à votre question. L’ajout aux sources ne lance aucune requête IA.
        </p>
      )}
      {d.text.trim() ? (
        <textarea
          className={
            renderExcerpt && d.text.length < 240
              ? "judi-decision judi-short"
              : "judi-decision"
          }
          aria-label="Texte intégral de la décision"
          ref={body}
          readOnly
          value={d.text}
        />
      ) : (
        <p>
          Le texte intégral est indisponible. Consultez la source officielle.
        </p>
      )}
      {renderExcerpt?.(d, selection)}
      {attachable && (
        <>
          <div className="judi-line">
            <p role="status" className="judi-hint">
              {selection ? "Extrait sélectionné" : "Texte intégral"} ·{" "}
              {formatNumber(text.length)} caractères
            </p>
            {selection && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  body.current?.setSelectionRange(0, 0);
                  setSelection("");
                }}
              >
                Effacer la sélection
              </button>
            )}
          </div>
          {overLimit && (
            <p className="judi-notice">
              Sélectionnez un extrait de {formatNumber(judilibreExcerptLimit)}{" "}
              caractères maximum pour l’assistant.
            </p>
          )}
        </>
      )}
      <div className="judi-actions">
        <button className="secondary" type="button" onClick={onClose}>
          Fermer la décision
        </button>
        {attachable && (
          <button
            className="primary"
            type="button"
            disabled={overLimit || !text.trim()}
            onClick={() => {
              onAttach?.({ ...d, text });
              onClose();
            }}
          >
            {selection
              ? "Utiliser l’extrait comme source IA"
              : "Utiliser comme source IA"}
          </button>
        )}
      </div>
    </>
  );
}
