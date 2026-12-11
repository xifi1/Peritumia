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
}: {
  matterId?: string;
  matters: Matter[];
  readOnly: boolean;
  onMatter?: (id: string) => void;
}) {
  const [rows, setRows] = useState<SignedContract[]>([]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<SignedContract>();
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
      className="matter-notebook"
      aria-label="Contrats signés"
    >
      <div className="section-heading piece-heading">
        <h2>Contrats signés</h2>
        {matterId && !readOnly && (
          <button
            className="secondary"
            onClick={() => setEditing(newContract(matterId))}
          >
            Suivre un contrat signé
          </button>
        )}
      </div>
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
          <article className="matter-note" key={row.id + row.matterId}>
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
            <p>
              <strong>Préavis au plus tard le {feeDate(row.noticeBy)}</strong> ·
              Reconduction le {feeDate(row.renewalOn)}
            </p>
            <p>
              {row.owner} · {contractDecisions[row.decision]}
              {needsContractAction(row) &&
                row.noticeBy < contractToday() &&
                " · Préavis dépassé"}
              {row.notifiedOn
                ? " · Notification du " + feeDate(row.notifiedOn)
                : ""}
            </p>
            <details>
              <summary>Clause signée · page {row.page}</summary>
              <blockquote>{row.clause}</blockquote>
              <button
                className="text-button"
                onClick={() => void download(row, "signed")}
              >
                Télécharger le contrat signé
              </button>
            </details>
            {row.proofName && (
              <button
                className="text-button"
                onClick={() => void download(row, "proof")}
              >
                Télécharger le justificatif
              </button>
            )}
            {matterId && !readOnly && (
              <button className="text-button" onClick={() => setEditing(row)}>
                Modifier le suivi
              </button>
            )}
          </article>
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
  const [signed, setSigned] = useState<File>();
  const [proof, setProof] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
        notifiedOn: form.decision === "pending" ? "" : form.notifiedOn,
      }),
    );
    data.append("revision", String(row.revision));
    if (signed) data.append("signed", signed);
    if (proof && form.notifiedOn && form.decision !== "pending")
      data.append("proof", proof);
    setBusy(true);
    setError("");
    try {
      const result = await fetch(
        "/api" + pathFor(row.matterId) + "/" + row.id,
        { method: "POST", headers, body: data },
      );
      if (!result.ok)
        throw new Error(
          (await result.json()).error || "Enregistrement impossible.",
        );
      saved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        row.revision ? "Suivi du contrat signé" : "Suivre un contrat signé"
      }
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="piece-form" onSubmit={submit}>
        <fieldset disabled={busy} className="workflow-fields">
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
            Responsable du suivi
            <input
              required
              maxLength={160}
              value={form.owner}
              onChange={(e) => field("owner", e.target.value)}
            />
          </label>
          <label>
            Décision
            <select
              disabled={!!row.notifiedOn}
              value={form.decision}
              onChange={(e) =>
                field("decision", e.target.value as SignedContract["decision"])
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
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            Enregistrer le suivi
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
