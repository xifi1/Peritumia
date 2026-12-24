import { useRef, useState } from "react";
import { focusRow } from "./components";
import { DownloadSimple, FileDoc, UploadSimple } from "@phosphor-icons/react";
import type { WorkflowTemplate } from "../shared/workflows";

type WordFile = NonNullable<WorkflowTemplate["wordFile"]>;

export default function TemplateWordFile({
  team,
  info,
  file,
  revisionId,
  busy,
  onChoose,
  onRemove,
}: {
  team: boolean;
  info?: WordFile;
  file?: File;
  revisionId?: string;
  busy: boolean;
  onChoose?: (file: File) => Promise<void>;
  onRemove?: () => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const downloadButton = useRef<HTMLButtonElement>(null);
  async function download() {
    if (!info || (!file && !revisionId)) return;
    setWorking(true);
    setError("");
    try {
      let blob: Blob | undefined = file;
      if (!blob) {
        const response = await fetch(`/api/team-templates/${revisionId}/file`, {
          headers: { "x-peritumia-client": "local" },
        });
        if (!response.ok)
          throw new Error(
            (await response.json()).error || "Téléchargement impossible.",
          );
        blob = await response.blob();
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = info.name;
      link.click();
      focusRow(downloadButton.current);
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const label = info ? "Remplacer le fichier Word" : "Importer un fichier Word";
  return (
    <fieldset
      className="template-field template-word-file"
      disabled={busy || working}
    >
      <legend>
        {team ? "Document Word du cabinet" : "Document Word personnel"}
      </legend>
      {info ? (
        <div className="template-file-details">
          <FileDoc size={24} aria-hidden />
          <div>
            <strong>{info.name}</strong>
            <p>
              {info.fields.length
                ? `Champs du fichier : ${info.fields.join(", ")}.`
                : "Ce document peut être utilisé tel quel."}
            </p>
            {info.contentMarker && (
              <p>
                Les rubriques sont insérées à l’emplacement de {"{{Contenu}}"}.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p>
          Reprenez votre papier à en-tête, ses logos, ses coordonnées et ses
          mentions dans vos documents.
        </p>
      )}
      {onChoose && (
        <details>
          <summary>Préparer le fichier dans Word</summary>
          <p>
            Pour personnaliser un passage, saisissez par exemple{" "}
            <code>{"{{Nom du client}}"}</code> dans Word. Chaque nom entre
            doubles accolades devient un champ de la fiche. Placez{" "}
            <code>{"{{Contenu}}"}</code> seul dans un paragraphe pour choisir où
            insérer les rubriques du modèle. En l’absence de ce repère, les
            rubriques sont ajoutées à la fin du document.
          </p>
        </details>
      )}
      <div className="template-row-actions">
        {onChoose && (
          <label className="secondary template-file-picker">
            <UploadSimple size={16} aria-hidden />
            {label}
            <input
              type="file"
              accept=".docx,.dotx"
              aria-label={label}
              onChange={async (e) => {
                const next = e.target.files?.[0];
                e.target.value = "";
                if (!next) return;
                setError("");
                try {
                  await onChoose(next);
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          </label>
        )}
        {info && (file || revisionId) && (
          <button
            ref={downloadButton}
            className="text-button"
            type="button"
            onClick={download}
          >
            <DownloadSimple size={16} aria-hidden /> Télécharger le fichier
            source
          </button>
        )}
        {info && onRemove && (
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setError("");
              onRemove();
            }}
          >
            Retirer le fichier
          </button>
        )}
      </div>
      {onChoose && <small>Formats DOCX et DOTX · 10 Mo maximum</small>}
      {error && (
        <p className="workflow-error" role="alert" tabIndex={-1} ref={focusRow}>
          {error}
        </p>
      )}
    </fieldset>
  );
}
