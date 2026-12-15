import { useEffect, useState } from "react";
import { api } from "./api";
import { useInputDraft } from "./inputDrafts";
import type { DraftVersion } from "./types";
import {
  approvalLabels,
  type ApprovalHistory,
  type ApprovalState,
  type AssignedApproval,
  type VersionApproval,
} from "../shared/version-approvals";

export function AssignedApprovals({
  onOpen,
  revision,
}: {
  onOpen: (request: AssignedApproval) => void;
  revision: number;
}) {
  const [rows, setRows] = useState<AssignedApproval[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      api<AssignedApproval[]>(
        "/office/assigned-approvals",
        undefined,
        undefined,
        controller.signal,
      )
        .then((result) => {
          if (!controller.signal.aborted) {
            setRows(result);
            setError("");
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    void load();
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
    };
  }, [revision]);
  if (!rows.length && !error) return null;
  return (
    <section className="version-tools" aria-label="Mes visas à traiter">
      <h2>Mes visas à traiter</h2>
      {error && <p role="alert">{error}</p>}
      {rows.map((request) => (
        <button
          className="matter-row"
          key={request.versionId}
          onClick={() => onOpen(request)}
        >
          <strong>
            {request.title} · Version {request.versionNumber}
          </strong>
          <span>
            Demandé par {request.requesterName}
            {request.delegatedFor && " · Pour " + request.delegatedFor}
          </span>
        </button>
      ))}
    </section>
  );
}

export default function VersionApprovalPanel({
  matterId,
  history,
  version,
  base,
  userId,
  readOnly,
  canAdmin,
  onChange,
  onRefresh,
}: {
  matterId: string;
  onRefresh: () => void;
  history: ApprovalHistory;
  version: DraftVersion;
  base: string;
  userId: string;
  readOnly: boolean;
  canAdmin: boolean;
  onChange: (saved: VersionApproval) => void;
}) {
  const [reviewerId, setReviewer] = useState("");
  const [comment, setComment] = useState("");
  const [id, setId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requests = history.requests.filter((r) => r.versionId === version.id);
  const active = requests.find((r) => r.state !== "cancelled");
  const approved = requests.filter((r) => r.state === "approved");
  const needsSecond = history.requiredApprovals === 2 && approved.length === 1;
  const eligible = history.candidates.filter(
    (c) => !approved.some((r) => r.reviewerId === c.id),
  );
  const mayRequest =
    !active ||
    (needsSecond &&
      active.state === "approved" &&
      active.requesterId === userId);
  const mayRespond =
    active?.state === "pending" &&
    (active.reviewerId === userId || active.delegated);
  const draft = useInputDraft(
    history.shared && !readOnly && (mayRequest || mayRespond)
      ? `approval:${version.id}:${active?.id ?? "new"}`
      : null,
    matterId,
    { reviewerId, comment },
    (saved) => {
      setReviewer(saved.reviewerId);
      setComment(saved.comment);
    },
  );
  if (!history.shared && !requests.length) return null;
  async function submit(state?: Exclude<ApprovalState, "pending">) {
    setBusy(true);
    setError("");
    try {
      const url = base + "/" + version.id + "/approvals";
      const result =
        state && active
          ? await api<VersionApproval>(url + "/" + active.id, {
              state,
              comment: state === "cancelled" ? "" : comment,
            })
          : await api<VersionApproval>(url, { id, reviewerId });
      await draft.clear();
      onChange(result);
      setComment("");
      setId(crypto.randomUUID());
    } catch (e) {
      setError((e as Error).message);
      if ((e as { status?: number }).status === 409) onRefresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="version-tools" aria-label="Visa de la version">
      <div className="client-collection-heading">
        <h3>Visa de la version {version.number}</h3>
        <button
          className="text-button"
          onClick={() => {
            setError("");
            onRefresh();
          }}
        >
          Actualiser le visa
        </button>
      </div>
      {requests.map((r) => (
        <article className="source-review" key={r.id}>
          <strong>
            {needsSecond && r.state === "approved"
              ? "Premier visa obtenu"
              : approvalLabels[r.state]}
          </strong>
          <p>
            {r.requesterName} a soumis cette version à{" "}
            {r.originalReviewerName || r.reviewerName} le{" "}
            {new Date(r.requestedAt).toLocaleDateString("fr-FR")}.
          </p>
          {r.delegated && (
            <p>
              Vous remplacez {r.reviewerName}. Votre décision sera enregistrée
              en votre nom.
            </p>
          )}
          {r.originalReviewerName && (
            <p>Décision prise par {r.reviewerName} par délégation.</p>
          )}
          {r.decidedAt && (
            <small>{new Date(r.decidedAt).toLocaleString("fr-FR")}</small>
          )}
          {r.comment && <p>{r.comment}</p>}
        </article>
      ))}
      {!active && <p>Cette version reste à relire.</p>}
      {draft.status}
      {!readOnly &&
        history.shared &&
        mayRequest &&
        (eligible.length ? (
          <form
            className="piece-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label>
              Relecteur du cabinet
              <select
                value={reviewerId}
                required
                onChange={(e) => setReviewer(e.target.value)}
              >
                <option value="">Choisir un collègue</option>
                {eligible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={
                busy ||
                !draft.ready ||
                !eligible.some((c) => c.id === reviewerId)
              }
            >
              {needsSecond ? "Demander le second visa" : "Demander le visa"}
            </button>
          </form>
        ) : (
          <p>
            Aucun autre rédacteur du cabinet ne peut encore recevoir cette
            demande.
          </p>
        ))}
      {!readOnly && history.shared && active?.state === "pending" && (
        <>
          {mayRespond && (
            <div className="piece-form">
              <label>
                Observation ou corrections à apporter
                <textarea
                  value={comment}
                  maxLength={4000}
                  onChange={(e) => setComment(e.target.value)}
                />
              </label>
              <div className="matter-work-actions">
                <button
                  className="primary"
                  disabled={busy || !draft.ready}
                  onClick={() => void submit("approved")}
                >
                  Valider le bon à envoyer
                </button>
                <button
                  className="secondary"
                  disabled={busy || !draft.ready || !comment.trim()}
                  onClick={() => void submit("corrections")}
                >
                  Demander des corrections
                </button>
              </div>
            </div>
          )}
          {(active.requesterId === userId || canAdmin) && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void submit("cancelled")}
            >
              Retirer la demande
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
