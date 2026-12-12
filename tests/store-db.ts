import type { DatabaseSync } from "node:sqlite";
import { openTestDatabase } from "../server/storage.mjs";

// Use the same encrypted engine as the API, including when seeding an old schema.
export function testDatabase(file: string, options: { readOnly?: boolean } = {}): DatabaseSync {
  return openTestDatabase(file, options);
}
