import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./api";
import { focusRow, Modal, useFocusReturn } from "./components";
import ClauseForm, { emptyClause } from "./ClauseForm";
import { useInputDraft } from "./inputDrafts";
import {
  clauseFields,
  clauseTag,
  fillClause,
  latestPublishedClauses,
  type Clause,
  type ClauseText,
  type DocumentClause,
} from "../shared/clauses";
import type { Role } from "./types";
import "./clause-guide.css";

export type InsertClause = {
  tag: string;
  title: string;
  text: string;
  previous?: DocumentClause;
};
type Tab = "Publications" | "Brouillons" | "Dans ce document";
type View =
  | { kind: "browse" }
  | {
      kind: "edit";
      source?: Clause;
      selection?: string;
      id: string;
      form: ClauseText;
      example: string;
    }
  | { kind: "use"; clause: Clause; previous?: DocumentClause };
const filters = {
  family: "Famille",
  contract: "Type de contrat",
  party: "Partie représentée",
};
const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");

export default function ClauseLibrary({
  role,
  connected,
  matterId,
  documentId,
  temporary,
  readSelection,
  readDocument,
  insert,
  onClose,
}: {
  role: Role;
  connected: boolean;
  matterId: string;
  documentId: string;
  temporary: boolean;
  readSelection: () => Promise<string>;
  readDocument: () => Promise<DocumentClause[]>;
  insert: (input: InsertClause) => Promise<void>;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Clause[]>([]);
  const [tab, setTab] = useState<Tab>("Publications");
  const [preparation, setPreparation] = useState<View>({ kind: "browse" });
  const [paused, setPaused] = useState(false);
  const view: View = paused ? { kind: "browse" } : preparation;
  const [used, setUsed] = useState<DocumentClause[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState({ family: "", contract: "", party: "" });
  const [values, setValues] = useState(new Map<string, string>());
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const busy = loading || running;
  const activeTab = useFocusReturn(busy);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ id: string; text: string }>();
  const root = useRef<HTMLFieldSetElement>(null);
  const opener = useRef<string | undefined>(undefined);
  const restoreOpener = useRef(false);
  const blank =
    preparation.kind === "edit" &&
    !preparation.source &&
    !preparation.selection &&
    !preparation.example &&
    !Object.values(preparation.form).some(Boolean);
  const canWrite = role !== "reader";
  const autosave = useInputDraft(
    temporary || !canWrite ? null : "clausier:" + documentId,
    matterId,
    {
      preparation: blank ? ({ kind: "browse" } as View) : preparation,
      values: [...values],
    },
    (saved) => {
      setError("");
      setPreparation(saved.preparation);
      setValues(new Map(saved.values));
      setPaused(false);
      if (saved.preparation.kind === "browse") restoreOpener.current = true;
    },
    { requireLoaded: true },
  );
  const ready = !busy && autosave.ready;
  useLayoutEffect(() => {
    if (!ready || !root.current || error || notice) return;
    if (view.kind !== "browse") {
      root.current
        .querySelector<HTMLElement>(
          ".piece-form :is(select,input,textarea,.primary:not(:disabled))",
        )
        ?.focus();
    } else if (restoreOpener.current) {
      restoreOpener.current = false;
      const button =
        Array.from(
          root.current.querySelectorAll<HTMLButtonElement>(
            "[data-clause-open]",
          ),
        ).find(
          (el) => el.dataset.clauseOpen === opener.current && !el.disabled,
        ) ??
        root.current.querySelector<HTMLButtonElement>(
          "[data-resume-clause], .clause-tabs button[aria-pressed=true]",
        );
      button?.focus();
    }
  }, [view.kind, ready, error, notice]);
  function pause() {
    restoreOpener.current = true;
    setPaused(true);
    setError("");
  }
  useEffect(() => {
    let active = true;
    api<Clause[]>("/clauses")
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setRunning(true);
    setError("");
    setNotice(undefined);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setRunning(false);
    }
  }
  async function browse(next: Tab) {
    const data = await api<Clause[]>("/clauses");
    if (next === "Dans ce document") setUsed(await readDocument());
    setRows(data);
    setTab(next);
    setPaused(true);
    setQuery("");
    setFilter({ family: "", contract: "", party: "" });
  }
  const published = latestPublishedClauses(rows);
  const catalogue =
    tab === "Brouillons"
      ? rows.filter((c) => c.status === "draft")
      : [...published.values()];
  const listed = catalogue
    .filter(
      (c) =>
        fold(c.title + " " + c.body).includes(fold(query.trim())) &&
        (Object.keys(filter) as (keyof typeof filter)[]).every(
          (k) => !filter[k] || filter[k] === c[k],
        ),
    )
    .sort((a, b) => a.title.localeCompare(b.title, "fr"));
  function start(next: View, origin: string) {
    if (
      paused &&
      !blank &&
      preparation.kind !== "browse" &&
      !window.confirm("Remplacer la préparation de clause en cours ?")
    )
      return;
    opener.current = origin;
    setValues(new Map());
    setPreparation(next);
    setPaused(false);
    setNotice(undefined);
    setError("");
  }
  function edit(source?: Clause, selection?: string) {
    start(
      {
        kind: "edit",
        id: source?.id ?? crypto.randomUUID(),
        source,
        selection,
        form: source ?? { ...emptyClause, body: selection ?? "" },
        example: "",
      },
      source ? "edit-" + source.id : selection ? "selection" : "new",
    );
  }
  function useClause(clause: Clause, previous?: DocumentClause) {
    start(
      { kind: "use", clause, previous },
      previous ? "replace-" + previous.controlId : "insert-" + clause.id,
    );
  }
  function saved(record: Clause) {
    setRows((old) => [
      record,
      ...old.filter(
        (c) => c.id !== record.id || c.revision !== record.revision,
      ),
    ]);
    if (!paused) {
      setPreparation({ kind: "browse" });
      setValues(new Map());
    }
    setTab(record.status === "draft" ? "Brouillons" : "Publications");
    setQuery("");
    setFilter({ family: "", contract: "", party: "" });
  }
  function save(content: ClauseText) {
    if (view.kind === "edit")
      void run(async () => {
        if (!(await autosave.flush()))
          throw new Error(
            "Vérifiez votre préparation avant de partager le brouillon.",
          );
        const revision = autosave.revision();
        const inputDraft =
          revision !== undefined && autosave.identity
            ? { ...autosave.identity, revision, documentId, matterId }
            : undefined;
        const record = await api<Clause>("/clauses/drafts", {
          inputDraft,
          id: view.id,
          expected: view.source?.stamp ?? null,
          content,
        });
        autosave.consumed(inputDraft?.revision);
        saved(record);
        setNotice({
          id: record.id,
          text: "Brouillon enregistré pour relecture.",
        });
      });
  }
  const fields = view.kind === "use" ? clauseFields(view.clause.body) : [];
  const preview =
    view.kind === "use"
      ? fillClause(
          view.clause.body,
          new Map(
            fields.map((f) => [f, values.get(f)?.trim() || "{{" + f + "}}"]),
          ),
        )
      : "";
  return (
    <Modal
      wide
      title="Clausier"
      closeDisabled={running}
      onClose={async () => {
        if (lock.current) return;
        if (await autosave.flush()) onClose();
        else
          setError(
            "Impossible d’enregistrer votre préparation. Vérifiez le brouillon avant de fermer.",
          );
      }}
    >
      {autosave.status && (
        <div className="clause-draft" inert={running}>
          {autosave.status}
        </div>
      )}
      <fieldset className="clausier" disabled={!ready} ref={root}>
        {view.kind === "browse" && (
          <>
            {paused && preparation.kind !== "browse" && (
              <button
                type="button"
                className="secondary"
                data-resume-clause
                onClick={() => {
                  opener.current = undefined;
                  setError("");
                  setNotice(undefined);
                  setPaused(false);
                }}
              >
                Reprendre la préparation de la clause
              </button>
            )}
            <nav className="clause-tabs" aria-label="Rubriques du clausier">
              {(
                [
                  "Publications",
                  ...(canWrite ? ["Brouillons"] : []),
                  "Dans ce document",
                ] as Tab[]
              ).map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  disabled={t === "Dans ce document" && !connected}
                  onClick={(event) => {
                    activeTab.current = event.currentTarget;
                    void run(() => browse(t));
                  }}
                >
                  {t}
                </button>
              ))}
            </nav>
            {!connected && (
              <p className="clause-connection">
                Connectez Euro-Office pour consulter les clauses insérées dans
                le document.
              </p>
            )}
            {tab !== "Dans ce document" && (
              <>
                {catalogue.length > 0 && (
                  <>
                    <label>
                      Rechercher une clause
                      <input
                        type="search"
                        placeholder="Titre ou texte de la variante"
                        value={query}
                        onKeyDown={(e) => {
                          if (e.key === "Escape" && query) {
                            e.preventDefault();
                            e.stopPropagation();
                            setQuery("");
                          }
                        }}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <div className="clause-fields">
                      {(Object.keys(filter) as (keyof typeof filter)[]).map(
                        (k) => (
                          <label key={k}>
                            {filters[k]}
                            <select
                              value={filter[k]}
                              onChange={(e) =>
                                setFilter({ ...filter, [k]: e.target.value })
                              }
                            >
                              <option value="">Toutes les options</option>
                              {[...new Set(catalogue.map((c) => c[k]))]
                                .sort()
                                .map((v) => (
                                  <option key={v}>{v}</option>
                                ))}
                            </select>
                          </label>
                        ),
                      )}
                    </div>
                  </>
                )}
                {canWrite && (
                  <div className="clause-actions">
                    <button
                      className="secondary"
                      data-clause-open="new"
                      onClick={() => edit()}
                    >
                      Nouvelle clause
                    </button>
                    <button
                      className="secondary"
                      disabled={!connected}
                      data-clause-open="selection"
                      onClick={() =>
                        void run(async () => {
                          const text = await readSelection();
                          if (!text?.trim())
                            throw new Error(
                              "Sélectionnez le passage à reprendre dans Word, puis rouvrez le clausier.",
                            );
                          edit(undefined, text);
                        })
                      }
                    >
                      Reprendre la sélection Word
                    </button>
                  </div>
                )}
                {!busy && !listed.length && (
                  <p>
                    {catalogue.length
                      ? "Aucune variante ne correspond à la recherche."
                      : tab === "Brouillons"
                        ? "Aucun brouillon à relire."
                        : "Aucune clause publiée dans cet espace."}
                  </p>
                )}
                {listed.map((c) => (
                  <article className="clause-item" key={c.id}>
                    <small>
                      {c.family} · {c.contract} · {c.party} · v{c.revision}
                    </small>
                    <h3>{c.title}</h3>
                    {notice?.id === c.id && (
                      <p role="status" ref={focusRow} tabIndex={-1}>
                        {notice.text}
                      </p>
                    )}
                    <p>
                      <strong>Quand l’utiliser</strong> · {c.guidance}
                    </p>
                    <details open={tab === "Brouillons"}>
                      <summary>Formulation</summary>
                      <p className="clause-text">{c.body}</p>
                    </details>
                    <div className="clause-actions">
                      {canWrite && c.status === "published" && (
                        <button
                          className="primary"
                          disabled={!connected}
                          data-clause-open={"insert-" + c.id}
                          onClick={() => useClause(c)}
                        >
                          Préparer l’insertion
                        </button>
                      )}
                      {canWrite && (
                        <button
                          className="secondary"
                          data-clause-open={"edit-" + c.id}
                          onClick={() =>
                            edit(
                              rows.find(
                                (r) => r.id === c.id && r.status === "draft",
                              ) ?? c,
                            )
                          }
                        >
                          {c.status === "published"
                            ? "Réviser"
                            : "Modifier le brouillon"}
                        </button>
                      )}
                      {role === "admin" && c.status === "draft" && (
                        <button
                          className="primary"
                          onClick={() =>
                            void run(async () => {
                              saved(
                                await api<Clause>("/clauses/publish", {
                                  id: c.id,
                                  expected: c.stamp,
                                }),
                              );
                              setNotice({
                                id: c.id,
                                text: "Version publiée dans cet espace.",
                              });
                            })
                          }
                        >
                          Publier la version {c.revision}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </>
            )}
            {tab === "Dans ce document" && (
              <>
                {!used.length && (
                  <p>Aucune clause du clausier dans ce document.</p>
                )}
                {used.map((u) => {
                  const previous = rows.find(
                    (c) => c.status === "published" && clauseTag(c) === u.tag,
                  );
                  const latest = previous && published.get(previous.id);
                  return (
                    <article className="clause-item" key={u.controlId}>
                      <h3>
                        {previous?.title ??
                          "Clause provenant d’un autre catalogue"}
                      </h3>
                      <p>Version insérée · v{u.tag.split(":")[2]}</p>
                      <p className="clause-text">{u.text}</p>
                      {latest &&
                        previous &&
                        latest.revision > previous.revision && (
                          <>
                            <details>
                              <summary>
                                Comparer avec la version {latest.revision}
                              </summary>
                              <strong>
                                Formulation publiée en v{previous.revision}
                              </strong>
                              <p className="clause-text">{previous.body}</p>
                              <strong>
                                Formulation publiée en v{latest.revision}
                              </strong>
                              <p className="clause-text">{latest.body}</p>
                            </details>
                            {canWrite && (
                              <button
                                className="secondary"
                                data-clause-open={"replace-" + u.controlId}
                                onClick={() => useClause(latest, u)}
                              >
                                Préparer la mise à jour
                              </button>
                            )}
                          </>
                        )}
                    </article>
                  );
                })}
              </>
            )}
          </>
        )}
        {view.kind === "edit" && (
          <ClauseForm
            source={view.source}
            selection={view.selection}
            form={view.form}
            example={view.example}
            onChange={(form, example) =>
              setPreparation({ ...view, form, example })
            }
            onSave={save}
            onCancel={pause}
          />
        )}
        {view.kind === "use" && (
          <form
            className="piece-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (!(await autosave.flush()))
                  throw new Error(
                    "Vérifiez votre préparation avant de l’insérer dans Word.",
                  );
                await insert({
                  tag: clauseTag(view.clause),
                  title: view.clause.title,
                  text: fillClause(view.clause.body, values),
                  previous: view.previous,
                });
                await autosave.clear();
                onClose();
              });
            }}
          >
            <h3>
              {view.clause.title} · v{view.clause.revision}
            </h3>
            <p>{view.clause.guidance}</p>
            {fields.map((name) => (
              <label key={name}>
                {name}
                <input
                  required
                  maxLength={400}
                  value={values.get(name) ?? ""}
                  onChange={(e) =>
                    setValues(new Map(values).set(name, e.target.value))
                  }
                />
              </label>
            ))}
            {view.previous && (
              <div>
                <strong>Passage actuel dans Word</strong>
                <p className="clause-text">{view.previous.text}</p>
              </div>
            )}
            <div>
              <strong>Texte à insérer</strong>
              <p className="clause-text">{preview}</p>
            </div>
            <div className="clause-actions">
              <button type="button" className="secondary" onClick={pause}>
                Retour au clausier
              </button>
              <button
                className="primary"
                disabled={
                  !connected || fields.some((f) => !values.get(f)?.trim())
                }
              >
                {view.previous ? "Remplacer ce passage" : "Insérer au curseur"}
              </button>
            </div>
          </form>
        )}
        {busy && <p role="status">Chargement en cours…</p>}
        {error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error}
          </p>
        )}
      </fieldset>
    </Modal>
  );
}
