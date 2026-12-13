import "./matter-document-journeys.css";
import { useRef, useState } from "react";
import { Files, Paperclip, PencilSimple, Trash } from "@phosphor-icons/react";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { Modal } from "./components";
import type { Matter, Piece } from "./types";
import BarreauMessages from "./BarreauMessages";
import PdfImportReview from "./PdfImportReview";
import ExhibitStamp from "./ExhibitStamp";

function normalize(text: string) {
  return text
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function PieceForm({
  piece,
  onSave,
  onClose,
}: {
  piece: Piece;
  onSave: (piece: Piece) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(piece.label || piece.name);
  const [date, setDate] = useState(piece.date || "");
  const [opponent, setOpponent] = useState(!!piece.opponentNumber);
  const [opponentNumber, setOpponentNumber] = useState(
    String(piece.opponentNumber || piece.number || 1),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = useInputDraft(
    "piece:" + piece.id,
    piece.matterId,
    { label, date, opponent, opponentNumber },
    (saved) => {
      setLabel(saved.label);
      setDate(saved.date);
      setOpponent(saved.opponent);
      setOpponentNumber(saved.opponentNumber);
    },
  );
  return (
    <Modal
      title={`Modifier la pièce n° ${piece.number}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="piece-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            onSave(
              await api<Piece>(
                `/pieces/${piece.id}`,
                {
                  label,
                  date,
                  opponentNumber: opponent ? Number(opponentNumber) : null,
                  expected: {
                    label: piece.label || piece.name,
                    date: piece.date || "",
                    opponentNumber: piece.opponentNumber ?? null,
                  },
                },
                "PATCH",
              ),
            );
            void draft.clear();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>Fichier source · {piece.name}</p>
        {draft.status}
        <label>
          Libellé de la pièce
          <input
            required
            maxLength={240}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <label>
          Date de la pièce (facultative)
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Bordereau
          <select
            value={opponent ? "adverse" : "cabinet"}
            onChange={(event) => setOpponent(event.target.value === "adverse")}
          >
            <option value="cabinet">Cabinet</option>
            <option value="adverse">Partie adverse</option>
          </select>
        </label>
        {opponent && (
          <label>
            Numéro sur le bordereau adverse
            <input
              required
              type="number"
              min="1"
              max="999999"
              value={opponentNumber}
              onChange={(event) => setOpponentNumber(event.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Annuler
          </button>
          <button className="primary" disabled={busy || !label.trim()}>
            Enregistrer
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function MatterPieces({
  matter,
  pieces,
  readOnly,
  uploading,
  onImport,
  onOpen,
  onDelete,
  onChange,
}: {
  matter: Matter;
  pieces: Piece[];
  readOnly: boolean;
  uploading: boolean;
  onImport: () => void;
  onOpen: (piece: Piece, page?: number) => void;
  onDelete: (piece: Piece) => void;
  onChange: (piece: Piece) => void;
}) {
  const [messageHashes, setMessageHashes] = useState(new Set<string>());
  const [focusHash, setFocusHash] = useState<{ hash: string }>();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Piece>();
  const [file, setFile] = useState<File>();
  const [exporting, setExporting] = useState(false);
  const [stamping, setStamping] = useState(false);
  useResumeInput(matter.id, (key) => {
    if (readOnly) return;
    if (key === "exhibit-stamp") setStamping(true);
    else {
      const piece = pieces.find((p) => key === "piece:" + p.id);
      if (!piece) return;
      setEditing(piece);
    }
    return true;
  });
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const needle = normalize(query);
  const sorted = [...pieces].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  const results = needle
    ? sorted.flatMap((piece) => {
        const matches = piece.pages.flatMap((page) => {
          const text = page.text.replace(/\s+/g, " ").trim();
          const position = normalize(text).indexOf(needle);
          if (position < 0) return [];
          return [
            {
              piece,
              page: page.number,
              excerpt: text.slice(
                Math.max(0, position - 40),
                position + needle.length + 65,
              ),
            },
          ];
        });
        if (
          !matches.length &&
          normalize([piece.name, piece.label, piece.number].join(" ")).includes(
            needle,
          )
        )
          return [{ piece, page: 0, excerpt: piece.name }];
        return matches;
      })
    : [];
  async function download() {
    setExporting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/matters/${matter.id}/piece-register.docx`,
        { headers: { "x-peritumia-client": "local" } },
      );
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `bordereau-${matter.reference}.docx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  return (
    <section
      id="dossier-pieces"
      className="matter-pieces"
      tabIndex={-1}
      aria-label="Pièces du dossier"
    >
      <div className="section-heading piece-heading">
        <h2>Pièces du dossier</h2>
        <div className="matter-work-actions">
          <button
            className="secondary"
            disabled={readOnly || uploading}
            onClick={onImport}
          >
            <Paperclip size={16} />
            Importer des pièces
          </button>
          <button
            className="secondary"
            disabled={readOnly || uploading}
            onClick={() => input.current?.click()}
          >
            Vérifier un PDF
          </button>
          <button
            className="text-button"
            disabled={!pieces.some((p) => !p.opponentNumber) || exporting}
            onClick={() => void download()}
          >
            Exporter le bordereau Word
          </button>
          {pieces.some((p) => !p.opponentNumber && /\.pdf$/i.test(p.name)) && (
            <button className="text-button" onClick={() => setStamping(true)}>
              Tamponner les pièces PDF
            </button>
          )}
        </div>
      </div>
      {stamping && (
        <ExhibitStamp
          matterId={matter.id}
          readOnly={readOnly}
          onClose={() => setStamping(false)}
        />
      )}
      <input
        ref={input}
        hidden
        type="file"
        accept=".pdf"
        aria-label="PDF à vérifier"
        onChange={(e) => {
          setFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p role="alert">{error}</p>}
      {pieces.length > 0 && (
        <div className="work-filters">
          <input
            type="search"
            aria-label="Rechercher dans les pièces"
            placeholder="Nom, numéro ou texte des pièces…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      {needle ? (
        <>
          <p role="status">{results.length} résultat(s)</p>
          {results.map(({ piece, page, excerpt }) => (
            <button
              className="recent-row matter-work-row"
              key={piece.id + ":" + page}
              onClick={() => onOpen(piece, page || undefined)}
            >
              <span>
                <strong>
                  N° {piece.number} · {piece.label || piece.name}
                  {page > 0 &&
                    ` · ${piece.name.toLowerCase().endsWith(".pdf") ? "Page" : "Bloc"} ${page}`}
                </strong>
                <small>{excerpt}</small>
              </span>
            </button>
          ))}
        </>
      ) : (
        sorted.map((p) => (
          <div className="piece-row" key={p.id}>
            <span>N° {p.number}</span>
            <button onClick={() => onOpen(p)}>
              <strong>{p.label || p.name}</strong>
              <small>
                {p.label && p.label !== p.name && p.name + " · "}
                {p.opponentNumber && `Pièce adverse n° ${p.opponentNumber} · `}
                {p.date && p.date.split("-").reverse().join("/") + " · "}
                {!p.pages.length && "Texte non extrait · "}
                {p.pages.length}{" "}
                {p.name.toLowerCase().endsWith(".pdf") ? "page" : "bloc"}
                {p.pages.length > 1 ? "s" : ""}
                {p.pages.some((page) => page.ocr) && " · OCR"} ·{" "}
                {(p.size / 1024).toFixed(0)} Ko
              </small>
            </button>
            {p.contentHash && messageHashes.has(p.contentHash) && (
              <button
                className="text-button"
                onClick={() => setFocusHash({ hash: p.contentHash! })}
              >
                Message d’origine
              </button>
            )}
            <button
              className="icon-button"
              disabled={readOnly}
              aria-label={`Modifier la pièce n° ${p.number}`}
              onClick={() => setEditing(p)}
            >
              <PencilSimple size={17} />
            </button>
            <button
              className="icon-button"
              disabled={readOnly}
              aria-label={`Supprimer ${p.name}`}
              onClick={() => onDelete(p)}
            >
              <Trash size={17} />
            </button>
          </div>
        ))
      )}
      {!pieces.length && (
        <div className="drop-zone">
          <Files size={31} weight="thin" />
          <strong>Aucune pièce dans ce dossier</strong>
          <p>
            {readOnly
              ? "Les pièces importées dans ce dossier apparaîtront ici."
              : "PDF, Word, TXT ou MD · 20 Mo par fichier et 150 pages par PDF"}
          </p>
        </div>
      )}
      <BarreauMessages
        matterId={matter.id}
        readOnly={readOnly}
        pieceCount={pieces.length}
        onPiece={onChange}
        focusHash={focusHash}
        onSourceHashes={setMessageHashes}
      />
      {editing && (
        <PieceForm
          piece={editing}
          onClose={() => setEditing(undefined)}
          onSave={(piece) => {
            onChange(piece);
            setEditing(undefined);
          }}
        />
      )}
      {file && (
        <PdfImportReview
          file={file}
          matterId={matter.id}
          onClose={() => setFile(undefined)}
          onImported={(piece) => {
            onChange(piece);
            setFile(undefined);
          }}
        />
      )}
    </section>
  );
}
