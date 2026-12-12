import type { DatabaseSync } from "node:sqlite";

export function openDatabase(
  path: string,
  key: Buffer,
  options?: { readOnly?: boolean; create?: boolean },
): DatabaseSync;
export function exportDatabase(
  sourcePath: string,
  sourceKey: Buffer | null,
  targetPath: string,
  targetKey: Buffer,
): void;
