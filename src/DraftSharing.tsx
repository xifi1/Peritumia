import { useState } from "react";
import { api } from "./api";
import { Modal } from "./components";
import type { Draft, DraftVersion } from "./types";

export type SharingOptions = {
  required: boolean;
  fullHistoryAllowed: boolean;
  versions: DraftVersion[];
};

export default function DraftSharing({
  draft,
  destination,
  matterId,
  options,
  onClose,
  onSaved,
}: {
  draft: Draft;
  destination: string;
  matterId: string;
  options: SharingOptions;
  onClose: () => void;
  onSaved: (draft: Draft) => void;
}) {
  const { versions } = options;
  const head = versions[0]?.id || "";
  const [selected, setSelected] = useState(head);
  const [full, setFull] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const count = versions.length || 1;
  async function share() {
    setWorking(true);
    setError("");
    try {
      const saved = await api<Draft>(`/office/drafts/${draft.id}/sharing`, {
        requestId,
        action: full ? "history" : "copy",
        matterId,
        versionId: full ? head : selected,
        expectedHead: head,
        expectedCount: versions.length,
      });
      onSaved(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <Modal
      title="Partager le document"
      onClose={() => {
        if (!working) onClose();
      }}
    >
      <div className="modal-form">
        <p>
          Destination : <strong>{destination}</strong>
        </p>
        <label>
          Version à copier
          <select
            value={selected}
            disabled={working || full}
            onChange={(e) => {
              setSelected(e.target.value);
              setRequestId(crypto.randomUUID());
            }}
          >
            {versions.length ? (
              versions.map((v) => (
                <option value={v.id} key={v.id}>
                  Version {v.number} · {v.title}
                </option>
              ))
            ) : (
              <option value="">Version actuelle</option>
            )}
          </select>
        </label>
        <p>
          La copie conserve le fichier Word de la version choisie, y compris les
          commentaires et révisions incorporés au fichier. L’original, ses
          autres versions, ses visas, ses relectures et ses points de
          négociation restent dans leur dossier.
        </p>
        {options.fullHistoryAllowed && (
          <label className="piece-checkbox">
            <input
              type="checkbox"
              checked={full}
              disabled={working}
              onChange={(e) => {
                setFull(e.target.checked);
                setRequestId(crypto.randomUUID());
              }}
            />{" "}
            Déplacer l’original avec tout son historique ({count} version
            {count > 1 ? "s" : ""}), ses visas, ses relectures et ses points de
            négociation
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <footer className="modal-footer">
          <button disabled={working} onClick={onClose}>
            Annuler
          </button>
          <button
            className="primary"
            disabled={working}
            onClick={() => void share()}
          >
            {working
              ? "Partage en cours…"
              : full
                ? "Partager tout l’historique"
                : "Créer la copie"}
          </button>
        </footer>
      </div>
    </Modal>
  );
}
