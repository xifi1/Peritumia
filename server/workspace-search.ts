import { Router } from "express";
import { DomUtils, parseDocument } from "htmlparser2";
import { z } from "zod";
import { db, list } from "./store";
import { currentAccess } from "./access";
import { listClauses } from "./clauses";
import { latestPublishedClauses } from "../shared/clauses";
import { searchMemory } from "./cabinet-memory";
import {
  groups,
  rankText,
  searchTerms,
  type SearchGroup,
  type WorkspaceHit,
  type WorkspaceResults,
} from "../shared/workspace-search";
import type { Matter, Piece, Draft, Conversation } from "../src/types";
import type { JudilibreHit } from "../shared/judilibre";
import type { EmailDetails } from "../shared/exhibits";

const input = z.strictObject({
  query: z.string().trim().min(2).max(180),
  kind: z.enum(Object.keys(groups) as SearchGroup[]).optional(),
  related: z.boolean().default(false),
  offset: z.number().int().min(0).max(2000).default(0),
});
export function searchWorkspace(raw: unknown): WorkspaceResults {
  const { role } = currentAccess();
  const { query, kind, related, offset } = input.parse(raw);
  const terms = searchTerms(query, related);
  const wants = (k: SearchGroup) => !kind || k === kind;
  const matters = list<Matter>("matters");
  const accessible = new Map(matters.map((m) => [m.id, m.title]));
  const matches = new Map<string, WorkspaceHit & { score: number }>();
  let budget = 24_000_000;
  let partial = false;
  function add(hit: Omit<WorkspaceHit, "excerpt">, body = "") {
    if (hit.mid && !accessible.has(hit.mid)) return;
    if (budget <= 0) {
      partial = true;
      return;
    }
    const title = hit.title;
    const text = title + " · " + body;
    const checked = text.slice(0, budget);
    if (text.length > budget) partial = true;
    budget -= checked.length;
    const result = rankText(terms, checked, related);
    if (!result) return;
    const score = result.score + (rankText(terms, title, false) ? 6 : 0);
    const key = [hit.kind, hit.mid, hit.id].join("/");
    if ((matches.get(key)?.score ?? 0) >= score) return;
    matches.set(key, {
      ...hit,
      score,
      excerpt: result.excerpt,
      matter: hit.mid ? accessible.get(hit.mid) : undefined,
    });
  }
  if (wants("matter"))
    for (const m of matters)
      add(
        { kind: "matter", id: m.id, mid: m.id, title: m.title },
        [m.reference, m.client, m.docket, m.court, m.contacts, m.area].join(
          " ",
        ),
      );
  if (wants("clause"))
    for (const c of latestPublishedClauses(listClauses()).values())
      add(
        {
          kind: "clause",
          id: c.id,
          title: c.title + " · v" + c.revision,
          detail: c.body,
        },
        [c.family, c.party, c.contract, c.guidance, c.body].join(" "),
      );
  if (wants("memory")) {
    const result = searchMemory(related ? "" : query);
    partial ||= result.more;
    for (const m of result.entries)
      add(
        {
          kind: "memory",
          id: m.draftId,
          version: m.versionId,
          title: m.title,
          detail: m.text,
        },
        m.tags + " " + m.text,
      );
  }
  const ids = JSON.stringify([...accessible.keys()]);
  if (wants("email"))
    for (const row of db
      .prepare(
        `SELECT m.id,m.matter_id,m.name,e.details FROM barreau_messages m
 LEFT JOIN message_email_details e ON m.matter_id=e.matter_id AND m.id=e.message_id
 WHERE m.matter_id IN (SELECT value FROM json_each(?)) ORDER BY m.rowid DESC`,
      )
      .iterate(ids)) {
      const email: EmailDetails | undefined = row.details
        ? JSON.parse(String(row.details))
        : undefined;
      const body = email
        ? [email.sender, email.recipients, email.excerpt].join("\n")
        : "";
      add(
        {
          kind: "email",
          mid: String(row.matter_id),
          id: String(row.id),
          title: String(row.name),
          detail: body,
        },
        body,
      );
      if (budget <= 0) {
        partial = true;
        break;
      }
    }
  if (wants("decision"))
    for (const row of db
      .prepare(
        "SELECT matter_id,data FROM research_sheets WHERE matter_id IN (SELECT value FROM json_each(?))",
      )
      .iterate(ids)) {
      const records = JSON.parse(String(row.data)).rows as {
        hit: JudilibreHit;
        cells: Record<string, { value?: string }>;
      }[];
      for (const { hit: d, cells } of records) {
        const detail = [
          d.number,
          d.date,
          d.ecli,
          d.solution,
          d.snippet,
          ...Object.values(cells).map((c) => c.value),
        ]
          .filter(Boolean)
          .join(" · ");
        add(
          {
            kind: "decision",
            id: String(d.environment) + d.id,
            mid: String(row.matter_id),
            title: (d.environment === "sandbox" ? "Essai · " : "") + d.title,
            detail,
            url: d.url,
          },
          detail,
        );
      }
    }
  if (wants("decision"))
    for (const row of db
      .prepare(
        "SELECT matter_id,summary,environment FROM judilibre_watch_items WHERE matter_id IN (SELECT value FROM json_each(?)) ORDER BY last_seen DESC",
      )
      .iterate(ids)) {
      const d: JudilibreHit = JSON.parse(String(row.summary));
      const detail = [d.number, d.date, d.ecli, d.solution, d.snippet]
        .filter(Boolean)
        .join(" · ");
      add(
        {
          kind: "decision",
          id: String(row.environment) + d.id,
          mid: String(row.matter_id),
          title: (row.environment === "sandbox" ? "Essai · " : "") + d.title,
          detail,
          url: d.url,
        },
        detail,
      );
      if (budget <= 0) {
        partial = true;
        break;
      }
    }
  if (wants("draft"))
    for (const d of list<Draft>("drafts")) {
      if (budget <= 0) {
        partial = true;
        break;
      }
      add(
        { kind: "draft", mid: d.matterId, id: d.id, title: d.title },
        DomUtils.innerText(
          parseDocument(d.html.replace(/<\/(p|li|div|h[1-6])>/gi, "$& "))
            .children,
        ),
      );
    }
  if (wants("conversation") && role !== "reader")
    for (const c of list<Conversation>("conversations")) {
      if (budget <= 0) {
        partial = true;
        break;
      }
      add(
        { kind: "conversation", mid: c.matterId, id: c.id, title: c.title },
        c.messages.map((m) => m.content).join(" "),
      );
    }
  if (wants("piece"))
    for (const p of list<Piece>("pieces")) {
      if (budget <= 0) {
        partial = true;
        break;
      }
      for (const page of p.pages.length ? p.pages : [{ number: 1, text: "" }]) {
        add(
          {
            kind: "piece",
            mid: p.matterId,
            id: p.id,
            title: p.label || p.name,
            page: page.number,
          },
          (p.label ? p.name + " " : "") + page.text,
        );
        if (budget <= 0) {
          partial = true;
          break;
        }
      }
    }
  return {
    total: matches.size,
    partial,
    hits: [...matches.values()]
      .sort((a, b) => b.score - a.score)
      .slice(offset, offset + 30)
      .map(({ score, ...hit }) => hit),
  };
}
export const workspaceSearchApi = Router();
workspaceSearchApi.post("/search", (req, res) =>
  res.json(searchWorkspace(req.body)),
);
