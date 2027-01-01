import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

const read = (path) => readFileSync(path, "utf8");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const lock = JSON.parse(read("package-lock.json"));
const projectLicense = "AGPL-3.0-only";
if (
  JSON.parse(read("package.json")).license !== projectLicense ||
  lock.packages[""].license !== projectLicense ||
  !read("NOTICE").includes(`SPDX-License-Identifier: ${projectLicense}`) ||
  read("LICENSE") !== read("third-party/licenses/AGPL-3.0.txt")
)
  throw new Error(
    "Licence du projet incohérente : vérifier AGPL-3.0-only, NOTICE et le texte AGPL intégral.",
  );
// Reviewed against the license supplied in the exact installed package.
const corrections = {
  "busboy@1.6.0": "MIT",
  "streamsearch@1.1.0": "MIT",
  "duck@0.1.12": "BSD-2-Clause",
};
const allowed = new Set([
  "MIT",
  "MIT-0",
  "ISC",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "OFL-1.1",
  "BlueOak-1.0.0",
  "(MIT AND Zlib)",
  "(MIT OR GPL-3.0-or-later)",
]);
const packages = Object.entries(lock.packages)
  .filter(([path]) => path)
  .map(([path, value]) => {
    const name = path.split("node_modules/").at(-1);
    const license = corrections[`${name}@${value.version}`] || value.license;
    // The reviewed Mammoth dependency distributes PSF-2.0 with the package.
    const argparse =
      name === "argparse" &&
      value.version === "3.0.5" &&
      license === "PSF-2.0" &&
      value.integrity ===
        "sha512-U1dXhyJkpza1NJXMyVfCTWtELao3TFxb8BW060AdsHFNCOtfRxPCCB9vQTthvAJJv7WdSX1wFBc6r4/y/zeiyw==";
    if (
      !allowed.has(license) &&
      !argparse &&
      !(license === "MPL-2.0" && value.dev)
    )
      throw new Error(
        `Licence à examiner : ${name}@${value.version} (${license || "absente"})`,
      );
    return {
      path,
      name,
      version: value.version,
      declaredLicense: value.license || null,
      reviewedLicense: license,
      dev: !!value.dev,
      optional: !!value.optional,
      integrity: value.integrity || null,
    };
  })
  .sort((a, b) => a.path.localeCompare(b.path, "en"));
const inventory =
  JSON.stringify(
    { lockSha256: hash(read("package-lock.json")), packages },
    null,
    2,
  ) + "\n";
if (process.argv.includes("--generate"))
  writeFileSync("third-party/npm-inventory.json", inventory);
else if (
  !existsSync("third-party/npm-inventory.json") ||
  read("third-party/npm-inventory.json") !== inventory
)
  throw new Error(
    "Inventaire obsolète. Lancez npm run licenses:generate et relisez les changements.",
  );

const vendorHash =
  "76f9d537f949db461c3ed7275f6fd23f21fe503da3a5337a538ce83d4390583f";
if (hash(readFileSync("server/vendor/office-plugins.js")) !== vendorHash)
  throw new Error(
    "Le bootstrap Office a changé : revoir la provenance, les sources et la licence.",
  );
if (
  !read("third-party/licenses/AGPL-3.0.txt").includes(
    "GNU AFFERO GENERAL PUBLIC LICENSE",
  )
)
  throw new Error("Texte AGPL absent.");

// Bind each supplement to the tarball reviewed, even on a different host.
const supplements = JSON.parse(read("third-party/npm-notices.json"));
for (const [id, { files, integrity }] of Object.entries(supplements.packages)) {
  const found = packages.find(
    (entry) => entry.name + "@" + entry.version === id,
  );
  if (!found || found.integrity !== integrity || !integrity || !files.length)
    throw new Error("Compléments à réexaminer pour " + id);
  for (const file of files) {
    const doc = supplements.documents[file];
    if (!doc?.text || !doc.source || hash(doc.text) !== doc.sha256)
      throw new Error("Notice complémentaire absente ou altérée : " + file);
  }
}

// An explicit list avoids treating the Copyright.es.js icon as a notice.
const nestedNotices = {
  "pdfjs-dist": [
    "cmaps/LICENSE",
    "iccs/LICENSE",
    "standard_fonts/LICENSE_FOXIT",
    "standard_fonts/LICENSE_LIBERATION",
    "wasm/LICENSE_JBIG2",
    "wasm/LICENSE_OPENJPEG",
    "wasm/LICENSE_PDFJS_JBIG2",
    "wasm/LICENSE_PDFJS_OPENJPEG",
    "wasm/LICENSE_PDFJS_QCMS",
    "wasm/LICENSE_QCMS",
  ],
  "@zxcvbn-ts/language-common": ["THIRD_PARTY_LICENSES.md"],
  "tesseract.js": [
    "dist/tesseract.min.js.LICENSE.txt",
    "dist/worker.min.js.LICENSE.txt",
  ],
  "reflect-metadata": ["CopyrightNotice.txt"],
  tslib: ["CopyrightNotice.txt"],
  jszip: ["lib/license_header.js"],
};

function metricNotices(directory) {
  const metrics = join(directory, "lib");
  const files = readdirSync(metrics)
    .filter(
      (name) =>
        name.endsWith(".compressed.json") &&
        name !== "all-encodings.compressed.json",
    )
    .sort();
  if (files.length !== 14)
    throw new Error("Les métriques Adobe PDF Core 14 ont changé.");
  const credits = files.map((name) => {
    const data = Buffer.from(JSON.parse(read(join(metrics, name))), "base64");
    const font = JSON.parse(
      inflateSync(data, { maxOutputLength: 2 ** 20 }).toString(),
    );
    if (
      name !== font.FontName + ".compressed.json" ||
      !font.Notice?.includes("Adobe")
    )
      throw new Error("Mention Adobe absente ou inattendue dans " + name);
    return font.FontName + "\n" + font.Notice;
  });
  return [
    "Métriques PDF Core 14 converties au format JSON et compressées dans @pdf-lib/standard-fonts.",
    read("third-party/licenses/Adobe-AFM.txt"),
    ...credits,
    "afm — https://github.com/chbrown/afm",
    read("third-party/licenses/afm-MIT.txt"),
    "base64-arraybuffer — https://github.com/niklasvh/base64-arraybuffer",
    read("third-party/licenses/base64-arraybuffer.txt"),
  ].join("\n\n");
}

if (process.argv.includes("--notices") || process.argv.includes("--generate")) {
  let notices =
    "PERITUMIA — NOTICES DE DISTRIBUTION\n\n" +
    read("NOTICE") +
    "\n\n" +
    read("LICENSE") +
    "\n\n" +
    read("THIRD_PARTY_NOTICES.md") +
    "\n\nSQLCipher Community Edition 4.22.0\n" +
    read("third-party/licenses/SQLCipher.txt") +
    "\n\n";
  notices +=
    "BOOTSTRAP OFFICE — mentions conservées dans la source\n" +
    read("server/vendor/office-plugins.js").split("*/")[0] +
    "*/\n\n" +
    read("third-party/licenses/AGPL-3.0.txt") +
    "\n\n";
  let count = 0;
  const metadataOnly = [];
  const credits = new Map();
  for (const entry of packages) {
    if (!existsSync(join(entry.path, "package.json"))) continue; // optional binary for another platform
    const pkg = JSON.parse(read(join(entry.path, "package.json")));
    if (pkg.version !== entry.version)
      throw new Error(
        "Version installée différente du verrou pour " + entry.path,
      );
    const paths = readdirSync(entry.path).filter((name) =>
      /^(licen[sc]e|copying|copyright|notice|ofl)([.-]|$)/i.test(name),
    );
    paths.push(...(nestedNotices[entry.name] ?? []));
    notices += `\n${"=".repeat(72)}\n${entry.name}@${entry.version}\nLicence déclarée : ${entry.declaredLicense || "voir fichier fourni"}\nLicence examinée : ${entry.reviewedLicense}\n`;
    notices +=
      JSON.stringify(
        {
          author: pkg.author,
          contributors: pkg.contributors,
          repository: pkg.repository,
        },
        null,
        2,
      ) + "\n";
    if (
      entry.reviewedLicense === "PSF-2.0" &&
      hash(read(join(entry.path, "LICENSE"))) !==
        "ab745c5061d1dea43a3885e5b4b6befc7e983954954775c5736debeefcdfd89b"
    )
      throw new Error("Licence PSF modifiée dans " + entry.path);
    if (entry.name === "@pdf-lib/standard-fonts")
      notices += "\n" + metricNotices(entry.path) + "\n";
    if (paths.length)
      for (const file of paths) {
        const full = join(entry.path, file);
        // Some packages use a directory of notices rather than a single file.
        const files = (() => {
          try {
            return [{ name: file, text: read(full) }];
          } catch (e) {
            if (e.code !== "EISDIR") throw e;
            return readdirSync(full).map((name) => ({
              name: `${file}/${name}`,
              text: read(join(full, name)),
            }));
          }
        })();
        for (const item of files)
          notices += `\n--- ${item.name} ---\n${item.text}\n`;
      }
    // Fontkit ships its own MIT text alongside third-party attributions.
    if (supplements.packages[entry.name + "@" + entry.version]) {
      const id = entry.name + "@" + entry.version;
      const { files } = supplements.packages[id];
      notices +=
        "Voir les notices complémentaires en annexe : " +
        files.join(", ") +
        "\n";
      for (const file of files) {
        if (!credits.has(file)) credits.set(file, new Set());
        credits.get(file).add(id);
      }
    } else if (!paths.length) {
      // Outside the reviewed Linux targets, refer to the parent package
      // only for its own license and only when its installed version matches.
      const parent = entry.name.startsWith("@esbuild/")
        ? "esbuild"
        : entry.name.startsWith("@napi-rs/canvas-")
          ? "@napi-rs/canvas"
          : entry.name.startsWith("@rolldown/binding-")
            ? "rolldown"
            : undefined;
      if (
        parent &&
        !entry.name.includes("linux-") &&
        packages.some(
          (p) =>
            p.name === parent &&
            p.version === entry.version &&
            existsSync(join(p.path, "package.json")),
        )
      ) {
        notices += `Licence du projet dans la section ${parent}@${entry.version}. La composition de cette variante hors Linux n’a pas été vérifiée.\n`;
        count++;
        continue;
      }
      const readme = readdirSync(entry.path).find((name) =>
        /^readme([.]|$)/i.test(name),
      );
      const content = readme ? read(join(entry.path, readme)) : "";
      const start = content.search(
        /(?:^|\n)#{1,3}\s*(?:License|Copyright)|\(The MIT License\)|The MIT License/i,
      );
      notices +=
        start >= 0
          ? content.slice(start) + "\n"
          : "Aucun fichier de licence autonome dans cette archive npm. Consulter la source amont indiquée et la revue de publication.\n";
      metadataOnly.push(`${entry.name}@${entry.version}`);
    }
    // Pako's root LICENSE covers MIT; its zlib notices live in source headers.
    if (entry.name === "pako" && entry.reviewedLicense.includes("Zlib")) {
      const directory = join(entry.path, "lib/zlib");
      const headers = new Set();
      for (const file of readdirSync(directory).filter((name) =>
        name.endsWith(".js"),
      )) {
        const header = read(join(directory, file)).match(
          /(?:^\/\/[^\n]*\n)+/m,
        )?.[0];
        if (header?.includes("This software is provided")) headers.add(header);
      }
      if (!headers.size) throw new Error("Notices Zlib de pako introuvables.");
      notices +=
        "\n--- Notices Zlib des sources lib/zlib ---\n" +
        [...headers].join("\n");
    }
    count++;
  }
  if (process.argv.includes("--strict") && metadataOnly.length)
    throw new Error("Notices à examiner : " + metadataOnly.join(", "));
  notices += "\nNOTICES COMPLÉMENTAIRES\n";
  for (const [file, ids] of credits) {
    const doc = supplements.documents[file];
    notices += "\n--- " + file + " · " + [...ids].join(", ") + " ---\n";
    notices += doc.source + "\n" + doc.scope + "\n\n" + doc.text + "\n";
  }
  notices +=
    "\nINVENTAIRE DU VERROU (toutes plateformes ; les binaires facultatifs absents ne sont pas distribués dans ce build)\n" +
    inventory;
  writeFileSync("public/third-party-notices.txt", notices);
  console.log(
    `${count} paquets installés, ${credits.size} notices complémentaires. ${metadataOnly.length} sans texte autonome ni complément.` +
      (metadataOnly.length ? " " + metadataOnly.join(", ") : ""),
  );
}
console.log(
  `Inventaire vérifié : ${packages.length} entrées npm, source Office épinglée.`,
);
