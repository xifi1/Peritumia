import {
  useInputDraft,
  useResumeInput,
  type ResumeRequest,
} from "./inputDrafts";
import { DraftPreview } from "./ResumeWork";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { api } from "./api";
import { DepositMailbox, makeDepositLink } from "./ClientDeposits";
import { ClientPortal } from "./ClientPortal";
import { focusRow, Modal } from "./components";
import type { Matter, Piece } from "./types";
import type {
  FollowupData,
  RequestedPiece,
  ClientLetter,
} from "../shared/client-followup";
import { workflowTemplates, type TeamTemplate } from "../shared/workflows";
import type { Deadline } from "../shared/deadlines";
import "./client-followup.css";

type Props = {
  matter: Matter;
  pieces: Piece[];
  templates: TeamTemplate[];
  readOnly: boolean;
  refreshKey?: number;
  focusId?: string;
  onPiecesChanged?: () => void | Promise<void>;
};

const emptyRequest = (): RequestedPiece => ({
  id: crypto.randomUUID(),
  revision: 0,
  label: "",
  provider: "Client",
  received: false,
  pieceId: null,
});
function latestTemplates(templates: TeamTemplate[]) {
  const latest = new Map<string, TeamTemplate>();
  for (const t of templates)
    if ((latest.get(t.family)?.revision ?? 0) < t.revision)
      latest.set(t.family, t);
  return [...latest.values()].sort((a, b) =>
    a.title.localeCompare(b.title, "fr"),
  );
}
export default function ClientFollowup({
  matter,
  pieces,
  templates,
  readOnly,
  refreshKey,
  focusId,
  onPiecesChanged,
}: Props) {
  const path = "/matters/" + matter.id + "/client";
  const [data, setData] = useState<FollowupData>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [edit, setEdit] = useState<RequestedPiece>();
  const [unavailable, setUnavailable] = useState<ResumeRequest>();
  const [letter, setLetter] = useState<ClientLetter["kind"]>();
  const [showList, setShowList] = useState(false);
  const [model, setModel] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  const requestList = useRef<HTMLUListElement>(null);
  const nextFocus = useRef<(() => HTMLElement | null) | null>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  function editButton(id?: string) {
    return (
      (id &&
        requestList.current?.querySelector<HTMLButtonElement>(
          `[data-edit-request="${CSS.escape(id)}"]`,
        )) ||
      addButton.current
    );
  }
  useLayoutEffect(() => {
    if (busy || !nextFocus.current) return;
    const target = errorMessage.current ?? nextFocus.current();
    nextFocus.current = null;
    // The disabled opener cannot receive the browser's native focus return.
    // Respect anyone who moved on while the list was refreshing.
    if (
      document.activeElement === document.body ||
      document.activeElement?.matches("dialog")
    )
      target?.focus();
  }, [busy]);
  const requestDraft = useInputDraft(
    edit
      ? "client-request-" +
          (edit.revision ? edit.id + "-" + edit.revision : "new")
      : null,
    matter.id,
    { edit },
    (saved) => setEdit(saved.edit),
  );
  const listDraft = useInputDraft(
    showList ? "client-request-list" : null,
    matter.id,
    { model },
    (saved) => setModel(saved.model),
  );
  const activeRead = useRef<AbortController | null>(null);
  const latest = latestTemplates(templates);
  const lists = [...latest, ...workflowTemplates].filter(
    (t) => t.expectedPieces?.length,
  );
  const readFollowup = useCallback(async () => {
    activeRead.current?.abort();
    const read = new AbortController();
    activeRead.current = read;
    try {
      const value = await api<FollowupData>(
        path,
        undefined,
        undefined,
        read.signal,
      );
      if (!read.signal.aborted) {
        setData(value);
        setError("");
      }
    } catch (e) {
      if (!read.signal.aborted) throw e;
    }
  }, [path]);
  useEffect(() => {
    void readFollowup().catch((e) => {
      setData(undefined);
      setError(e.message);
    });
    return () => activeRead.current?.abort();
  }, [readFollowup, refreshKey, reload]);
  async function mutate(
    fn: () => Promise<unknown>,
    target: () => HTMLElement | null,
  ) {
    if (busy) return;
    nextFocus.current = target;
    setBusy(true);
    setError("");
    try {
      await fn();
      if (edit) await requestDraft.clear();
      if (showList) await listDraft.clear();
      setEdit(undefined);
      setShowList(false);
      await readFollowup();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save(item: RequestedPiece, toggle?: HTMLButtonElement) {
    return mutate(
      () => api(path + "/requests", { ...item, expected: item.revision }),
      () => (toggle?.isConnected ? toggle : editButton(item.id)),
    );
  }
  function remove(item: RequestedPiece) {
    const rows = data?.requests ?? [];
    const index = rows.findIndex((r) => r.id === item.id);
    const neighbor = rows[index + 1] ?? rows[index - 1];
    return mutate(
      () =>
        api(
          path + "/requests/" + item.id + "?revision=" + item.revision,
          undefined,
          "DELETE",
        ),
      () => editButton(neighbor?.id),
    );
  }
  const alert = error && (
    <p ref={errorMessage} tabIndex={-1} role="alert" className="workflow-error">
      {error}{" "}
      <button
        type="button"
        className="text-button"
        onClick={() => {
          setEdit(undefined);
          setShowList(false);
          setReload((n) => n + 1);
        }}
      >
        Actualiser le suivi client
      </button>
    </p>
  );
  const pending = data?.requests.filter((r) => !r.received).length ?? 0;
  useResumeInput(matter.id, (key, _, draft) => {
    if (!data || readOnly || busy || edit || letter || showList || unavailable)
      return;
    if (key === "client-request-list" && lists.length) {
      setModel(lists[0].id);
      setShowList(true);
    } else if (key === "client-letter-update") setLetter("update");
    else if (key === "client-letter-reminder") setLetter("reminder");
    else if (key === "client-request-new") setEdit(emptyRequest());
    else if (key.startsWith("client-request-")) {
      const row = data.requests.find(
        (r) => key === `client-request-${r.id}-${r.revision}`,
      );
      if (row) setEdit(row);
      else if (key !== "client-request-list") {
        setUnavailable(draft);
        return true;
      }
    }
  });
  return (
    <section
      id="dossier-client"
      tabIndex={-1}
      aria-label="Suivi client"
      className="matter-notebook client-followup"
    >
      <div className="section-heading piece-heading">
        <h2>Suivi client</h2>
        {!readOnly && (
          <button
            className="secondary"
            disabled={!data || busy}
            onClick={() => setLetter("update")}
          >
            Préparer un point d’étape client
          </button>
        )}
      </div>
      <ClientPortal
        matter={matter}
        readOnly={readOnly}
        onChange={(draftCreated) => {
          setReload((n) => n + 1);
          if (draftCreated && onPiecesChanged)
            void Promise.resolve(onPiecesChanged()).catch((e) =>
              setError(e.message),
            );
        }}
      />
      {!edit && !showList && alert}
      <div className="client-collection-heading">
        <h3>Pièces attendues</h3>
        {!!data?.requests.length && (
          <span>
            {data.requests.length - pending} sur {data.requests.length} reçues
          </span>
        )}
      </div>
      {!data && !error ? (
        <p role="status">Chargement du suivi client…</p>
      ) : (
        data && (
          <>
            {!readOnly && (
              <div className="matter-work-actions">
                <button
                  ref={addButton}
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setEdit(emptyRequest());
                  }}
                >
                  Ajouter un justificatif
                </button>
                {!!lists.length && (
                  <button
                    ref={listButton}
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setModel(lists[0].id);
                      setShowList(true);
                    }}
                  >
                    Reprendre la liste d’un modèle
                  </button>
                )}
                {pending > 0 && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setLetter("reminder")}
                  >
                    Préparer une relance
                  </button>
                )}
              </div>
            )}
            {!data.requests.length && (
              <p>Aucun justificatif demandé pour ce dossier.</p>
            )}
            <ul ref={requestList} className="client-request-list">
              {data.requests.map((r) => (
                <li
                  key={r.id}
                  tabIndex={focusId === r.id ? -1 : undefined}
                  ref={focusId === r.id ? focusRow : undefined}
                >
                  <div>
                    <strong>{r.label}</strong>
                    <small>
                      {r.received ? "Reçu" : "En attente"} · {r.provider}
                      {r.pieceId &&
                        " · " +
                          (pieces.find((p) => p.id === r.pieceId)?.label ||
                            pieces.find((p) => p.id === r.pieceId)?.name ||
                            "Pièce rattachée")}
                    </small>
                  </div>
                  {!readOnly && (
                    <div className="matter-work-actions">
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        aria-label={
                          (r.received
                            ? "Remettre en attente "
                            : "Marquer reçu ") + r.label
                        }
                        onClick={(event) =>
                          void save(
                            {
                              ...r,
                              received: !r.received,
                              pieceId: null,
                            },
                            event.currentTarget,
                          )
                        }
                      >
                        {r.received ? "Remettre en attente" : "Marquer reçu"}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        data-edit-request={r.id}
                        aria-label={"Modifier " + r.label}
                        onClick={() => {
                          setError("");
                          setEdit(r);
                        }}
                      >
                        Modifier
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )
      )}
      {data && (
        <DepositMailbox
          matterId={matter.id}
          readOnly={readOnly}
          refreshKey={reload}
          onAccepted={(followup) => {
            activeRead.current?.abort();
            setData(followup);
            setError("");
          }}
          onPiecesChanged={onPiecesChanged}
        />
      )}
      {unavailable && (
        <DraftPreview
          draft={unavailable}
          title="Ancienne demande de justificatif"
          context="Le justificatif a été modifié ou retiré. Ce brouillon reste disponible en lecture seule."
          onClose={() => setUnavailable(undefined)}
        />
      )}
      {edit && (
        <Modal
          closeDisabled={busy}
          title={
            edit.revision
              ? "Modifier le justificatif"
              : "Ajouter un justificatif"
          }
          onClose={() => {
            if (!busy) setEdit(undefined);
          }}
        >
          <form
            className="piece-form"
            inert={busy}
            onSubmit={(e) => {
              e.preventDefault();
              if (requestDraft.ready) void save(edit);
            }}
          >
            {requestDraft.status}
            <label>
              Justificatif demandé
              <input
                required
                maxLength={180}
                value={edit.label}
                onChange={(e) => setEdit({ ...edit, label: e.target.value })}
              />
            </label>
            <label>
              Personne qui doit le fournir
              <input
                required
                maxLength={180}
                value={edit.provider}
                onChange={(e) => setEdit({ ...edit, provider: e.target.value })}
              />
            </label>
            <label>
              État
              <select
                value={edit.received ? "received" : "pending"}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    received: e.target.value === "received",
                    pieceId: null,
                  })
                }
              >
                <option value="pending">En attente</option>
                <option value="received">Reçu</option>
              </select>
            </label>
            {edit.received && (
              <label>
                Pièce reçue dans le dossier
                <select
                  value={edit.pieceId ?? ""}
                  onChange={(e) =>
                    setEdit({ ...edit, pieceId: e.target.value || null })
                  }
                >
                  <option value="">Aucun fichier rattaché</option>
                  {pieces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label || p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {alert}
            <div className="button-row">
              <button
                className="primary"
                disabled={busy || !requestDraft.ready}
              >
                Enregistrer le justificatif
              </button>
              {!!edit.revision && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || !requestDraft.ready}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Retirer ce justificatif de la liste des pièces attendues ?",
                      )
                    )
                      void remove(edit);
                  }}
                >
                  Retirer de la liste
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
      {showList && (
        <Modal
          closeDisabled={busy}
          title="Reprendre la liste d’un modèle"
          onClose={() => {
            if (!busy) setShowList(false);
          }}
        >
          <form
            className="piece-form"
            inert={busy}
            onSubmit={(e) => {
              e.preventDefault();
              if (!listDraft.ready) return;
              void mutate(
                () => api(path + "/requests/apply", { templateId: model }),
                () => listButton.current,
              );
            }}
          >
            {listDraft.status}
            <label>
              Modèle de collecte
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                {lists.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.title}
                    {"revision" in t ? ` · v${t.revision}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <ul>
              {lists
                .find((t) => t.id === model)
                ?.expectedPieces?.map((label) => (
                  <li key={label}>{label}</li>
                ))}
            </ul>
            <p>
              Les justificatifs déjà suivis conservent leur état et leur
              responsable.
            </p>
            {alert}
            <button className="primary" disabled={busy || !listDraft.ready}>
              Ajouter les pièces au suivi
            </button>
          </form>
        </Modal>
      )}
      {letter && data && (
        <LetterComposer
          matter={matter}
          data={data}
          kind={letter}
          templates={latest.filter((t) => t.wordFile)}
          onLinkCreated={() => setReload((n) => n + 1)}
          onClose={() => setLetter(undefined)}
          onReload={() => {
            setLetter(undefined);
            setReload((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

function LetterComposer({
  matter,
  data,
  kind,
  templates,
  onClose,
  onLinkCreated,
  onReload,
}: {
  matter: Matter;
  data: FollowupData;
  kind: ClientLetter["kind"];
  templates: TeamTemplate[];
  onClose: () => void;
  onReload: () => void;
  onLinkCreated: () => void;
}) {
  const path = "/matters/" + matter.id + "/client";
  const pending = data.requests.filter((r) => !r.received);
  const groups = [...new Set(pending.map((r) => r.provider))];
  const firstGroup =
    groups.find((g) => g === "Client" || g === matter.client) ??
    (kind === "reminder" ? (groups[0] ?? "Client") : "Client");
  const [group, setGroup] = useState(firstGroup);
  const [recipient, setRecipient] = useState(
    firstGroup === "Client" ? matter.client : firstGroup,
  );
  const [factIds, setFacts] = useState<string[]>([]);
  const [requestIds, setRequests] = useState(
    pending.filter((r) => r.provider === firstGroup).map((r) => r.id),
  );
  const [actions, setActions] = useState("");
  const [next, setNext] = useState("");
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [datesError, setDatesError] = useState("");
  useEffect(() => {
    if (kind !== "update") return;
    let active = true;
    api<Deadline[]>("/matters/" + matter.id + "/deadlines")
      .then((items) => {
        if (active) setDeadlines(items.filter((d) => !d.completed));
      })
      .catch((e) => {
        if (active) setDatesError(e.message);
      });
    return () => {
      active = false;
    };
  }, [kind, matter.id]);
  const [expectedAction, setExpectedAction] = useState("");
  const [review, setReview] = useState<{
    selection: ClientLetter;
    text: string;
  }>();
  const [expiry, setExpiry] = useState(7);
  const [includedLink, setIncludedLink] = useState(false);
  const [paper, setPaper] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const letterError = useRef<HTMLParagraphElement>(null);
  const lastAction = useRef<HTMLElement | null>(null);
  const reviewField = useRef<HTMLTextAreaElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const groupField = useRef<HTMLSelectElement>(null);
  const reading = !!review;
  const wasReading = useRef(false);
  // A saved selection can outlive a change of provider or receipt of a piece.
  // Only the checkboxes shown for this provider may contribute to a letter.
  const visibleRequests = pending.filter((r) => r.provider === group);
  const selectedRequests = visibleRequests.filter((r) =>
    requestIds.includes(r.id),
  );
  const changedRequests = selectedRequests.length !== requestIds.length;
  const outdatedReview =
    !!review &&
    (changedRequests ||
      review.selection.recipient !== recipient ||
      review.selection.requests.length !== selectedRequests.length ||
      review.selection.requests.some(
        (ref) =>
          !selectedRequests.some(
            (r) => r.id === ref.id && r.revision === ref.revision,
          ),
      ) ||
      review.selection.facts.some(
        (ref) =>
          !data.facts.some(
            (f) => f.id === ref.id && f.revision === ref.revision,
          ),
      ));
  // Never send the generated bearer token back in a privately saved letter,
  // even when its surrounding URL has been edited in the textarea.
  const generatedTokens = useRef(new Set<string>());
  let reviewedText = (review?.text ?? "").replace(
    /(?:https?:\/\/[^\s/]+)?\/depot[^\s#]*#[^\s]+/gi,
    "[Lien de dépôt à joindre]",
  );
  for (const token of generatedTokens.current)
    reviewedText = reviewedText.replaceAll(token, "[Lien de dépôt à joindre]");
  const safeReview = review && { ...review, text: reviewedText };
  const autosave = useInputDraft(
    "client-letter-" + kind,
    matter.id,
    {
      group,
      recipient,
      factIds,
      requestIds,
      actions,
      next,
      expectedAction,
      review: safeReview,
      paper,
      answers,
      expiry,
    },
    (saved) => {
      setGroup(saved.group);
      setRecipient(saved.recipient);
      setFacts(saved.factIds);
      setRequests(saved.requestIds);
      setActions(saved.actions);
      setNext(saved.next);
      setExpectedAction(saved.expectedAction);
      setReview(saved.review);
      setIncludedLink(false);
      setPaper(saved.paper);
      setAnswers(saved.answers);
      setExpiry(saved.expiry);
    },
  );
  const toggle = (values: string[], id: string) =>
    values.includes(id) ? values.filter((k) => k !== id) : [...values, id];
  function changeGroup(provider: string) {
    const customized =
      recipient !== (group === "Client" ? matter.client : group) ||
      actions ||
      next ||
      expectedAction ||
      factIds.length ||
      Object.keys(answers).length;
    if (
      customized &&
      !window.confirm(
        "Changer de destinataire effacera le texte saisi et les sélections de ce courrier. Continuer ?",
      )
    )
      return;
    setGroup(provider);
    setRecipient(provider === "Client" ? matter.client : provider);
    setFacts([]);
    setRequests([]);
    setActions("");
    setNext("");
    setExpectedAction("");
    setAnswers({});
    setError("");
    setStale(false);
  }
  const canPreview =
    autosave.ready &&
    !busy &&
    (kind !== "reminder" || selectedRequests.length > 0);
  useLayoutEffect(() => {
    if (busy || !autosave.ready) return;
    const previous = lastAction.current;
    lastAction.current = null;
    if (wasReading.current === reading) {
      if (
        previous &&
        (document.activeElement === document.body ||
          document.activeElement?.matches("dialog"))
      ) {
        const target =
          previous.isConnected && !previous.matches(":disabled")
            ? previous
            : reviewField.current;
        (letterError.current ?? target)?.focus();
      }
      return;
    }
    wasReading.current = reading;
    if (reading) reviewField.current?.focus();
    else if (canPreview) previewButton.current?.focus();
    else groupField.current?.focus();
  }, [reading, busy, autosave.ready, canPreview]);
  const model = templates.find((t) => t.id === paper);
  async function execute(fn: () => Promise<void>) {
    if (busy) return;
    lastAction.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      setStale((e as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }
  function preview(e: FormEvent) {
    e.preventDefault();
    if (!canPreview) return;
    const ref = ({ id, revision }: { id: string; revision: number }) => ({
      id,
      revision,
    });
    const selection: ClientLetter = {
      kind,
      recipient,
      facts: data.facts.filter((f) => factIds.includes(f.id)).map(ref),
      requests: selectedRequests.map(ref),
      actions,
      next,
      expectedAction,
    };
    void execute(async () => {
      const { text } = await api<{ text: string }>(path + "/letter", selection);
      if (changedRequests) setRequests(selection.requests.map((r) => r.id));
      setStale(false);
      setReview({ selection, text });
    });
  }
  async function download() {
    if (!review) return;
    const response = await fetch("/api" + path + "/word", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-peritumia-client": "local",
      },
      body: JSON.stringify({
        selection: review.selection,
        reviewed: review.text,
        templateId: paper || undefined,
        answers,
      }),
    });
    if (!response.ok)
      throw Object.assign(new Error((await response.json()).error), {
        status: response.status,
      });
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download =
      (kind === "update" ? "point-etape-" : "relance-pieces-") +
      matter.reference +
      ".docx";
    a.click();
    await autosave.clear();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  const messages = (
    <>
      {error && (
        <p
          role="alert"
          ref={letterError}
          tabIndex={-1}
          className="workflow-error"
        >
          {error}
          {stale && (
            <button type="button" className="text-button" onClick={onReload}>
              Recharger le dossier
            </button>
          )}
        </p>
      )}
      {copied && <p role="status">Courriel copié.</p>}
    </>
  );
  return (
    <Modal
      workspace
      closeDisabled={busy}
      title={
        kind === "update"
          ? "Point d’étape client"
          : "Relance des pièces attendues"
      }
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {!review ? (
        <form
          inert={busy}
          className="piece-form client-letter"
          onSubmit={preview}
        >
          {autosave.status}
          {kind === "reminder" && !pending.length ? (
            <p role="status">
              Toutes les demandes ont été traitées ou retirées. Ce brouillon ne
              peut plus servir à une relance.
            </p>
          ) : (
            changedRequests && (
              <p role="alert" className="workflow-error">
                Vérifiez les justificatifs et le destinataire. Les demandes
                retirées, déjà reçues ou confiées à une autre personne sont
                exclues du courrier.
              </p>
            )
          )}
          {groups.length > 0 && (
            <label>
              Pièces attendues de
              <select
                ref={groupField}
                value={group}
                onChange={(e) => changeGroup(e.target.value)}
              >
                {group !== firstGroup && !groups.includes(group) && (
                  <option value={group} disabled>
                    {group} · aucune pièce en attente
                  </option>
                )}
                {[...new Set([firstGroup, ...groups])].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Destinataire du courrier
            <input
              required
              maxLength={180}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
            />
          </label>
          {kind === "update" && (
            <>
              {!!data.facts.length && (
                <fieldset className="template-field">
                  <legend>Faits à communiquer</legend>
                  {data.facts.map((f) => (
                    <label key={f.id} className="template-check">
                      <input
                        type="checkbox"
                        checked={factIds.includes(f.id)}
                        onChange={() => setFacts(toggle(factIds, f.id))}
                      />
                      {[f.date, f.status, f.text].filter(Boolean).join(" · ")}
                    </label>
                  ))}
                </fieldset>
              )}
              <label>
                Démarches accomplies
                <textarea
                  maxLength={6000}
                  rows={2}
                  value={actions}
                  onChange={(e) => setActions(e.target.value)}
                />
              </label>
              {!!deadlines.length && (
                <label>
                  Reprendre une échéance du dossier
                  <select
                    value=""
                    onChange={(e) => {
                      const d = deadlines.find(
                        (item) => item.id === e.target.value,
                      );
                      if (d)
                        setNext(
                          d.title +
                            " — " +
                            new Intl.DateTimeFormat("fr-FR", {
                              dateStyle: "long",
                              timeZone: "UTC",
                            }).format(new Date(d.dueDate)),
                        );
                    }}
                  >
                    <option value="">Choisir une échéance confirmée</option>
                    {deadlines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.dueDate} · {d.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {datesError && (
                <p role="status">Échéances indisponibles. {datesError}</p>
              )}
              <label>
                Prochaine étape confirmée
                <textarea
                  maxLength={4000}
                  rows={2}
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                />
              </label>
            </>
          )}
          {visibleRequests.length > 0 && (
            <fieldset className="template-field">
              <legend>Justificatifs à demander</legend>
              {visibleRequests.map((r) => (
                <label key={r.id} className="template-check">
                  <input
                    type="checkbox"
                    checked={requestIds.includes(r.id)}
                    onChange={() =>
                      setRequests(
                        toggle(
                          selectedRequests.map((item) => item.id),
                          r.id,
                        ),
                      )
                    }
                  />
                  {r.label}
                </label>
              ))}
            </fieldset>
          )}
          <label>
            Action attendue du destinataire
            <textarea
              maxLength={4000}
              rows={2}
              value={expectedAction}
              onChange={(e) => setExpectedAction(e.target.value)}
            />
          </label>
          {messages}
          <button
            ref={previewButton}
            className="primary"
            disabled={!canPreview}
          >
            Relire le courrier
          </button>
        </form>
      ) : (
        <div inert={busy} className="piece-form client-letter">
          {autosave.status}
          {outdatedReview && (
            <p role="alert" className="workflow-error" id="old-client-letter">
              Ce brouillon correspond à une ancienne sélection. Revenez aux
              éléments sélectionnés et vérifiez le destinataire avant de
              préparer un nouveau courrier.
            </p>
          )}
          <label>
            Courrier à relire
            <textarea
              ref={reviewField}
              readOnly={outdatedReview}
              aria-describedby={
                outdatedReview ? "old-client-letter" : undefined
              }
              rows={11}
              maxLength={180000}
              value={review.text}
              onChange={(e) => {
                setReview({ ...review, text: e.target.value });
                setCopied(false);
              }}
            />
          </label>
          {kind === "reminder" && !includedLink && !matter.closedAt && (
            <p>
              Ce lien donne accès aux intitulés des demandes et au dépôt à toute
              personne qui le détient. Vérifiez le destinataire. Pour les
              dossiers confidentiels, utilisez l’espace client avec code séparé.
            </p>
          )}
          {kind === "reminder" && !includedLink && !matter.closedAt && (
            <div className="button-row">
              <label>
                Validité du lien de dépôt
                <select
                  value={expiry}
                  onChange={(event) => setExpiry(Number(event.target.value))}
                >
                  {[1, 3, 7, 14, 30].map((days) => (
                    <option value={days} key={days}>
                      {days} jour{days > 1 ? "s" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="secondary"
                disabled={busy || stale || outdatedReview}
                onClick={() =>
                  void execute(async () => {
                    const link = await makeDepositLink(
                      matter.id,
                      review.selection.requests,
                      expiry,
                    );
                    generatedTokens.current.add(
                      new URL(link.url).hash.slice(1),
                    );
                    setReview({
                      ...review,
                      text:
                        review.text +
                        "\n\nDéposez vos justificatifs avant le " +
                        new Date(link.expiresAt).toLocaleString("fr-FR") +
                        " en ouvrant ce lien confidentiel à ne pas transférer :\n" +
                        link.url,
                    });
                    setIncludedLink(true);
                    onLinkCreated();
                  })
                }
              >
                Joindre un lien de dépôt
              </button>
            </div>
          )}
          {!!templates.length && (
            <label>
              Papier à en-tête pour Word
              <select
                value={paper}
                onChange={(e) => {
                  setPaper(e.target.value);
                  setAnswers({});
                }}
              >
                <option value="">Document simple</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} · v{t.revision}
                  </option>
                ))}
              </select>
              <small>
                Le courrier reprend les en-têtes et pieds de page du fichier
                choisi.
              </small>
            </label>
          )}
          {model?.wordFile?.fields.map((label) => (
            <label key={label}>
              {label} (si présent dans l’en-tête ou le pied de page)
              <input
                maxLength={800}
                value={answers[label] ?? ""}
                onChange={(e) =>
                  setAnswers({ ...answers, [label]: e.target.value })
                }
              />
            </label>
          ))}
          {messages}
          <div className="button-row">
            <button
              className="secondary"
              disabled={busy || !review.text.trim() || stale || outdatedReview}
              onClick={() =>
                void execute(async () => {
                  await api(path + "/letter", review.selection);
                  await navigator.clipboard.writeText(review.text);
                  await autosave.clear();
                  setCopied(true);
                })
              }
            >
              Copier le courriel
            </button>
            <button
              className="primary"
              disabled={busy || !review.text.trim() || stale || outdatedReview}
              onClick={() => void execute(download)}
            >
              Télécharger le courrier Word
            </button>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setReview(undefined);
                setIncludedLink(false);
                setError("");
                setCopied(false);
              }}
            >
              Revenir aux éléments sélectionnés
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
