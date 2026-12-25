import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useState } from "react";
import { Modal } from "./components";
import { api, uploadForm } from "./api";
import { downloadBlob } from "./download";
import {
  hearingPieceIssue,
  type HearingOptions,
} from "../shared/hearing-bundle";
import { approvalLabels } from "../shared/version-approvals";
import HearingReport, { type HearingReportProps } from "./HearingReport";
import type { Matter } from "./types";
import "./matter-delivery.css";

export default function HearingBundle({
  matter,
  readOnly,
  onSaved,
  onDraft,
}: HearingReportProps & {
  readOnly: boolean;
}) {
  const [options, setOptions] = useState<HearingOptions>();
  const [report, setReport] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const base = "/matters/" + matter.id + "/hearing";
  useResumeInput(matter.id, (key) => {
    if (key === "hearing-report") setReport(true);
    else if (key === "hearing-bundle") void load();
    else return;
    return true;
  });
  async function load() {
    setError("");
    setLoading(true);
    try {
      setOptions(await api<HearingOptions>(base));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section
      className="matter-notebook"
      aria-label="Dossier de plaidoirie"
      id="dossier-audience"
    >
      <div className="section-heading piece-heading">
        <h2>Dossier de plaidoirie</h2>
        <div className="delivery-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            Préparer l’audience
          </button>
          {!readOnly && (
            <button
              className="secondary"
              disabled={loading}
              onClick={() => setReport(true)}
            >
              Retour d’audience
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {report && !readOnly && (
        <HearingReport
          matter={matter}
          onSaved={onSaved}
          onDraft={onDraft}
          onClose={() => setReport(false)}
        />
      )}
      {options && (
        <Preparation
          matter={matter}
          options={options}
          readOnly={readOnly}
          reload={async () => setOptions(await api<HearingOptions>(base))}
          close={() => setOptions(undefined)}
        />
      )}
    </section>
  );
}

function Preparation({
  matter,
  options,
  readOnly,
  reload,
  close,
}: {
  matter: Matter;
  options: HearingOptions;
  readOnly: boolean;
  reload: () => Promise<void>;
  close: () => void;
}) {
  const [rg, setRg] = useState(""),
    [toque, setToque] = useState(""),
    [court, setCourt] = useState("");
  const [version, setVersion] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const [selected, setSelected] = useState(() => new Set<string>());
  const [combined, setCombined] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const autosave = useInputDraft(
    "hearing-bundle",
    matter.id,
    { rg, toque, court, version, selectedIds: [...selected], combined },
    (saved) => {
      setRg(saved.rg);
      setToque(saved.toque);
      setCourt(saved.court);
      setVersion(saved.version);
      setSelected(new Set(saved.selectedIds));
      setCombined(saved.combined);
      setConfirmed(false);
    },
  );
  const pieces = options.pieces.filter((p) => selected.has(p.id));
  const usable = options.versions.filter(
    (v) => v.approval === "approved" || (!readOnly && !v.approval),
  );
  const record = usable.find((v) => v.id === version);
  const allowCombined =
    pieces.length > 0 &&
    pieces.every((p) => p.name.toLowerCase().endsWith(".pdf")) &&
    pieces.reduce((n, p) => n + p.size, 0) <= 24 * 1024 * 1024;
  const blocked = pieces.some((p) => hearingPieceIssue(p));
  async function attach(pieceId: string, file: File) {
    setError("");
    setBusy(true);
    try {
      await uploadForm(
        "/api/matters/" +
          matter.id +
          "/delivery/pieces/" +
          pieceId +
          "/original",
        file,
        {},
      );
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function review() {
    if (!record) return;
    setError("");
    setBusy(true);
    try {
      const result = await fetch(
        "/api/office/drafts/" +
          record.draftId +
          "/versions/" +
          record.id +
          "/docx",
        { headers: { "x-peritumia-client": "local" } },
      );
      if (!result.ok) throw new Error((await result.json()).error);
      downloadBlob(
        await result.blob(),
        "Ecritures-v" + record.number + ".docx",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!record || busy || !confirmed || blocked) return;
    setBusy(true);
    setError("");
    try {
      const result = await fetch("/api/matters/" + matter.id + "/hearing", {
        method: "POST",
        headers: {
          "x-peritumia-client": "local",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          rg,
          toque,
          court,
          draftId: record.draftId,
          versionId: record.id,
          confirmed,
          combined: allowCombined && combined,
          pieces: pieces.map((p) => ({ id: p.id, revision: p.revision })),
        }),
      });
      if (!result.ok) throw new Error((await result.json()).error);
      downloadBlob(await result.blob(), "Dossier-de-plaidoirie.zip");
      await autosave.clear();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Préparer le dossier de plaidoirie"
      wide
      workspace
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="piece-form delivery-form" onSubmit={submit}>
        {autosave.status}
        <fieldset
          disabled={busy || !autosave.ready}
          className="workflow-fields hearing-fields"
        >
          <label>
            Juridiction et chambre
            <input
              required
              maxLength={220}
              value={court}
              onChange={(e) => setCourt(e.target.value)}
            />
          </label>
          <label>
            Numéro de RG
            <input
              required
              maxLength={100}
              value={rg}
              onChange={(e) => setRg(e.target.value)}
            />
          </label>
          <label>
            Toque, si requise
            <input
              maxLength={100}
              value={toque}
              onChange={(e) => setToque(e.target.value)}
            />
          </label>
          <label>
            Version des écritures
            <select
              required
              value={version}
              onChange={(e) => {
                setVersion(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">Choisir une version du dossier</option>
              {options.versions.map((v) => (
                <option
                  key={v.id}
                  value={v.id}
                  disabled={!usable.some((x) => x.id === v.id)}
                >
                  {v.title} · v{v.number}
                  {v.approval && " · " + approvalLabels[v.approval]}
                </option>
              ))}
            </select>
          </label>
          {!usable.length && (
            <p>
              {readOnly
                ? "Une version visée est nécessaire en lecture seule."
                : "Enregistrez une version des écritures dans ce dossier ou terminez le visa demandé."}
            </p>
          )}
          {record && (
            <>
              <button
                type="button"
                className="text-button"
                onClick={() => void review()}
              >
                Relire cette version Word
              </button>
              <label className="delivery-check">
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                Je confirme cette version pour l’audience.
              </label>
            </>
          )}
          <fieldset className="delivery-files">
            <legend>Pièces communiquées à inscrire au bordereau</legend>
            {!options.pieces.length && (
              <p>
                Ajoutez les pièces du cabinet au dossier pour préparer le
                bordereau.
              </p>
            )}
            {options.pieces.map((p) => (
              <div key={p.id} className="delivery-file">
                <label className="delivery-check">
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(p.id);
                      else next.delete(p.id);
                      setSelected(next);
                    }}
                  />
                  Pièce n° {p.number} · {p.label} · Sortie sous « {p.exportName}{" "}
                  »
                </label>
                {hearingPieceIssue(p) && (
                  <small>
                    {hearingPieceIssue(p)}
                    {p.state === "legacy" &&
                      " · Réimportez le document pour identifier son original."}
                  </small>
                )}
                {p.state === "missing" && !readOnly && (
                  <label>
                    Rattacher l’original de {p.label}
                    <input
                      type="file"
                      onChange={(e) => {
                        if (e.target.files?.[0])
                          void attach(p.id, e.target.files[0]);
                      }}
                    />
                  </label>
                )}
              </div>
            ))}
          </fieldset>
          {allowCombined && (
            <label className="delivery-check">
              <input
                type="checkbox"
                checked={combined}
                onChange={(e) => setCombined(e.target.checked)}
              />
              Réunir le bordereau et les pièces dans un PDF
            </label>
          )}
          <p>
            L’archive contient la page de garde, la version Word des écritures
            et les pièces sélectionnées dans l’ordre du bordereau.
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            className="primary"
            disabled={
              busy || !record || !confirmed || !pieces.length || blocked
            }
          >
            {busy ? "Préparation…" : "Télécharger le dossier de plaidoirie"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
