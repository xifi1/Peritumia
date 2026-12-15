import { useState, useEffect, useRef } from "react";
import { Books } from "@phosphor-icons/react";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { Modal } from "./components";
import type { Draft } from "./types";
import type { VersionPreview } from "../shared/source-reviews";
import type {
  Excerpt,
  MemoryEntry,
  MemoryResults,
} from "../shared/cabinet-memory";
import "./workshop.css";

const endpoint = "/cabinet-memory/";

export function PublishExcerpt({
  draft,
  preview,
}: {
  draft: Draft;
  preview: VersionPreview;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [hide, setHide] = useState("");
  const [text, setText] = useState(
    preview.text.length <= 4000 ? preview.text.trim() : "",
  );
  const [review, setReview] = useState<Excerpt>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const source = useRef<HTMLTextAreaElement>(null);
  useResumeInput(draft.matterId, (key) => {
    if (key === "memory-excerpt:" + preview.id) {
      setOpen(true);
      return true;
    }
  });
  const autosave = useInputDraft(
    open ? "memory-excerpt:" + preview.id : null,
    draft.matterId,
    { title, tags, hide, text },
    (saved) => {
      setTitle(saved.title);
      setTags(saved.tags);
      setHide(saved.hide);
      setText(saved.text);
      setReview(undefined);
      setConfirmed(false);
    },
  );

  async function submit() {
    if (busy || !autosave.ready) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = {
        draftId: draft.id,
        versionId: preview.id,
        title,
        tags,
        text,
        hide: hide
          .split(/\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (!review) {
        setReview(await api<Excerpt>(endpoint + "preview", data));
        return;
      }
      await api(endpoint + "publish", { ...data, preview: review, confirmed });
      await autosave.clear();
      setNotice("Extrait validé et ajouté à la mémoire de l’espace.");
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={!preview.text.trim()}
        onClick={() => {
          setOpen(true);
          setReview(undefined);
          setConfirmed(false);
          setError("");
          setNotice("");
        }}
      >
        Ajouter un extrait à la mémoire
      </button>
      {notice && <p role="status">{notice}</p>}
      {open && (
        <Modal
          wide
          title="Valider un extrait anonymisé"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <form
            className="modal-form workshop"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {autosave.status}
            {!review ? (
              <>
                <p>
                  Seules les personnes autorisées à consulter cette version et à
                  l’exporter pourront retrouver l’extrait.
                </p>
                <label>
                  Texte de la version · sélectionnez un passage
                  <textarea
                    readOnly
                    rows={7}
                    ref={source}
                    value={preview.text}
                  />
                </label>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const el = source.current;
                    if (!el || el.selectionStart === el.selectionEnd) {
                      setError(
                        "Sélectionnez un passage dans le texte de la version.",
                      );
                      return;
                    }
                    setText(
                      el.value.slice(el.selectionStart, el.selectionEnd).trim(),
                    );
                    setError("");
                  }}
                >
                  Retenir la sélection
                </button>
                <label>
                  Extrait exact · {text.length} / 4 000 caractères
                  <textarea readOnly value={text} />
                </label>
                <label>
                  Titre générique
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    placeholder="Délais de restitution"
                  />
                </label>
                <label>
                  Mots-clés
                  <input
                    maxLength={250}
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="Contrat, résiliation, données"
                  />
                </label>
                <label>
                  Autres éléments à masquer · un par ligne
                  <textarea
                    value={hide}
                    onChange={(e) => setHide(e.target.value)}
                    placeholder="Nom d’un tiers, adresse ou date sensible"
                  />
                </label>
                <p className="field-help">
                  Le masquage automatique recherche le nom du client, la
                  référence et certaines coordonnées. Il peut manquer des
                  identifiants. Contrôlez les noms partiels, les montants et
                  tout détail qui permettrait de reconnaître une personne.
                </p>
              </>
            ) : (
              <>
                <h3>{review.title}</h3>
                {review.tags && <p>{review.tags}</p>}
                <p className="workshop-text">{review.text}</p>
                <label className="workshop-check">
                  <input
                    type="checkbox"
                    required
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  J’ai relu le titre, les mots-clés et l’extrait, contrôlé le
                  risque de réidentification et autorisé leur réutilisation au
                  cabinet.
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="modal-footer">
              {review && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setReview(undefined);
                    setConfirmed(false);
                    setError("");
                  }}
                >
                  Modifier le masquage
                </button>
              )}
              <button
                className="primary"
                disabled={
                  busy ||
                  !autosave.ready ||
                  text.length < 8 ||
                  text.length > 4000 ||
                  !title.trim() ||
                  (!!review && !confirmed)
                }
              >
                {review
                  ? "Valider et publier l’extrait"
                  : "Vérifier le masquage"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function CabinetMemory({
  onOpen,
  insert,
  disabled = false,
}: {
  onOpen?: (draftId: string, versionId: string) => Promise<void> | void;
  insert?: (text: string) => Promise<void>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Books size={17} />
        Mémoire du cabinet
      </button>
      {open && (
        <MemoryBrowser
          onClose={() => setOpen(false)}
          onOpen={onOpen}
          insert={insert}
        />
      )}
    </>
  );
}
function MemoryBrowser({
  onClose,
  onOpen,
  insert,
}: Parameters<typeof CabinetMemory>[0] & { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MemoryResults>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [withdraw, setWithdraw] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    setResults(undefined);
    setError("");
    setWithdraw("");
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        void api<MemoryResults>(
          endpoint + "search",
          { query },
          "POST",
          controller.signal,
        )
          .then((r) => {
            if (!controller.signal.aborted) setResults(r);
          })
          .catch((e) => {
            if (!controller.signal.aborted) setError(e.message);
          }),
      180,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, refresh]);

  async function useEntry(
    id: string,
    action: "open" | "copy" | "insert" | "withdraw",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "withdraw") {
        await api(endpoint + id + "/withdraw", {});
        setNotice(
          "Extrait retiré. Les copies déjà utilisées restent dans leurs documents.",
        );
        setRefresh((n) => n + 1);
        return;
      }
      const entry = await api<MemoryEntry>(endpoint + id + "/reuse", {});
      if (action === "copy") {
        await navigator.clipboard.writeText(entry.text);
        setNotice("Extrait copié.");
        return;
      }
      if (action === "insert") await insert?.(entry.text);
      else await onOpen?.(entry.draftId, entry.versionId);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Mémoire du cabinet"
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-form workshop">
        <p>
          Extraits relus par le cabinet et liés aux versions accessibles dans
          cet espace. Le masquage ne garantit pas l’anonymat. Vérifiez la
          confidentialité et la pertinence de chaque extrait avant
          réutilisation.
        </p>
        <label>
          Rechercher un extrait
          <input
            type="search"
            maxLength={150}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setNotice("");
            }}
            placeholder="Mot-clé ou formulation"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {!results && !error && <p role="status">Recherche…</p>}
        {results && !results.entries.length && (
          <p>
            {query
              ? "Aucun extrait trouvé."
              : "Aucun extrait disponible. Un administrateur peut en valider depuis l’historique d’un document rattaché à un dossier."}
          </p>
        )}
        {results?.entries.map((item) => (
          <section className="workshop-entry" key={item.id}>
            <h3>{item.title}</h3>
            <small>
              Version {item.number} · Extrait validé le{" "}
              {new Date(item.createdAt).toLocaleDateString("fr-FR")}
              {item.tags && " · " + item.tags}
            </small>
            <p className="workshop-text">{item.text}</p>
            <div className="matter-work-actions">
              {insert && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => useEntry(item.id, "insert")}
                >
                  Insérer à la fin du document
                </button>
              )}
              <button
                className="secondary"
                disabled={busy}
                onClick={() => useEntry(item.id, "copy")}
              >
                Copier l’extrait
              </button>
              {onOpen && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => useEntry(item.id, "open")}
                >
                  Ouvrir la version source
                </button>
              )}
              {results.canWithdraw &&
                (withdraw === item.id ? (
                  <>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => setWithdraw("")}
                    >
                      Annuler
                    </button>
                    <button
                      className="text-button danger-text"
                      disabled={busy}
                      onClick={() => useEntry(item.id, "withdraw")}
                    >
                      Confirmer le retrait
                    </button>
                  </>
                ) : (
                  <button
                    className="text-button danger-text"
                    disabled={busy}
                    onClick={() => setWithdraw(item.id)}
                  >
                    Retirer
                  </button>
                ))}
            </div>
          </section>
        ))}
        {results?.more && (
          <p>
            Les 50 extraits les plus récents sont affichés. Affinez votre
            recherche.
          </p>
        )}
      </div>
    </Modal>
  );
}
