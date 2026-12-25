import {
  useInputDraft,
  useResumeInput,
  type ResumeRequest,
} from "./inputDrafts";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { ClosurePoint, ClosureReview } from "../shared/matter-closure";
import { api } from "./api";
import { focusRow, Modal } from "./components";
import { DraftPreview } from "./ResumeWork";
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
  const [open, setOpen] = useState<"current" | ResumeRequest>();
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const { closedAt } = props.matter;
  useResumeInput(props.matter.id, (key, _, draft) => {
    if (!key.startsWith("matter-closure-") || open) return;
    setOpen(draft);
    return true;
  });
  useLayoutEffect(() => {
    if (open || !returning.current) return;
    returning.current = false;
    trigger.current?.focus();
  }, [open]);
  return (
    <div className="matter-closure">
      {closedAt && (
        <span>Clos le {new Date(closedAt).toLocaleDateString("fr-FR")}</span>
      )}
      <button
        ref={trigger}
        className="text-button"
        onClick={() => !open && setOpen("current")}
      >
        {props.readOnly
          ? "Bilan de clôture"
          : closedAt
            ? "Rouvrir le dossier"
            : "Clôturer le dossier"}
      </button>
      {open && (
        <ClosureDialog
          {...props}
          resume={open === "current" ? undefined : open}
          onClose={() => {
            returning.current = true;
            setOpen(undefined);
          }}
        />
      )}
    </div>
  );
}

function ClosureDialog({
  matter,
  readOnly,
  onClose,
  onChanged,
  resume,
}: Props & { onClose: () => void; resume?: ResumeRequest }) {
  const [review, setReview] = useState<ClosureReview>();
  const [requested, setRequested] = useState(resume);
  const focusOnLoad = useRef(!!resume);
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const key =
    review && !review.closed && !readOnly
      ? "matter-closure-" + review.snapshot
      : null;
  const mismatch = requested && requested.key !== key;
  const autosave = useInputDraft(
    mismatch ? null : key,
    matter.id,
    { choices, reasons },
    (saved) => {
      setChoices(saved.choices);
      setReasons(saved.reasons || {});
    },
    { requireLoaded: true },
  );
  useLayoutEffect(() => {
    if (!focusOnLoad.current || !review || mismatch || !autosave.ready) return;
    focusOnLoad.current = false;
    const target =
      form.current?.querySelector<HTMLSelectElement>("select:enabled") ??
      form.current?.querySelector("strong");
    target?.focus();
  }, [review, mismatch, autosave.ready]);
  const url = "/matters/" + matter.id + "/closure";
  useEffect(() => {
    const controller = new AbortController();
    api<ClosureReview>(url, undefined, "GET", controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setReview(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [url, reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || busy || readOnly || !autosave.ready) return;
    const assignments = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setBusy(true);
    try {
      if (!(await autosave.flush())) {
        setError(
          "Vérifiez l’enregistrement du brouillon avant de confirmer la clôture.",
        );
        return;
      }
      const revision = autosave.revision();
      const inputDraft =
        !review.closed && revision !== undefined && autosave.identity
          ? { ...autosave.identity, revision }
          : undefined;
      const updated = await api<Matter>(url, {
        action: review.closed ? "reopen" : "close",
        snapshot: review.snapshot,
        assignments,
        reasons: review.closed ? {} : reasons,
        inputDraft,
      });
      autosave.consumed(inputDraft?.revision);
      onChanged(updated);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (requested && !review && !error)
    return <p role="status">Chargement du bilan…</p>;
  if (requested && review && mismatch) {
    const saved = requested.values as {
      choices?: Record<string, string>;
      reasons?: Record<string, string>;
    } | null;
    const values = {
      actions: Object.values(saved?.choices ?? {}).map((id) =>
        !id
          ? "À attribuer"
          : (review.members.find((m) => m.id === id)?.name ??
            "Responsable indisponible"),
      ),
      notes: Object.values(saved?.reasons ?? {}),
    };
    return (
      <DraftPreview
        title="Ancien bilan de clôture"
        context="Le dossier a changé. Ce brouillon reste disponible en lecture seule."
        draft={{ ...requested, values }}
        onClose={onClose}
      />
    );
  }
  return (
    <Modal title="Bilan de clôture" onClose={onClose} closeDisabled={busy} wide>
      <form ref={form} className="modal-form closure-form" onSubmit={submit}>
        {autosave.status}
        <strong tabIndex={-1}>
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
                          aria-label={
                            "Motif du report et suites prévues · " + point.label
                          }
                          maxLength={500}
                          disabled={busy || !autosave.ready}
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
                        disabled={busy || !autosave.ready}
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
          <div role="alert" ref={focusRow} tabIndex={-1}>
            {error}{" "}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                // Detach the old draft key in the same render as the reset.
                // Otherwise the reset is persisted over the previous review.
                if (review) setRequested(undefined);
                setReview(undefined);
                setError("");
                setChoices({});
                setReasons({});
                focusOnLoad.current = true;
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
            <button className="primary" disabled={busy || !autosave.ready}>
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
