import type { Piece } from "../src/types";

export type InpiEnvironment = "production" | "sandbox";
export type InpiStatus = { configured: boolean; environment: InpiEnvironment };
export type InpiSettings = {
  environment: InpiEnvironment;
  username: string;
  password: string;
};
export type InpiKind = "act" | "accounts";
export type InpiDocument = {
  siren: string;
  id: string;
  kind: InpiKind;
  title: string;
  date?: string;
  closingDate?: string;
  updatedAt?: string;
  pieceId?: string;
};
export type InpiDocumentsResult = {
  documents: InpiDocument[];
  environment: InpiEnvironment;
};
export type InpiImportedPiece = InpiDocument & {
  pieceId: string;
  environment: InpiEnvironment;
  importedAt: string;
  name: string;
  number?: number;
};
export type InpiImportResult = { piece: Piece; duplicate: boolean };
