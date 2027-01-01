import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const read = (file) => readFileSync(file, "utf8");

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-licenses-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = (file) => join(dir, file);
  const copy = (file) => cpSync(file, path(file), { recursive: true });
  for (const file of [
    "LICENSE",
    "NOTICE",
    "THIRD_PARTY_NOTICES.md",
    "third-party",
    "package.json",
    "package-lock.json",
    "server/vendor/office-plugins.js",
  ])
    copy(file);
  mkdirSync(path("public"));
  const run = () =>
    spawnSync(
      process.execPath,
      [resolve("scripts/license-audit.mjs"), "--notices", "--strict"],
      { cwd: dir, encoding: "utf8" },
    );
  return { path, copy, run };
}

test("Les métriques Adobe et les notices imbriquées accompagnent les fichiers PDF et OCR", (t) => {
  const { path, copy, run } = fixture(t);
  for (const name of [
    "pdfjs-dist",
    "tesseract.js",
    "@zxcvbn-ts/language-common",
    "tslib",
    "@pdf-lib/standard-fonts",
  ])
    copy("node_modules/" + name + "/package.json");
  const files = [
    "pdfjs-dist/cmaps/LICENSE",
    "pdfjs-dist/iccs/LICENSE",
    "pdfjs-dist/standard_fonts/LICENSE_FOXIT",
    "pdfjs-dist/standard_fonts/LICENSE_LIBERATION",
    "pdfjs-dist/wasm/LICENSE_JBIG2",
    "pdfjs-dist/wasm/LICENSE_OPENJPEG",
    "pdfjs-dist/wasm/LICENSE_PDFJS_JBIG2",
    "pdfjs-dist/wasm/LICENSE_PDFJS_OPENJPEG",
    "pdfjs-dist/wasm/LICENSE_PDFJS_QCMS",
    "pdfjs-dist/wasm/LICENSE_QCMS",
    "tesseract.js/dist/tesseract.min.js.LICENSE.txt",
    "tesseract.js/dist/worker.min.js.LICENSE.txt",
    "@zxcvbn-ts/language-common/THIRD_PARTY_LICENSES.md",
    "tslib/CopyrightNotice.txt",
    "@pdf-lib/standard-fonts/LICENSE.md",
  ];
  for (const file of files) copy("node_modules/" + file);
  copy("node_modules/@pdf-lib/standard-fonts/lib");
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const notices = read(path("public/third-party-notices.txt"));
  for (const file of files)
    assert.ok(notices.includes(read("node_modules/" + file)), file);
  assert.match(notices, /Helvetica-BoldOblique\nCopyright/);
  assert.match(notices, /ZapfDingbats\nCopyright/);
  assert.ok(notices.includes(read("third-party/licenses/Adobe-AFM.txt")));
  rmSync(path("node_modules/pdfjs-dist/standard_fonts/LICENSE_LIBERATION"));
  assert.match(run().stderr, /LICENSE_LIBERATION/);
});

test("Les variantes Linux sans fichier LICENSE restent liées aux textes des archives vérifiées", (t) => {
  const { path, run } = fixture(t);
  const file = path("third-party/npm-notices.json");
  const { packages, documents } = JSON.parse(read(file));
  for (const id of Object.keys(packages)) {
    const name = id.slice(0, id.lastIndexOf("@"));
    const version = id.slice(id.lastIndexOf("@") + 1);
    const dir = path("node_modules/" + name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version }));
  }
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const notices = read(path("public/third-party-notices.txt"));
  for (const [file, doc] of Object.entries(documents))
    assert.ok(notices.includes(doc.text), file);
  const pkg = packages["@esbuild/linux-arm64@0.28.2"];
  const original = pkg.integrity;
  pkg.integrity = "sha512-invalid";
  writeFileSync(file, JSON.stringify({ packages, documents }));
  assert.match(run().stderr, /Compléments à réexaminer/);
  pkg.integrity = original;
  documents[pkg.files[0]].text = "corrupted";
  writeFileSync(file, JSON.stringify({ packages, documents }));
  assert.match(run().stderr, /Notice complémentaire absente ou altérée/);
});

test("Les textes fournis et complémentaires des bibliothèques de conversion restent associés", (t) => {
  const { path, copy, run } = fixture(t);
  for (const pkg of ["argparse", "fontkit"]) {
    copy("node_modules/" + pkg + "/package.json");
    copy("node_modules/" + pkg + "/LICENSE");
  }
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const notices = read(path("public/third-party-notices.txt"));
  assert.ok(notices.includes(read("node_modules/fontkit/LICENSE")));
  assert.ok(notices.includes(read("node_modules/argparse/LICENSE")));
  const { documents } = JSON.parse(read("third-party/npm-notices.json"));
  assert.ok(notices.includes(documents["fontkit/HarfBuzz-COPYING"].text));
  writeFileSync(path("node_modules/argparse/LICENSE"), "altéré");
  assert.match(run().stderr, /Licence PSF modifiée/);
});
