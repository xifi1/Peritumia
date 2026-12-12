import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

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
  "png-js@2.0.0": "MIT",
  "duck@0.1.12": "BSD-2-Clause",
  "expand-template@2.0.3": "MIT",
  "rc@1.2.8": "MIT",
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
    if (!allowed.has(license) && !(license === "MPL-2.0" && value.dev))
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

if (process.argv.includes("--notices") || process.argv.includes("--generate")) {
  let notices =
    "PERITUMIA — NOTICES DE DISTRIBUTION\n\n" +
    read("NOTICE") +
    "\n\n" +
    read("LICENSE") +
    "\n\n" +
    read("THIRD_PARTY_NOTICES.md") +
    "\n\nSQLCipher Community Edition 4.21.0\n" +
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
  for (const entry of packages) {
    if (!existsSync(join(entry.path, "package.json"))) continue; // optional binary for another platform
    const pkg = JSON.parse(read(join(entry.path, "package.json")));
    const paths = readdirSync(entry.path).filter((name) =>
      /^(licen[sc]e|copying|copyright|notice|ofl)([.-]|$)/i.test(name),
    );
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
    else {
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
  notices +=
    "\nINVENTAIRE DU VERROU (toutes plateformes ; les binaires facultatifs absents ne sont pas distribués dans ce build)\n" +
    inventory;
  writeFileSync("public/third-party-notices.txt", notices);
  console.log(
    `${count} paquets installés inclus dans les notices ; ${metadataOnly.length} sans fichier autonome : ${metadataOnly.join(", ")}`,
  );
}
console.log(
  `Inventaire vérifié : ${packages.length} entrées npm, source Office épinglée.`,
);
