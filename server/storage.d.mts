import type { DatabaseSync } from "node:sqlite";
import type { StorageStatus } from "../shared/security";
export function openStore(dataDir: string): DatabaseSync;
export function openTestDatabase(
  file: string,
  options?: { readOnly?: boolean },
): DatabaseSync;
export function credentialKey(database: DatabaseSync): Buffer;
export function storageStatus(): StorageStatus;
