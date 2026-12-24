import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowBendDownLeft,
  Command,
  FolderOpen,
} from "@phosphor-icons/react";
import {
  groups,
  type WorkspaceHit,
  type WorkspaceResults,
} from "../shared/workspace-search";
import { api } from "./api";
import { Modal } from "./components";
import type { Matter } from "./types";
import { sections, synonyms, type MatterSection } from "./MatterWorkspace";
import { normalize } from "./normalizeSearch";

type Action = {
  label: string;
  terms?: string;
  run: () => void;
  context?: string;
};

export default function WorkspaceSearch({
  onMatter,
  activeMatterId,
  commands,
  onOpen,
  onClose,
  matters,
  readOnly,
}: {
  commands: Action[];
  readOnly: boolean;
  onMatter: (id: string, section: MatterSection) => void;
  activeMatterId?: string;
  onOpen: (h: WorkspaceHit) => void;
  onClose: () => void;
  matters: Matter[];
}) {
  const [query, search] = useState("");
  const [kind, filter] = useState("");
  const [related, expand] = useState(false);
  const [semantic, setSemantic] = useState(false);
  const [matterId, setMatterId] = useState("");
  const [offset, setOffset] = useState(0);
  const [result, set] = useState<WorkspaceResults>();
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  const [checking, setChecking] = useState(false);
  const [current, focus] = useState<WorkspaceHit>();
  const input = useRef<HTMLInputElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const lastResult = useRef<number | null>(null);
  const hitList = useRef<HTMLDivElement>(null);
  const recovery = useRef<HTMLButtonElement>(null);
  const followPage = useRef(false);
  const activeSearch = useRef<AbortController | null>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const listId = useId();
  const navigating = useRef(false);
  const [selected, select] = useState(0);
  const commandsOnly = kind === "commands" || query.trimStart().startsWith(">");
  const context = matters.find((m) => m.id === (matterId || activeMatterId));
  const terms = normalize(query).split(" ").filter(Boolean);
  const options =
    !current && (commandsOnly || (!kind && !semantic && !related))
      ? [
          ...(context
            ? (Object.keys(sections) as MatterSection[]).map((id): Action => ({
                label:
                  id === "overview"
                    ? "Vue d’ensemble du dossier"
                    : sections[id],
                terms: synonyms[id],
                context: context.title,
                run: () => onMatter(context.id, id),
              }))
            : []),
          ...commands,
        ]
          .map((item) => {
            const title = normalize(item.label);
            const keys = normalize(item.terms ?? "");
            const rank = terms.reduce(
              (sum, term) =>
                sum +
                (title.startsWith(term)
                  ? 4
                  : title.includes(term)
                    ? 3
                    : keys.includes(term)
                      ? 1
                      : -1000),
              0,
            );
            return { item, rank };
          })
          .filter((x) => x.rank >= 0)
          .sort((a, b) => b.rank - a.rank)
          .map((x) => x.item)
      : [];
  const cursor = Math.min(selected, Math.max(0, options.length - 1));
  function reset() {
    search("");
    filter("");
    expand(false);
    setSemantic(false);
    setMatterId("");
    setOffset(0);
    input.current?.focus();
  }
  useEffect(() => {
    if (current) returnButton.current?.focus();
    else if (lastResult.current !== null) {
      hitList.current?.querySelectorAll("button")[lastResult.current]?.focus();
      lastResult.current = null;
    } else if (followPage.current && (result || error)) {
      followPage.current = false;
      if (document.activeElement === document.body)
        (hitList.current?.querySelector("button") ?? recovery.current)?.focus();
    }
  }, [current, result, error]);
  function changePage(next: number) {
    followPage.current = true;
    setOffset(next);
  }
  function run(action: Action) {
    onClose();
    action.run();
  }
  useEffect(() => {
    if (document.activeElement === input.current && navigating.current)
      document
        .getElementById(listId + "-" + cursor)
        ?.scrollIntoView({ block: "nearest" });
    navigating.current = false;
  }, [cursor, listId, options.length]);
  function results(signal: AbortSignal) {
    return api<WorkspaceResults>(
      "/search",
      {
        query,
        kind: kind || undefined,
        related,
        semantic,
        matterId: matterId || undefined,
        offset,
      },
      "POST",
      signal,
    );
  }
  async function openDetail(hit: WorkspaceHit) {
    // A detail can outlive a policy change. Ask for the current authorized
    // result again before expanding any previously returned text.
    if (!activeSearch.current || commandsOnly) return;
    activeSearch.current.abort();
    activeSearch.current = new AbortController();
    const { signal } = activeSearch.current;
    setChecking(true);
    try {
      const fresh = await results(signal);
      if (signal.aborted) return;
      const found = fresh.hits.find(
        (r) =>
          r.kind === hit.kind &&
          r.id === hit.id &&
          r.mid === hit.mid &&
          r.version === hit.version,
      );
      if (!found?.detail)
        throw new Error(
          "Cet élément n’est plus disponible. Relancez la recherche.",
        );
      set(fresh);
      lastResult.current = fresh.hits.indexOf(found);
      focus(found);
    } catch (e) {
      if (!signal.aborted) {
        followPage.current = true;
        set(undefined);
        fail((e as Error).message);
      }
    } finally {
      if (!signal.aborted) setChecking(false);
    }
  }
  useEffect(() => {
    lastResult.current = null;
    document.getElementById(listId)?.scrollTo(0, 0);
    select(0);
    set(undefined);
    setChecking(false);
    fail("");
    focus(undefined);
    if (query.trim().length < 2 || commandsOnly) return;
    const c = new AbortController();
    activeSearch.current = c;
    const timer = setTimeout(
      () =>
        void results(c.signal)
          .then((r) => {
            if (c.signal.aborted) return;
            if (offset > 0 && !r.hits.length) setOffset(0);
            else set(r);
          })
          .catch((e) => {
            if (!c.signal.aborted) fail(e.message);
          }),
      280,
    );
    return () => {
      clearTimeout(timer);
      activeSearch.current?.abort();
      activeSearch.current = null;
    };
  }, [query, kind, related, semantic, matterId, offset, commandsOnly, attempt]);
  return (
    <Modal title="Recherche dans l’espace" wide onClose={onClose}>
      <div className="modal-form universal-search">
        <div className="search-fields">
          <label>
            <span>Texte à retrouver ou commande</span>
            <input
              type="search"
              ref={input}
              role="combobox"
              aria-expanded={options.length > 0}
              aria-controls={options.length ? listId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                options.length ? listId + "-" + cursor : undefined
              }
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  onClose();
                  return;
                }
                if (!options.length) return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  navigating.current = true;
                  select(
                    (cursor +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      options.length) %
                      options.length,
                  );
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  run(options[cursor]);
                }
              }}
              maxLength={180}
              placeholder={
                commandsOnly
                  ? "Ex. Échéancier, fiches clients…"
                  : semantic
                    ? "Ex. Le client n’a toujours pas payé malgré les relances"
                    : "Client, numéro RG, commande…"
              }
              value={query}
              onChange={(e) => {
                select(0);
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
                if (e.target.value !== "commands")
                  search(query.trimStart().replace(/^>\s*/, ""));
                input.current?.focus();
                setOffset(0);
              }}
            >
              <option value="">
                {matterId ? "Tout le dossier" : "Tout l’espace"}
              </option>
              <option value="commands">Commandes uniquement</option>
              {Object.entries(groups)
                .filter(
                  ([v]) =>
                    (!readOnly || v !== "conversation") &&
                    (!matterId || (v !== "memory" && v !== "clause")),
                )
                .map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="search-fields">
          <label>
            Dossier
            <select
              value={matterId}
              onChange={(e) => {
                setMatterId(e.target.value);
                if (kind === "memory" || kind === "clause") filter("");
                setOffset(0);
              }}
            >
              <option value="">Tous les dossiers accessibles</option>
              {matters.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>
          {!commandsOnly && (
            <label className="search-toggle">
              <input
                type="checkbox"
                checked={semantic}
                onChange={(e) => {
                  setSemantic(e.target.checked);
                  setOffset(0);
                }}
              />
              Recherche sémantique locale
            </label>
          )}
        </div>
        {!commandsOnly && semantic && (
          <small>
            Décrivez la situation avec vos mots. Les thèmes juridiques reconnus
            rapprochent les passages de sens voisin. Vérifiez le contexte dans
            chaque source.
          </small>
        )}
        {!commandsOnly && (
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
        )}
        {options.length > 0 && (
          <section className="quick-commands" aria-label="Commandes rapides">
            <div className="quick-heading">
              <strong>
                Commandes{context && <small> · {context.title}</small>}
              </strong>
              <span>↑ ↓ Choisir · Entrée pour ouvrir</span>
            </div>
            <div
              id={listId}
              role="listbox"
              aria-label="Commandes disponibles"
              className={
                commandsOnly || !terms.length
                  ? "command-list"
                  : "command-list compact"
              }
            >
              {options.map((action, i) => (
                <button
                  key={
                    (action.context ? "matter:" : "workspace:") + action.label
                  }
                  type="button"
                  role="option"
                  aria-label={
                    action.context
                      ? action.label + " · " + action.context
                      : undefined
                  }
                  aria-selected={cursor === i}
                  id={listId + "-" + i}
                  tabIndex={-1}
                  onClick={() => run(action)}
                >
                  {action.context ? (
                    <FolderOpen aria-hidden size={17} />
                  ) : (
                    <Command aria-hidden size={17} />
                  )}
                  <span>{action.label}</span>
                  {cursor === i && <ArrowBendDownLeft aria-hidden size={16} />}
                </button>
              ))}
            </div>
          </section>
        )}
        {commandsOnly ? (
          !options.length && (
            <div className="search-empty">
              <p role="status">
                Aucune commande. Essayez un autre mot ou sélectionnez un
                dossier.
              </p>
              <button className="secondary" onClick={reset}>
                Réinitialiser la recherche
              </button>
            </div>
          )
        ) : error ? (
          <div className="search-empty">
            <p role="alert">{error}</p>
            <button
              type="button"
              ref={recovery}
              className="secondary"
              onClick={() => {
                followPage.current = true;
                retry((n) => n + 1);
              }}
            >
              Réessayer
            </button>
          </div>
        ) : current ? (
          <article
            className="search-detail"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              focus(undefined);
            }}
          >
            <button
              ref={returnButton}
              className="text-button"
              onClick={() => focus(undefined)}
            >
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
            {query.trim().length === 1
              ? "Saisissez au moins deux caractères pour chercher dans les contenus."
              : !query.trim()
                ? "Tapez « > » pour afficher uniquement les commandes."
                : "Recherche en cours…"}
          </p>
        ) : (
          <>
            <small role="status">
              {result.total} résultat{result.total === 1 ? "" : "s"}{" "}
              {checking && " · Vérification de l’accès au résultat…"}
              {result.partial && " · Périmètre partiel, filtrez par catégorie."}
              {semantic && (
                <>
                  {" "}
                  · {result.coverage.items}{" "}
                  {result.coverage.items === 1
                    ? "élément examiné"
                    : "éléments examinés"}{" "}
                  · {result.coverage.pages}{" "}
                  {result.coverage.pages === 1
                    ? "page ou bloc de pièce lu"
                    : "pages ou blocs de pièces lus"}
                  {result.coverage.unreadable > 0 &&
                    " · " +
                      result.coverage.unreadable +
                      " sans texte exploitable"}
                </>
              )}
            </small>
            {!result.total && (
              <div className="search-empty">
                <p>
                  Essayez un autre terme ou élargissez le périmètre de
                  recherche.
                </p>
                <button ref={recovery} className="secondary" onClick={reset}>
                  Réinitialiser la recherche
                </button>
              </div>
            )}
            <div className="search-results" ref={hitList}>
              {result.hits.map((h) => (
                <button
                  key={h.kind + h.mid + h.id}
                  onClick={() => (h.detail ? void openDetail(h) : onOpen(h))}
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
                  {semantic && (
                    <small>
                      {h.signals?.join(" · ") || "Correspondance textuelle"}
                    </small>
                  )}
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
                  onClick={() => changePage(offset - 30)}
                >
                  Précédents
                </button>
                <span>Page {offset / 30 + 1}</span>
                <button
                  className="secondary"
                  disabled={offset + 30 >= result.total || offset + 30 > 2000}
                  onClick={() => changePage(offset + 30)}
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
