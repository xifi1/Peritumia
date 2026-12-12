import { PublicError } from "./public-error";
import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import {
  legiExportDate,
  type LegiArticle,
  type LegiStatus,
  type LegiSummary,
} from "../shared/legi";
export const legiDbPath = () =>
  resolve(
    process.env.LEGI_INDEX_PATH ||
      resolve(process.env.DATA_DIR || ".data", "legi.sqlite"),
  );
export const legiId = z.string().regex(/^LEGIARTI\d{12}$/);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  });
export const searchSchema = z.object({
  query: z.string().trim().max(300).default(""),
  textId: z
    .string()
    .regex(/^(LEGI|JORF)TEXT\d{12}$/)
    .optional(),
  state: z.enum(["all", "VIGUEUR", "ABROGE", "MODIFIE"]).default("all"),
  at: date.optional(),
  nature: z.enum(["all", "CODE", "TNC"]).default("all"),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export function createLegiSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE texts(id TEXT PRIMARY KEY, title TEXT NOT NULL, nature TEXT NOT NULL, state TEXT NOT NULL);
    CREATE TABLE articles(id TEXT PRIMARY KEY, textId TEXT NOT NULL, title TEXT NOT NULL, num TEXT NOT NULL, numberKey TEXT NOT NULL, nature TEXT NOT NULL, state TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, content TEXT NOT NULL, detail TEXT NOT NULL);
    CREATE INDEX articles_text ON articles(textId,num,start);
    CREATE INDEX articles_number ON articles(numberKey);
    CREATE INDEX articles_dates ON articles(start,end);
    CREATE INDEX articles_nature ON articles(nature,textId,num,start DESC);
    CREATE INDEX articles_state ON articles(state,textId,num,start DESC);
    CREATE VIRTUAL TABLE article_search USING fts5(title, num, content, content='articles', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
  `);
}
export const numberKey = (s: string) =>
  s
    .replace(/^article\s+/i, "")
    .replace(/[.\s]/g, "")
    .toUpperCase();
export class LegiIndex {
  constructor(public db: DatabaseSync) {}
  status(): LegiStatus {
    const meta = Object.fromEntries(
      this.db
        .prepare("SELECT key,value FROM meta")
        .all()
        .map((r) => [String(r.key), String(r.value)]),
    );
    return {
      ready: meta.complete === "true",
      articles: Number(meta.articles || 0),
      texts: Number(meta.texts || 0),
      indexedAt: meta.indexedAt,
      exportDate: meta.exportDate || legiExportDate,
    };
  }
  search(input: unknown) {
    const q = searchSchema.parse(input);
    const where: string[] = [],
      args: (string | number)[] = [];
    let join = "",
      order = "a.textId,a.num,a.start DESC";
    if (q.query) {
      if (/^(?:article\s+)?(?:[LRD][.\s]*)?\d[\d\w.\s-]*$/i.test(q.query)) {
        where.push("a.numberKey=?");
        args.push(numberKey(q.query));
      } else if (/^LEGIARTI\d{12}$/.test(q.query)) {
        where.push("a.id=?");
        args.push(q.query);
      } else {
        const tokens = q.query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 20) || [];
        if (!tokens.length)
          return { items: [], hasMore: false, offset: q.offset };
        join = "JOIN article_search ON article_search.rowid=a.rowid";
        where.push("article_search MATCH ?");
        args.push(tokens.map((v) => `"${v}"`).join(" AND "));
        order = "rank";
      }
    }
    if (q.textId) {
      where.push("a.textId=?");
      args.push(q.textId);
    }
    if (q.nature !== "all") {
      where.push(q.nature === "CODE" ? "a.nature='CODE'" : "a.nature!='CODE'");
    }
    if (q.state !== "all") {
      where.push("a.state=?");
      args.push(q.state);
    }
    if (q.at) {
      where.push("a.start<=? AND a.end>? AND a.state NOT LIKE '%MORT_NE%'");
      args.push(q.at, q.at);
    }
    // Browsing needs ordered LIMIT scans. A broad date range must not trigger
    // a sort of every historical article before the first page can be returned.
    const browseIndex = !q.query
      ? q.textId
        ? "articles_text"
        : q.nature === "CODE"
          ? "articles_nature"
          : q.state !== "all"
            ? "articles_state"
            : "articles_text"
      : undefined;
    const rows = this.db
      .prepare(
        `SELECT a.id,a.textId,a.title,a.num,a.nature,a.state,a.start,a.end,substr(a.content,1,320) excerpt FROM articles a ${browseIndex ? `INDEXED BY ${browseIndex}` : ""} ${join} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${order} LIMIT ? OFFSET ?`,
      )
      .all(...args, q.limit + 1, q.offset);
    const exportDate = this.status().exportDate;
    return {
      items: rows.slice(0, q.limit).map((r) => ({
        ...r,
        exportDate,
        url: `https://www.legifrance.gouv.fr/${r.nature === "CODE" ? "codes" : "loda"}/article_lc/${r.id}`,
      })) as LegiSummary[],
      hasMore: rows.length > q.limit,
      offset: q.offset,
    };
  }
  article(id: string): LegiArticle {
    legiId.parse(id);
    const row = this.db
      .prepare("SELECT detail FROM articles WHERE id=?")
      .get(id);
    if (!row)
      throw new PublicError(
        "Cette version n’est pas disponible dans le corpus indexé.",
        404,
      );
    return {
      ...JSON.parse(String(row.detail)),
      exportDate: this.status().exportDate,
    };
  }
  texts(query = "", offset = 0) {
    const pattern = `%${query.replace(/[!%_]/g, "!$&")}%`;
    const rows = this.db
      .prepare(
        "SELECT * FROM texts WHERE title LIKE ? ESCAPE '!' ORDER BY CASE WHEN nature='CODE' THEN 0 ELSE 1 END,title,id LIMIT 51 OFFSET ?",
      )
      .all(pattern, offset);
    return { items: rows.slice(0, 50), hasMore: rows.length > 50, offset };
  }
}
let cached: { signature: string; index: LegiIndex } | undefined;
export function localLegi(): LegiIndex | undefined {
  const path = legiDbPath();
  if (!existsSync(path)) return;
  const stat = statSync(path),
    signature = `${path}:${stat.ino}:${stat.mtimeMs}`;
  if (cached?.signature !== signature) {
    cached?.index.db.close();
    const db = new DatabaseSync(path, { readOnly: true });
    db.exec("PRAGMA query_only=ON; PRAGMA cache_size=-16000");
    cached = { signature, index: new LegiIndex(db) };
  }
  return cached.index;
}
export function requireLegi() {
  const index = localLegi();
  if (!index?.status().ready)
    throw new PublicError(
      "Le corpus LEGI n’est pas encore indexé. Lancez npm run legi:import sur le serveur.",
      503,
    );
  return index;
}
export function legiStatus(): LegiStatus {
  const status = localLegi()?.status() || {
    ready: false,
    exportDate: legiExportDate,
  };
  try {
    status.progress = JSON.parse(
      readFileSync(`${legiDbPath()}.progress.json`, "utf8"),
    );
  } catch {}
  return status;
}
