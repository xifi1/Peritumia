import { useEffect, useState } from "react";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { Modal, Busy } from "./components";
import { downloadBlob } from "./download";
import type { DraftVersion } from "./types";
import {
  negotiationStatuses,
  shareableNegotiation,
  type NegotiationContent,
  type NegotiationPoint,
} from "../shared/negotiations";
import "./contract-review.css";

export type NegotiationOrigin = Pick<
  NegotiationContent,
  "versionId" | "referenceId" | "excerpt"
>;
const fields = [
  ["request", "Demande reçue"],
  ["response", "Réponse proposée"],
  ["mandate", "Marge de négociation interne"],
  ["decision", "Décision du client · interne"],
] as const;
type Edit = { id: string; expected: number; content: NegotiationContent };
function newEdit(origin: NegotiationOrigin): Edit {
  return {
    id: crypto.randomUUID(),
    expected: 0,
    content: {
      clause: "",
      request: "",
      response: "",
      mandate: "",
      decision: "",
      status: "open",
      ...origin,
    },
  };
}
function editOf(point: NegotiationPoint): Edit {
  const { id, revision, updatedAt: _, ...content } = point;
  return { id, expected: revision, content };
}

export default function NegotiationBoard({
  matterId,
  internalOnly,
  changeIndex,
  draftId,
  versions,
  origin,
  fromDiff,
  readOnly,
  onClose,
}: {
  matterId: string;
  internalOnly?: boolean;
  changeIndex: number;
  draftId: string;
  versions: DraftVersion[];
  origin: NegotiationOrigin;
  fromDiff: boolean;
  readOnly: boolean;
  onClose: () => void;
}) {
  const path = "/drafts/" + draftId + "/negotiations";
  const [points, setPoints] = useState<NegotiationPoint[]>([]);
  const [edit, setEdit] = useState<Edit | undefined>(() =>
    fromDiff && !readOnly ? newEdit(origin) : undefined,
  );
  const [history, setHistory] = useState<NegotiationPoint[]>([]);
  const [filter, setFilter] = useState("open");
  const [exporting, setExporting] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useResumeInput(matterId, (key) => {
    if (
      busy ||
      readOnly ||
      !key.startsWith(
        `negotiation:${origin.versionId}:${origin.referenceId}:${changeIndex}:`,
      )
    )
      return;
    const [, , , , id, revision] = key.split(":");
    const point = points.find(
      (p) => p.id === id && String(p.revision) === revision,
    );
    if (point) setEdit(editOf(point));
    else if (id === "new" && !edit) setEdit(newEdit(origin));
    else return;
    return true;
  });
  const draft = useInputDraft(
    edit && !readOnly
      ? `negotiation:${origin.versionId}:${origin.referenceId}:${changeIndex}:${edit.expected ? edit.id : "new"}:${edit.expected}`
      : null,
    matterId,
    { content: edit?.content },
    ({ content }) => {
      if (edit && content) setEdit({ ...edit, content });
    },
  );
  useEffect(() => {
    const controller = new AbortController();
    api<NegotiationPoint[]>(path, undefined, undefined, controller.signal)
      .then((p) => {
        if (!controller.signal.aborted) setPoints(p);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path]);
  const visible = points.filter(
    (p) => filter === "all" || ["open", "client"].includes(p.status),
  );
  const selected = points.filter((p) => selection.includes(p.id));
  const versionName = (id: string) =>
    "V" + (versions.find((v) => v.id === id)?.number || "?");
  const versionLabel = (p: NegotiationOrigin) =>
    p.referenceId
      ? versionName(p.referenceId) + " → " + versionName(p.versionId)
      : versionName(p.versionId);
  async function perform(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!edit || !draft.ready) return;
    const updated = await api<NegotiationPoint>(path, edit);
    await draft.clear();
    setPoints((old) => [updated, ...old.filter((p) => p.id !== updated.id)]);
    setEdit(undefined);
    setHistory([]);
  }
  async function download() {
    const response = await fetch("/api" + path + "/export", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-peritumia-client": "local",
      },
      body: JSON.stringify({
        entries: selected.map(({ id, revision }) => ({ id, revision })),
      }),
    });
    if (!response.ok)
      throw new Error(
        (await response.json()).error || "Téléchargement impossible.",
      );
    downloadBlob(await response.blob(), "points-de-negociation.docx");
  }
  return (
    <Modal title="Tableau de négociation" wide onClose={onClose}>
      <div className="negotiation-board">
        {edit ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void perform(save);
            }}
          >
            <h3>
              {edit.expected
                ? "Modifier le point"
                : "Nouveau point de négociation"}
            </h3>
            {draft.status}
            {fromDiff && !!points.length && (
              <label>
                Rattacher ce passage à un point
                <select
                  disabled={busy}
                  value={edit.expected ? edit.id : ""}
                  onChange={(e) => {
                    const p = points.find((p) => p.id === e.target.value);
                    setEdit(
                      p
                        ? {
                            ...editOf(p),
                            content: { ...editOf(p).content, ...origin },
                          }
                        : newEdit(origin),
                    );
                  }}
                >
                  <option value="">Nouveau point</option>
                  {points.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.clause}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="field-help">
              Version du passage · {versionLabel(edit.content)}
            </p>
            {!!edit.content.excerpt && (
              <blockquote>{edit.content.excerpt}</blockquote>
            )}
            <label>
              Clause ou sujet
              <input
                value={edit.content.clause}
                required
                maxLength={200}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    content: { ...edit.content, clause: e.target.value },
                  })
                }
              />
            </label>
            {fields.map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  value={edit.content[key]}
                  maxLength={4000}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      content: { ...edit.content, [key]: e.target.value },
                    })
                  }
                />
              </label>
            ))}
            <label>
              État du point
              <select
                value={edit.content.status}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    content: {
                      ...edit.content,
                      status: e.target.value as NegotiationContent["status"],
                    },
                  })
                }
              >
                {Object.entries(negotiationStatuses).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="modal-footer">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setEdit(undefined)}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="primary"
                disabled={busy || !draft.ready || !edit.content.clause.trim()}
              >
                Enregistrer le point
              </button>
            </div>
          </form>
        ) : exporting ? (
          <>
            <h3>Préparer le document à partager</h3>
            <p>
              Sélectionnez les points à communiquer. L’aperçu reproduit le
              contenu du document Word.
            </p>
            {points.map((p) => (
              <label className="neg-check" key={p.id}>
                <input
                  type="checkbox"
                  checked={selection.includes(p.id)}
                  onChange={(e) =>
                    setSelection((old) =>
                      e.target.checked
                        ? [...old, p.id]
                        : old.filter((id) => id !== p.id),
                    )
                  }
                />
                {p.clause}
              </label>
            ))}
            <article className="neg-export-preview">
              <h4>Points de négociation</h4>
              {selected.map((p) => (
                <p key={p.id}>{shareableNegotiation(p)}</p>
              ))}
            </article>
            <div className="modal-footer">
              <button className="secondary" onClick={() => setExporting(false)}>
                Retour au tableau
              </button>
              <button
                className="primary"
                disabled={busy || !selected.length}
                onClick={() => void perform(download)}
              >
                Télécharger le Word à partager
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              Points affichés
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="open">Points ouverts</option>
                <option value="all">Tous les points</option>
              </select>
            </label>
            <div className="neg-actions">
              {!readOnly && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setEdit(newEdit(origin));
                    setHistory([]);
                  }}
                >
                  Ajouter un point
                </button>
              )}
              {!internalOnly && (
                <button
                  className="secondary"
                  disabled={busy || !points.length}
                  onClick={() => {
                    setSelection(visible.map((p) => p.id));
                    setExporting(true);
                  }}
                >
                  Préparer un export partageable
                </button>
              )}
            </div>
            {!busy && !visible.length && (
              <p>
                Aucun point {filter === "open" ? "ouvert " : ""}pour ce
                document.
              </p>
            )}
            {visible.map((p) => (
              <article key={p.id}>
                <h3>{p.clause}</h3>
                <span>
                  {negotiationStatuses[p.status]} · {versionLabel(p)}
                </span>
                {fields.map(
                  ([key, label]) =>
                    p[key] && (
                      <p key={key}>
                        <strong>{label}</strong>
                        <br />
                        {p[key]}
                      </p>
                    ),
                )}
                {!!p.excerpt && (
                  <details>
                    <summary>Passage du document</summary>
                    <blockquote>{p.excerpt}</blockquote>
                  </details>
                )}
                <div className="neg-actions">
                  {!readOnly && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => {
                        setEdit(editOf(p));
                        setHistory([]);
                      }}
                    >
                      Modifier le point
                    </button>
                  )}
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      history[0]?.id === p.id
                        ? setHistory([])
                        : void perform(async () =>
                            setHistory(
                              await api<NegotiationPoint[]>(
                                path + "/" + p.id + "/history",
                              ),
                            ),
                          )
                    }
                  >
                    Historique du point ({p.revision})
                  </button>
                </div>
                {history[0]?.id === p.id && (
                  <ol>
                    {history.map((row) => (
                      <li key={row.revision}>
                        <strong>
                          Révision {row.revision} · {versionLabel(row)} ·{" "}
                          {negotiationStatuses[row.status]}
                        </strong>
                        <p>
                          {new Date(row.updatedAt).toLocaleString("fr-FR")} ·{" "}
                          {row.clause}
                        </p>
                        {fields.map(
                          ([key, label]) =>
                            row[key] && (
                              <p key={key}>
                                {label} — {row[key]}
                              </p>
                            ),
                        )}
                        {row.excerpt && <blockquote>{row.excerpt}</blockquote>}
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            ))}
          </>
        )}
        {busy && <Busy text="Chargement du tableau…" />}
        {error && (
          <div role="alert">
            <p>{error}</p>
            <button
              className="text-button"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  setPoints(await api<NegotiationPoint[]>(path));
                  setEdit(undefined);
                  setHistory([]);
                  setExporting(false);
                })
              }
            >
              Recharger le tableau
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
