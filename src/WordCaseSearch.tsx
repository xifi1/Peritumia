import { useEffect, useRef, useState } from "react";
import { Scales } from "@phosphor-icons/react";
import { suggestedTerms } from "../shared/context-search";
import {
  caseCitation,
  casePositions,
  excerptLimit,
} from "../shared/case-citation";
import {
  judilibreJurisdictions,
  type JudilibreResults,
} from "../shared/judilibre";
import { Modal, Busy } from "./components";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { environments, useJudilibreStatus } from "./JudilibreSettings";
import { LoadDecision } from "./JudilibreSearch";

type Props = {
  draftId?: string;
  matterId: string;
  busy: boolean;
  read: () => Promise<string>;
  append: (selection: string, text: string) => Promise<void>;
};
const emptyReview = { source: "", excerpt: "", position: "", note: "" };
const initial = { query: "", jurisdiction: "cc", ...emptyReview };

export default function WordCaseSearch(props: Props) {
  const [selection, select] = useState<string>();
  const [loading, pending] = useState(false);
  const [message, notify] = useState("");
  useResumeInput(props.matterId, (key) => {
    if (props.draftId && key === "editor-case:" + props.draftId) {
      select("");
      return true;
    }
  });
  async function start() {
    pending(true);
    notify("");
    try {
      const current = await props.read();
      select(current || "");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      pending(false);
    }
  }
  return (
    <>
      <button
        className="secondary"
        disabled={props.busy || loading}
        onClick={() => void start()}
      >
        <Scales size={17} /> Jurisprudence sur la sélection
      </button>
      {message && <p role="status">{message}</p>}
      {selection !== undefined && (
        <SearchDialog
          {...props}
          selection={selection}
          close={(done) => {
            select(undefined);
            if (done) notify("Citation ajoutée à la fin du document.");
          }}
        />
      )}
    </>
  );
}

function SearchDialog({
  draftId,
  matterId,
  selection,
  append,
  busy,
  close,
}: Props & {
  selection: string;
  close: (inserted?: boolean) => void;
}) {
  const { status, placeholder } = useJudilibreStatus();
  const [form, set] = useState(() => ({
    ...initial,
    query: suggestedTerms(selection),
  }));
  const [reviewed, confirm] = useState(false);
  const [approved, approve] = useState(false);
  const [error, fail] = useState("");
  const [working, work] = useState("");
  const [result, list] = useState<JudilibreResults>();
  const [id, open] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function update(patch: Partial<typeof form>) {
    set((current) => ({ ...current, ...patch }));
    approve(false);
  }
  function changeQuery(patch: Partial<typeof form>) {
    confirm(false);
    update(patch);
    list(undefined);
    open("");
    fail("");
  }
  const autosave = useInputDraft(
    draftId ? "editor-case:" + draftId : null,
    matterId,
    form,
    changeQuery,
  );
  async function search() {
    if (!status?.configured || !form.query.trim() || !reviewed || working)
      return;
    confirm(false);
    work("Recherche Judilibre…");
    fail("");
    list(undefined);
    const c = new AbortController();
    request.current = c;
    try {
      const results = await api<JudilibreResults>(
        "/judilibre/search",
        {
          query: form.query.trim(),
          jurisdiction: form.jurisdiction || undefined,
          pageSize: 10,
        },
        "POST",
        c.signal,
      );
      if (results.results.some((hit) => hit.environment !== status.environment))
        throw new Error(
          "L’environnement Judilibre a changé. Rouvrez la recherche.",
        );
      if (!c.signal.aborted) list(results);
    } catch (e) {
      if (!c.signal.aborted) fail((e as Error).message);
    } finally {
      if (!c.signal.aborted) work("");
    }
  }
  async function insert(citation: string) {
    if (busy || working || !selection.trim() || !approved) return;
    approve(false);
    work("Insertion de la citation…");
    fail("");
    try {
      await append(selection, citation);
      await autosave.clear();
      close(true);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work("");
    }
  }
  return (
    <Modal
      title="Jurisprudence sur la sélection"
      wide
      onClose={() => {
        if (!working || !id) close();
      }}
    >
      {id && status ? (
        <>
          <LoadDecision
            key={id}
            id={id}
            expectedEnvironment={status.environment}
            onClose={() => {
              if (!working) {
                open("");
                fail("");
                approve(false);
              }
            }}
            renderExcerpt={(decision, selected) => {
              if (decision.environment !== "production")
                return (
                  <p className="judi-notice">
                    Insertion indisponible pour les données d’essai.
                  </p>
                );
              const quote = form.source === id ? form.excerpt : "";
              const citation = caseCitation(decision, form);
              return (
                <>
                  <div className="judi-actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={
                        !selected.trim() ||
                        selected.length > excerptLimit ||
                        !!working
                      }
                      onClick={() => {
                        if (
                          form.source &&
                          form.source !== id &&
                          !window.confirm(
                            "Remplacer l’extrait et la note de portée de l’autre décision ?",
                          )
                        )
                          return;
                        update({
                          ...(form.source !== id ? emptyReview : {}),
                          source: id,
                          excerpt: selected.trim(),
                        });
                      }}
                    >
                      Retenir cet extrait
                    </button>
                    <small>
                      {selected.length} / {excerptLimit} caractères
                    </small>
                  </div>
                  {quote && (
                    <>
                      <p className="judi-notice">« {quote} »</p>
                      {!decision.text.includes(quote) && (
                        <p role="alert">
                          Cet extrait a changé. Sélectionnez à nouveau les mots
                          à citer.
                        </p>
                      )}
                      <label>
                        Portée pour le passage Word
                        <select
                          value={form.position}
                          onChange={(e) => update({ position: e.target.value })}
                        >
                          <option value="">Qualifier la décision</option>
                          {casePositions.map((position) => (
                            <option key={position}>{position}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Motifs et limites de l’analogie
                        <textarea
                          rows={3}
                          maxLength={1000}
                          value={form.note}
                          onChange={(e) => update({ note: e.target.value })}
                        />
                      </label>
                      {autosave.status}
                      {citation && (
                        <>
                          <strong>Aperçu de l’insertion</strong>
                          <p style={{ whiteSpace: "pre-wrap" }}>{citation}</p>
                        </>
                      )}
                      <label className="search-toggle">
                        <input
                          type="checkbox"
                          checked={approved}
                          onChange={(e) => approve(e.target.checked)}
                        />
                        J’ai vérifié la référence, l’extrait et sa portée pour
                        ce passage.
                      </label>
                      <button
                        className="primary"
                        disabled={
                          !approved ||
                          !citation ||
                          !!working ||
                          busy ||
                          !selection.trim()
                        }
                        onClick={() => citation && void insert(citation)}
                      >
                        Insérer en fin de document
                      </button>
                    </>
                  )}
                  {error && (
                    <p className="judi-alert" role="alert">
                      {error}
                    </p>
                  )}
                  {working && <Busy text={working} />}
                </>
              );
            }}
          />
        </>
      ) : (
        <div className="modal-form judi-search case-research">
          {selection.trim() ? (
            <details>
              <summary>Passage Word · conservé dans l’éditeur</summary>
              <p>
                {selection.slice(0, 1200)}
                {selection.length > 1200 && "…"}
              </p>
            </details>
          ) : (
            <p className="judi-notice">
              Sélectionnez un passage dans Word puis rouvrez cette fenêtre pour
              rechercher et insérer une citation. Vous pouvez relire votre
              brouillon ici.
            </p>
          )}
          {!status ? (
            placeholder
          ) : !status.configured ? (
            <p className="judi-notice">
              Activez Judilibre dans les paramètres de l’espace pour rechercher
              des décisions.
            </p>
          ) : (
            <p className="judi-hint">
              Judilibre · {environments[status.environment]}. Seuls la requête
              validée et le filtre seront envoyés. Retirez les noms, références
              de dossier et faits identifiants.
            </p>
          )}
          <div className="search-fields">
            <label>
              Requête publique à relire
              <input
                value={form.query}
                maxLength={240}
                placeholder="Décrivez la question de droit"
                disabled={!autosave.ready || !!working}
                onChange={(e) => changeQuery({ query: e.target.value })}
              />
            </label>
            <label>
              Juridiction
              <select
                value={form.jurisdiction}
                disabled={!autosave.ready || !!working}
                onChange={(e) => changeQuery({ jurisdiction: e.target.value })}
              >
                <option value="">Toutes</option>
                {Object.entries(judilibreJurisdictions).map(([v, l]) => (
                  <option value={v} key={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {suggestedTerms(selection) &&
            form.query !== suggestedTerms(selection) && (
              <button
                className="text-button"
                onClick={() =>
                  changeQuery({ query: suggestedTerms(selection) })
                }
                disabled={!autosave.ready || !!working}
              >
                Reprendre les termes de cette sélection
              </button>
            )}
          {autosave.status}
          {form.source && (
            <p className="judi-hint">
              Une note de portée est conservée. Relancez la recherche puis
              ouvrez la décision correspondante pour la vérifier.
            </p>
          )}
          <label className="search-toggle">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={!!working}
              onChange={(e) => confirm(e.target.checked)}
            />{" "}
            J’ai relu cette requête et retiré les informations confidentielles.
          </label>
          <div className="judi-actions">
            <button
              className="primary"
              disabled={
                !autosave.ready ||
                !status?.configured ||
                !selection.trim() ||
                !form.query.trim() ||
                !reviewed ||
                !!working
              }
              onClick={() => void search()}
            >
              Rechercher sur Judilibre
            </button>
          </div>
          {error && (
            <p className="judi-alert" role="alert">
              {error}
            </p>
          )}
          {working && <Busy text={working} />}
          {result && (
            <section>
              <p className="judi-hint" role="status">
                {result.results.length}{" "}
                {result.results.length === 1
                  ? "décision affichée"
                  : "décisions affichées"}{" "}
                sur {result.total}. Affinez la requête si nécessaire.
              </p>
              {result.results.map((hit) => (
                <article className="judi-hit" key={hit.id}>
                  <h4>{hit.title}</h4>
                  <p className="judi-meta">
                    {[hit.solution, hit.ecli].filter(Boolean).join(" · ")}
                  </p>
                  {hit.snippet && <p>{hit.snippet}</p>}
                  <div className="judi-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => open(hit.id)}
                    >
                      {form.source === hit.id
                        ? "Reprendre la note de portée"
                        : "Lire et qualifier"}
                    </button>
                  </div>
                </article>
              ))}
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
