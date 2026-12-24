import { useInputDraft } from "./inputDrafts";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import { Modal } from "./components";
import { deadlinesChanged, useDeadlineAssignment } from "./Deadlines";
import type { Draft, Matter } from "./types";
import "./hearing-report.css";

export type HearingReportProps = {
  matter: Matter;
  onSaved: () => Promise<void>;
  onDraft: (draft: Draft) => Promise<boolean>;
};

export default function HearingReport({
  matter,
  onSaved,
  onDraft,
  onClose,
}: HearingReportProps & { onClose: () => void }) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [adjourned, setAdjourned] = useState(false);
  const [day, setDay] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const assignment = useDeadlineAssignment(matter.id);
  const [notes, setNotes] = useState({
    court: "",
    subject: "",
    attendees: "",
    discussion: "",
    outcome: "",
    actions: "",
    dates: "",
  });
  const autosave = useInputDraft(
    assignment.loaded && !draft ? "hearing-report" : null,
    matter.id,
    {
      requestId,
      day,
      adjourned,
      nextDate,
      notes,
      assigneeId: assignment.assigneeId,
      reminderDays: assignment.reminderDays,
    },
    (saved) => {
      setRequestId(saved.requestId);
      setDay(saved.day);
      setAdjourned(saved.adjourned);
      setNextDate(saved.nextDate);
      setNotes(saved.notes);
      assignment.restore(saved.assigneeId, saved.reminderDays);
      setConfirmed(false);
    },
  );
  const bind = (name: keyof typeof notes) => ({
    name,
    value: notes[name],
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => setNotes({ ...notes, [name]: event.target.value }),
  });
  const invalidDate = Boolean(nextDate && nextDate <= day);
  const ready =
    !adjourned || (assignment.ready && confirmed && nextDate && !invalidDate);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready || !autosave.ready || draft) return;

    setBusy(true);
    setError("");
    try {
      if (!(await autosave.flush()))
        throw new Error(
          "Enregistrez le brouillon avant de créer le compte rendu.",
        );
      const revision = autosave.revision();
      if (autosave.identity && revision === undefined)
        throw new Error("La version du brouillon est indisponible. Réessayez.");
      const report = await api<Draft>(
        "/matters/" + matter.id + "/hearing/report",
        {
          ...notes,
          inputDraft:
            revision === undefined
              ? undefined
              : { ...autosave.identity, revision },
          requestId,
          hearingDate: day,
          adjournment: adjourned
            ? {
                dueDate: nextDate,
                assigneeId: assignment.assigneeId,
                reminderDays: assignment.reminderDays,
                confirmed,
              }
            : null,
        },
      );
      autosave.consumed(revision);
      setDraft(report);
      if (adjourned) window.dispatchEvent(new Event(deadlinesChanged));
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Retour d’audience"
      wide
      workspace
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {draft ? (
        <div className="note-form">
          <p role="status">
            {draft.title} enregistré dans les travaux du dossier.
            {adjourned && " La date de renvoi figure dans l’échéancier."}
          </p>
          {error && (
            <p role="alert">Actualisation du dossier impossible. {error}</p>
          )}
          <div className="modal-footer delivery-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Retour au dossier
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void onDraft(draft)}
            >
              Relire le compte rendu Word
            </button>
          </div>
        </div>
      ) : (
        <form className="piece-form delivery-form" onSubmit={submit}>
          {autosave.status}
          <fieldset
            className="workflow-fields hearing-fields"
            disabled={busy || !assignment.loaded || !autosave.ready}
          >
            <p>
              {matter.title} · {matter.client}
            </p>
            <div className="hearing-columns">
              <label>
                Date de l’audience
                <input
                  required
                  type="date"
                  min="1000-01-01"
                  max="9999-12-31"
                  value={day}
                  onChange={(e) => {
                    setDay(e.target.value);
                    setConfirmed(false);
                  }}
                />
              </label>
              <label>
                Juridiction et chambre
                <input {...bind("court")} required maxLength={220} />
              </label>
              <label>
                Objet de l’audience
                <input {...bind("subject")} required maxLength={300} />
              </label>
              <label>
                Personnes présentes ou représentées (facultatif)
                <input {...bind("attendees")} maxLength={2000} />
              </label>
            </div>
            <label>
              Demandes et échanges à l’audience
              <textarea
                {...bind("discussion")}
                required
                rows={3}
                maxLength={10000}
              />
            </label>
            <label>
              Issue de l’audience
              <textarea
                {...bind("outcome")}
                required
                rows={3}
                maxLength={10000}
                placeholder="Indications de la juridiction et points restant à confirmer."
              />
            </label>
            <label>
              Démarches à effectuer (facultatif)
              <textarea {...bind("actions")} rows={2} maxLength={5000} />
            </label>
            <label className="delivery-check">
              <input
                type="checkbox"
                checked={adjourned}
                onChange={(e) => {
                  setAdjourned(e.target.checked);
                  setConfirmed(false);
                }}
              />
              Renvoi à une nouvelle audience
            </label>
            {adjourned && (
              <>
                <label>
                  Date de renvoi
                  <input
                    required
                    type="date"
                    min={day || "1000-01-01"}
                    max="9999-12-31"
                    value={nextDate}
                    onChange={(e) => {
                      setNextDate(e.target.value);
                      setConfirmed(false);
                    }}
                  />
                </label>
                {invalidDate && (
                  <p role="alert">
                    La date de renvoi doit être postérieure à l’audience.
                  </p>
                )}
                <div className="hearing-columns">{assignment.fields}</div>
                {assignment.error && <p role="alert">{assignment.error}</p>}
                <label className="delivery-check">
                  <input
                    type="checkbox"
                    required
                    disabled={!nextDate || invalidDate}
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Je confirme la date de renvoi et son inscription dans
                  l’échéancier.
                </label>
              </>
            )}
            <label>
              {adjourned
                ? "Source du renvoi et autres dates (facultatif)"
                : "Dates annoncées et sources (facultatif)"}
              <textarea {...bind("dates")} rows={2} maxLength={2000} />
            </label>
            <small>
              Les rubriques laissées vides porteront la mention [À COMPLÉTER]
              dans le projet à relire avant envoi au client.
            </small>
            {error && <p role="alert">{error}</p>}
            <button type="submit" className="primary" disabled={busy || !ready}>
              {busy ? "Création…" : "Créer le compte rendu Word"}
            </button>
          </fieldset>
        </form>
      )}
    </Modal>
  );
}
