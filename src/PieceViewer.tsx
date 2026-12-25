import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { Modal } from "./components";
import { DeadlineForm } from "./Deadlines";
import type { PiecePassage } from "../shared/matter-notes";
import type { Piece } from "./types";
export default function PieceViewer({
  piece,
  initialPage,
  highlight,
  onNote,
  attaching,
  onClose,
}: {
  piece: Piece;
  initialPage?: number;
  highlight?: PiecePassage;
  attaching?: boolean;
  onNote?: (kind: "fact" | "check", source: PiecePassage) => void;
  onClose: () => void;
}) {
  const [number, setNumber] = useState(
    initialPage ?? piece.pages[0]?.number ?? 1,
  );
  const isPdf = piece.name.toLowerCase().endsWith(".pdf");
  const unit = isPdf ? "Page" : "Bloc";
  const index = piece.pages.findIndex((p) => p.number === number);
  const page = piece.pages[index];
  const passage = useRef<HTMLPreElement>(null);
  const [selected, setSelected] = useState<PiecePassage>();
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const deadlineButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (deadlineOpen || !returning.current) return;
    returning.current = false;
    deadlineButton.current?.focus();
  }, [deadlineOpen]);
  useEffect(() => {
    setSelected(undefined);
    function capture() {
      const el = passage.current,
        sel = window.getSelection();
      if (!el || !sel?.rangeCount || !page) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.startContainer) || !el.contains(r.endContainer))
        return;
      const quote = r.toString();
      if (!quote.trim() || quote.length > 4000) {
        setSelected(undefined);
        return;
      }
      const before = r.cloneRange();
      before.selectNodeContents(el);
      before.setEnd(r.startContainer, r.startOffset);
      setSelected({
        kind: "piece",
        pieceId: piece.id,
        page: number,
        offset: before.toString().length,
        quote,
      });
    }
    document.addEventListener("selectionchange", capture);
    return () => document.removeEventListener("selectionchange", capture);
  }, [piece.id, page, number]);
  const shown =
    highlight?.page === number &&
    page?.text.slice(
      highlight.offset,
      highlight.offset + highlight.quote.length,
    ) === highlight.quote
      ? highlight
      : undefined;
  useEffect(() => {
    if (shown)
      passage.current
        ?.querySelector("mark")
        ?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  if (deadlineOpen)
    return (
      <DeadlineForm
        matterId={piece.matterId}
        pieces={[piece]}
        initialPage={page?.number}
        onClose={() => {
          returning.current = true;
          setDeadlineOpen(false);
        }}
      />
    );
  return (
    <Modal title={piece.label || piece.name} wide onClose={onClose}>
      <div className="piece-view">
        {piece.label && piece.label !== piece.name && (
          <p>Fichier source · {piece.name}</p>
        )}
        {piece.ocrRevision && (
          <p>
            Version OCR {piece.ocrRevision.version} de la pièce n°{" "}
            {piece.ocrRevision.sourceNumber} · OCR relancé sur{" "}
            {piece.ocrRevision.pages.length === 1 ? "la page" : "les pages"}{" "}
            {piece.ocrRevision.pages.join(", ")}.
          </p>
        )}
        <p className="field-help">
          {isPdf
            ? "Le texte est présenté page par page. Vérifiez les passages reconnus par OCR sur le PDF original."
            : "Le texte extrait est réparti en blocs. La pagination du fichier source peut différer."}
        </p>
        <div className="piece-page-controls">
          <button
            className="secondary"
            aria-label="Page précédente"
            disabled={index <= 0}
            onClick={() => setNumber(piece.pages[index - 1].number)}
          >
            <CaretLeft size={16} />
          </button>
          <label>
            {unit}
            <select
              aria-label="Page ou bloc de la pièce"
              value={number}
              onChange={(e) => setNumber(Number(e.target.value))}
            >
              {piece.pages.map((p) => (
                <option key={p.number} value={p.number}>
                  {p.number}
                  {p.ocr ? " · OCR" : ""}
                  {p.mixedPdf ? " · image non lue" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            aria-label="Page suivante"
            disabled={index < 0 || index >= piece.pages.length - 1}
            onClick={() => setNumber(piece.pages[index + 1].number)}
          >
            <CaretRight size={16} />
          </button>
          <span>sur {piece.pages.length}</span>
        </div>
        {page ? (
          <section className="selected-piece-page">
            <h3>
              {unit} {page.number}
              {page.ocr && <span>OCR</span>}
            </h3>
            {page.mixedPdf && (
              <p role="alert">
                Une image de cette page n’a pas été lue. Dans « Vérifier un PDF
                », choisissez le fichier original et relancez l’OCR sur la page{" "}
                {page.number}.
              </p>
            )}
            <pre ref={passage} tabIndex={0} aria-label="Texte du passage">
              {shown ? (
                <>
                  {page.text.slice(0, shown.offset)}
                  <mark>{shown.quote}</mark>
                  {page.text.slice(shown.offset + shown.quote.length)}
                </>
              ) : (
                page.text
              )}
            </pre>
            {onNote && (
              <div className="passage-actions">
                <p>
                  Sélectionnez un passage de 1 à 4 000 caractères dans le texte
                  extrait.
                </p>
                <button
                  className="secondary"
                  disabled={selected?.page !== number}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selected && onNote("fact", selected)}
                >
                  {attaching
                    ? "Relier le passage sélectionné"
                    : "Ajouter à la chronologie"}
                </button>
                {!attaching && (
                  <button
                    className="secondary"
                    disabled={selected?.page !== number}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selected && onNote("check", selected)}
                  >
                    Signaler un point à vérifier
                  </button>
                )}
              </div>
            )}
          </section>
        ) : (
          <p role="alert">
            La page citée n’est pas disponible dans cette pièce.
          </p>
        )}
        {onNote && !attaching && (
          <div className="passage-actions">
            <button
              ref={deadlineButton}
              className="secondary"
              onClick={() => setDeadlineOpen(true)}
            >
              Fixer une échéance depuis cette pièce
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
