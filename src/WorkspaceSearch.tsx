import { useEffect, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";
import {
  groups,
  type WorkspaceHit,
  type WorkspaceResults,
} from "../shared/workspace-search";
import { api } from "./api";
import { Modal } from "./components";
export default function WorkspaceSearch({
  onOpen,
  onClose,
}: {
  onOpen: (h: WorkspaceHit) => void;
  onClose: () => void;
}) {
  const [query, search] = useState("");
  const [kind, filter] = useState("");
  const [related, expand] = useState(false);
  const [offset, setOffset] = useState(0);
  const [result, set] = useState<WorkspaceResults>();
  const [error, fail] = useState("");
  const [current, focus] = useState<WorkspaceHit>();
  useEffect(() => {
    set(undefined);
    fail("");
    focus(undefined);
    if (query.trim().length < 2) return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        void api<WorkspaceResults>(
          "/search",
          { query, kind: kind || undefined, related, offset },
          "POST",
          c.signal,
        )
          .then((r) => {
            if (!c.signal.aborted) set(r);
          })
          .catch((e) => {
            if (!c.signal.aborted) fail(e.message);
          }),
      280,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query, kind, related, offset]);
  return (
    <Modal title="Recherche dans l’espace" wide onClose={onClose}>
      <div className="modal-form universal-search">
        <div className="search-fields">
          <label>
            <span>Texte à retrouver</span>
            <input
              type="search"
              autoFocus
              maxLength={180}
              placeholder="Client, numéro RG, expression, pourvoi…"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                setOffset(0);
              }}
            />
          </label>
          <label>
            Rechercher dans
            <select
              value={kind}
              onChange={(e) => {
                filter(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">Tout l’espace</option>
              {Object.entries(groups).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="search-toggle">
          <input
            type="checkbox"
            checked={related}
            onChange={(e) => {
              expand(e.target.checked);
              setOffset(0);
            }}
          />{" "}
          Inclure les termes juridiques voisins et les correspondances
          partielles
        </label>
        {error ? (
          <p role="alert">{error}</p>
        ) : current ? (
          <article className="search-detail">
            <button className="text-button" onClick={() => focus(undefined)}>
              ← Résultats
            </button>
            <h3>{current.title}</h3>
            <p>{current.detail}</p>
            {current.kind === "decision" &&
              current.url?.startsWith("https://") && (
                <a target="_blank" rel="noreferrer" href={current.url}>
                  Lire la source officielle ↗
                </a>
              )}
            {current.kind !== "clause" && (
              <button className="secondary" onClick={() => onOpen(current)}>
                {current.kind === "memory"
                  ? "Voir la version d’origine"
                  : "Ouvrir dans le dossier"}
              </button>
            )}
          </article>
        ) : !result ? (
          <p role="status">
            {query.trim().length < 2
              ? "Saisissez au moins deux caractères. La recherche reste dans votre espace."
              : "Recherche en cours…"}
          </p>
        ) : (
          <>
            <small role="status">
              {result.total} résultat{result.total === 1 ? "" : "s"}{" "}
              {result.partial && " · Périmètre partiel, filtrez par catégorie."}
            </small>
            <div className="search-results">
              {result.hits.map((h) => (
                <button
                  key={h.kind + h.mid + h.id}
                  onClick={() => (h.detail ? focus(h) : onOpen(h))}
                >
                  <small>
                    {[
                      groups[h.kind],
                      h.matter,
                      h.page && "page ou bloc " + h.page,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <strong>{h.title}</strong>
                  <span>{h.excerpt}</span>
                  <ArrowUpRight size={17} />
                </button>
              ))}
            </div>
            {(offset > 0 || result.total > 30) && (
              <div className="matter-work-actions">
                <button
                  className="secondary"
                  disabled={!offset}
                  onClick={() => setOffset(offset - 30)}
                >
                  Précédents
                </button>
                <span>Page {offset / 30 + 1}</span>
                <button
                  className="secondary"
                  disabled={offset + 30 >= result.total || offset + 30 > 2000}
                  onClick={() => setOffset(offset + 30)}
                >
                  Suivants
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
