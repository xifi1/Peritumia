import { test } from "node:test";
import assert from "node:assert/strict";
import { officeDownloadUrl } from "../server/office-urls";

test("Docker : téléchargement du cache via le port interne, sans reprendre le port publié", () => {
  const key = "document-key";
  const path = `/cache/files/data/${key}_1/output.docx?md5=signature`;
  assert.equal(
    officeDownloadUrl(
      `http://127.0.0.1:18091${path}`,
      "http://127.0.0.1:18091",
      key,
      "http://editor",
    ).href,
    `http://editor${path}`,
  );
  assert.equal(
    officeDownloadUrl(
      `http://editor${path}`,
      "http://127.0.0.1:18091",
      key,
      "http://editor",
    ).href,
    `http://editor${path}`,
  );
  for (const url of [
    `http://attacker${path}`,
    `http://editor:18091${path}`,
    `http://user:password@editor${path}`,
    "http://editor/cache/files/data/another-document/output.docx",
    "http://editor/private",
    `http://editor/cache/files/data/${key}%2fother/output.docx`,
  ])
    assert.throws(() =>
      officeDownloadUrl(url, "http://127.0.0.1:18091", key, "http://editor"),
    );
});
