import { useState } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { Modal } from "./components";
import type { Piece } from "./types";
export default function PieceViewer({
  piece,
  initialPage,
  onClose,
}: {
  piece: Piece;
  initialPage?: number;
  onClose: () => void;
}) {
  const [number, setNumber] = useState(
    initialPage ?? piece.pages[0]?.number ?? 1,
  );
  const index = piece.pages.findIndex((p) => p.number === number);
  const page = piece.pages[index];
  return (
    <Modal title={piece.label || piece.name} wide onClose={onClose}>
      <div className="piece-view">
        {piece.label && piece.label !== piece.name && (
          <p>Fichier source · {piece.name}</p>
        )}
        <p className="field-help">
          Texte extrait · vérifiez les passages OCR avec l’original. Pour
          Word/TXT/MD, les blocs ne représentent pas la pagination originale. Le
          lien localise une référence ; il ne valide pas l’interprétation de
          l’IA.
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
            Page / bloc
            <select
              aria-label="Page ou bloc de la pièce"
              value={number}
              onChange={(e) => setNumber(Number(e.target.value))}
            >
              {piece.pages.map((p) => (
                <option key={p.number} value={p.number}>
                  {p.number}
                  {p.ocr ? " · OCR" : ""}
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
          <span>{piece.pages.length} page(s) / bloc(s)</span>
        </div>
        {page ? (
          <section className="selected-piece-page">
            <h3>
              Page / bloc {page.number}
              {page.ocr && <span>OCR</span>}
            </h3>
            <pre>{page.text}</pre>
          </section>
        ) : (
          <p role="alert">
            La page citée n’est pas disponible dans cette pièce.
          </p>
        )}
      </div>
    </Modal>
  );
}
