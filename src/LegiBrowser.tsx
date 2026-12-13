import { useEffect, useId, useRef, useState } from "react";
import { api } from "./api";
import { Busy, Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import {
  legiCitation,
  legiReference,
  legiWarning,
  type LegiArticle,
  type LegiStatus,
  type LegiSummary,
} from "../shared/legi";
import "./legi.css";
import LegiWatch from "./LegiWatch";
type TextItem = { id: string; title: string; nature: string; state: string };
type Results<T> = { items: T[]; hasMore: boolean; offset: number };
export default function LegiBrowser({
  onSelect,
  onOpenVersion,
  onCreate,
  onInsert,
  editorDocumentId,
  matterId = "",
  temporary = false,
  readOnly = false,
  selectedIds = [],
}: {
  onSelect?: (a: LegiArticle) => void;
  onOpenVersion?: (draftId: string, versionId: string) => void;
  onCreate?: (a: LegiArticle) => void;
  onInsert?: (a: LegiArticle) => Promise<void>;
  editorDocumentId?: string;
  matterId?: string;
  temporary?: boolean;
  readOnly?: boolean;
  selectedIds?: string[];
}) {
  const [status, setStatus] = useState<LegiStatus>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [textQuery, setTextQuery] = useState("");
  const [texts, setTexts] = useState<Results<TextItem>>();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const catalogPanelId = useId();
  const [selectedText, setSelectedText] = useState<TextItem>();
  const [nature, setNature] = useState("all");
  const [state, setState] = useState("all");
  const [at, setAt] = useState("");
  const [results, setResults] = useState<Results<LegiSummary>>();
  const [article, setArticle] = useState<LegiArticle>();
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [inserting, setInserting] = useState(false);
  const requestId = useRef(0),
    detailId = useRef(0),
    catalogId = useRef(0);
  const lastSearch = useRef<Record<string, unknown> | undefined>({});
  const draft = useInputDraft(
    temporary
      ? null
      : onInsert
        ? editorDocumentId
          ? "search:legi:editor:" + editorDocumentId
          : "search:legi:editor"
        : "search:legi",
    matterId,
    { query, textQuery, selectedText, nature, state, at },
    (saved) => {
      setQuery(saved.query);
      setTextQuery(saved.textQuery);
      setSelectedText(saved.selectedText);
      setNature(saved.nature);
      setState(saved.state);
      setAt(saved.at);
      // Restoring criteria is not a request to run the article search.
      lastSearch.current = undefined;
      requestId.current++;
      setBusy(false);
      setResults(undefined);
      if (status?.ready) setError("");
      if (texts && textQuery !== saved.textQuery)
        void catalog(saved.textQuery, 0);
    },
  );
  useEffect(() => {
    let active = true;
    const refresh = () =>
      api<LegiStatus>("/legi/status")
        .then((s) => {
          if (active) setStatus(s);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    void refresh();
    const timer = setInterval(() => void refresh(), 10000);
    return () => {
      active = false;
      clearInterval(timer);
      requestId.current++;
      detailId.current++;
      catalogId.current++;
    };
  }, []);
  useEffect(() => {
    if (status?.ready && draft.ready) {
      void catalog(textQuery, 0);
      if (lastSearch.current) void search(0, lastSearch.current);
      if (article) void open(article.id);
    }
  }, [status?.ready, status?.indexedAt, draft.ready]);
  async function catalog(q: string, offset: number) {
    const id = ++catalogId.current;
    try {
      const data = await api<Results<TextItem>>(
        `/legi/texts?query=${encodeURIComponent(q)}&offset=${offset}`,
      );
      if (id === catalogId.current) setTexts(data);
    } catch (e) {
      if (id === catalogId.current) setError((e as Error).message);
    }
  }
  async function search(offset = 0, overrides?: Record<string, unknown>) {
    const id = ++requestId.current;
    const filters = overrides ?? {
      query,
      textId: selectedText?.id,
      nature: selectedText ? "all" : nature,
      state,
      at: at || undefined,
    };
    lastSearch.current = filters;
    setBusy(true);
    setError("");
    try {
      const data = await api<Results<LegiSummary>>("/legi/search", {
        ...filters,
        offset,
        limit: 20,
      });
      if (id === requestId.current) setResults(data);
    } catch (e) {
      if (id === requestId.current) {
        setError((e as Error).message);
        setResults(undefined);
      }
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  }
  async function open(id: string) {
    const request = ++detailId.current;
    setOpening(true);
    setError("");
    setNotice("");
    try {
      const a = await api<LegiArticle>(`/legi/articles/${id}`);
      if (request === detailId.current) setArticle(a);
    } catch (e) {
      if (request === detailId.current) setError((e as Error).message);
    } finally {
      if (request === detailId.current) setOpening(false);
    }
  }
  return (
    <section className="legi-browser" aria-label="Bibliothèque LEGI locale">
      <p className="legi-warning">{legiWarning(status?.exportDate)}</p>
      {!status ? (
        <Busy text="Lecture de l’index LEGI…" />
      ) : (
        <p className="legi-stats">
          {status.ready
            ? `${status.articles?.toLocaleString("fr-FR")} article${(status.articles ?? 0) > 1 ? "s" : ""} · ${status.texts?.toLocaleString("fr-FR")} texte${(status.texts ?? 0) > 1 ? "s" : ""} · Index créé le ${new Date(status.indexedAt!).toLocaleString("fr-FR")}`
            : "Corpus en attente d’indexation."}
        </p>
      )}
      {status?.progress && (
        <p role="status">
          {status.progress.phase} ·{" "}
          {status.progress.articles.toLocaleString("fr-FR")} articles traités
          {status.progress.errors ? ` · ${status.progress.errors} erreurs` : ""}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {status && !status.ready && (
        <div className="legi-import-help">
          <h2>Préparer la bibliothèque locale</h2>
          <p>
            Exécutez <code>npm run legi:import</code> sur le serveur contenant
            le répertoire <code>legi</code>. Cette page se mettra à jour
            automatiquement.
          </p>
        </div>
      )}
      {status?.ready && !draft.ready && (
        <Busy text="Lecture des critères de recherche…" />
      )}
      {status?.ready && draft.ready && (
        <>
          {onOpenVersion && (
            <LegiWatch
              indexedAt={status.indexedAt}
              readOnly={readOnly}
              onOpen={onOpenVersion}
            />
          )}
          <div className="legi-layout">
            <button
              type="button"
              className="secondary legi-catalog-toggle"
              aria-expanded={catalogOpen}
              aria-controls={catalogPanelId}
              onClick={() => setCatalogOpen(!catalogOpen)}
            >
              {catalogOpen
                ? "Fermer le catalogue des textes"
                : "Parcourir les textes"}
            </button>
            <aside
              className="legi-catalog"
              data-open={catalogOpen}
              id={catalogPanelId}
              aria-label="Catalogue des textes"
            >
              <h2>Parcourir les textes</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void catalog(textQuery, 0);
                }}
              >
                <label>
                  Nom du texte
                  <input
                    value={textQuery}
                    onChange={(e) => setTextQuery(e.target.value)}
                    placeholder="Code civil, décret…"
                  />
                </label>
                <button className="secondary">Filtrer les textes</button>
              </form>
              <button
                className={!selectedText ? "legi-active" : ""}
                aria-pressed={!selectedText}
                onClick={() => {
                  setSelectedText(undefined);
                  setCatalogOpen(false);
                  void search(0, { query, nature, state, at: at || undefined });
                }}
              >
                Tous les textes
              </button>
              {texts?.items.map((t) => (
                <button
                  className={selectedText?.id === t.id ? "legi-active" : ""}
                  aria-pressed={selectedText?.id === t.id}
                  key={t.id}
                  onClick={() => {
                    setSelectedText(t);
                    setCatalogOpen(false);
                    setNature("all");
                    void search(0, {
                      query,
                      textId: t.id,
                      state,
                      at: at || undefined,
                    });
                  }}
                >
                  <span>{t.title}</span>
                  <small>
                    {t.nature} · {t.id}
                  </small>
                </button>
              ))}
              {texts?.items.length === 0 && <p>Aucun texte trouvé.</p>}
              {texts && (
                <div className="legi-pagination">
                  <button
                    disabled={!texts.offset}
                    onClick={() =>
                      void catalog(textQuery, Math.max(0, texts.offset - 50))
                    }
                  >
                    Textes précédents
                  </button>
                  <button
                    disabled={!texts.hasMore}
                    onClick={() => void catalog(textQuery, texts.offset + 50)}
                  >
                    Textes suivants
                  </button>
                </div>
              )}
            </aside>
            <div className="legi-results">
              <h2>{selectedText?.title || "Recherche dans les articles"}</h2>
              <form
                className="legi-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void search();
                }}
              >
                <label className="legi-query">
                  Recherche LEGI
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Mots-clés, article 1103, L. 123-1 ou identifiant"
                  />
                </label>
                <label>
                  Type de texte
                  <select
                    value={nature}
                    disabled={!!selectedText}
                    onChange={(e) => setNature(e.target.value)}
                  >
                    <option value="all">Tous</option>
                    <option value="CODE">Codes</option>
                    <option value="TNC">Textes non codifiés</option>
                  </select>
                </label>
                <label>
                  État dans l’export
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                  >
                    <option value="all">Tous les états</option>
                    <option value="VIGUEUR">En vigueur dans l’export</option>
                    <option value="ABROGE">Abrogé</option>
                    <option value="MODIFIE">Modifié</option>
                  </select>
                </label>
                <label>
                  Version applicable au
                  <input
                    type="date"
                    value={at}
                    onChange={(e) => {
                      setAt(e.target.value);
                      if (e.target.value) setState("all");
                    }}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Rechercher dans LEGI
                </button>
                {draft.status}
              </form>
              {busy ? (
                <Busy text="Recherche dans le corpus local…" />
              ) : (
                <>
                  {results?.items.length === 0 && (
                    <p>
                      Aucun article ne correspond à ces critères. Essayez moins
                      de mots ou tous les états.
                    </p>
                  )}
                  {results?.items.map((a) => (
                    <article key={a.id} className="legi-result">
                      <button
                        className="legi-title"
                        onClick={() => void open(a.id)}
                      >
                        <strong>
                          {a.title} — Article {a.num || a.id}
                        </strong>
                      </button>
                      <p className="legi-meta">
                        {a.state} · Du {a.start}
                        {a.end < "2999-01-01"
                          ? ` au ${a.end} (fin exclusive)`
                          : " · sans fin renseignée"}
                      </p>
                      <p>
                        {a.excerpt}
                        {a.excerpt.length === 320 ? "…" : ""}
                      </p>
                      <small>{a.id}</small>
                      <button onClick={() => void open(a.id)}>
                        Lire et citer
                      </button>
                    </article>
                  ))}
                  {results && (
                    <div className="legi-pagination">
                      <button
                        disabled={!results.offset}
                        onClick={() =>
                          void search(
                            Math.max(0, results.offset - 20),
                            lastSearch.current,
                          )
                        }
                      >
                        Articles précédents
                      </button>
                      <span>Page {Math.floor(results.offset / 20) + 1}</span>
                      <button
                        disabled={!results.hasMore}
                        onClick={() =>
                          void search(results.offset + 20, lastSearch.current)
                        }
                      >
                        Articles suivants
                      </button>
                    </div>
                  )}
                </>
              )}
              {opening && !article && <Busy text="Lecture de l’article…" />}
            </div>
          </div>
          {article && (
            <Modal
              wide
              title={`${article.title} — Article ${article.num}`}
              onClose={() => {
                detailId.current++;
                setOpening(false);
                setArticle(undefined);
              }}
            >
              <div className="legi-detail">
                {error && <p role="alert">{error}</p>}
                {opening && <Busy text="Lecture de la version…" />}
                <p className="legi-meta">{legiReference(article)}</p>
                <p>{article.path.join(" › ")}</p>
                <div className="legi-body">
                  {article.content ||
                    "Aucun contenu textuel dans cette version de l’export."}
                </div>
                {article.nota && (
                  <>
                    <h3>Notes du texte</h3>
                    <p className="legi-body">{article.nota}</p>
                  </>
                )}
                <p className="legi-warning">
                  {legiWarning(article.exportDate)}
                </p>
                <a href={article.url} target="_blank" rel="noopener noreferrer">
                  Consulter cette version sur Légifrance ↗
                </a>
                <div className="legi-actions">
                  <button
                    className="secondary"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(legiCitation(article))
                        .then(() =>
                          setNotice(
                            "Citation copiée avec sa référence et ses dates.",
                          ),
                        )
                        .catch(() =>
                          setNotice(
                            "Copie indisponible : sélectionnez la citation ci-dessous.",
                          ),
                        )
                    }
                  >
                    Copier la citation
                  </button>
                  {onSelect && (
                    <button
                      disabled={
                        selectedIds.includes(article.id) ||
                        selectedIds.length >= 10 ||
                        readOnly
                      }
                      onClick={() => {
                        onSelect(article);
                        setNotice("Article ajouté aux sources de l’assistant.");
                      }}
                    >
                      {" "}
                      {selectedIds.includes(article.id)
                        ? "Ajouté à l’assistant"
                        : "Utiliser avec l’assistant"}
                    </button>
                  )}
                  {onCreate && (
                    <button
                      disabled={readOnly}
                      onClick={() => onCreate(article)}
                    >
                      Créer un document avec cette citation
                    </button>
                  )}
                  {onInsert && (
                    <button
                      disabled={readOnly || inserting}
                      onClick={async () => {
                        setInserting(true);
                        try {
                          await onInsert(article);
                          setNotice("Citation insérée dans le document.");
                        } catch (e) {
                          setNotice((e as Error).message);
                        } finally {
                          setInserting(false);
                        }
                      }}
                    >
                      Insérer dans le document
                    </button>
                  )}
                </div>
                {notice && <p role="status">{notice}</p>}
                <details>
                  <summary>Citation complète à copier</summary>
                  <textarea
                    aria-label="Citation LEGI"
                    readOnly
                    value={legiCitation(article)}
                    rows={8}
                  />
                </details>
                <h3>Versions référencées</h3>
                <div className="legi-versions">
                  {article.versions.map((v) => (
                    <button
                      key={`${v.id}:${v.start}`}
                      disabled={v.id === article.id || opening}
                      onClick={() => void open(v.id)}
                    >
                      Article {v.num} · {v.start} →{" "}
                      {v.end >= "2999-01-01" ? "sans fin renseignée" : v.end} ·{" "}
                      {v.state}
                    </button>
                  ))}
                </div>
                <p className="legi-meta">
                  Certaines versions référencées peuvent être absentes de cet
                  export.
                </p>
                {article.links.length > 0 && (
                  <details>
                    <summary>
                      Références croisées ({article.links.length})
                    </summary>
                    {article.links.map((l, i) => (
                      <p key={i}>
                        {l.type} ·{" "}
                        {/^(LEGIARTI)\d{12}$/.test(l.id) ? (
                          <button onClick={() => void open(l.id)}>
                            {l.title || l.id}
                          </button>
                        ) : (
                          <span>{l.title || l.id}</span>
                        )}
                      </p>
                    ))}
                  </details>
                )}
              </div>
            </Modal>
          )}
        </>
      )}
    </section>
  );
}
