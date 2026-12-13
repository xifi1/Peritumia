import { useEffect, useRef, useState } from "react";
import {
  CaretDown,
  ClipboardText,
  DownloadSimple,
  MagnifyingGlass,
  WarningCircle,
} from "@phosphor-icons/react";
import { api } from "./api";
import { Busy, Modal } from "./components";
import { downloadBlob } from "./download";
import { useInputDraft } from "./inputDrafts";
import type { DeliverySource } from "../shared/matter-delivery";
import {
  preflightAdvice,
  preflightGroups,
  preflightLimits,
  preflightTargets,
  type PreflightTarget,
  type PreflightSelection,
  type PreflightReport,
} from "../shared/preflight";
import "./transmission-review.css";

export default function TransmissionReview({
  matterId,
  sources,
  selection,
  openFile,
  reload,
  onClose,
}: {
  matterId: string;
  sources: DeliverySource[];
  selection?: PreflightSelection;
  openFile?: (id: string) => (() => void) | undefined;
  reload?: () => Promise<void>;
  onClose: () => void;
}) {
  const [target, setTarget] = useState<PreflightTarget>(
    selection?.target ?? "client",
  );
  const [ids, setIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    report: PreflightReport;
    key: string;
  }>();
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const targetField = useRef<HTMLSelectElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const exportButton = useRef<HTMLButtonElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  const draft = useInputDraft(
    selection ? null : "delivery-preflight",
    matterId,
    { target, ids },
    (saved) => {
      setTarget(saved.target);
      setIds(saved.ids);
      setResult(undefined);
    },
  );
  const allIds = sources.map((file) => file.id);
  const chosen = ids ?? allIds;
  const scope: PreflightSelection = selection ?? {
    target,
    items: sources
      .filter((file) => chosen.includes(file.id))
      .map(({ id, revision }) => ({ id, revision })),
  };
  const removed = !selection && chosen.some((id) => !allIds.includes(id));
  const key = JSON.stringify(scope);
  const report = result?.key === key ? result.report : undefined;
  const wordCount = report?.files.filter((file) => file.word).length ?? 0;
  useEffect(() => {
    if (error) errorMessage.current?.focus();
    else if (report) heading.current?.focus();
  }, [error, report?.snapshot]);
  const byId = new Map(sources.map((source) => [source.id, source]));
  const aliases = new Map(report?.files.map((file) => [file.id, file.alias]));
  const count = scope.items.length;
  const path = "/matters/" + matterId + "/preflight";
  async function run(action: "review" | "export" | "reload") {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setBusy(
      action === "export"
        ? "Vérification et création du rapport…"
        : action === "reload"
          ? "Actualisation des fichiers…"
          : "Contrôle des fichiers et des versions Word…",
    );
    try {
      if (action === "reload" && reload) {
        setResult(undefined);
        await reload();
        requestAnimationFrame(() => refresh.current?.focus());
      } else if (action === "export" && report) {
        const response = await fetch("/api" + path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-peritumia-client": "local",
          },
          body: JSON.stringify({
            selection: scope,
            exportSnapshot: report.snapshot,
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          if (response.status === 401)
            window.dispatchEvent(new Event("peritumia-auth-expired"));
          throw new Error(
            (await response.json()).error || "Téléchargement impossible.",
          );
        }
        downloadBlob(await response.blob(), "Revue-avant-transmission.docx");
        requestAnimationFrame(() => exportButton.current?.focus());
      } else {
        setResult(undefined);
        const data = await api<PreflightReport>(
          path,
          { selection: scope },
          "POST",
          controller.signal,
        );
        setResult({ report: data, key });
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setResult(undefined);
        setError((e as Error).message);
      }
    } finally {
      if (!controller.signal.aborted) setBusy("");
    }
  }
  function change(ids: string[] | null) {
    setIds(ids);
    setResult(undefined);
    setError("");
  }
  const close = (
    <button type="button" className="secondary" onClick={onClose}>
      {selection ? "Retour à la préparation" : "Fermer la revue"}
    </button>
  );
  return (
    <Modal workspace title="Revue avant transmission" wide onClose={onClose}>
      <section
        className="piece-form delivery-form preflight"
        aria-label="Contrôle interne"
      >
        {!report && (
          <>
            <p>
              Vérifiez les pièces, les références et les visas sans modifier ni
              envoyer les fichiers.
            </p>
            <div className="preflight-target">
              {selection ? (
                <strong>
                  {preflightTargets[target]} · {count} fichier
                  {count > 1 ? "s" : ""} dans la préparation
                </strong>
              ) : (
                <label>
                  Destinataire de la transmission
                  <select
                    ref={targetField}
                    value={target}
                    disabled={!!busy || !draft.ready}
                    onChange={(e) => {
                      setTarget(e.target.value as PreflightTarget);
                      change(ids);
                    }}
                  >
                    {Object.entries(preflightTargets).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p>{preflightAdvice[target]}</p>
            </div>
            {!selection && !!sources.length && (
              <details className="preflight-files">
                <summary>
                  <span>Fichiers à contrôler</span>
                  <span>
                    {count} sur {sources.length}
                  </span>
                  <CaretDown size={16} aria-hidden="true" />
                </summary>
                <fieldset
                  className="delivery-files"
                  disabled={!!busy || !draft.ready}
                >
                  <legend>Dernières versions enregistrées</legend>
                  <div className="delivery-actions">
                    <button
                      className="text-button"
                      type="button"
                      disabled={count === sources.length && !removed}
                      onClick={() => change(null)}
                    >
                      Tout sélectionner
                    </button>
                    <button
                      className="text-button"
                      type="button"
                      disabled={!count && !removed}
                      onClick={() => change([])}
                    >
                      Tout retirer
                    </button>
                  </div>
                  {sources.map((file) => (
                    <label
                      className="delivery-check delivery-file"
                      key={file.id}
                    >
                      <input
                        type="checkbox"
                        checked={chosen.includes(file.id)}
                        onChange={(e) =>
                          change(
                            e.target.checked
                              ? [...chosen, file.id]
                              : chosen.filter((id) => id !== file.id),
                          )
                        }
                      />
                      <span>
                        {file.kind === "document"
                          ? "Document Word"
                          : "Pièce n° " + file.number}{" "}
                        · {file.label}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </details>
            )}
            {removed && (
              <p role="alert">
                Un fichier de votre sélection a été retiré du dossier.{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    change(chosen.filter((id) => allIds.includes(id)))
                  }
                >
                  Retirer les fichiers absents
                </button>
              </p>
            )}
            {!count && (
              <p className="preflight-empty">
                Aucun fichier sélectionné. Seuls la fiche du dossier et le suivi
                des pièces seront examinés.
              </p>
            )}
            {draft.status}
            <details className="preflight-notice">
              <summary>Limites du contrôle</summary>
              <p>{preflightLimits}</p>
            </details>
          </>
        )}

        {report && (
          <section
            aria-label="Résultats de la revue"
            className="preflight-results"
          >
            <div className="preflight-report-heading">
              <div>
                <h3 ref={heading} tabIndex={-1}>
                  {report.issues.length
                    ? report.issues.length +
                      (report.issues.length === 1
                        ? " point à traiter"
                        : " points à traiter")
                    : count
                      ? "Aucune anomalie détectée par ces contrôles"
                      : "Fiche du dossier vérifiée sans fichier"}
                </h3>
                <p>
                  {preflightTargets[target]} · {count} fichier
                  {count > 1 ? "s" : ""} · {wordCount} DOCX analysé
                  {wordCount > 1 ? "s" : ""} ·{" "}
                  <time dateTime={report.at}>
                    {new Date(report.at).toLocaleString("fr-FR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </time>
                </p>
              </div>
              {report.mayExport && (
                <button
                  type="button"
                  className="primary"
                  ref={exportButton}
                  disabled={!!busy}
                  onClick={() => void run("export")}
                >
                  <DownloadSimple size={17} aria-hidden="true" />
                  Exporter le rapport Word
                </button>
              )}
            </div>
            {!report.mayExport && (
              <p>Export réservé au responsable désigné pour ce dossier.</p>
            )}
            <p className="preflight-privacy">
              Ce contrôle ne vaut pas visa. Le rapport interne omet les noms,
              titres et extraits des fichiers.
            </p>
            {(["fix", "review"] as const).map((level) => {
              const rows = report.issues.filter(
                (issue) => issue.level === level,
              );
              if (!rows.length) return null;
              const files = new Map<string, typeof rows>();
              for (const issue of rows) {
                const id = issue.fileId ?? "";
                if (!files.has(id)) files.set(id, []);
                files.get(id)!.push(issue);
              }
              const Icon = level === "fix" ? WarningCircle : MagnifyingGlass;
              return (
                <section key={level} className={"preflight-" + level}>
                  <h4>
                    <Icon size={18} aria-hidden="true" />
                    {level === "fix" ? "À corriger" : "À vérifier"} ·{" "}
                    {rows.length}
                  </h4>
                  {[...files].map(([id, issues]) => {
                    const file = byId.get(id);
                    const open = file && openFile?.(id);
                    return (
                      <div className="preflight-file" key={id}>
                        {file && (
                          <div className="preflight-file-heading">
                            <span>
                              {file.label} · {aliases.get(id)}
                            </span>
                            {open && (
                              <button
                                type="button"
                                className="text-button"
                                onClick={open}
                              >
                                {file.kind === "document"
                                  ? "Ouvrir le document"
                                  : "Consulter la pièce"}
                              </button>
                            )}
                          </div>
                        )}
                        <ul>
                          {issues.map((issue, index) => (
                            <li key={index}>
                              <strong>{preflightGroups[issue.group]}</strong>
                              <p>{issue.message}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </section>
              );
            })}
            {report.files.length > 0 && (
              <details className="preflight-notice">
                <summary>Correspondance des fichiers dans le rapport</summary>
                <ul>
                  {report.files.map((file) => (
                    <li key={file.id}>
                      {file.alias} · {byId.get(file.id)?.label}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <p className="preflight-limits">{preflightLimits}</p>
          </section>
        )}
        {busy && <Busy text={busy} />}
        {error && (
          <p ref={errorMessage} tabIndex={-1} role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          {!report && reload && (
            <button
              type="button"
              className="text-button"
              ref={refresh}
              disabled={!!busy}
              onClick={() => void run("reload")}
            >
              Actualiser les fichiers
            </button>
          )}
          {report && !selection && (
            <button
              type="button"
              className="text-button"
              disabled={!!busy}
              onClick={() => {
                setResult(undefined);
                requestAnimationFrame(() => targetField.current?.focus());
              }}
            >
              Modifier la sélection
            </button>
          )}
          {close}
          <button
            type="button"
            className={report ? "secondary" : "primary"}
            disabled={!!busy || !draft.ready || removed}
            onClick={() => void run("review")}
          >
            {!report && <ClipboardText aria-hidden="true" size={17} />}
            {report ? "Relancer le contrôle" : "Lancer le contrôle"}
          </button>
        </div>
      </section>
    </Modal>
  );
}
