import { useState } from "react";
import { api } from "./api";
import { Modal } from "./components";
import type { Draft, DraftVersion } from "./types";

export function InternalDocument({
  draft,
  disabled,
  onCreated,
}: {
  draft: Draft;
  disabled: boolean;
  onCreated: (copy: Draft) => Promise<void>;
}) {
  const [head, setHead] = useState<DraftVersion>();
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  async function prepare() {
    setReviewed(false);
    fail("");
    setBusy(true);
    try {
      const [version] = await api<DraftVersion[]>(
        `/office/drafts/${draft.id}/versions`,
      );
      if (!version) throw new Error("Enregistrez d’abord la note.");
      const exact = await api<{ text: string }>(
        `/office/drafts/${draft.id}/versions/${version.id}`,
      );
      setPreview(exact.text);
      setHead(version);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const [preview, setPreview] = useState("");
  return (
    <section className="internal-document" aria-label="Note interne">
      <strong>Note interne · diffusion bloquée</strong>
      {draft.matterId && (
        <button
          className="text-button"
          disabled={disabled || busy}
          onClick={() => void prepare()}
        >
          Préparer une copie relue
        </button>
      )}
      {error && !head && <p role="alert">{error}</p>}
      {head && (
        <Modal
          wide
          title="Préparer une copie relue"
          onClose={() => {
            if (!busy) {
              setHead(undefined);
              fail("");
            }
          }}
        >
          <form
            className="modal-form"
            onChange={(e) => {
              if (e.target !== e.currentTarget.elements.namedItem("reviewed"))
                setReviewed(false);
            }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!reviewed || disabled || busy) return;
              const form = new FormData(e.currentTarget);
              setReviewed(false);
              setBusy(true);
              fail("");
              try {
                const copy = await api<Draft>(
                  `/drafts/${draft.id}/reviewed-copy`,
                  {
                    ...Object.fromEntries(form),
                    versionId: head.id,
                    reviewed: form.has("reviewed"),
                  },
                );
                setHead(undefined);
                await onCreated(copy);
              } catch (e) {
                fail((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <p>
              Rédigez uniquement le texte destiné à être communiqué. Les
              commentaires, l’historique et les visas restent avec la note. Le
              nouveau projet devra suivre les contrôles du dossier. Aucun envoi
              automatique.
            </p>
            <details>
              <summary>Relire la note interne · version {head.number}</summary>
              <p className="internal-preview">{preview}</p>
            </details>
            <label>
              Destinataire prévu (journal du dossier)
              <input required name="recipient" minLength={2} maxLength={100} />
            </label>
            <label>
              Titre du nouveau projet
              <input required name="title" maxLength={200} />
            </label>
            <label>
              Texte à communiquer
              <textarea required name="text" rows={7} maxLength={100000} />
            </label>
            <label className="internal-check">
              <input
                type="checkbox"
                required
                name="reviewed"
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
              />{" "}
              J’ai vérifié le destinataire, les extraits retenus et l’absence de
              contenu confidentiel à écarter.
            </label>
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={disabled || busy || !reviewed}
            >
              Créer le projet relu
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
