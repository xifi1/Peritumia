import ExhibitCheck, { useExhibitCheck } from "./ExhibitCheck";
import SourceReviewPanel from "./SourceReviewPanel";
import VersionComparison from "./VersionComparison";
import type { VersionPreview } from "../shared/source-reviews";
import { useEffect, useState } from "react";
import { ArrowCounterClockwise, DownloadSimple } from "@phosphor-icons/react";
import { api } from "./api";
import { Busy, Modal } from "./components";
import type { Draft, DraftVersion } from "./types";
const date = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(value));
export default function DocumentHistory({
  draft,
  readOnly = false,
  dirty,
  initialVersion,
  onReserve,
  onClose,
  onRestored,
}: {
  draft: Draft;
  readOnly?: boolean;
  dirty: boolean;
  initialVersion?: string;
  onReserve?: (versionId: string, text: string) => void;
  onClose: () => void;
  onRestored: (draft: Draft) => void;
}) {
  const exhibit = useExhibitCheck();
  const [versions, setVersions] = useState<DraftVersion[]>([]);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<VersionPreview>();
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const base = `/office/drafts/${draft.id}/versions`;
  async function reload() {
    const list = await api<DraftVersion[]>(base);
    setVersions(list);
    setSelected(list[0]?.id || "");
    setConfirm(false);
    setError("");
  }
  useEffect(() => {
    let cancelled = false;
    api<DraftVersion[]>(base)
      .then((list) => {
        if (!cancelled) {
          setVersions(list);
          if (initialVersion && !list.some((v) => v.id === initialVersion))
            setError("La version demandée est indisponible.");
          else setSelected(initialVersion ?? list[0]?.id ?? "");
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [base, initialVersion]);
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setPreview(undefined);
    setError("");
    api<VersionPreview>(`${base}/${selected}`)
      .then((value) => {
        if (!cancelled) setPreview(value);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [base, selected]);
  async function restore() {
    setWorking("Restauration de la version…");
    setError("");
    try {
      const result = await api<Draft>(`${base}/${selected}/restore`, {
        expectedHead: versions[0].id,
      });
      onRestored(result);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setConfirm(false);
    } finally {
      setWorking("");
    }
  }
  async function download() {
    setWorking("Préparation du fichier Word…");
    setError("");
    try {
      const response = await fetch(`/api${base}/${selected}/docx`, {
        headers: { "x-peritumia-client": "local" },
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).error || "Téléchargement impossible.",
        );
      await exhibit.beforeDownload(
        await response.blob(),
        `version-${versions.find((v) => v.id === selected)?.number}.docx`,
        draft.matterId,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  }
  return (
    <Modal
      title="Historique du document"
      wide
      onClose={() => {
        if (!working) onClose();
      }}
    >
      {exhibit.review && (
        <ExhibitCheck review={exhibit.review} close={exhibit.close} />
      )}
      <div className="document-history">
        <p>
          <strong>{draft.title}</strong>
          <br />
          Chaque enregistrement crée une version si le document a changé. Les
          anciennes versions restent disponibles après restauration.
        </p>
        {loading ? (
          <Busy text="Chargement des versions…" />
        ) : !versions.length ? (
          <p>
            Aucune version archivée. Enregistrez le document dans Euro-Office
            pour commencer son historique.
          </p>
        ) : (
          <div className="version-layout">
            <div className="version-list" aria-label="Versions du document">
              {versions.map((v, i) => (
                <button
                  key={v.id}
                  className={selected === v.id ? "selected" : ""}
                  aria-pressed={selected === v.id}
                  disabled={!!working}
                  onClick={() => {
                    setSelected(v.id);
                    setConfirm(false);
                  }}
                >
                  <strong>
                    Version {v.number}
                    {i === 0 ? " · actuelle" : ""}
                  </strong>
                  <span>{date(v.createdAt)}</span>
                  <small>
                    {v.restoredFrom ? "Restauration" : "Enregistrement"} ·{" "}
                    {v.title}
                  </small>
                </button>
              ))}
            </div>
            <div className="version-preview">
              {preview?.id === selected ? (
                <>
                  <h3>{preview.title}</h3>
                  <p className="field-help">
                    Aperçu du texte. Téléchargez le fichier Word pour consulter
                    sa mise en page.
                  </p>
                  <pre>{preview.text || "Document vide."}</pre>
                </>
              ) : (
                !error && <Busy text="Chargement de l’aperçu…" />
              )}
            </div>
          </div>
        )}
        {preview && preview.id === selected && (
          <div key={selected}>
            {versions.length > 1 && (
              <VersionComparison
                base={base}
                selected={preview}
                versions={versions}
              />
            )}
            <SourceReviewPanel
              onReserve={
                onReserve ? (text) => onReserve(preview.id, text) : undefined
              }
              preview={preview}
              base={base}
              readOnly={readOnly}
            />
          </div>
        )}
        {error && (
          <p className="workflow-error" role="alert">
            {error}{" "}
            <button
              className="text-button"
              disabled={!!working}
              onClick={() => void reload().catch((e) => setError(e.message))}
            >
              Recharger les versions
            </button>
          </p>
        )}
        {confirm && (
          <div className="restore-confirmation" role="alert">
            <p>
              Restaurer la version{" "}
              {versions.find((v) => v.id === selected)?.number} ? L’état
              enregistré actuel restera dans l’historique. Le dossier associé ne
              changera pas.
              {dirty && (
                <strong>
                  {" "}
                  Les modifications non enregistrées dans l’éditeur seront
                  abandonnées.
                </strong>
              )}
            </p>
            <button
              className="secondary"
              disabled={!!working}
              onClick={() => setConfirm(false)}
            >
              Annuler
            </button>
            <button
              className="primary"
              disabled={!!working}
              onClick={() => void restore()}
            >
              Confirmer la restauration
            </button>
          </div>
        )}
        {working && <Busy text={working} />}
        <div className="modal-footer">
          <button
            className="primary"
            disabled={!!working || preview?.id !== selected}
            onClick={() => void download()}
          >
            <DownloadSimple size={16} />
            Télécharger cette version
          </button>
          <button
            className="secondary"
            disabled={
              readOnly ||
              !!working ||
              preview?.id !== selected ||
              selected === versions[0]?.id
            }
            onClick={() => setConfirm(true)}
          >
            <ArrowCounterClockwise size={16} />
            Restaurer cette version
          </button>
        </div>
      </div>
    </Modal>
  );
}
