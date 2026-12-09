import { useState } from "react";
import { Modal } from "./components";
import { api } from "./api";
import {
  factStatuses,
  checkTypes,
  type MatterNote,
  type NoteContent,
} from "../shared/matter-notes";
export type NoteEditor = {
  matterId: string;
  content: NoteContent;
  original?: MatterNote;
};
export default function MatterNoteForm({
  editor,
  onClose,
  onSaved,
}: {
  editor: NoteEditor;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [content, set] = useState(editor.content);
  const [id] = useState(() => editor.original?.id ?? crypto.randomUUID());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const isFact = content.kind === "fact";
  return (
    <Modal
      title={isFact ? "Fait de la chronologie" : "Point à vérifier"}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="piece-form note-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await api("/matters/" + editor.matterId + "/notes", {
              id,
              expected: editor.original?.revision ?? 0,
              content,
            });
            onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {content.source?.kind === "piece" && (
          <blockquote className="note-quote">
            {content.source.quote}
            <footer>Page / bloc {content.source.page}</footer>
          </blockquote>
        )}
        {content.source?.kind === "version" && (
          <p>Ce point renvoie à la version Word consultée.</p>
        )}
        <label>
          {isFact ? "Description du fait" : "Point à transmettre"}
          <textarea
            autoFocus
            required
            rows={3}
            maxLength={4000}
            value={content.text}
            onChange={(e) => set({ ...content, text: e.target.value })}
          />
        </label>
        {content.kind === "fact" ? (
          <>
            <label>
              Date du fait (si connue)
              <input
                type="date"
                value={content.date}
                onChange={(e) => set({ ...content, date: e.target.value })}
              />
            </label>
            <label>
              Qualification du fait
              <select
                value={content.status}
                onChange={(e) =>
                  set({
                    ...content,
                    status: e.target.value as typeof content.status,
                  })
                }
              >
                {factStatuses.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <label>
            Nature du point
            <select
              value={content.category}
              onChange={(e) =>
                set({
                  ...content,
                  category: e.target.value as typeof content.category,
                })
              }
            >
              {checkTypes.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Annuler
          </button>
          <button className="primary" disabled={busy || !content.text.trim()}>
            Enregistrer
          </button>
        </div>
      </form>
    </Modal>
  );
}
