import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { focusRow } from "./components";
import { JudilibreReader } from "./JudilibreSearch";
import type {
  JudilibreHit,
  JudilibreDecision,
  JudilibreResults,
} from "../shared/judilibre";
import {
  findCell,
  sampleStats,
  type ResearchSheet,
  type ResearchRow,
  type ResearchColumn,
} from "../shared/research";
import "./research.css";
const path = (mid: string) => "/matters/" + mid + "/research";
const changed = "peritumia-research-table";
export function AddPrecedent({
  mid,
  decision,
}: {
  mid: string;
  decision: JudilibreDecision;
}) {
  const [state, setState] = useState(""),
    [error, setError] = useState("");
  const add = async () => {
    setState("Ajout en cours…");
    setError("");
    try {
      await api(path(mid), {
        action: "add",
        id: decision.id,
        token: decision.sourceToken,
      });
      setState("Décision ajoutée au tableau du dossier.");
      window.dispatchEvent(new CustomEvent(changed, { detail: mid }));
    } catch (e) {
      setError((e as Error).message);
      setState("");
    }
  };
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={!!state}
        onClick={() => void add()}
      >
        Ajouter au tableau de jurisprudence
      </button>
      {state && <span role="status">{state}</span>}
      {error && <span role="alert">{error}</span>}
    </>
  );
}

type Edit = { row: ResearchRow; column: ResearchColumn };
type Update = (body: unknown) => Promise<boolean>;
function Correction({
  mid,
  edit,
  update,
  cancel,
}: {
  mid: string;
  edit: Edit;
  update: Update;
  cancel: () => void;
}) {
  const { row, column } = edit;
  const cell = row.cells[column.id];
  const [value, setValue] = useState(cell.value),
    [quote, setQuote] = useState(cell.quote);
  const [source, setSource] = useState<JudilibreDecision>();
  const draft = useInputDraft(
    `precedent:${row.hit.environment}:${row.hit.id}:${column.id}:${cell.at || row.at}`,
    mid,
    { value, quote },
    (saved) => {
      setValue(saved.value);
      setQuote(saved.quote);
    },
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open() {
    setBusy(true);
    setError("");
    try {
      const s = await api<JudilibreDecision>(
        "/judilibre/decisions/" + row.hit.id,
      );
      if (row.hit.id !== s.id || s.environment !== row.hit.environment)
        throw new Error("Environnement ou décision modifiés.");
      setSource(s);
      if (!quote) {
        const next = findCell(s.text, column);
        setQuote(next.quote);
        if (!value) setValue(next.value);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy || !draft.ready}>
      <legend>Relire · {column.title}</legend>
      {draft.status}
      <strong>{row.hit.title}</strong>
      <small>Expressions recherchées · {column.terms}</small>
      <button type="button" className="text-button" onClick={() => void open()}>
        Rechercher l’extrait dans Judilibre
      </button>
      {source && (
        <label>
          Texte officiel · sélectionnez le passage utile
          <textarea
            readOnly
            rows={8}
            value={source.text}
            onSelect={(e) => {
              const el = e.currentTarget;
              const t = el.value.slice(el.selectionStart, el.selectionEnd);
              if (t.trim()) setQuote(t.trim());
            }}
          />
        </label>
      )}
      <label>
        Extrait exact · 800 caractères maximum
        <textarea
          readOnly={!source}
          rows={3}
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
        />
      </label>
      <label>
        Réponse retenue
        <textarea
          rows={2}
          maxLength={800}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="research-line">
        <button
          type="button"
          className="primary"
          disabled={
            !quote.trim() ||
            quote.length > 800 ||
            !value.trim() ||
            (!!source && !source.text.includes(quote.trim()))
          }
          onClick={async () => {
            setBusy(true);
            const ok = await update({
              action: "edit",
              id: row.hit.id,
              environment: row.hit.environment,
              column: column.id,
              value,
              quote,
              token: source?.sourceToken,
            });
            setBusy(false);
            if (ok) {
              await draft.clear();
              cancel();
            }
          }}
        >
          Valider la case
        </button>
        <button type="button" className="secondary" onClick={cancel}>
          Annuler
        </button>
      </div>
    </fieldset>
  );
}

export function Precedents({ mid }: { mid: string }) {
  const [data, setData] = useState<ResearchSheet>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [title, setTitle] = useState(""),
    [terms, setTerms] = useState("");
  const [query, setQuery] = useState(""),
    [results, setResults] = useState<JudilibreResults>(),
    [read, setRead] = useState<JudilibreHit>();
  const [filter, setFilter] = useState(""),
    [since, setSince] = useState(""),
    [until, setUntil] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const [open, setOpen] = useState(false),
    [refresh, setRefresh] = useState(0);
  const panel = useRef<HTMLDetailsElement>(null);
  const criterion = useRef<HTMLDetailsElement>(null);
  useResumeInput(mid, (key) => {
    if (
      (!key.startsWith("precedent:") && key !== "precedent-criterion") ||
      !panel.current
    )
      return;
    if (!open) {
      panel.current.open = true;
      focusRow(panel.current.querySelector("summary"));
      return;
    }
    if (!data?.writable || edit) return;
    if (key === "precedent-criterion" && criterion.current) {
      criterion.current.open = true;
      focusRow(criterion.current.querySelector("summary"));
      return true;
    }
    for (const row of data.rows) {
      const column = data.columns.find(
        (col) =>
          key ===
          `precedent:${row.hit.environment}:${row.hit.id}:${col.id}:${row.cells[col.id].at || row.at}`,
      );
      if (column) {
        setEdit({ row, column });
        return true;
      }
    }
  });
  const draft = useInputDraft(
    open && data?.writable ? "precedent-criterion" : null,
    mid,
    { title, terms },
    (saved) => {
      setTitle(saved.title);
      setTerms(saved.terms);
    },
  );
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const listener = (e: Event) => {
      if ((e as CustomEvent).detail === mid) setRefresh((n) => n + 1);
    };
    window.addEventListener(changed, listener);
    api<ResearchSheet>(path(mid), undefined, "GET", ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) {
          setData(result);
          setEdit(undefined);
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      });
    return () => {
      ctrl.abort();
      window.removeEventListener(changed, listener);
    };
  }, [mid, open, refresh]);
  async function mutate(command: unknown) {
    setBusy(true);
    setError("");
    try {
      const response = await api<ResearchSheet>(path(mid), command);
      setData(response);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const revise: Update = (body) =>
    mutate({ ...(body as object), revision: data?.revision });
  async function search() {
    setError("");
    setBusy(true);
    setResults(undefined);
    try {
      setResults(
        await api<JudilibreResults>("/judilibre/search", {
          query: query.trim(),
          pageSize: 10,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function visible(hit: JudilibreHit) {
    return (
      (!since || hit.date >= since) &&
      (!until || hit.date <= until) &&
      [hit.title, hit.chamber, hit.solution, hit.jurisdiction, hit.ecli]
        .join(" ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase())
    );
  }
  const rows = (data?.rows || []).filter((r) => visible(r.hit));
  async function download(format: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api" + path(mid) + "/export", {
        method: "POST",
        headers: {
          "x-peritumia-client": "local",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          revision: data?.revision,
          format,
          ids: rows.map((r) => r.hit.environment + ":" + r.hit.id),
        }),
      });
      if (!r.ok) throw new Error((await r.json()).error);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "jurisprudence." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      ref={panel}
      className="judilibre-watch research-view"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Comparer les décisions Judilibre</summary>
      <p>
        Un tableau par dossier, jusqu’à 50 décisions et 12 critères. Les
        suggestions locales repèrent des expressions dans le texte. Confirmez le
        contexte et les montants avant utilisation.
      </p>
      <button
        className="text-button"
        type="button"
        onClick={() => {
          setError("");
          setRefresh((n) => n + 1);
        }}
      >
        Actualiser le tableau
      </button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {data.writable && !edit && (
            <>
              <fieldset disabled={busy}>
                <legend>Sélection de jurisprudence</legend>
                <label>
                  Recherche transmise à Judilibre sans données du client
                  <input
                    value={query}
                    maxLength={500}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Mots-clés ou pourvoi"
                  />
                </label>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void search()}
                  disabled={query.trim().length < 2}
                >
                  Rechercher pour le tableau
                </button>
                {results && (
                  <small>
                    {results.results.length} résultat(s) sur {results.total} ·
                    affinez la recherche au besoin
                  </small>
                )}
                {results?.results.map((hit) => (
                  <button
                    type="button"
                    className="text-button"
                    key={hit.id}
                    onClick={() => setRead(hit)}
                  >
                    Lire et sélectionner · {hit.title}
                  </button>
                ))}
              </fieldset>
              <details ref={criterion}>
                <summary>Personnaliser les critères</summary>
                {draft.status}
                <p>
                  Les nouveaux critères sont repérés lors de l’ajout d’une
                  décision. Pour les anciennes lignes, ouvrez la case et
                  relancez la recherche de l’extrait.
                </p>
                {data.columns.slice(4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Enlever ce critère et ses réponses ?"))
                        void revise({ action: "drop", column: c.id });
                    }}
                  >
                    Supprimer · {c.title}
                  </button>
                ))}
                <div className="research-line">
                  <label>
                    Nom du critère
                    <input
                      value={title}
                      maxLength={80}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    Expressions séparées par une virgule
                    <input
                      placeholder="préavis, rupture"
                      value={terms}
                      maxLength={150}
                      onChange={(e) => setTerms(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={
                      busy || !draft.ready || !terms.trim() || !title.trim()
                    }
                    onClick={async () => {
                      if (await revise({ action: "column", title, terms })) {
                        await draft.clear();
                        setTitle("");
                        setTerms("");
                      }
                    }}
                  >
                    Ajouter un critère
                  </button>
                </div>
              </details>
            </>
          )}
          {data.rows.length > 0 && (
            <>
              <div className="research-line">
                <label>
                  Juridiction, chambre ou solution
                  <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  />
                </label>
                <label>
                  Du
                  <input
                    type="date"
                    value={since}
                    onChange={(e) => setSince(e.target.value)}
                  />
                </label>
                <label>
                  Au
                  <input
                    type="date"
                    value={until}
                    onChange={(e) => setUntil(e.target.value)}
                  />
                </label>
              </div>
              <strong>
                {rows.length} décision(s) affichée(s) sur {data.rows.length}
              </strong>
              {["asked", "awarded"].map((id, i) => (
                <small key={id}>
                  {i === 0 ? "Demandé" : "Accordé"} ·{" "}
                  {sampleStats(
                    rows.filter((r) => r.hit.environment === "production"),
                    id,
                  )}{" "}
                  · production uniquement
                </small>
              ))}
              <p>
                Échantillon choisi par le cabinet, sans valeur prédictive. Les
                exports reprennent la sélection visible et les propositions à
                vérifier.
              </p>
              {data.canExport && rows.length > 0 && (
                <div className="research-line">
                  {["xlsx", "docx"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => void download(f)}
                    >
                      Exporter la sélection {f === "xlsx" ? "Excel" : "Word"}
                    </button>
                  ))}
                </div>
              )}
              {edit && (
                <Correction
                  mid={mid}
                  edit={edit}
                  update={revise}
                  cancel={() => setEdit(undefined)}
                />
              )}
              <div className="research-scroll" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>Décision</th>
                      {data.columns.map((c) => (
                        <th key={c.id}>{c.title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.hit.id + row.hit.environment}>
                        <th scope="row">
                          {row.hit.environment === "sandbox" && (
                            <small>ESSAI</small>
                          )}
                          {row.hit.title}
                          <small>
                            {row.hit.solution} · {row.hit.ecli}
                          </small>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => setRead(row.hit)}
                          >
                            Relire sur Judilibre
                          </button>
                          {data.writable && (
                            <button
                              type="button"
                              className="text-button"
                              disabled={busy || !!edit}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Retirer la décision et ses réponses du tableau ?",
                                  )
                                )
                                  void revise({
                                    action: "remove",
                                    id: row.hit.id,
                                    environment: row.hit.environment,
                                  });
                              }}
                            >
                              Retirer du tableau
                            </button>
                          )}
                        </th>
                        {data.columns.map((column) => {
                          const cell = row.cells[column.id];
                          return (
                            <td key={column.id}>
                              {cell.value || "Non relevé"}
                              <small>
                                {cell.at
                                  ? "Validé · " + cell.reviewer
                                  : "À vérifier"}
                              </small>
                              {cell.quote && (
                                <details>
                                  <summary>
                                    Source · position {cell.offset + 1}
                                  </summary>
                                  <blockquote>{cell.quote}</blockquote>
                                </details>
                              )}
                              {data.writable && (
                                <button
                                  type="button"
                                  className="text-button"
                                  disabled={busy || !!edit}
                                  onClick={(e) => {
                                    setEdit({ row, column });
                                    const target =
                                      e.currentTarget.closest(
                                        ".research-scroll",
                                      );
                                    requestAnimationFrame(() =>
                                      target?.previousElementSibling?.scrollIntoView(
                                        { block: "center" },
                                      ),
                                    );
                                  }}
                                >
                                  Relire la case
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {!data.rows.length && <p>Aucune décision sélectionnée.</p>}
          {read && (
            <JudilibreReader
              id={read.id}
              expectedEnvironment={read.environment}
              onClose={() => setRead(undefined)}
              renderCheck={(d) =>
                data.writable &&
                !data.rows.some(
                  (r) =>
                    r.hit.id === d.id && r.hit.environment === d.environment,
                ) ? (
                  <AddPrecedent mid={mid} decision={d} />
                ) : (
                  <p role="status">
                    Décision enregistrée dans le tableau du dossier.
                  </p>
                )
              }
            />
          )}
        </>
      )}
    </details>
  );
}
