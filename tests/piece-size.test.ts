import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPieceSize } from "../src/pieceSize";

test("La taille des petites pièces reste exacte à l’import et dans le dossier", () => {
  assert.equal(formatPieceSize(0), "0 octet");
  assert.equal(formatPieceSize(1), "1 octet");
  for (const size of [2, 511, 512, 1023])
    assert.equal(formatPieceSize(size), size + " octets");
  assert.equal(formatPieceSize(1024), "1 Ko");
  assert.equal(formatPieceSize(1536), "1,5 Ko");
  assert.equal(formatPieceSize(1024 * 1024), "1 Mo");
});
