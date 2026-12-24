import { useEffect, useId, useRef, useState } from "react";
import { api } from "./api";
import { Busy, focusRow, Modal } from "./components";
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
type ResultPage<T> = Results<T> & { focus?: typeof focusRow };

// Neither a background refresh nor a slow response should interrupt typing.
function resultFocus(explicit: boolean) {
  if (!explicit) return;
  const control = document.activeElement;
  return (row: HTMLElement | null) => {
    if (
      document.activeElement === control ||
      document.activeElement === document.body
    )
      return focusRow(row);
  };
}

function normalizedTitle(title: string) {
  return title.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export default function LegiBrowser({
  onSelect,
  onOpenVersion,
  onCreate,
  onInsert,
  onOpenlegi,
  canManage = false,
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
  onOpenlegi?: () => void;
  canManage?: boolean;
  editorDocumentId?: string;
  matterId?: string;
  temporary?: boolean;
  readOnly?: boolean;
  selectedIds?: string[];
}) {
  const [status, setStatus] = useState<LegiStatus>();
  const [statusError, setStatusError] = useState("");
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [textQuery, setTextQuery] = useState("");
  const [texts, setTexts] = useState<
    ResultPage<TextItem> & { query: string }
  >();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const catalogPanelId = useId();
  const catalogField = useRef<HTMLInputElement>(null);
  const catalogToggle = useRef<HTMLButtonElement>(null);
  const catalogEdited = texts && texts.query !== textQuery;
  const titleFilter = normalizedTitle(textQuery);
  const visibleTexts = catalogEdited
    ? texts.items.filter(
        (item) =>
          titleFilter && normalizedTitle(item.title).includes(titleFilter),
      )
    : texts?.items;
  const [selectedText, setSelectedText] = useState<TextItem>();
  const [nature, setNature] = useState("all");
  const [state, setState] = useState("all");
  const [at, setAt] = useState("");
  const [results, setResults] = useState<ResultPage<LegiSummary>>();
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
      clearSearch();
      if (texts && textQuery !== saved.textQuery)
        void catalog(saved.textQuery, 0, false);
    },
  );
  useEffect(() => {
    let active = true;
    const refresh = () =>
      api<LegiStatus>("/legi/status")
        .then((s) => {
          if (active) {
            setStatus(s);
            setStatusError("");
          }
        })
        .catch((e) => {
          if (active) setStatusError(e.message);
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
      void catalog(textQuery, 0, false);
      if (lastSearch.current) void search(0, lastSearch.current, false);
      if (article) void open(article.id);
    }
  }, [status?.ready, status?.indexedAt, draft.ready]);
  function clearSearch() {
    requestId.current++;
    lastSearch.current = undefined;
    setResults(undefined);
    setBusy(false);
    setError("");
    if (!article) {
      detailId.current++;
      setOpening(false);
    }
  }
  async function catalog(q: string, offset: number, explicit = true) {
    const id = ++catalogId.current;
    const focus = resultFocus(explicit);
    setCatalogError("");
    try {
      const data = await api<Results<TextItem>>(
        `/legi/texts?query=${encodeURIComponent(q)}&offset=${offset}`,
      );
      if (id === catalogId.current) setTexts({ ...data, query: q, focus });
    } catch (e) {
      if (id === catalogId.current) setCatalogError((e as Error).message);
    }
  }
  async function search(
    offset = 0,
    overrides?: Record<string, unknown>,
    explicit = true,
  ) {
    clearSearch();
    const id = requestId.current;
    const focus = resultFocus(explicit);
    const filters = overrides ?? {
      query,
      textId: selectedText?.id,
      nature: selectedText ? "all" : nature,
      state,
      at: at || undefined,
    };
    lastSearch.current = filters;
    setBusy(true);
    try {
      const data = await api<Results<LegiSummary>>("/legi/search", {
        ...filters,
        offset,
        limit: 20,
      });
      if (id === requestId.current) setResults({ ...data, focus });
    } catch (e) {
      if (id === requestId.current) setError((e as Error).message);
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
      if (request === detailId.current)
        setError(
          article
            ? `${(e as Error).message} La version précédente reste affichée.`
            : (e as Error).message,
        );
    } finally {
      if (request === detailId.current) setOpening(false);
    }
  }
  return (
    <section className="legi-browser" aria-label="Bibliothèque LEGI locale">
      {!status && !statusError && <Busy text="Lecture de l’index LEGI…" />}
      {status?.ready && (
        <>
          <p className="legi-warning">{legiWarning(status.exportDate)}</p>
          <p className="legi-stats">
            {`${status.articles?.toLocaleString("fr-FR")} article${(status.articles ?? 0) > 1 ? "s" : ""} · ${status.texts?.toLocaleString("fr-FR")} texte${(status.texts ?? 0) > 1 ? "s" : ""} · Index créé le ${new Date(status.indexedAt!).toLocaleString("fr-FR")}`}
          </p>
        </>
      )}
      {status?.progress && (
        <p role="status">
          {status.progress.phase} ·{" "}
          {status.progress.articles.toLocaleString("fr-FR")} articles traités
          {status.progress.errors ? ` · ${status.progress.errors} erreurs` : ""}
        </p>
      )}
      {statusError && (
        <p role="alert" className="error">
          {statusError}
        </p>
      )}
      {status && !status.ready && (
        <div className="legi-import-help">
          <h2>La bibliothèque LEGI locale est indisponible</h2>
          <p>
            {status.progress
              ? "La préparation des textes est en cours. Cette page se mettra à jour automatiquement."
              : "Les textes n’ont pas encore été indexés sur cette installation."}
          </p>
          {onOpenlegi && (
            <>
              <p>
                Vous pouvez consulter les textes en ligne. Openlegi reçoit vos
                termes et vos filtres uniquement lorsque vous lancez la
                recherche.
              </p>
              <button type="button" className="secondary" onClick={onOpenlegi}>
                Ouvrir la recherche Openlegi
              </button>
            </>
          )}
          <a
            href="https://www.legifrance.gouv.fr/"
            target="_blank"
            rel="noreferrer"
          >
            Consulter Légifrance dans un nouvel onglet ↗
          </a>
          {canManage && !status.progress && (
            <details>
              <summary>Administration de la bibliothèque LEGI</summary>
              <p>
                Depuis le dépôt contenant le corpus <code>legi/</code>, lancez{" "}
                <code>npm run legi:import</code> pour créer l’index{" "}
                <code>.data/legi.sqlite</code>.
              </p>
              <p>
                Avec Docker, créez l’index sur l’hôte. Montez son dossier en
                lecture seule et indiquez son chemin dans le conteneur avec{" "}
                <code>LEGI_INDEX_PATH</code>.
              </p>
            </details>
          )}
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
              ref={catalogToggle}
              type="button"
              className="secondary legi-catalog-toggle"
              aria-expanded={catalogOpen}
              aria-controls={catalogPanelId}
              onClick={() => {
                setCatalogOpen(!catalogOpen);
                if (!catalogOpen)
                  requestAnimationFrame(() => catalogField.current?.focus());
              }}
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
              onKeyDown={(event) => {
                if (
                  event.key !== "Escape" ||
                  !catalogOpen ||
                  !catalogToggle.current?.getClientRects().length
                )
                  return;
                event.preventDefault();
                event.stopPropagation();
                setCatalogOpen(false);
                catalogToggle.current.focus();
              }}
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
                    ref={catalogField}
                    value={textQuery}
                    onChange={(e) => {
                      // Keep the initial catalogue usable while it loads, but
                      // invalidate any explicit pagination or filter request.
                      if (texts) {
                        catalogId.current++;
                        if (texts.focus)
                          setTexts({ ...texts, focus: undefined });
                      }
                      setCatalogError("");
                      setTextQuery(e.target.value);
                    }}
                    placeholder="Code civil, décret…"
                  />
                </label>
                <button className="secondary">Filtrer les textes</button>
              </form>
              {catalogError && (
                <p className="error" role="alert" tabIndex={-1} ref={focusRow}>
                  {catalogError}
                </p>
              )}
              {catalogEdited && (
                <p className="legi-meta">
                  Filtrez les textes pour mettre à jour le catalogue complet.
                </p>
              )}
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
              {visibleTexts?.map((t, i) => (
                <button
                  ref={i === 0 && !catalogEdited ? texts?.focus : undefined}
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
              {!catalogEdited && texts?.items.length === 0 && (
                <p role="status" tabIndex={-1} ref={texts.focus}>
                  Aucun texte trouvé.
                </p>
              )}
              {texts && !catalogEdited && (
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
                onChange={clearSearch}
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
              {error && !article && (
                <p className="error" role="alert" tabIndex={-1} ref={focusRow}>
                  {error}
                </p>
              )}
              {busy ? (
                <Busy text="Recherche dans le corpus local…" />
              ) : (
                <>
                  {results?.items.length === 0 && (
                    <p role="status" tabIndex={-1} ref={results.focus}>
                      Aucun article ne correspond à ces critères. Essayez moins
                      de mots ou tous les états.
                    </p>
                  )}
                  {results?.items.map((a, i) => (
                    <article key={a.id} className="legi-result">
                      <button
                        ref={i === 0 ? results.focus : undefined}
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
              closeDisabled={inserting}
              title={`${article.title} — Article ${article.num}`}
              onClose={() => {
                detailId.current++;
                setOpening(false);
                setError("");
                setArticle(undefined);
              }}
            >
              {opening && (
                <div tabIndex={-1} ref={focusRow}>
                  <Busy text="Lecture de la version…" />
                </div>
              )}
              <div key={article.id} className="legi-detail" hidden={opening}>
                {error && (
                  <p
                    className="error"
                    role="alert"
                    tabIndex={-1}
                    ref={focusRow}
                  >
                    {error}
                  </p>
                )}
                <p className="legi-meta" tabIndex={-1} ref={focusRow}>
                  {legiReference(article)}
                </p>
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
                    onClick={async () => {
                      const request = detailId.current;
                      try {
                        await navigator.clipboard.writeText(
                          legiCitation(article),
                        );
                        if (request === detailId.current)
                          setNotice(
                            "Citation copiée avec sa référence et ses dates.",
                          );
                      } catch {
                        if (request === detailId.current)
                          setNotice(
                            "Copie indisponible. Sélectionnez la citation ci-dessous.",
                          );
                      }
                    }}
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
                {notice && (
                  <p key={notice} role="status" tabIndex={-1} ref={focusRow}>
                    {notice}
                  </p>
                )}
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
                      disabled={v.id === article.id || inserting}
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
                          <button
                            disabled={inserting}
                            onClick={() => void open(l.id)}
                          >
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
