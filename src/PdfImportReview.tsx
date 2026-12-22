import { useEffect, useRef, useState } from "react";
import { previewPdfPage, uploadPiece, type PdfPagePreview } from "./api";
import { Busy, Modal } from "./components";
import type { Piece } from "./types";

export default function PdfImportReview({
  file,
  matterId,
  pieces,
  onImported,
  onClose,
}: {
  file: File;
  matterId: string;
  pieces: Piece[];
  onImported: (piece: Piece) => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<PdfPagePreview>();
  const [forced, setForced] = useState<number[]>([]);
  const [working, setWorking] = useState("Lecture de la première page…");
  const [panel, setPanel] = useState<"original" | "text">("original");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const [sourceId, setSourceId] = useState("");
  const originals = pieces
    .filter(
      (p) =>
        p.matterId === matterId &&
        p.number &&
        p.contentHash &&
        p.contentHash === preview?.contentHash &&
        /\.pdf$/i.test(p.name) &&
        p.pages.length === preview.total,
    )
    .sort((a, b) => b.number! - a.number!);
  const source = forced.length
    ? (originals.find((p) => p.id === sourceId) ?? originals[0])
    : undefined;
  const previous = source?.pages.find(
    (p) => p.number === preview?.number && p.ocr && !forced.includes(p.number),
  );
  const shown = previous ?? preview;

  async function load(page: number, ocr: boolean) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setWorking(
      ocr ? "Reconnaissance du texte de la page…" : "Lecture de la page…",
    );
    setError("");
    try {
      const result = await previewPdfPage(
        file,
        matterId,
        page,
        ocr,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setPreview(result);
      if (ocr) setPanel("text");
      setForced((previous) =>
        ocr
          ? [...new Set([...previous, page])]
          : previous.filter((n) => n !== page),
      );
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setWorking("");
    }
  }
  useEffect(() => {
    const start = window.setTimeout(() => void load(1, false), 0);
    return () => {
      window.clearTimeout(start);
      request.current?.abort();
    };
  }, [file, matterId]);

  async function save() {
    setSaving(true);
    setError("");
    try {
      onImported(await uploadPiece(file, matterId, false, forced, source?.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const busy = Boolean(working) || saving;
  return (
    <Modal
      title="Vérifier le PDF avant import"
      wide
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="pdf-review">
        <p className="pdf-filename">{file.name}</p>
        {preview && (
          <>
            <div className="piece-page-controls">
              <label>
                Page du PDF{" "}
                <select
                  value={preview.number}
                  disabled={busy}
                  onChange={(event) => {
                    const number = Number(event.target.value);
                    void load(number, forced.includes(number));
                  }}
                >
                  {Array.from({ length: preview.total }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void load(preview.number, true)}
              >
                Relancer l’OCR sur cette page
              </button>
              {forced.includes(preview.number) && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void load(preview.number, false)}
                >
                  Revenir à l’extraction initiale
                </button>
              )}
            </div>
            {shown?.mixedPdf && (
              <p className="pdf-ocr-status" role="alert">
                Page {preview.number} · image non lue. Le texte extrait peut
                être incomplet.{" "}
                {preview.ocr
                  ? "Vérifiez le PDF original avant toute analyse."
                  : "Relancez l’OCR sur cette page et comparez le résultat à l’original."}
              </p>
            )}
            {forced.length > 0 && (
              <p className="pdf-ocr-status">
                OCR retenu à l’import pour{" "}
                {forced.length === 1 ? "la page" : "les pages"}{" "}
                {[...forced].sort((a, b) => a - b).join(", ")}.
              </p>
            )}
            {source && (
              <>
                {originals.length > 1 && (
                  <label>
                    Pièce à corriger
                    <select
                      disabled={busy}
                      value={source.id}
                      onChange={(event) => setSourceId(event.target.value)}
                    >
                      {originals.map((p) => (
                        <option key={p.id} value={p.id}>
                          N° {p.number} · {p.label || p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="pdf-ocr-status" role="status">
                  Version OCR {(source.ocrRevision?.version ?? 1) + 1} de la
                  pièce n° {source.number} · {source.name}. L’import créera une
                  nouvelle pièce. L’ancienne version et ses renvois resteront
                  accessibles.
                </p>
              </>
            )}
            <div
              className="pdf-comparison-switch"
              role="group"
              aria-label="Comparer la page"
            >
              <button
                type="button"
                aria-pressed={panel === "original"}
                onClick={() => setPanel("original")}
              >
                Original
              </button>
              <button
                type="button"
                aria-pressed={panel === "text"}
                onClick={() => setPanel("text")}
              >
                Texte
              </button>
            </div>
            <div className="pdf-comparison" data-panel={panel}>
              <section>
                <h3>Page originale</h3>
                <img
                  alt={`Page ${preview.number} du PDF original`}
                  src={`data:image/png;base64,${preview.image}`}
                />
              </section>
              <section>
                <h3>
                  {previous
                    ? "Texte OCR conservé de la version précédente"
                    : preview.ocr
                      ? "Texte reconnu par OCR"
                      : "Texte extrait"}
                </h3>
                <pre>{shown?.text || "Aucun texte détecté."}</pre>
              </section>
            </div>
          </>
        )}
        {busy && <Busy text={saving ? "Import du PDF…" : working} />}
        {error && (
          <p role="alert" className="workflow-error">
            {error}
          </p>
        )}
        {!preview && !busy && (
          <button className="secondary" onClick={() => void load(1, false)}>
            Réessayer la lecture
          </button>
        )}
        <div className="modal-footer">
          <button className="secondary" disabled={saving} onClick={onClose}>
            Annuler
          </button>
          <button
            className="primary"
            disabled={!preview || busy}
            onClick={() => void save()}
          >
            Importer le PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}
