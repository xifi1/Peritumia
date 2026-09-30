// Runs inside the application image, while the application is stopped.
import { DatabaseSync } from "node:sqlite";
import { createDecipheriv } from "node:crypto";
import {
  createWriteStream,
  readFileSync,
  readdirSync,
  mkdtempSync,
  rmSync,
  copyFileSync,
  chmodSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { pipeline } from "node:stream/promises";

const data = process.env.DATA_DIR || "/data";
const files = ["peritumia.sqlite", "credentials.key"];
function verify(dir) {
  const key = readFileSync(join(dir, "credentials.key"));
  if (key.length !== 32) throw new Error("Clé de chiffrement invalide.");
  const db = new DatabaseSync(join(dir, "peritumia.sqlite"), {
    readOnly: true,
  });
  try {
    if (
      JSON.stringify(db.prepare("PRAGMA integrity_check").all()) !==
      '[{"integrity_check":"ok"}]'
    )
      throw new Error("La base SQLite est endommagée.");
    for (const row of db
      .prepare("SELECT workspace_id,kind,sealed FROM credentials")
      .all()) {
      const [iv, tag, content] = row.sealed
        .split(".")
        .map((v) => Buffer.from(v, "base64"));
      const cipher = createDecipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(`${row.workspace_id}:${row.kind}`));
      cipher.setAuthTag(tag);
      JSON.parse(
        Buffer.concat([cipher.update(content), cipher.final()]).toString(),
      );
    }
  } finally {
    db.close();
  }
}

const action = process.argv[2];
if (action === "backup") {
  verify(data);
  // Exactly these two files, never OCR models, logs or an active editor cache.
  execFileSync("tar", ["-czf", "-", "-C", data, ...files], {
    stdio: ["ignore", "inherit", "inherit"],
  });
} else if (action === "restore") {
  if (readdirSync(data).length)
    throw new Error(
      "Restauration refusée : le volume de données doit être vide.",
    );
  const dir = mkdtempSync(join(tmpdir(), "peritumia-restore-"));
  try {
    const archive = join(dir, "backup.tar.gz");
    await pipeline(process.stdin, createWriteStream(archive, { mode: 0o600 }));
    const names = execFileSync("tar", ["-tzf", archive], {
      encoding: "utf8",
      maxBuffer: 4096,
    })
      .trim()
      .split("\n");
    const entries = execFileSync("tar", ["-tvzf", archive], {
      encoding: "utf8",
      maxBuffer: 4096,
    })
      .trim()
      .split("\n");
    if (
      names.length !== 2 ||
      new Set(names).size !== 2 ||
      names.some((n) => !files.includes(n)) ||
      entries.some((e) => !e.startsWith("-"))
    )
      throw new Error(
        "Archive invalide : seuls la base et son fichier de clé sont acceptés.",
      );
    execFileSync("tar", [
      "-xzf",
      archive,
      "-C",
      dir,
      "--no-same-owner",
      "--no-same-permissions",
    ]);
    verify(dir);
    for (const file of files) {
      copyFileSync(join(dir, file), join(data, file));
      chmodSync(join(data, file), 0o600);
    }
    console.log(
      "Base restaurée ; intégrité SQLite et déchiffrement des accès vérifiés.",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
} else if (action === "verify") {
  verify(data);
  console.log("Intégrité SQLite et clé vérifiées.");
} else {
  throw new Error("Action attendue : backup, restore ou verify.");
}
