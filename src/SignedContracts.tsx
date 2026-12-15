import { ArrowRight, Bell, FileText, Plus } from "@phosphor-icons/react";
import ContractObligations, {
  obligationsChanged,
  type ContractTarget,
} from "./ContractObligations";
import type {
  ContractObligation,
  ContractSuggestion,
} from "../shared/contract-obligations";
import ContractAnalysis from "./ContractAnalysis";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useState } from "react";
import { api } from "./api";
import { Modal } from "./components";
import { downloadBlob } from "./download";
import { feeDate } from "../shared/matter-fees";
import {
  contractDecisions,
  contractToday,
  needsContractAction,
  type SignedContract,
} from "../shared/signed-contracts";
import type { Matter } from "./types";

function newContract(matterId: string): SignedContract {
  return {
    id: crypto.randomUUID(),
    matterId,
    revision: 0,
    title: "",
    signedName: "",
    proofName: "",
    clause: "",
    page: 1,
    renewalOn: "",
    noticeBy: "",
    owner: "",
    decision: "pending",
    notifiedOn: "",
  };
}
const pathFor = (id: string) => "/matters/" + id + "/signed-contracts";
const headers = { "x-peritumia-client": "local" };

export default function SignedContracts({
  matterId,
  matters,
  readOnly,
  onMatter,
  target,
}: {
  matterId?: string;
  matters: Matter[];
  readOnly: boolean;
  onMatter?: (id: string) => void;
  target?: ContractTarget;
}) {
  const [rows, setRows] = useState<SignedContract[]>([]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<SignedContract>();
  const canEdit =
    !readOnly && !matters.find((m) => m.id === matterId)?.closedAt;
  const [tracking, setTracking] = useState<{
    id: string;
    matterId: string;
    obligationId?: string;
    proposal?: ContractSuggestion;
  }>();
  const [reminders, setReminders] = useState<ContractObligation[]>([]);
  useEffect(() => {
    if (matterId) return;
    let active = true;
    async function read() {
      try {
        const rows = await api<ContractObligation[]>(
          "/contract-obligations/reminders?today=" + contractToday(),
        );
        if (active) setReminders(rows);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    }
    const refresh = () => {
      if (document.visibilityState === "visible") void read();
    };
    void read();
    const clock = window.setInterval(refresh, 60000);
    window.addEventListener(obligationsChanged, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(clock);
      window.removeEventListener(obligationsChanged, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [matterId]);
  useEffect(() => {
    if (
      !matterId ||
      !target ||
      !ready ||
      !rows.some((r) => r.matterId === matterId && r.id === target.contractId)
    )
      return;
    setTracking({
      matterId,
      id: target.contractId,
      obligationId: target.obligationId,
    });
    target.onDone?.();
  }, [matterId, ready, rows, target]);
  useResumeInput(matterId ?? "", (key) => {
    if (!matterId || !ready || !canEdit) return;
    if (key.startsWith("signed-contract-")) {
      const edit =
        key === "signed-contract-new"
          ? newContract(matterId)
          : rows.find(
              (r) => key === "signed-contract-" + r.id + "-" + r.revision,
            );
      if (!edit) return;
      if (editing)
        return key === "signed-contract-new"
          ? !editing.revision
          : editing.id === edit.id;
      setEditing(edit);
      return;
    }
    if (
      !/^(contract-obligation|contract-amendment|contract-performance):/.test(
        key,
      )
    )
      return;
    const id = key.split(":")[1];
    if (rows.some((r) => r.id === id) && tracking?.id !== id)
      setTracking({ matterId, id });
  });
  useEffect(() => {
    let active = true;
    setReady(false);
    setError("");
    api<SignedContract[]>(matterId ? pathFor(matterId) : "/signed-contracts")
      .then((data) => {
        if (active) {
          setRows(data);
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [matterId, reload]);
  async function download(row: SignedContract, asset: "signed" | "proof") {
    try {
      const result = await fetch(
        "/api" + pathFor(row.matterId) + "/" + row.id + "/" + asset,
        { headers },
      );
      if (!result.ok) throw new Error((await result.json()).error);
      downloadBlob(
        await result.blob(),
        asset === "signed" ? row.signedName : row.proofName,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const visible = rows.filter(
    (row) => matterId || all || needsContractAction(row),
  );
  return (
    <section
      id="dossier-contrats-signes"
      className="matter-notebook signed-contracts"
      aria-label="Contrats signés"
    >
      <div className="section-heading piece-heading">
        <h2>Contrats signés</h2>
        {matterId && canEdit && (
          <button
            className="secondary"
            onClick={() => setEditing(newContract(matterId))}
          >
            <Plus aria-hidden size={15} />
            Suivre un contrat signé
          </button>
        )}
      </div>
      {ready && !!rows.length && (
        <ContractAnalysis
          contracts={rows}
          matters={matters}
          readOnly={readOnly}
          track={(c, proposal) =>
            setTracking({ matterId: c.matterId, id: c.id, proposal })
          }
        />
      )}
      {!matterId && reminders.length > 0 && (
        <section
          className="contract-reminders"
          aria-label="Rappels de mes obligations contractuelles"
        >
          <h3>Mes rappels contractuels</h3>
          {reminders.map((o) => (
            <button
              key={o.matterId + o.contractId + o.id}
              className="text-button"
              onClick={() =>
                setTracking({
                  matterId: o.matterId,
                  id: o.contractId,
                  obligationId: o.id,
                })
              }
            >
              <Bell aria-hidden size={17} />
              <span>
                <strong>{o.title}</strong>
                <small>
                  {o.contractTitle}
                  {o.dueDate && " · " + feeDate(o.dueDate)}
                </small>
              </span>
              <ArrowRight aria-hidden size={16} />
            </button>
          ))}
        </section>
      )}
      {!matterId && (
        <label className="practice-filter">
          Afficher les contrats
          <select
            value={all ? "all" : "due"}
            onChange={(e) => setAll(e.target.value === "all")}
          >
            <option value="due">Décisions et notifications à traiter</option>
            <option value="all">Tous les contrats</option>
          </select>
        </label>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setReload((n) => n + 1)}
          >
            Actualiser
          </button>
        </p>
      )}
      {!ready && !error && <p role="status">Chargement des contrats…</p>}
      {ready && !visible.length && (
        <p>
          {matterId || all
            ? "Aucun contrat signé enregistré."
            : "Aucune décision ni notification à traiter."}
        </p>
      )}
      {ready &&
        visible.map((row) => (
          <article className="signed-contract-item" key={row.id + row.matterId}>
            <h3>{row.title}</h3>
            {!matterId && (
              <button
                className="text-button"
                onClick={() => onMatter?.(row.matterId)}
              >
                {matters.find((m) => m.id === row.matterId)?.title ||
                  "Ouvrir le dossier"}
              </button>
            )}
            {row.noticeBy && (
              <p>
                <strong>Préavis au plus tard le {feeDate(row.noticeBy)}</strong>{" "}
                · Reconduction le {feeDate(row.renewalOn)}
              </p>
            )}
            <p className="contract-owner">
              Responsable du suivi · {row.owner}
              {row.renewalOn && " · " + contractDecisions[row.decision]}
              {needsContractAction(row) &&
                row.noticeBy < contractToday() &&
                " · Préavis dépassé"}
              {row.notifiedOn
                ? " · Notification du " + feeDate(row.notifiedOn)
                : ""}
            </p>
            <details className="contract-original">
              <summary>
                {row.clause
                  ? "Clause signée · page " + row.page
                  : "Contrat signé"}
              </summary>
              {row.clause && <blockquote>{row.clause}</blockquote>}
              <span className="contract-original-name">
                <FileText aria-hidden size={16} />
                {row.signedName}
              </span>
              <button
                className="text-button"
                onClick={() => void download(row, "signed")}
              >
                Télécharger le contrat signé
              </button>
            </details>
            <div className="contract-actions">
              {row.proofName && (
                <button
                  className="text-button"
                  onClick={() => void download(row, "proof")}
                >
                  Télécharger le justificatif
                </button>
              )}
              <button
                className="secondary"
                onClick={() =>
                  setTracking({ matterId: row.matterId, id: row.id })
                }
              >
                Obligations et avenants <ArrowRight aria-hidden size={15} />
              </button>
              {matterId && canEdit && (
                <button className="text-button" onClick={() => setEditing(row)}>
                  Modifier le suivi
                </button>
              )}
            </div>
          </article>
        ))}
      {tracking &&
        rows
          .filter(
            (r) => r.matterId === tracking.matterId && r.id === tracking.id,
          )
          .map((r) => (
            <ContractObligations
              key={r.matterId + r.id}
              contract={r}
              readOnly={
                readOnly ||
                Boolean(matters.find((m) => m.id === r.matterId)?.closedAt)
              }
              targetId={tracking.obligationId}
              proposal={tracking.proposal}
              close={() => setTracking(undefined)}
            />
          ))}
      {editing && (
        <ContractEditor
          row={editing}
          close={() => setEditing(undefined)}
          saved={() => {
            setEditing(undefined);
            setReload((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

function ContractEditor({
  row,
  close,
  saved,
}: {
  row: SignedContract;
  close: () => void;
  saved: () => void;
}) {
  const [form, setForm] = useState(row);
  const [renewal, setRenewal] = useState(
    !row.revision || Boolean(row.noticeBy),
  );
  const [signed, setSigned] = useState<File>();
  const [proof, setProof] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const autosave = useInputDraft(
    `signed-contract-${row.revision ? row.id + "-" + row.revision : "new"}`,
    row.matterId,
    { form, renewal },
    (saved) => {
      setRenewal(saved.renewal ?? true);
      setForm({
        ...saved.form,
        id:
          !row.revision && saved.form.matterId === row.matterId
            ? saved.form.id || row.id
            : row.id,
        matterId: row.matterId,
        revision: row.revision,
      });
    },
  );
  function field<K extends keyof SignedContract>(
    key: K,
    value: SignedContract[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData();
    data.append(
      "terms",
      JSON.stringify({
        ...form,
        ...(renewal
          ? {}
          : {
              clause: "",
              page: 1,
              noticeBy: "",
              renewalOn: "",
              decision: "pending",
            }),
        notifiedOn:
          !renewal || form.decision === "pending" ? "" : form.notifiedOn,
      }),
    );
    data.append("revision", String(row.revision));
    if (signed) data.append("signed", signed);
    if (renewal && proof && form.notifiedOn && form.decision !== "pending")
      data.append("proof", proof);
    setBusy(true);
    setError("");
    try {
      const result = await fetch(
        "/api" + pathFor(row.matterId) + "/" + encodeURIComponent(form.id),
        { method: "POST", headers, body: data },
      );
      if (!result.ok)
        throw new Error(
          (await result.json()).error || "Enregistrement impossible.",
        );
      await autosave.clear();
      saved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      workspace
      title={
        row.revision ? "Suivi du contrat signé" : "Suivre un contrat signé"
      }
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="piece-form contract-form" onSubmit={submit}>
        {autosave.status}
        <fieldset
          disabled={busy || !autosave.ready}
          className="workflow-fields"
        >
          <label>
            Intitulé du contrat
            <input
              required
              maxLength={240}
              value={form.title}
              onChange={(e) => field("title", e.target.value)}
            />
          </label>
          {!row.revision && (
            <p>
              Vérifiez les signatures, les pouvoirs et la version de l’acte
              avant de joindre le PDF. L’import conserve le fichier sans
              authentifier ses signatures.
            </p>
          )}
          {!row.revision && (
            <label>
              Contrat signé (PDF)
              <input
                type="file"
                accept=".pdf"
                required
                onChange={(e) => setSigned(e.target.files?.[0])}
              />
            </label>
          )}
          <label>
            Responsable du suivi
            <input
              required
              maxLength={160}
              value={form.owner}
              onChange={(e) => field("owner", e.target.value)}
            />
          </label>
          <label className="delivery-check">
            <input
              type="checkbox"
              checked={renewal}
              disabled={Boolean(row.notifiedOn)}
              onChange={(e) => setRenewal(e.target.checked)}
            />
            Suivre une reconduction ou un préavis
          </label>
          {renewal && (
            <>
              {" "}
              <label>
                Clause de reconduction ou de préavis
                <textarea
                  required
                  rows={3}
                  maxLength={4000}
                  readOnly={!!row.notifiedOn}
                  value={form.clause}
                  onChange={(e) => field("clause", e.target.value)}
                />
              </label>
              <label>
                Page dans le contrat signé
                <input
                  required
                  type="number"
                  min={1}
                  max={99999}
                  readOnly={!!row.notifiedOn}
                  value={form.page || ""}
                  onChange={(e) => field("page", Number(e.target.value))}
                />
              </label>
              <label>
                Date limite de préavis
                <input
                  required
                  type="date"
                  max={form.renewalOn || undefined}
                  readOnly={!!row.notifiedOn}
                  value={form.noticeBy}
                  onChange={(e) => field("noticeBy", e.target.value)}
                />
              </label>
              <label>
                Date de reconduction
                <input
                  required
                  type="date"
                  min={form.noticeBy || undefined}
                  readOnly={!!row.notifiedOn}
                  value={form.renewalOn}
                  onChange={(e) => field("renewalOn", e.target.value)}
                />
              </label>
              <label>
                Décision
                <select
                  disabled={!!row.notifiedOn}
                  value={form.decision}
                  onChange={(e) =>
                    field(
                      "decision",
                      e.target.value as SignedContract["decision"],
                    )
                  }
                >
                  {Object.entries(contractDecisions).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {form.decision !== "pending" && !row.notifiedOn && (
                <>
                  <label>
                    Date de notification, si envoyée
                    <input
                      type="date"
                      max={contractToday()}
                      value={form.notifiedOn}
                      onChange={(e) => field("notifiedOn", e.target.value)}
                    />
                  </label>
                  {form.notifiedOn && (
                    <label>
                      Justificatif de notification (PDF)
                      <input
                        required
                        type="file"
                        accept=".pdf"
                        onChange={(e) => setProof(e.target.files?.[0])}
                      />
                    </label>
                  )}
                </>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            Enregistrer le suivi
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
