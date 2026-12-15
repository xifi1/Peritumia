import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useState, type FormEvent } from "react";
import type { ClosurePoint, ClosureReview } from "../shared/matter-closure";
import { api } from "./api";
import { Modal } from "./components";
import type { Matter } from "./types";
import "./matter-closure.css";

const kinds: Record<ClosurePoint["kind"], string> = {
  deadline: "Échéance",
  request: "Justificatif demandé",
  check: "Justificatif de passation",
  receipt: "Accusé de remise attendu",
  thread: "Discussion Word ouverte",
};

type Props = {
  matter: Matter;
  readOnly: boolean;
  onChanged: (updated: Matter) => void;
};

export default function MatterClosure(props: Props) {
  const [open, setOpen] = useState(false);
  const { closedAt } = props.matter;
  useResumeInput(props.matter.id, (key) => {
    if (
      key.startsWith("matter-closure-") &&
      !closedAt &&
      !props.readOnly &&
      !open
    )
      setOpen(true);
  });
  return (
    <div className="matter-closure">
      {closedAt && (
        <span>Clos le {new Date(closedAt).toLocaleDateString("fr-FR")}</span>
      )}
      <button className="text-button" onClick={() => setOpen(true)}>
        {props.readOnly
          ? "Bilan de clôture"
          : closedAt
            ? "Rouvrir le dossier"
            : "Clôturer le dossier"}
      </button>
      {open && <ClosureDialog {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ClosureDialog({
  matter,
  readOnly,
  onClose,
  onChanged,
}: Props & { onClose: () => void }) {
  const [review, setReview] = useState<ClosureReview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const autosave = useInputDraft(
    review && !review.closed && !readOnly
      ? "matter-closure-" + review.snapshot
      : null,
    matter.id,
    { choices, reasons },
    (saved) => {
      setChoices(saved.choices);
      setReasons(saved.reasons || {});
    },
  );
  const url = "/matters/" + matter.id + "/closure";
  useEffect(() => {
    const controller = new AbortController();
    setReview(undefined);
    setError("");
    api<ClosureReview>(url, undefined, "GET", controller.signal)
      .then(setReview)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [url, reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || busy || readOnly) return;
    const assignments = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setBusy(true);
    try {
      const updated = await api<Matter>(url, {
        action: review.closed ? "reopen" : "close",
        snapshot: review.snapshot,
        assignments,
        reasons: review.closed ? {} : reasons,
      });
      await autosave.clear();
      onChanged(updated);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Bilan de clôture" onClose={() => !busy && onClose()} wide>
      <form className="modal-form closure-form" onSubmit={submit}>
        {autosave.status}
        <strong>
          {matter.title} · {matter.reference}
        </strong>
        {!error && !review && <p role="status">Chargement du bilan…</p>}
        {review && (
          <>
            <p>
              {review.closed
                ? "Dossier clos. Les points encore ouverts restent consultables."
                : "La clôture classe ce dossier dans « Clos » et révoque les liens de dépôt et les espaces client. Une réouverture ne réactive pas ces liens. Les dépôts reçus restent à vérifier. Les échéances et leurs rappels restent actifs."}
            </p>
            {review.points.length === 0 && (
              <p>
                Aucune échéance, discussion, demande de justificatif ou remise
                en attente.
              </p>
            )}
            {!review.closed &&
              review.points.some((p) => p.kind === "thread") && (
                <p>
                  Résolvez les discussions dans « Commentaires internes » ou
                  justifiez leur report. Une fois le dossier clos, les fils
                  passent en lecture seule et les mentions quittent l’accueil.
                </p>
              )}
            {review.points.map((point) => {
              const eligible = point.restrictedToCurrentUser
                ? review.members.filter(
                    (member) => member.id === review.currentUserId,
                  )
                : review.members;
              const assigned = eligible.find(
                (member) => member.id === point.assigneeId,
              );
              return (
                <div className="closure-point" key={point.key}>
                  <div>
                    <small>{kinds[point.kind]}</small>
                    {point.label}
                    {point.reason && <small>Report · {point.reason}</small>}
                    {point.kind === "thread" && !review.closed && !readOnly && (
                      <label>
                        Motif du report et suites prévues
                        <textarea
                          required
                          maxLength={500}
                          disabled={busy}
                          rows={2}
                          value={reasons[point.key] || ""}
                          onChange={(e) =>
                            setReasons({
                              ...reasons,
                              [point.key]: e.target.value,
                            })
                          }
                        />
                      </label>
                    )}
                    {point.restrictedToCurrentUser &&
                      !readOnly &&
                      !review.closed && (
                        <small>
                          Le suivi vous revient, car l’accès à cette version
                          Word est restreint.
                        </small>
                      )}
                  </div>
                  {review.closed || readOnly ? (
                    <span>{assigned?.name || "À attribuer"}</span>
                  ) : (
                    <label>
                      Responsable du suivi
                      <select
                        aria-label={"Responsable du suivi · " + point.label}
                        name={point.key}
                        onChange={(e) =>
                          setChoices({
                            ...choices,
                            [point.key]: e.target.value,
                          })
                        }
                        required
                        disabled={busy}
                        value={
                          choices[point.key] ??
                          assigned?.id ??
                          (eligible.length === 1 ? eligible[0].id : "")
                        }
                      >
                        <option value="">Choisir un responsable</option>
                        {eligible.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                            {member.id === review.currentUserId ? " (moi)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              );
            })}
            {review.receipts.length > 0 && (
              <div className="closure-receipts">
                <small>Accusés de remise reçus</small>
                {review.receipts.map((receipt, index) => (
                  <p key={index}>{receipt}</p>
                ))}
              </div>
            )}
            {!review.receipts.length &&
              !review.points.some((point) => point.kind === "receipt") && (
                <p>Aucune remise enregistrée.</p>
              )}
            {review.history.length > 0 && (
              <details className="closure-history">
                <summary>Historique des clôtures et réouvertures</summary>
                {review.history.map((entry, index) => (
                  <div key={index}>
                    <strong>
                      {entry.action === "close" ? "Clôture" : "Réouverture"} ·{" "}
                      {entry.author}
                    </strong>
                    {" · "}
                    {new Date(entry.at).toLocaleString("fr-FR")}
                    {entry.assignments.map((point) => (
                      <p key={point.key}>
                        {kinds[point.kind]} · {point.label} —{" "}
                        {point.assigneeName}
                        {point.reason && " · " + point.reason}
                      </p>
                    ))}
                  </div>
                ))}
              </details>
            )}
          </>
        )}
        {error && (
          <div role="alert">
            {error}{" "}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setChoices({});
                setReasons({});
                setReload((n) => n + 1);
              }}
            >
              Actualiser le bilan
            </button>
          </div>
        )}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {readOnly ? "Fermer le bilan" : "Annuler"}
          </button>
          {review && !readOnly && (
            <button className="primary" disabled={busy}>
              {review.closed
                ? "Confirmer la réouverture"
                : "Confirmer la clôture"}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
