import { useLayoutEffect, useRef, useState } from "react";
import { focusRow, Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import { api } from "./api";
import {
  factStatuses,
  proofRoles,
  checkTypes,
  type MatterNote,
  type NoteContent,
} from "../shared/matter-notes";
export type NoteEditor = {
  resumeKey?: string;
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
  const [content, set] = useState<NoteContent>(() => {
    const { content, original } = editor;
    if (
      content.kind !== "fact" ||
      original?.kind !== "fact" ||
      !original.source ||
      !content.source ||
      content.source === original.source
    )
      return content;
    return {
      ...content,
      source: original.source,
      evidence: [
        ...(original.evidence ?? []),
        { source: content.source, role: "À vérifier" },
      ],
    };
  });
  const [id] = useState(() => editor.original?.id ?? crypto.randomUUID());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const isFact = content.kind === "fact";
  const source = editor.content.source;
  const origin =
    source?.kind === "piece"
      ? [source.pieceId, source.page, source.offset]
      : [source?.versionId];
  const key =
    editor.resumeKey ??
    [
      "note",
      editor.content.kind,
      editor.original?.id,
      editor.original?.revision,
      ...origin,
    ].join(":");
  const draft = useInputDraft(
    key,
    editor.matterId,
    { content },
    (saved) => set(saved.content),
    { requireLoaded: true },
  );
  useLayoutEffect(() => {
    if (draft.ready) field.current?.focus();
  }, [draft.ready]);
  const title = isFact ? "Fait de la chronologie" : "Point à vérifier";
  if (!draft.ready)
    return (
      <Modal title={title} onClose={onClose}>
        <div className="note-form">
          {draft.status ?? <p role="status">Ouverture de la saisie…</p>}
        </div>
      </Modal>
    );
  return (
    <Modal title={title} onClose={onClose} closeDisabled={busy}>
      <form
        className="piece-form note-form"
        inert={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !content.text.trim()) return;
          setBusy(true);
          setError("");
          try {
            if (!(await draft.flush()))
              throw new Error(
                "Vérifiez le brouillon avant d’enregistrer la note.",
              );
            const revision = draft.revision();
            if (draft.identity && revision === undefined)
              throw new Error("La version du brouillon est indisponible.");
            await api("/matters/" + editor.matterId + "/notes", {
              id,
              expected: editor.original?.revision ?? 0,
              content,
              inputDraft: draft.identity && {
                ...draft.identity,
                key,
                revision,
              },
            });
            draft.consumed(revision);
            onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {draft.status}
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
            ref={field}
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
              Personnes ou organisations concernées
              <input
                maxLength={400}
                value={content.people ?? ""}
                onChange={(e) => set({ ...content, people: e.target.value })}
              />
            </label>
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
            {content.evidence?.map(({ role, source }, i) => (
              <fieldset key={i} className="case-proof">
                <legend>
                  Passage associé n° {i + 1} · page / bloc {source.page}
                </legend>
                <blockquote className="note-quote">{source.quote}</blockquote>
                <label>
                  Lien avec le fait
                  <select
                    value={role}
                    onChange={(e) =>
                      set({
                        ...content,
                        evidence: content.evidence!.map((proof, index) =>
                          index === i
                            ? { ...proof, role: e.target.value as typeof role }
                            : proof,
                        ),
                      })
                    }
                  >
                    {proofRoles.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <div className="matter-work-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      field.current?.focus();
                      set({
                        ...content,
                        evidence: content.evidence!.filter(
                          (_, index) => index !== i,
                        ),
                      });
                    }}
                  >
                    Retirer ce passage
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      field.current?.focus();
                      set({
                        ...content,
                        source,
                        evidence: content.evidence!.filter(
                          (_, index) => index !== i,
                        ),
                      });
                    }}
                  >
                    Remplacer la source principale par ce passage
                  </button>
                </div>
              </fieldset>
            ))}
            {(content.evidence?.length ?? 0) > 12 && (
              <p role="alert">
                Conservez au maximum 12 passages en complément de la source
                principale.
              </p>
            )}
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
        {error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error}
          </p>
        )}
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
