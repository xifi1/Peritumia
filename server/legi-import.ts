import "dotenv/config";
import { z } from "zod";
import { legiExportDate } from "../shared/legi";
import { compareLegiImport } from "./legi-changes";
import type { DatabaseSync } from "node:sqlite";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  createLegiSchema,
  LegiIndex,
  legiDbPath,
  numberKey,
  openLegiDatabase,
} from "./legi-index";
import { parseLegiText, parseLegiXml } from "./legi-xml";

export async function importLegi(
  root: string,
  destination: string,
  report = console.log,
  exportDate = process.env.LEGI_EXPORT_DATE || legiExportDate,
) {
  z.iso.date().parse(exportDate);
  if (!existsSync(root)) throw new Error("Répertoire LEGI introuvable.");
  mkdirSync(dirname(destination), { recursive: true });
  const lock = `${destination}.lock`;
  try {
    const fd = openSync(lock, "wx", 0o600);
    writeFileSync(fd, String(process.pid));
    closeSync(fd);
  } catch {
    throw new Error(
      `Une indexation est déjà verrouillée (${lock}). Vérifiez le processus avant de supprimer un verrou abandonné.`,
    );
  }
  // Check under the same lock as publication. Leave any resumable build and its
  // progress report intact when an operator accidentally selects an older export.
  try {
    if (existsSync(destination)) {
      const current = openLegiDatabase(destination, "read");
      try {
        const publishedDate = new LegiIndex(current).status().exportDate;
        if (exportDate < publishedDate)
          throw new Error(
            `L’export du ${exportDate} est antérieur à celui de l’index en service (${publishedDate}). Choisissez un LEGI_INDEX_PATH distinct pour consulter cette archive.`,
          );
      } finally {
        current.close();
      }
    }
  } catch (error) {
    rmSync(lock, { force: true });
    throw error;
  }
  const temp = `${destination}.building`,
    progressPath = `${destination}.progress.json`;
  let db: DatabaseSync | undefined;
  const progress = {
    phase: "Indexation des articles",
    articles: 0,
    texts: 0,
    errors: 0,
  };
  const started = Date.now();
  function update() {
    writeFileSync(progressPath, JSON.stringify(progress));
    report(
      `${progress.phase} : ${progress.articles} articles, ${progress.texts} textes, ${progress.errors} erreurs (${Math.round((Date.now() - started) / 1000)} s)`,
    );
  }
  try {
    const resume = process.env.LEGI_RESUME === "1" && existsSync(temp);
    if (!resume) rmSync(temp, { force: true });
    db = openLegiDatabase(temp, "build");
    db.exec(
      "PRAGMA journal_mode=DELETE; PRAGMA synchronous=OFF; PRAGMA cache_size=-64000",
    );
    if (!resume) {
      createLegiSchema(db);
      db.prepare("INSERT INTO meta VALUES('root',?)").run(resolve(root));
      db.prepare("INSERT INTO meta VALUES('exportDate',?)").run(exportDate);
    } else if (
      db.prepare("SELECT value FROM meta WHERE key='root'").get()?.value !==
        resolve(root) ||
      (db.prepare("SELECT value FROM meta WHERE key='exportDate'").get()
        ?.value ?? legiExportDate) !== exportDate
    ) {
      throw new Error(
        "La reprise exige le même répertoire et la même date d’export.",
      );
    }
    if (resume && db.prepare("PRAGMA quick_check").get()!.quick_check !== "ok")
      throw new Error(
        "Index interrompu endommagé : relancer sans LEGI_RESUME.",
      );
    progress.articles = Number(
      db.prepare("SELECT count(*) n FROM articles").get()!.n,
    );
    const insert = db.prepare(
      "INSERT OR IGNORE INTO articles VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    );
    const text = db.prepare("INSERT OR IGNORE INTO texts VALUES(?,?,?,?)");
    const textVersion = db.prepare(
      "INSERT OR REPLACE INTO texts VALUES(?,?,?,?)",
    );
    const known = db.prepare("SELECT 1 FROM articles WHERE id=?");
    db.exec("BEGIN");
    let visited = 0;
    const stack = [{ path: root, directory: true }];
    update();
    // A bounded pool overlaps filesystem reads, while all SQLite writes stay on
    // this thread. LIFO traversal limits queued paths and keeps neighbouring XML close.
    await new Promise<void>((resolveWalk, rejectWalk) => {
      let active = 0;
      let failure: unknown;
      async function processPath(item: { path: string; directory: boolean }) {
        if (item.directory) {
          const entries = await readdir(item.path, { withFileTypes: true });
          for (const entry of entries) {
            const path = join(item.path, entry.name);
            if (
              entry.isDirectory() &&
              !["eli", "section_ta", "struct"].includes(entry.name)
            )
              stack.push({ path, directory: true });
            else if (
              entry.isFile() &&
              entry.name.endsWith(".xml") &&
              (entry.name.startsWith("LEGIARTI") ||
                item.path.endsWith("/texte/version"))
            )
              stack.push({ path, directory: false });
          }
          return;
        }
        const name = item.path.split("/").at(-1)!;
        if (
          resume &&
          name.startsWith("LEGIARTI") &&
          known.get(name.slice(0, -4))
        )
          return;
        try {
          const xml = await readFile(item.path, "utf8");
          if (name.startsWith("LEGIARTI")) {
            const a = parseLegiXml(xml);
            if (!a) throw new Error("Identifiant d’article invalide");
            progress.articles += Number(
              insert.run(
                a.id,
                a.textId,
                a.title,
                a.num,
                numberKey(a.num),
                a.nature,
                a.state,
                a.start,
                a.end,
                a.content,
                JSON.stringify(a),
              ).changes,
            );
            text.run(a.textId, a.title, a.nature, "");
          } else {
            const t = parseLegiText(xml);
            if (!t) throw new Error("Métadonnées du texte invalides");
            textVersion.run(t.id, t.title, t.nature, t.state);
          }
        } catch (e) {
          progress.errors++;
          if (progress.errors <= 10)
            report(`${item.path}: ${(e as Error).message}`);
        }
        visited++;
        if (visited % 10000 === 0) {
          db!.exec("COMMIT; BEGIN");
          progress.texts = Number(
            db!.prepare("SELECT count(*) n FROM texts").get()!.n,
          );
          update();
        }
      }
      function pump() {
        while (!failure && active < 16 && stack.length) {
          active++;
          void processPath(stack.pop()!)
            .catch((e) => {
              failure = e;
            })
            .finally(() => {
              active--;
              if (!active && (failure || !stack.length)) {
                if (failure) rejectWalk(failure);
                else resolveWalk();
              } else pump();
            });
        }
      }
      pump();
    });
    db.exec("COMMIT");
    if (progress.errors)
      throw new Error(
        `${progress.errors} fichiers invalides : l’ancien index est conservé.`,
      );
    if (!progress.articles)
      throw new Error("Aucun article trouvé : l’ancien index est conservé.");
    progress.phase = "Construction de la recherche plein texte";
    update();
    db.exec("INSERT INTO article_search(article_search) VALUES('rebuild')");
    progress.texts = Number(
      db.prepare("SELECT count(*) n FROM texts").get()!.n,
    );
    progress.phase = "Comparaison des versions avec le précédent corpus";
    update();
    compareLegiImport(db, destination, exportDate);
    const meta = db.prepare("INSERT OR REPLACE INTO meta VALUES(?,?)");
    for (const [key, value] of Object.entries({
      complete: "true",
      exportDate,
      articles: String(progress.articles),
      texts: String(progress.texts),
      indexedAt: new Date().toISOString(),
    }))
      meta.run(key, value);
    db.exec("ANALYZE; PRAGMA optimize");
    // quick_check alone does not compare the FTS5 index with its external
    // content. rank=1 verifies each article before the atomic replacement.
    progress.phase = "Vérification de la recherche plein texte";
    update();
    try {
      db.exec(
        "INSERT INTO article_search(article_search,rank) VALUES('integrity-check',1)",
      );
    } catch (cause) {
      throw new Error(
        "Échec de la vérification FTS5 de l’index temporaire. L’index en service reste inchangé.",
        { cause },
      );
    }
    if (db.prepare("PRAGMA quick_check").get()!.quick_check !== "ok")
      throw new Error("Échec du contrôle de l’index.");
    db.close();
    db = undefined;
    renameSync(temp, destination);
    rmSync(progressPath, { force: true });
    progress.phase = "Index prêt";
    report(
      `${progress.articles} articles et ${progress.texts} textes indexés en ${Math.round((Date.now() - started) / 1000)} s.`,
    );
    return progress;
  } catch (e) {
    progress.phase = "Échec de l’indexation — consulter le journal du serveur";
    update();
    throw e;
  } finally {
    db?.close();
    rmSync(lock, { force: true });
    rmSync(temp, { force: true });
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const root = resolve(process.env.LEGI_ROOT || "legi");
  if (root !== resolve("legi") && !process.env.LEGI_EXPORT_DATE) {
    console.error(
      "Indiquez LEGI_EXPORT_DATE (AAAA-MM-JJ), date de publication du corpus fourni dans LEGI_ROOT.",
    );
    process.exitCode = 1;
  } else {
    importLegi(root, legiDbPath()).catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
  }
}
