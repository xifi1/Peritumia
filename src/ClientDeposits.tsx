import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useState } from "react";
import { depositLabels, type CabinetDeposit } from "../shared/client-deposits";
import type { FollowupData } from "../shared/client-followup";
import { api } from "./api";
import { downloadBlob } from "./download";
import "./client-deposits.css";

export async function makeDepositLink(
  matterId: string,
  requests: { id: string; revision: number }[],
  days: number,
) {
  const result = await api<{ token: string; expiresAt: string }>(
    `/matters/${matterId}/client/deposits`,
    { requests, days },
  );
  const url = new URL("/depot", window.location.origin);
  url.hash = result.token;
  return { url: url.toString(), expiresAt: result.expiresAt };
}
export function DepositMailbox({
  matterId,
  target,
  readOnly,
  onAccepted,
  onPiecesChanged,
  refreshKey,
}: {
  matterId: string;
  target?: { id: string; receipt: string; onDone: () => void };
  readOnly: boolean;
  onAccepted: (data: FollowupData) => void;
  onPiecesChanged?: () => void | Promise<void>;
  refreshKey: number;
}) {
  const path = `/matters/${matterId}/client`;
  const [rows, setRows] = useState<CabinetDeposit[]>();
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [busy, setBusy] = useState(false);
  const [redo, setRedo] = useState("");
  const [message, setMessage] = useState("");
  const autosave = useInputDraft(
    redo && !readOnly ? "deposit-redo-" + redo : null,
    matterId,
    { message },
    (saved) => {
      setMessage(saved.message);
    },
  );
  useEffect(() => {
    let alive = true;
    api<CabinetDeposit[]>(path + "/deposits")
      .then((list) => {
        if (alive) {
          setRows(list);
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [path, refresh, refreshKey]);
  async function perform(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
      setRefresh((n) => n + 1);
      setRedo("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function refreshPieces() {
    try {
      await onPiecesChanged?.();
      setRefreshError("");
    } catch (e) {
      setRefreshError((e as Error).message);
    }
  }
  const visible = target
    ? rows
        ?.map((link) => ({
          ...link,
          items: link.items.filter(
            (item) =>
              item.id === target.id &&
              item.receipt === target.receipt &&
              item.state === "pending",
          ),
        }))
        .filter((link) => link.items.length)
    : rows;
  useResumeInput(matterId, (key) => {
    if (readOnly || busy || redo || !key.startsWith("deposit-redo-")) return;
    const id = key.slice("deposit-redo-".length);
    if (
      visible?.some((link) =>
        link.items.some((item) => item.id === id && item.state === "pending"),
      )
    ) {
      setMessage("");
      setRedo(id);
    }
  });
  return (
    <section className="deposit-mailbox" aria-label="Dépôts clients">
      <div className="client-collection-heading">
        <h3>Dépôts clients</h3>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setRefresh((n) => n + 1);
            if (refreshError) void refreshPieces();
          }}
        >
          Actualiser les dépôts
        </button>
      </div>
      {refreshError && (
        <p role="alert" className="workflow-error">
          Pièce acceptée. L’actualisation du dossier a échoué. {refreshError}
        </p>
      )}
      {error && (
        <p className="workflow-error" role="alert">
          {error}
        </p>
      )}
      {!rows && !error && <p role="status">Chargement des dépôts…</p>}
      {visible?.length === 0 && (
        <p>
          {target
            ? "Ce dépôt ne figure plus dans les pièces à examiner."
            : "Aucun lien de dépôt créé. Vous pouvez en joindre un à une relance des pièces attendues."}
        </p>
      )}
      {visible?.map((l) => (
        <div className="deposit-link" key={l.id}>
          <div className="client-collection-heading">
            <strong>{l.provider}</strong>
            <span>
              {l.revoked
                ? "Lien révoqué"
                : new Date(l.expiresAt).getTime() <= Date.now()
                  ? "Lien expiré"
                  : "Lien actif"}{" "}
              · {new Date(l.expiresAt).toLocaleString("fr-FR")}
            </span>
          </div>
          <ul className="client-request-list">
            {l.items.map((i) => {
              const base = path + "/submissions/" + i.id + "/" + i.receipt;
              return (
                <li key={i.id}>
                  <div>
                    <strong>{i.label}</strong>
                    <small>
                      {depositLabels[i.state]}
                      {i.name && " · " + i.name}
                    </small>
                    {i.message && <p>{i.message}</p>}
                  </div>
                  {i.state === "pending" && (
                    <div className="matter-work-actions">
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          void perform(async () => {
                            const r = await fetch("/api" + base + "/file", {
                              headers: { "x-peritumia-client": "local" },
                            });
                            if (!r.ok) {
                              const problem = await r.json().catch(() => null);
                              throw new Error(
                                problem?.error ||
                                  "Fichier indisponible. Actualisez les dépôts.",
                              );
                            }
                            downloadBlob(await r.blob(), i.name);
                          })
                        }
                      >
                        Télécharger pour vérification
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() =>
                              void perform(async () => {
                                const { followup } = await api<{
                                  followup: FollowupData;
                                }>(base + "/accept", {});
                                onAccepted(followup);
                                target?.onDone();
                                await refreshPieces();
                              })
                            }
                          >
                            Accepter au dossier
                          </button>
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => {
                              setRedo(i.id);
                              setMessage("");
                            }}
                          >
                            Demander une nouvelle copie
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {redo === i.id && (
                    <form
                      className="piece-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void perform(async () => {
                          await api(base + "/redo", { message });
                          await autosave.clear();
                          target?.onDone();
                        });
                      }}
                    >
                      {autosave.status}
                      <label>
                        Indication au client Indication au client
                        <textarea
                          required
                          maxLength={500}
                          value={message}
                          onChange={(event) => setMessage(event.target.value)}
                        />
                      </label>
                      <div className="button-row">
                        <button
                          className="primary"
                          disabled={busy || !message.trim()}
                        >
                          Confirmer la demande
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setRedo("")}
                        >
                          Annuler
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
          {!target &&
            !readOnly &&
            !l.revoked &&
            new Date(l.expiresAt).getTime() > Date.now() && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await api(path + "/deposits/" + l.id + "/revoke", {});
                  })
                }
              >
                Révoquer le lien
              </button>
            )}
        </div>
      ))}
    </section>
  );
}
