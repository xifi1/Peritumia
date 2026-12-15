// Bundle the inputs of this build only. A source tree can also contain
// confidential files, so never discover files to PUBLISH by recursion.
import { createHash } from "node:crypto";
import {
  readFileSync,
  realpathSync,
  lstatSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { join, resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";

export function sourceFile(root, name) {
  if (
    !/^[\w./-]+$/.test(name) ||
    (name !== ".env.server.example" &&
      /(^|\/)(\.{1,2}|\.env[^/]*|node_modules|\.data|\.git|backups|releases)(\/|$)/i.test(
        name,
      )) ||
    /\.(key|pem|ptbackup|sqlite|log|p12|pfx|db)$/i.test(name)
  ) {
    throw new Error("Nom de source interdit : " + name);
  }
  const file = resolve(root, name);
  if (
    relative(root, file).split(sep).join("/") !== name ||
    realpathSync(file) !== file ||
    !lstatSync(file).isFile()
  )
    throw new Error("Source non régulière : " + name);
  if (
    name === ".env.server.example" &&
    createHash("sha256")
      .update(readFileSync(file, "utf8").replaceAll("\r\n", "\n"))
      .digest("hex") !==
      "7cd9cdc741336ec3d09a84518c044843d808111a9597c283ca96596410e64036"
  )
    throw new Error(
      "Le modèle de configuration serveur diffère du fichier public vérifié.",
    );
  return file;
}

export async function bundleSources() {
  const root = realpathSync(".");
  const read = (file) => readFileSync(sourceFile(root, file));
  const names = new Set(
    read("scripts/application-sources.txt").toString().trim().split(/\r?\n/),
  );
  // Detect omissions without adding new material to a publicly served ZIP.
  for (const dir of ["src", "server", "shared", "public", "third-party"]) {
    for (const item of readdirSync(dir, {
      recursive: true,
      withFileTypes: true,
    })) {
      const file = join(item.parentPath, item.name).split(sep).join("/");
      if (
        item.isDirectory() ||
        item.name === ".DS_Store" ||
        file === "public/third-party-notices.txt"
      )
        continue;
      if (!names.has(file))
        throw new Error("Fichier à examiner avant diffusion : " + file);
    }
  }
  const { version } = JSON.parse(read("package.json"));
  if (!/^[a-z0-9.-]+$/i.test(version)) throw new Error("Version incorrecte");
  const zip = new JSZip();
  const base = "peritumia-" + version + "/";
  for (const file of names) {
    zip.file(base + file, read(file), {
      date: new Date("1980-01-01T00:00:00Z"),
      createFolders: false,
      unixPermissions: file.endsWith(".sh") ? 0o100755 : 0o100644,
    });
  }
  const bytes = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    platform: "UNIX",
  });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  writeFileSync("dist/peritumia-sources.zip", bytes);
  writeFileSync(
    "dist/peritumia-sources.zip.sha256",
    sha256 + "  peritumia-sources.zip\n",
  );
  console.log(
    "Sources de l’application",
    version,
    names.size,
    "fichiers",
    sha256,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await bundleSources();
