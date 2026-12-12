import { PublicError } from "./public-error";
import type { Piece } from "../src/types";
import type {
  InpiDocument,
  InpiEnvironment,
  InpiImportedPiece,
} from "../shared/inpi";
import { currentAccess } from "./access";
import { db, get } from "./store";

// Provenance follows the retained piece, not the mutable company association.
// Removing a piece or its entire matter cascades to its INPI provenance.
db.exec(`CREATE TABLE IF NOT EXISTS inpi_piece_sources(
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  piece_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  siren TEXT NOT NULL, environment TEXT NOT NULL, kind TEXT NOT NULL,
  document_id TEXT NOT NULL, sha256 TEXT NOT NULL, metadata TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  PRIMARY KEY(matter_id,siren,environment,kind,document_id,piece_id)
)`);

function requireMatter(matterId: string) {
  if (!get("matters", matterId))
    throw new PublicError("Dossier introuvable.", 404);
}
export function inpiPieces(
  matterId: string,
  siren: string,
): InpiImportedPiece[] {
  requireMatter(matterId);
  const items = db
    .prepare(
      `SELECT s.piece_id,s.metadata,s.environment,s.imported_at,
       json_extract(p.data,'$.name') AS name,json_extract(p.data,'$.number') AS number
    FROM inpi_piece_sources s JOIN records p ON p.kind='pieces' AND p.id=s.piece_id
    WHERE s.matter_id=? AND s.siren=? AND p.workspace_id=?
      AND json_extract(p.data,'$.matterId')=s.matter_id
      AND json_extract(p.data,'$.contentHash')=s.sha256
    ORDER BY s.imported_at DESC, s.piece_id`,
    )
    .all(matterId, siren, currentAccess().workspaceId);
  return items.map((row) => ({
    ...JSON.parse(String(row.metadata)),
    pieceId: String(row.piece_id),
    name: String(row.name),
    number: row.number == null ? undefined : Number(row.number),
    environment: String(row.environment),
    importedAt: String(row.imported_at),
  }));
}
export function recordInpiSource(
  piece: Piece,
  document: InpiDocument,
  environment: InpiEnvironment,
) {
  currentAccess(true);
  requireMatter(piece.matterId);
  if (
    !piece.contentHash ||
    get<Piece>("pieces", piece.id)?.matterId !== piece.matterId
  )
    throw new PublicError("Pièce INPI introuvable.", 404);
  db.prepare(
    `INSERT INTO inpi_piece_sources
    (matter_id,piece_id,siren,environment,kind,document_id,sha256,metadata,imported_at)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET metadata=excluded.metadata
    WHERE inpi_piece_sources.sha256=excluded.sha256`,
  ).run(
    piece.matterId,
    piece.id,
    document.siren,
    environment,
    document.kind,
    document.id,
    piece.contentHash,
    JSON.stringify(document),
    new Date().toISOString(),
  );
}
