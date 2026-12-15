// Check the actual distribution, whether produced by Vite or served by Docker.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import { sourceFile } from "./bundle-sources.mjs";

const directory = process.argv[2];
assert.ok(
  directory,
  "Indiquez le répertoire contenant le ZIP et son empreinte.",
);
const name = "peritumia-sources.zip";
const archive = readFileSync(join(directory, name));
const digest = createHash("sha256").update(archive).digest("hex");
assert.equal(
  readFileSync(join(directory, name + ".sha256"), "utf8"),
  digest + "  " + name + "\n",
  "Empreinte du ZIP des sources incorrecte",
);

const root = realpathSync(".");
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const files = readFileSync("scripts/application-sources.txt", "utf8")
  .trim()
  .split(/\r?\n/);
const zip = await JSZip.loadAsync(archive, { checkCRC32: true });
assert.equal(Object.keys(zip.files).length, files.length);
for (const file of files) {
  const path = `peritumia-${version}/${file}`;
  const entry = zip.file(path);
  assert.equal(
    entry?.unsafeOriginalName,
    path,
    "Entrée manquante ou renommée : " + file,
  );
  const data = await entry.async("nodebuffer");
  assert.ok(
    data.equals(readFileSync(sourceFile(root, file))),
    "Source différente de la révision testée : " + file,
  );
}
console.log(`${files.length} sources vérifiées · SHA-256 ${digest}`);
