import { test } from "node:test";
import assert from "node:assert/strict";
import { officeDownloadUrl } from "../server/office-urls";

test("Euro-Office 9.3.10 conserve le dossier exact de la session pour chaque type de sauvegarde", () => {
  const key = "session-a";
  const hex = "a41b".repeat(16);
  const url = (folder: string) =>
    `https://office.test/cache/files/data/${folder}/output.docx?expires=123`;
  const resolve = (folder: string) =>
    officeDownloadUrl(url(folder), "https://office.test", key, "http://editor");
  for (const suffix of [
    "",
    "_0",
    "_9999",
    "_10000",
    "_" + hex,
    "_" + "1".repeat(64),
  ]) {
    const folder = key + suffix;
    assert.equal(
      resolve(folder).href,
      url(folder).replace("https://office.test", "http://editor"),
    );
  }
  for (const folder of [
    "session-b_" + hex,
    key + "b_" + hex,
    key + hex,
    key + "_",
    key + "_10001",
    key + "_" + hex.slice(1),
    key + "_" + hex + "0",
    key + "_" + hex.toUpperCase(),
    key + "_" + "1".repeat(63),
    key + "_" + "1".repeat(65),
    key + "_" + hex + "%2fother",
  ])
    assert.throws(() => resolve(folder), /session Euro-Office/);
});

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
