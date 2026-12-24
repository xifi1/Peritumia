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
import FolderImport from "./FolderImport";
import { formatPieceSize } from "./pieceSize";
import {
  communicationLabel,
  communicationName,
  safeFilePart,
} from "../shared/matter-delivery";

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
  const [mode, setMode] = useState(
    piece.communicationLabel
      ? "public"
      : communicationLabel(piece)
        ? "auto"
        : "private",
  );
  const [outward, setOutward] = useState(piece.communicationLabel || "");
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
                  communicationLabel:
                    mode === "auto"
                      ? undefined
                      : mode === "private"
                        ? null
                        : outward,
                  opponentNumber: opponent ? Number(opponentNumber) : null,
                  expected: {
                    label: piece.label || piece.name,
                    date: piece.date || "",
                    communicationLabel: piece.communicationLabel,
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
        <label>
          Communication de la pièce
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="private">Interne au cabinet</option>
            {!piece.folderImport && piece.communicationLabel === undefined && (
              <option value="auto">Sélection possible à chaque sortie</option>
            )}
            <option value="public">
              Autoriser la sélection avec un intitulé vérifié
            </option>
          </select>
        </label>
        {mode === "public" && (
          <>
            <label>
              Intitulé pour la communication
              <input
                required
                maxLength={160}
                value={outward}
                onChange={(e) => setOutward(e.target.value)}
              />
            </label>
            <small>
              Nom de la copie · {communicationName(outward, piece.name)}
            </small>
          </>
        )}
        <small>
          Vérifiez le secret, le contenu de l’original, ses métadonnées et le
          destinataire. Une mention « officielle » dans le nom ne suffit pas à
          autoriser une correspondance entre avocats.
        </small>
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
          <button
            className="primary"
            disabled={
              busy ||
              !label.trim() ||
              (mode === "public" && !safeFilePart(outward))
            }
          >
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
  const [register, setRegister] = useState<string[]>();
  const eligible = pieces
    .filter((p) => !p.opponentNumber && communicationLabel(p))
    .sort((a, b) => a.number! - b.number!);
  const [exporting, setExporting] = useState(false);
  const [stamping, setStamping] = useState(false);
  const [importingFolder, setImportingFolder] = useState(false);
  const [category, setCategory] = useState("");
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
  const categories = [
    ...new Set(
      pieces.map((p) => p.folderImport?.category || "").filter(Boolean),
    ),
  ].sort();
  const activeCategory = categories.some((c) => c === category) ? category : "";
  const sorted = pieces
    .filter(
      (p) => !activeCategory || p.folderImport?.category === activeCategory,
    )
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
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
          normalize(
            [
              piece.name,
              piece.label,
              piece.number,
              piece.folderImport?.sourcePath,
              piece.folderImport?.category,
            ].join(" "),
          ).includes(needle)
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
        {
          method: "POST",
          headers: {
            "x-peritumia-client": "local",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            items: eligible
              .filter((p) => register?.includes(p.id))
              .map((p) => ({
                id: p.id,
                label: communicationLabel(p),
                number: p.number,
                date: p.date || "",
              })),
          }),
        },
      );
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `bordereau-${matter.reference}.docx`;
      a.click();
      setRegister(undefined);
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
            disabled={readOnly || uploading || !!matter.closedAt}
            onClick={() => setImportingFolder(true)}
          >
            Importer une arborescence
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
            disabled={!eligible.length || exporting}
            onClick={() => {
              setError("");
              setRegister([]);
            }}
          >
            Exporter le bordereau Word
          </button>
          {eligible.some((p) => /\.pdf$/i.test(p.name)) && (
            <button className="text-button" onClick={() => setStamping(true)}>
              Tamponner les pièces PDF
            </button>
          )}
        </div>
      </div>
      {register && (
        <Modal
          title="Projet de bordereau"
          onClose={() => !exporting && setRegister(undefined)}
        >
          <div className="folder-import">
            <p>
              Choisissez les pièces et vérifiez les intitulés qui figureront
              dans le projet. Les pièces internes et adverses sont exclues.
            </p>
            <p className="tools-note">
              Pour une communication relevant du RIN, vérifiez numérotation et
              cachet des pièces, date et signature du bordereau.
            </p>
            <div className="folder-rows">
              {eligible.map((p) => (
                <div key={p.id} className="folder-row">
                  <label>
                    <input
                      type="checkbox"
                      disabled={exporting}
                      checked={register.includes(p.id)}
                      onChange={(e) =>
                        setRegister(
                          e.target.checked
                            ? [...register, p.id]
                            : register.filter((id) => id !== p.id),
                        )
                      }
                    />
                    <span>
                      N° {p.number} · {communicationLabel(p)}
                      <small>Source interne · {p.name}</small>
                    </span>
                  </label>
                </div>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={exporting || !register.length}
              onClick={() => void download()}
            >
              Télécharger le projet ({register.length})
            </button>
          </div>
        </Modal>
      )}
      {stamping && (
        <ExhibitStamp
          matterId={matter.id}
          readOnly={readOnly}
          onClose={() => setStamping(false)}
        />
      )}
      {importingFolder && !readOnly && !matter.closedAt && (
        <FolderImport
          key={matter.id}
          matter={matter}
          pieces={pieces}
          onChange={onChange}
          onClose={() => setImportingFolder(false)}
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
      {!register && error && <p role="alert">{error}</p>}
      {pieces.length > 0 && (
        <div className="work-filters">
          {!!categories.length && (
            <select
              aria-label="Classement des pièces"
              value={activeCategory}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Tous les classements</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <input
            type="search"
            aria-label="Rechercher dans les pièces"
            placeholder="Nom, numéro ou contenu…"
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
                {formatPieceSize(p.size)}
              </small>
              {p.ocrRevision && (
                <small>
                  Version OCR {p.ocrRevision.version} de la pièce n°{" "}
                  {p.ocrRevision.sourceNumber}
                </small>
              )}
              {p.pages.some((page) => page.mixedPdf) && (
                <small>Image non lue · vérifier le PDF</small>
              )}
              {p.folderImport && (
                <small className="folder-path">
                  {p.folderImport.category}
                  {p.folderImport.sourcePath &&
                    " · " + p.folderImport.sourcePath}
                </small>
              )}
              {!communicationLabel(p) ? (
                <small>Interne au cabinet · communication désactivée</small>
              ) : (
                p.communicationLabel && (
                  <small>Intitulé de sortie · {p.communicationLabel}</small>
                )
              )}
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
          pieces={pieces}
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
