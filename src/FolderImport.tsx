import { useEffect, useRef, useState } from "react";
import { FolderOpen } from "@phosphor-icons/react";
import {
  importIssue,
  pieceCategories,
  suggestCategory,
  type PieceCategory,
} from "../shared/folder-import";
import { Modal } from "./components";
import { uploadForm } from "./api";
import type { Matter, Piece } from "./types";
import "./document-tools.css";

type Row = {
  path: string;
  file: File;
  hash: string;
  selected: boolean;
  label: string;
  category: PieceCategory;
  excluded: string;
  legacyNumber?: number;
  error?: string;
  number?: number;
};
const folder = (row: Row) => row.path.split("/").slice(0, -1).join("/");
const available = (row: Row) => !row.excluded && !row.number;
const bytes = (size: number) =>
  size < 1024 * 1024
    ? Math.ceil(size / 1024) + " Ko"
    : (size / 1024 / 1024).toLocaleString("fr-FR", {
        maximumFractionDigits: 1,
      }) + " Mo";

async function preview(
  file: File,
  known: Map<string, number>,
  legacy: Map<string, number>,
  seen: Set<string>,
): Promise<Row> {
  const path = file.webkitRelativePath || file.name;
  let excluded = importIssue(path, file.size);
  let hash = "";
  if (!excluded) {
    try {
      const digest = await crypto.subtle.digest(
        "SHA-256",
        await file.arrayBuffer(),
      );
      hash = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      if (known.has(hash))
        excluded = "Déjà au dossier · pièce n° " + known.get(hash);
    } catch {
      excluded =
        "Fichier illisible. Vérifiez vos droits et l’accès en HTTPS ou en local.";
    }
  }
  const legacyNumber = legacy.get(file.size + ":" + file.name);
  const selected = !excluded && !legacyNumber && !seen.has(hash);
  if (hash) seen.add(hash);
  return {
    path,
    file,
    hash,
    excluded,
    legacyNumber,
    selected,
    label: file.name.slice(0, 240),
    category: suggestCategory(path),
  };
}

const perPage = 30;
export default function FolderImport({
  matter,
  pieces,
  onChange,
  onClose,
}: {
  matter: Matter;
  pieces: Piece[];
  onChange: (piece: Piece) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"scan" | "upload">();
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const [review, setReview] = useState(false);
  const [keepPaths, setKeepPaths] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);
  const stop = useRef(false);
  const [stopping, setStopping] = useState(false);
  useEffect(() => () => running.current?.abort(), []);
  const selected = rows.filter((row) => row.selected && available(row));
  const failures = rows.filter((row) => row.error);
  const folders = Array.from(new Set(rows.map(folder))).filter(Boolean);
  const visible = review
    ? selected
    : filter
      ? rows.filter((row) => folder(row) === filter)
      : rows;
  const hiddenCount = selected.filter(
    (row) => filter && folder(row) !== filter,
  ).length;
  const repeated = new Map<string, number>();
  for (const row of rows)
    if (row.hash) repeated.set(row.hash, (repeated.get(row.hash) ?? 0) + 1);
  function patch(row: Row, change: Partial<Row>) {
    setRows((old) =>
      old.map((item) =>
        item === row
          ? { ...row, ...change }
          : change.selected && item.hash === row.hash
            ? { ...item, selected: false }
            : item,
      ),
    );
  }
  function toggleAll(select: boolean) {
    const hashes = new Set<string>();
    setRows(
      rows.map((row) => {
        if (!available(row)) return row;
        const selected = select && !row.legacyNumber && !hashes.has(row.hash);
        if (selected) hashes.add(row.hash);
        return { ...row, selected };
      }),
    );
  }
  async function load(files: File[]) {
    if (!files.length) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy("scan");
    setReview(false);
    setKeepPaths(false);
    setFilter("");
    setPage(0);
    setRows([]);
    const known = new Map<string, number>();
    const legacy = new Map<string, number>();
    for (const piece of pieces)
      if (piece.contentHash && piece.number)
        known.set(piece.contentHash, piece.number);
      else if (piece.number)
        legacy.set(piece.size + ":" + piece.name, piece.number);
    const seen = new Set<string>();
    const next: Row[] = [];
    files.sort((a, b) =>
      a.webkitRelativePath.localeCompare(b.webkitRelativePath, "fr", {
        numeric: true,
      }),
    );
    for (const file of files) {
      if (controller.signal.aborted) return;
      setStatus(
        "Vérification locale · " + (next.length + 1) + " sur " + files.length,
      );
      next.push(await preview(file, known, legacy, seen));
    }
    if (controller.signal.aborted) return;
    setRows(next);
    setStatus("");
    setBusy(undefined);
    running.current = null;
  }

  async function commit() {
    if (!selected.length || busy || !review) return;
    setReview(false);
    const controller = new AbortController();
    running.current = controller;
    setBusy("upload");
    stop.current = false;
    setStopping(false);
    let imported = 0,
      failed = 0,
      existing = 0;
    for (const [i, row] of selected.entries()) {
      if (controller.signal.aborted) return;
      if (stop.current) break;
      setStatus(
        "Import " + (i + 1) + " sur " + selected.length + " · " + row.file.name,
      );
      try {
        const { piece, duplicate } = await uploadForm<{
          piece: Piece;
          duplicate: boolean;
        }>(
          "/api/matters/" + matter.id + "/folder-import",
          // A File selected by webkitdirectory also carries a relative path.
          // Rebuild it with the basename alone before multipart serialisation.
          new File([row.file], row.file.name, { type: row.file.type }),
          {
            ...(keepPaths && { path: row.path }),
            label: row.label,
            selection: row.hash + ":" + row.category,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        onChange(piece);
        if (duplicate) existing++;
        else imported++;
        setRows((old) =>
          old.map((item) => {
            if (item.hash !== row.hash) return item;
            return {
              ...item,
              selected: false,
              error: "",
              ...(item === row && !duplicate
                ? { number: piece.number }
                : { excluded: "Déjà au dossier · pièce n° " + piece.number }),
            };
          }),
        );
      } catch (e) {
        if (controller.signal.aborted) return;
        failed++;
        patch(row, { error: (e as Error).message || "Échec de l’import." });
      }
    }
    running.current = null;
    setBusy(undefined);
    setStopping(false);
    setStatus(
      (stop.current ? "Import interrompu" : "Import terminé") +
        " · " +
        imported +
        " ajout(s) · " +
        existing +
        " déjà au dossier · " +
        failed +
        " échec(s).",
    );
  }

  function close() {
    if (busy === "upload") return;
    running.current?.abort();
    onClose();
  }
  return (
    <Modal title="Importer une arborescence" onClose={close} wide workspace>
      <div className="folder-import">
        <p>
          Choisissez le répertoire à reprendre dans{" "}
          <strong>{matter.title}</strong>. Les fichiers restent sur votre poste
          jusqu’à validation de la sélection.
        </p>
        <p className="tools-note">
          PDF, DOCX, TXT, MD · 20 Mo par fichier et 150 pages par PDF. Le nom et
          le chemin servent au classement local. Les originaux et leur nom
          seront conservés dans le dossier. Les pièces restent internes jusqu’à
          votre autorisation individuelle dans « Modifier la pièce ».
        </p>
        <input
          type="file"
          hidden
          multiple
          ref={(node) => {
            input.current = node;
            if (node) node.webkitdirectory = true;
          }}
          aria-label="Répertoire à importer"
          disabled={!!busy}
          onChange={(event) => {
            void load(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <div className="tools-row">
          <button
            className="secondary"
            disabled={!!busy}
            onClick={() => input.current?.click()}
          >
            <FolderOpen size={18} />
            {rows.length ? "Changer de répertoire" : "Choisir un répertoire"}
          </button>
          {!!rows.length && (
            <span>
              {rows.length} fichier(s) ·{" "}
              {rows.filter((r) => !!r.excluded).length} exclu(s)
            </span>
          )}
        </div>
        {!!rows.length && (
          <>
            {review ? (
              <>
                <strong>
                  Revue de la sélection entière · {selected.length} fichier(s)
                </strong>
                <p>
                  Toutes les pages et tous les répertoires sont réunis
                  ci-dessous. Décochez les pièces d’un autre dossier et vérifiez
                  les échanges confidentiels.
                </p>
              </>
            ) : (
              <div className="tools-row">
                {folders.length > 1 && (
                  <select
                    aria-label="Filtrer par répertoire"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">Tous les répertoires</option>
                    {folders.map((dir) => (
                      <option key={dir}>{dir}</option>
                    ))}
                  </select>
                )}
                <button
                  className="text-button"
                  disabled={!!busy}
                  onClick={() => toggleAll(true)}
                >
                  Tout sélectionner sans doublons
                </button>
                <button
                  className="text-button"
                  disabled={!!busy}
                  onClick={() => toggleAll(false)}
                >
                  Tout désélectionner
                </button>
              </div>
            )}
            {rows.some((r) => available(r) && repeated.get(r.hash)! > 1) && (
              <p className="tools-note">
                Doublons dans la sélection. Cocher une copie remplace la
                précédente, même dans un autre répertoire.
              </p>
            )}
            <div
              className="folder-rows"
              key={review ? "review" : filter + page}
            >
              {visible
                .slice(
                  review ? 0 : page * perPage,
                  review ? undefined : (page + 1) * perPage,
                )
                .map((row) => (
                  <div className="folder-row" key={row.path}>
                    <label>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        disabled={!!busy || !available(row)}
                        onChange={(e) =>
                          patch(row, { selected: e.target.checked })
                        }
                      />
                      <span>
                        {row.path}
                        <small>
                          {bytes(row.file.size)} ·{" "}
                          {row.excluded ||
                            (row.number
                              ? "Ajoutée · pièce n° " + row.number
                              : row.legacyNumber
                                ? "Doublon possible · pièce n° " +
                                  row.legacyNumber +
                                  " sans empreinte. Vérifiez le nom et le contenu avant de cocher."
                                : repeated.get(row.hash)! > 1
                                  ? "Doublon dans la sélection"
                                  : "Fichier unique")}
                        </small>
                      </span>
                    </label>
                    {available(row) && (
                      <>
                        <input
                          aria-label={"Libellé de " + row.path}
                          value={row.label}
                          maxLength={240}
                          disabled={!!busy || !row.selected}
                          onChange={(e) =>
                            patch(row, { label: e.target.value })
                          }
                        />
                        <select
                          aria-label={"Classement de " + row.path}
                          value={row.category}
                          disabled={!!busy || !row.selected}
                          onChange={(e) =>
                            patch(row, {
                              category: e.target.value as PieceCategory,
                            })
                          }
                        >
                          {pieceCategories.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </>
                    )}
                    {row.error && <p role="alert">{row.error}</p>}
                  </div>
                ))}
            </div>
            {!review && visible.length > perPage && (
              <div className="tools-row">
                <button
                  className="text-button"
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  Précédent
                </button>
                Page {page + 1} sur {Math.ceil(visible.length / perPage)}
                <button
                  className="text-button"
                  disabled={(page + 1) * perPage >= visible.length}
                  onClick={() => setPage(page + 1)}
                >
                  Suivant
                </button>
              </div>
            )}
          </>
        )}
        <p role="status">{status}</p>
        {review && (
          <label className="tools-row">
            <input
              type="checkbox"
              checked={keepPaths}
              onChange={(e) => setKeepPaths(e.target.checked)}
            />
            Conserver les chemins relatifs dans le dossier, visibles des membres
            habilités
          </label>
        )}
        {!review && hiddenCount > 0 && !busy && (
          <p className="tools-note">
            La sélection compte aussi {hiddenCount} fichier(s) hors du
            répertoire affiché.
            <button
              className="text-button"
              onClick={() => {
                setFilter("");
                setPage(0);
              }}
            >
              Voir tous les répertoires
            </button>
          </p>
        )}
        {!!failures.length && !busy && (
          <p role="alert">
            Vérifiez les fichiers signalés. Vous pouvez relancer la sélection
            sans réimporter les pièces ajoutées.
          </p>
        )}
        <div className="tools-row">
          {busy === "upload" ? (
            <button
              className="secondary"
              disabled={stopping}
              onClick={() => {
                stop.current = true;
                setStopping(true);
              }}
            >
              {stopping
                ? "Arrêt après ce fichier…"
                : "Arrêter après ce fichier"}
            </button>
          ) : (
            <button className="secondary" onClick={close}>
              Fermer
            </button>
          )}
          {review && (
            <button className="text-button" onClick={() => setReview(false)}>
              Revoir les répertoires
            </button>
          )}
          {!!rows.length && (
            <button
              className="primary"
              disabled={
                !!busy ||
                !selected.length ||
                selected.some((r) => !r.label.trim())
              }
              onClick={() => {
                if (review) void commit();
                else {
                  setPage(0);
                  setFilter("");
                  setReview(true);
                }
              }}
            >
              {review ? "Importer la sélection" : "Vérifier la sélection"} (
              {selected.length}) ·{" "}
              {bytes(selected.reduce((n, r) => n + r.file.size, 0))}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
