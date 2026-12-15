import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { currentAccess, runWithAccess, type Access } from "./access";
import { db, get, allowedMember } from "./store";
import { auditMatter } from "./matter-policy";
import type { Matter } from "../src/types";
import { matterCompanies } from "./matter-companies";
import { searchCompanies } from "./company-search";
import { changeBodacc } from "./bodacc";
import { judilibreWatchView, updateJudilibreWatch } from "./judilibre-watch";
import { describeWatch } from "../shared/judilibre-watch";
import {
  credentialRevision,
  openlegiReviewDestination,
  workspaceOpenlegi,
} from "./credentials";
import { inpiSource, inpiStatus } from "./inpi-source";
import { codes } from "../shared/citation-audit";
import type { AlertOption, ResearchAlerts } from "../shared/research";

// Recurring jobs carry no browser session or API secret. The actor must retain
// write access and the exact destination and criteria confirmed at opt-in.
db.exec(`CREATE TABLE IF NOT EXISTS research_schedules(
 id TEXT PRIMARY KEY,mid TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 company TEXT REFERENCES matter_companies(id) ON DELETE CASCADE,
 workspace TEXT NOT NULL,actor TEXT NOT NULL,source TEXT NOT NULL,label TEXT NOT NULL,
 fingerprint TEXT NOT NULL,days INTEGER NOT NULL,due INTEGER NOT NULL,last INTEGER,
 digest TEXT NOT NULL DEFAULT '',error TEXT NOT NULL DEFAULT '',state TEXT NOT NULL DEFAULT 'active',
 UNIQUE(mid,source));
 CREATE INDEX IF NOT EXISTS research_due ON research_schedules(state,due);
 CREATE TABLE IF NOT EXISTS research_alerts(
 id TEXT PRIMARY KEY,mid TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 company TEXT REFERENCES matter_companies(id) ON DELETE CASCADE,
 at INTEGER NOT NULL,label TEXT NOT NULL,message TEXT NOT NULL,assigned TEXT NOT NULL,
 handled INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS research_alert_list ON research_alerts(mid,handled,at);`);
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const fail = (msg: string, status = 409) => new PublicError(msg, status);
function matter(mid: string, write = false) {
  currentAccess(write);
  const m = get<Matter & { ownerId: string }>("matters", z.uuid().parse(mid));
  if (!m) throw fail("Dossier introuvable.", 404);
  return m;
}
function members(mid: string) {
  const m = matter(mid);
  return (
    db
      .prepare(
        `SELECT u.id,u.name FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND m.role IN ('editor','admin') AND (? OR u.id=?) ORDER BY u.name`,
      )
      .all(
        currentAccess().workspaceId,
        Number(m.visibility === "team"),
        m.ownerId,
      ) as ResearchAlerts["members"]
  ).filter((p) => allowedMember(mid, p.id));
}
type Plan = AlertOption & {
  company?: string;
  run: (digest: string) => Promise<{ digest?: string; message: string }>;
};
const article = z.strictObject({
  code: z.enum(codes),
  number: z.string().regex(/^[LRD]?\d{1,8}(?:-\d{1,8}){0,5}$/),
});
function options(mid: string, ref?: z.infer<typeof article>): Plan[] {
  const plans: Plan[] = [];
  function add(
    key: string,
    label: string,
    detail: string,
    rev: unknown,
    run: Plan["run"],
    company?: string,
  ) {
    plans.push({
      key,
      label,
      detail,
      run,
      company,
      fingerprint: hash([key, label, detail, rev, company]),
    });
  }
  const view = judilibreWatchView(mid);
  for (const watch of view.watches) {
    if (!view.configured || watch.archived) continue;
    add(
      "j:" + watch.id,
      "Judilibre · " + watch.title,
      describeWatch(watch.criteria) +
        " · " +
        view.environment +
        " · 20 premières décisions",
      [watch.criteria, credentialRevision("judilibre")],
      async () => {
        const v = await updateJudilibreWatch(mid, {
          id: watch.id,
          expected: watch.revision,
          action: "run",
          environment: view.environment,
          criteria: watch.criteria,
          consent: true,
          page: 0,
        });
        const r = v.watches.find((w) => w.id === watch.id)!.latest!;
        return {
          message: r.added
            ? r.added +
              " nouveauté(s) dans la veille Judilibre" +
              (r.hasMore ? " · résultats partiels" : "")
            : "",
        };
      },
    );
  }
  const inpi = inpiStatus();
  for (const c of matterCompanies(mid)) {
    const publicId = "SIREN " + c.siren;
    add(
      "b:" + c.id,
      "BODACC · " + c.name,
      publicId + " · 20 premières annonces, toutes familles",
      null,
      async () => {
        const r = (
          await changeBodacc(mid, c.siren, {
            action: "check",
            consent: true,
            page: 0,
            companyId: c.id,
            filters: {},
          })
        ).selected!;
        return {
          message:
            r.added + r.changed
              ? r.added +
                " nouvelle(s) annonce(s) et " +
                r.changed +
                " modification(s)" +
                (r.hasMore ? " · résultats partiels" : "")
              : "",
        };
      },
      c.id,
    );
    add(
      "e:" + c.id,
      "Annuaire · " + c.name,
      publicId + " · état administratif, siège et dénomination",
      null,
      async (old) => {
        const h = (await searchCompanies({ query: c.siren })).results.find(
          (t) => t.siren === c.siren,
        );
        if (!h) throw fail("Fiche absente.", 502);
        const digest = hash([h.name, h.status, h.headOffice]);
        return {
          digest,
          message:
            (old || hash([c.name, c.status, c.headOffice])) !== digest
              ? "Fiche modifiée. Vérifiez le siège, la dénomination et l’état administratif."
              : "",
        };
      },
      c.id,
    );
    if (inpi.configured)
      add(
        "i:" + c.id,
        "INPI · " + c.name,
        publicId +
          " · " +
          inpi.environment +
          " · références publiques des actes et comptes",
        credentialRevision("inpi"),
        async (old) => {
          const docs = await inpiSource(inpi.environment, () => {
            matter(mid, true);
          }).documents(c.siren);
          const digest = hash(
            docs
              .map((x) =>
                JSON.stringify([x.id, x.kind, x.date, x.updatedAt, x.title]),
              )
              .sort(),
          );
          return {
            digest,
            message:
              old && old !== digest
                ? "Liste publique modifiée. Vérifiez les ajouts, changements ou retraits dans Documents INPI."
                : "",
          };
        },
        c.id,
      );
  }
  if (ref) {
    const connection = openlegiReviewDestination();
    if (connection)
      add(
        "o:" + ref.code + ":" + ref.number,
        "Openlegi · " + ref.code + " · " + ref.number,
        connection.origin + " · recherche du numéro dans ce code",
        connection.revision,
        async (old) => {
          const client = await workspaceOpenlegi();
          if (!client) throw fail("Connexion indisponible.");
          const assertCurrent = () => {
            matter(mid, true);
            if (connection.revision !== credentialRevision("openlegi"))
              throw fail("Connexion modifiée.");
          };
          assertCurrent();
          const result = await client.callTool(
            "rechercher_code",
            { search: ref.number, code_name: ref.code, page_size: 5 },
            assertCurrent,
          );
          const digest = hash(result);
          return {
            digest,
            message:
              old && digest !== old
                ? "La réponse d’Openlegi a changé. Vérifiez la version et la date d’application de l’article."
                : "",
          };
        },
      );
  }
  return plans;
}
function parseArticle(key: string) {
  if (!key.startsWith("o:")) return;
  const [_, code, number] = key.split(":");
  return article.parse({ code, number });
}
export function alertList(mid?: string) {
  const a = currentAccess();
  if (mid) matter(mid);
  const rows = db
    .prepare(
      `SELECT a.id,a.mid matterId,a.at,a.label,a.message,a.assigned,a.handled,coalesce(u.name,'Ancien membre') assignee
 FROM research_alerts a JOIN records r ON r.id=a.mid LEFT JOIN users u ON u.id=a.assigned
 WHERE r.workspace_id=? AND (${mid ? "a.mid=?" : "a.handled=0"}) ORDER BY a.handled,a.at DESC`,
    )
    .all(a.workspaceId, ...(mid ? [mid] : []));
  const names = new Map<string, string | undefined>();
  const result: ResearchAlerts["alerts"] = [];
  for (const a of rows) {
    const id = String(a.matterId);
    if (!names.has(id)) names.set(id, get<Matter>("matters", id)?.title);
    const name = names.get(id);
    if (!name) continue;
    result.push({
      id: String(a.id),
      matterId: id,
      matter: name,
      label: String(a.label),
      at: Number(a.at),
      message: String(a.message),
      read: !!a.handled,
      assigned: String(a.assigned),
      assignee: String(a.assignee),
    });
    if (a.handled && result.length >= 100) break;
  }
  return result;
}
export function researchAlerts(
  mid: string,
  ref?: z.infer<typeof article>,
): ResearchAlerts {
  const m = matter(mid);
  const writable = currentAccess().role !== "reader";
  const schedules = db
    .prepare(
      "SELECT id,source AS key,label,days,due AS next,last,error,state FROM research_schedules WHERE mid=? ORDER BY label",
    )
    .all(mid) as ResearchAlerts["schedules"];
  return {
    writable,
    options:
      writable && !m.closedAt
        ? options(mid, ref).map(({ run, company, ...option }) => option)
        : [],
    members: writable ? members(mid) : [],
    schedules,
    alerts: alertList(mid),
  };
}
const change = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("subscribe"),
    key: z.string().max(200),
    fingerprint: z.string(),
    consent: z.literal(true),
    days: z.union([z.literal(1), z.literal(7)]),
  }),
  z.strictObject({ action: z.literal("remove"), id: z.uuid() }),
  z.strictObject({
    action: z.literal("read"),
    id: z.uuid(),
    read: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("assign"),
    id: z.uuid(),
    assigned: z.string().max(128),
  }),
]);
export function changeSchedule(mid: string, input: unknown) {
  const m = matter(mid, true),
    a = currentAccess();
  const c = change.parse(input);
  if (c.action === "subscribe") {
    if (m.closedAt) throw fail("Ce dossier est clos.");
    const plan = options(mid, parseArticle(c.key)).find(
      (p) => p.key === c.key && p.fingerprint === c.fingerprint,
    );
    if (!plan) throw fail("Critères ou accès modifiés. Actualisez la liste.");
    if (
      Number(
        db
          .prepare("SELECT count(*) n FROM research_schedules WHERE mid=?")
          .get(mid)!.n,
      ) >= 30
    )
      throw fail("Limite de 30 programmations par dossier.");
    if (
      !db
        .prepare(
          "INSERT INTO research_schedules(id,mid,company,workspace,actor,source,label,fingerprint,days,due) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        )
        .run(
          randomUUID(),
          mid,
          plan.company ?? null,
          a.workspaceId,
          a.userId,
          c.key,
          plan.label,
          plan.fingerprint,
          c.days,
          Date.now(),
        ).changes
    )
      throw fail("Cette programmation existe déjà.");
  } else if (c.action === "remove") {
    if (
      !db
        .prepare("DELETE FROM research_schedules WHERE mid=? AND id=?")
        .run(mid, c.id).changes
    )
      throw fail("Programmation déjà supprimée.");
  } else if (c.action === "read") {
    if (
      !db
        .prepare("UPDATE research_alerts SET handled=? WHERE mid=? AND id=?")
        .run(Number(c.read), mid, c.id).changes
    )
      throw fail("Alerte introuvable.");
  } else {
    if (!members(mid).some((m) => m.id === c.assigned))
      throw fail("Responsable indisponible.");
    if (
      !db
        .prepare(
          "UPDATE research_alerts SET assigned=?,handled=0 WHERE mid=? AND id=?",
        )
        .run(c.assigned, mid, c.id).changes
    )
      throw fail("Alerte introuvable.");
  }
  auditMatter(
    mid,
    {
      subscribe: "Programmation explicite d’une veille",
      remove: "Arrêt d’une veille programmée",
      read: "Traitement d’une alerte",
      assign: "Attribution d’une alerte",
    }[c.action],
  );
  return researchAlerts(mid);
}
const day = 86_400_000;
let busy = false;
export async function researchTick(now = Date.now()) {
  if (busy) return;
  busy = true;
  try {
    // One remote request chain at a time. Never reuse an expired or revoked login.
    const due = db
      .prepare(
        "SELECT * FROM research_schedules WHERE state='active' AND due<=? ORDER BY due LIMIT 6",
      )
      .all(now);
    for (const row of due) {
      const id = String(row.id),
        mid = String(row.mid),
        userId = String(row.actor),
        workspaceId = String(row.workspace);
      if (
        !db
          .prepare(
            "UPDATE research_schedules SET due=? WHERE id=? AND due=? AND state='active'",
          )
          .run(now + 600_000, id, Number(row.due)).changes
      )
        continue;
      const member =
        db.prepare(`SELECT m.role FROM memberships m JOIN research_schedules s ON s.actor=m.user_id AND s.workspace=m.workspace_id
 JOIN records r ON r.id=s.mid WHERE s.id=? AND s.state='active' AND json_extract(r.data,'$.closedAt') IS NULL AND m.role IN ('editor','admin')`);
      const role = member.get(id)?.role;
      const session: Access = {
        userId,
        workspaceId,
        role: role as Access["role"],
        sessionId: "schedule-" + id,
        validate: () => !!role && member.get(id)?.role === role,
      };
      const key = String(row.source);
      const currentPlan = () => {
        matter(mid, true);
        return options(mid, parseArticle(key)).find(
          (p) => p.key === key && p.fingerprint === row.fingerprint,
        );
      };
      try {
        await runWithAccess(session, async () => {
          const plan = currentPlan();
          if (!plan) throw fail("Consentement à renouveler.");
          const result = await plan.run(String(row.digest));
          if (!currentPlan()) throw fail("Source modifiée.");
          db.exec("BEGIN IMMEDIATE");
          try {
            if (result.message)
              db.prepare(
                "INSERT INTO research_alerts VALUES(?,?,?,?,?,?,?,0)",
              ).run(
                randomUUID(),
                mid,
                plan.company ?? null,
                now,
                plan.label,
                result.message,
                userId,
              );
            db.prepare(
              "UPDATE research_schedules SET due=?,last=?,digest=?,error='' WHERE id=?",
            ).run(now + day * Number(row.days), now, result.digest ?? "", id);
            auditMatter(mid, "Passage de la veille programmée");
            db.exec("COMMIT");
          } catch (e) {
            db.exec("ROLLBACK");
            throw e;
          }
        });
      } catch (e) {
        const status = Number((e as { status?: number })?.status ?? 500);
        let pause = [400, 401, 403, 404].includes(status);
        if (status === 409) {
          // A concurrent read changes the watch revision but not the approved query.
          try {
            pause = !runWithAccess(session, currentPlan);
          } catch {
            pause = true;
          }
        }
        const retry = Math.max(
          3600000,
          Math.min(
            day,
            Number((e as { retryAfter?: number }).retryAfter || 0) * 1000,
          ),
        );
        db.prepare(
          "UPDATE research_schedules SET state=?,due=?,error=? WHERE id=? AND state='active'",
        ).run(
          pause ? "paused" : "active",
          now + retry,
          pause
            ? "Suspendue. Vérifiez les droits, la connexion ou les critères puis recréez la programmation."
            : "Consultation incomplète. Nouvelle tentative différée.",
          id,
        );
      }
    }
  } finally {
    busy = false;
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
export function startResearchTimer() {
  // Revocation is durable even if the actor is invited again before the next tick.
  db.exec(`CREATE TRIGGER IF NOT EXISTS research_member_removed AFTER DELETE ON memberships
 BEGIN
 UPDATE research_schedules SET state='paused',error='Membre retiré. Recréez la programmation.' WHERE actor=OLD.user_id AND workspace=OLD.workspace_id;
 END;
 CREATE TRIGGER IF NOT EXISTS research_member_reader AFTER UPDATE OF role ON memberships WHEN NEW.role='reader'
 BEGIN
 UPDATE research_schedules SET state='paused',error='Rédaction indisponible. Recréez la programmation.' WHERE actor=OLD.user_id AND workspace=OLD.workspace_id;
 END;
 CREATE TRIGGER IF NOT EXISTS research_close AFTER UPDATE OF data ON records WHEN NEW.kind='matters' AND json_extract(NEW.data,'$.closedAt') IS NOT NULL
 BEGIN
 UPDATE research_schedules SET state='paused',error='Dossier clos. Recréez la programmation en cas de réouverture.' WHERE mid=NEW.id;
 END;
 CREATE TRIGGER IF NOT EXISTS research_private AFTER UPDATE OF data,owner_id ON records
 WHEN NEW.kind='matters' AND json_extract(NEW.data,'$.visibility') IS NOT 'team'
 BEGIN
 UPDATE research_schedules SET state='paused',error='Dossier privé. Recréez la programmation.' WHERE mid=NEW.id AND actor IS NOT NEW.owner_id;
 END;
 CREATE TRIGGER IF NOT EXISTS research_watch_edit AFTER UPDATE OF archived,criteria,title ON judilibre_watches
 WHEN NEW.archived!=OLD.archived OR NEW.criteria!=OLD.criteria OR NEW.title!=OLD.title
 BEGIN
 UPDATE research_schedules SET state='paused',error='Veille modifiée. Recréez la programmation.' WHERE mid=NEW.matter_id AND source='j:'||NEW.id;
 END;`);
  for (const event of ["INSERT", "UPDATE"]) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS research_members_${event} AFTER ${event} ON matter_policies
 WHEN json_type(NEW.policy,'$.members')='array'
 BEGIN
 UPDATE research_schedules SET state='paused',error='Accès au dossier retiré. Recréez la programmation.'
 WHERE mid=NEW.matter_id AND actor NOT IN (SELECT value FROM json_each(NEW.policy,'$.members'));
 END;`);
  }
  if (!timer) {
    timer = setInterval(() => {
      void researchTick().catch(() =>
        console.warn("Veilles programmées indisponibles."),
      );
    }, 60_000);
    timer.unref();
  }
}
export const alertApi = Router();
alertApi.get("/research/inbox", (_req, res) => res.json(alertList()));
alertApi.get("/:mid/research/alerts", (req, res) =>
  res.json(researchAlerts(req.params.mid)),
);
alertApi.post("/:mid/research/article", (req, res) =>
  res.json(researchAlerts(req.params.mid, article.parse(req.body))),
);
alertApi.post("/:mid/research/alerts", (req, res) =>
  res.json(changeSchedule(req.params.mid, req.body)),
);
