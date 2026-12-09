import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Modal } from "./components";
import ClauseForm from "./ClauseForm";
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

export type InsertClause = {
  tag: string;
  title: string;
  text: string;
  previous?: DocumentClause;
};
type Tab = "Publications" | "Brouillons" | "Dans ce document";
type View =
  | { kind: "browse" }
  | { kind: "edit"; source?: Clause; selection?: string; id: string }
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
  readSelection,
  readDocument,
  insert,
  onClose,
}: {
  role: Role;
  connected: boolean;
  readSelection: () => Promise<string>;
  readDocument: () => Promise<DocumentClause[]>;
  insert: (input: InsertClause) => Promise<void>;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Clause[]>([]);
  const [tab, setTab] = useState<Tab>("Publications");
  const [view, setView] = useState<View>({ kind: "browse" });
  const [used, setUsed] = useState<DocumentClause[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState({ family: "", contract: "", party: "" });
  const [values, setValues] = useState(new Map<string, string>());
  const [busy, setBusy] = useState(true);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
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
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function browse(next: Tab) {
    const data = await api<Clause[]>("/clauses");
    if (next === "Dans ce document") setUsed(await readDocument());
    setRows(data);
    setTab(next);
    setView({ kind: "browse" });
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
  const canWrite = role !== "reader";
  function edit(source?: Clause, selection?: string) {
    setView({
      kind: "edit",
      id: source?.id ?? crypto.randomUUID(),
      source,
      selection,
    });
    setNotice("");
    setError("");
  }
  function useClause(clause: Clause, previous?: DocumentClause) {
    setValues(new Map());
    setView({ kind: "use", clause, previous });
    setError("");
    setNotice("");
  }
  function saved(record: Clause) {
    setRows((old) => [
      record,
      ...old.filter(
        (c) => c.id !== record.id || c.revision !== record.revision,
      ),
    ]);
    setView({ kind: "browse" });
    setTab(record.status === "draft" ? "Brouillons" : "Publications");
    setQuery("");
    setFilter({ family: "", contract: "", party: "" });
  }
  function save(content: ClauseText) {
    if (view.kind === "edit")
      void run(async () => {
        saved(
          await api<Clause>("/clauses/drafts", {
            id: view.id,
            expected: view.source?.stamp ?? null,
            content,
          }),
        );
        setNotice("Brouillon enregistré pour relecture.");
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
      onClose={() => {
        if (!lock.current) onClose();
      }}
    >
      <fieldset className="clausier" disabled={busy}>
        {view.kind === "browse" && (
          <>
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
                  onClick={() => void run(() => browse(t))}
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
                    <button className="secondary" onClick={() => edit()}>
                      Nouvelle clause
                    </button>
                    <button
                      className="secondary"
                      disabled={!connected}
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
                          onClick={() => useClause(c)}
                        >
                          Préparer l’insertion
                        </button>
                      )}
                      {canWrite && (
                        <button
                          className="secondary"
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
                              setNotice("Version publiée dans cet espace.");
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
            onSave={save}
            onCancel={() => setView({ kind: "browse" })}
          />
        )}
        {view.kind === "use" && (
          <form
            className="piece-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await insert({
                  tag: clauseTag(view.clause),
                  title: view.clause.title,
                  text: fillClause(view.clause.body, values),
                  previous: view.previous,
                });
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
              <button
                type="button"
                className="secondary"
                onClick={() => setView({ kind: "browse" })}
              >
                Retour au clausier
              </button>
              <button
                className="primary"
                disabled={fields.some((f) => !values.get(f)?.trim())}
              >
                {view.previous ? "Remplacer ce passage" : "Insérer au curseur"}
              </button>
            </div>
          </form>
        )}
        {busy && <p role="status">Chargement en cours…</p>}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </fieldset>
    </Modal>
  );
}
