import { useInputDraft, useResumeInput } from "./inputDrafts";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  ArrowClockwise,
  DownloadSimple,
  ShieldCheck,
} from "@phosphor-icons/react";
import { api } from "./api";
import { Busy, useFocusReturn } from "./components";
import { downloadBlob } from "./download";
import { controls } from "../shared/controls";
import { providerNames, providerIds } from "../shared/providers";
import {
  checks,
  labels,
  type Assessment,
  type Center,
  type ControlStatus,
} from "../shared/security-center";
import AccountSecurity from "./AccountSecurity";
import SecuritySettings from "./SecuritySettings";
import "./security-center.css";

const sections = [
  "Vue d’ensemble",
  "Accès et appareils",
  "Journal",
  "IA et incidents",
  "Contrôles",
] as const;
type Section = (typeof sections)[number];
// A response can arrive after the administrator has moved to another control.
function focusResult(result: HTMLParagraphElement | null) {
  if (document.activeElement === document.body) result?.focus();
}
const when = (date?: string) =>
  date
    ? new Date(date).toLocaleString("fr-FR", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Aucune preuve";
const freshness = {
  stale: "En retard",
  failure: "Échec de maintenance",
  unknown: "À vérifier",
  recent: "Récente",
};
function Recovery({
  center: c,
  destination,
}: {
  center: Center;
  destination: Ref<HTMLHeadingElement>;
}) {
  const b = c.backup,
    d = c.documents;
  return (
    <section className="settings-panel security-panel">
      <h2 tabIndex={-1} ref={destination}>
        Continuité du cabinet
      </h2>
      <dl className="security-facts">
        <div>
          <dt>Dernière sauvegarde</dt>
          <dd>{when(b.lastBackupAt)}</dd>
        </div>
        <div>
          <dt>Dernier contrôle</dt>
          <dd>{when(b.lastVerifiedAt)}</dd>
        </div>
        <div>
          <dt>Dernière restauration</dt>
          <dd>{when(b.lastRestoreAt)}</dd>
        </div>
        {b.lastFailureAt && (
          <div>
            <dt>Dernier échec</dt>
            <dd>{when(b.lastFailureAt)}</dd>
          </div>
        )}
        <div>
          <dt>Contrôle des pièces</dt>
          <dd>
            {
              (
                {
                  required: "Obligatoire",
                  enabled: "Activé",
                  disabled: "Inactif en local",
                  unconfigured: "Configuration manquante",
                } as Record<string, string>
              )[d.scanner]
            }{" "}
            ·{" "}
            {d.worker === "isolated"
              ? "service isolé configuré"
              : d.worker === "local"
                ? "traitement local"
                : "service non configuré"}
          </dd>
        </div>
        {d.lastCheck && (
          <div>
            <dt>Dernière analyse depuis le démarrage</dt>
            <dd>
              {when(new Date(d.lastCheck).toISOString())} ·{" "}
              {d.lastResult === "clean"
                ? "Acceptée"
                : d.lastResult === "blocked"
                  ? "Refusée"
                  : "Indisponible"}
            </dd>
          </div>
        )}
        <div>
          <dt>Politique du navigateur</dt>
          <dd>
            {c.csp === "report"
              ? "CSP en observation"
              : "CSP appliquée par le serveur"}
          </dd>
        </div>
      </dl>
      <p>
        Le seuil de sauvegarde est de {b.hours} h. Vérifiez séparément la copie
        hors site, sa conservation et la restauration des pièces. La
        configuration du scanner ne garantit pas sa disponibilité.
      </p>
    </section>
  );
}
function Journal({
  center: c,
  busy,
  respond,
  filter,
  setFilter,
  destination,
}: {
  center: Center;
  busy: boolean;
  respond: (action: "acknowledge") => void;
  filter: string;
  setFilter: (value: string) => void;
  destination: Ref<HTMLSelectElement>;
}) {
  const events = c.events.filter(
    (e) =>
      filter === "all" ||
      (filter === "alerts" && e.alert && e.id > c.acknowledged) ||
      (filter === "ai" && e.transmission) ||
      (filter === "failure" && e.outcome === "failure"),
  );
  return (
    <section className="settings-panel security-panel">
      <div className="security-heading">
        <h2>Journal de sécurité</h2>
        <select
          ref={destination}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filtrer le journal"
        >
          <option value="all">Tous les événements</option>
          <option value="alerts">Alertes en attente</option>
          <option value="ai">Transmissions IA</option>
          <option value="failure">Échecs</option>
        </select>
      </div>
      <p>
        {c.intact
          ? "Chaîne locale vérifiée."
          : "Chaîne locale incohérente. Conservez les traces et contactez le responsable de sécurité."}{" "}
        Les 200 derniers événements sont consultables ici. Le rapport contient
        l’historique conservé. Un envoi IA indique une tentative autorisée, sans
        preuve de réception.
      </p>
      {c.alerts > 0 && (
        <button
          className="secondary"
          disabled={busy || !c.intact}
          onClick={() => respond("acknowledge")}
        >
          Prendre en charge les alertes ({c.alerts})
        </button>
      )}
      <p role="status">
        {!events.length
          ? "Aucun événement dans cette sélection."
          : events.length === 1
            ? "1 événement dans cette sélection."
            : events.length + " événements dans cette sélection."}
        {filter === "alerts" &&
          c.alerts > events.length &&
          " Certaines alertes sont antérieures à la liste affichée. Consultez le rapport avant de les prendre en charge."}
      </p>
      {events.length > 0 && (
        <ol className="sc-journal">
          {events.map((e) => (
            <li key={e.id}>
              <time dateTime={e.at}>{when(e.at)}</time>
              <div>
                <strong>
                  {labels[e.event]}
                  {e.outcome === "failure" ? " · Échec" : ""}
                </strong>
                <small>
                  {e.actor === "public" ? "Accès public" : "Membre " + e.actor}
                  {e.reference ? " · Réf. " + e.reference : ""}
                </small>
                {e.transmission && (
                  <details>
                    <summary>
                      {providerNames[e.transmission.provider]} ·{" "}
                      {e.transmission.model}
                    </summary>
                    <p>
                      {e.transmission.mode === "oauth"
                        ? "Compte ChatGPT"
                        : "Connexion API"}{" "}
                      · Références pseudonymisées
                    </p>
                    <code>
                      {e.transmission.references.join(" · ") ||
                        "Aucune source associée"}
                    </code>
                  </details>
                )}
              </div>
              <span
                className={e.alert && e.id > c.acknowledged ? "sc-alert" : ""}
              >
                {e.alert
                  ? e.id > c.acknowledged
                    ? "À examiner"
                    : "Prise en charge"
                  : "#" + e.id}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
function ControlForm({
  selected,
  row,
  busy,
  save,
  heading,
}: {
  selected: (typeof controls)[number];
  row?: Assessment;
  busy: boolean;
  save: (item: Assessment) => Promise<boolean>;
  heading: Ref<HTMLHeadingElement>;
}) {
  const [fields, setFields] = useState({
    owner: row?.owner ?? "",
    due: row?.due ?? "",
    evidence: row?.evidence ?? "",
  });
  const initialState = row?.state ?? "pending";
  const [choice, choose] = useState<ControlStatus>();
  const state = choice ?? initialState;
  const proofRequired = state === "verified" || state === "excepted";
  const [submitting, submit] = useState(false);
  const autosave = useInputDraft(
    "security-control-" + selected.id + "-" + (row?.updated ?? "new"),
    "",
    { fields, choice },
    (saved) => {
      setFields(saved.fields);
      choose(saved.choice);
    },
    { requireLoaded: true },
  );
  const locked = busy || submitting || !autosave.ready;
  const form = useRef<HTMLFormElement>(null);
  const blocked = useRef(false);
  useLayoutEffect(() => {
    if (submitting || !blocked.current) return;
    blocked.current = false;
    if (document.activeElement === document.body)
      form.current
        ?.querySelector<HTMLButtonElement>('[role="alert"] button')
        ?.focus();
  }, [submitting]);
  return (
    <form
      ref={form}
      onSubmit={async (e) => {
        e.preventDefault();
        if (locked) return;
        submit(true);
        try {
          if (!(await autosave.flush())) {
            blocked.current = true;
            return;
          }
          if (
            await save({
              id: selected.id,
              state,
              owner: fields.owner,
              evidence: fields.evidence,
              due: fields.due,
              updated: row?.updated ?? "",
            })
          )
            await autosave.clearSubmitted?.();
        } finally {
          submit(false);
        }
      }}
    >
      {autosave.status}
      <small>
        {selected.priority} · {selected.owner} · NIST {selected.nist}
      </small>
      <h3 tabIndex={-1} ref={heading}>
        {selected.title}
      </h3>
      <p>{selected.action}</p>
      <p>
        <strong>Preuve attendue</strong>
        <br />
        {selected.proof}
      </p>
      <label>
        État
        <select
          name="state"
          value={state}
          disabled={locked}
          onChange={(e) =>
            choose(
              e.target.value === initialState
                ? undefined
                : (e.target.value as ControlStatus),
            )
          }
        >
          {Object.entries(checks).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="sc-filters">
        <label>
          Responsable
          <input
            name="owner"
            disabled={locked}
            required={proofRequired}
            pattern={proofRequired ? ".*\\S.*" : undefined}
            value={fields.owner}
            onChange={(e) => setFields({ ...fields, owner: e.target.value })}
            maxLength={80}
          />
        </label>
        <label>
          Échéance
          <input
            type="date"
            name="due"
            disabled={locked}
            required={state === "excepted"}
            value={fields.due}
            onChange={(e) => setFields({ ...fields, due: e.target.value })}
          />
        </label>
      </div>
      <label>
        Référence du justificatif
        <input
          name="evidence"
          disabled={locked}
          required={proofRequired}
          pattern={proofRequired ? ".*\\S.*" : undefined}
          maxLength={120}
          value={fields.evidence}
          onChange={(e) => setFields({ ...fields, evidence: e.target.value })}
          placeholder="Ex. PV-2026-04"
        />
      </label>
      <small>
        Indiquez le responsable et une référence sans secret pour valider un
        contrôle. Une dérogation demande aussi une échéance.
      </small>
      <div>
        <button className="primary" disabled={locked}>
          Enregistrer le suivi
        </button>
      </div>
      {row && <small>Mis à jour le {when(row.updated)}</small>}
    </form>
  );
}
function Controls({
  center: c,
  save,
  busy,
}: {
  center: Center;
  save: (item: Assessment) => Promise<boolean>;
  busy: boolean;
}) {
  const [query, search] = useState(""),
    [selection, select] = useState<{ id: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (selection) heading.current?.focus();
  }, [selection]);
  const normalized = (s: string) =>
    s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const items = controls.filter((m) =>
    normalized(
      [m.id, m.title, m.nist, m.owner, m.priority, m.action].join(" "),
    ).includes(normalized(query)),
  );
  const selected = items.find((m) => m.id === selection?.id) || items[0];
  const row = selected && c.checks.find((i) => i.id === selected.id);
  useResumeInput("", (key) => {
    const control = controls.find(
      (item) =>
        key ===
        "security-control-" +
          item.id +
          "-" +
          (c.checks.find((check) => check.id === item.id)?.updated ?? "new"),
    );
    if (!control) return;
    search("");
    select({ id: control.id });
    return true;
  });
  const verified = c.checks.filter((t) => t.state === "verified").length;
  return (
    <section className="settings-panel security-panel">
      <div className="security-heading">
        <h2>Plan de contrôle ANSSI</h2>
        <small>
          Mesures vérifiées · {verified} sur {controls.length}
        </small>
      </div>
      <p>
        Le cabinet déclare l’état de chaque mesure. Les correspondances avec le
        NIST CSF 2.0 sont indicatives.
      </p>
      <div className="sc-filters">
        <input
          type="search"
          value={query}
          aria-label="Rechercher un contrôle"
          placeholder="Filtrer par sujet, priorité ou référence NIST"
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {!selected ? (
        <p role="status">Aucun contrôle trouvé.</p>
      ) : (
        <div className="sc-controls">
          <div className="sc-items" role="group" aria-label="Mesures">
            {items.map((m) => (
              <button
                key={m.id}
                aria-pressed={selected.id === m.id}
                onClick={() => select({ id: m.id })}
              >
                <span>
                  {m.id} · {m.title}
                </span>
                <small>
                  {
                    checks[
                      c.checks.find((i) => i.id === m.id)?.state || "pending"
                    ]
                  }
                </small>
              </button>
            ))}
          </div>
          <ControlForm
            key={selected.id + (row?.updated ?? "")}
            selected={selected}
            heading={heading}
            row={row}
            busy={busy}
            save={save}
          />
        </div>
      )}
    </section>
  );
}
export default function SecurityCenter({ server }: { server: boolean }) {
  const [view, show] = useState<{ tab: Section; shortcut?: boolean }>({
      tab: "Vue d’ensemble",
    }),
    [filter, setFilter] = useState("all"),
    [center, set] = useState<Center>(),
    [loading, setLoading] = useState(true),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const { tab } = view;
  const destination = useRef<HTMLElement | null>(null);
  // The encryption cards load above the backup section and can move a
  // focused heading off screen. Do not steal focus if the user moved on.
  const onStorageReady = useCallback(() => {
    if (destination.current === document.activeElement)
      destination.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const refreshButton = useFocusReturn(busy);
  function target(el: HTMLElement | null) {
    destination.current = el;
  }
  function go(next: Section, shortcut = false) {
    if (next === "Journal" && (shortcut || tab !== next))
      setFilter(shortcut ? "alerts" : "all");
    say("");
    if (center) fail("");
    show({ tab: next, shortcut });
  }
  useLayoutEffect(() => {
    if (view.shortcut) destination.current?.focus();
  }, [view]);
  useResumeInput("", (key) => {
    if (key.startsWith("security-control-") && tab !== "Contrôles")
      go("Contrôles");
  });
  const refresh = async (signal?: AbortSignal) => {
    const data = await api<Center>(
      "/security/center",
      undefined,
      "GET",
      signal,
    );
    if (!signal?.aborted) set(data);
  };
  useEffect(() => {
    const abort = new AbortController();
    refresh(abort.signal)
      .catch(() => {
        if (!abort.signal.aborted) fail("Suivi de sécurité indisponible.");
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, []);
  async function act(work: () => Promise<void>) {
    if (busy || loading) return false;
    wait(true);
    fail("");
    say("");
    try {
      await work();
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Opération interrompue.");
      return false;
    } finally {
      wait(false);
    }
  }
  const report = () =>
    act(async () => {
      if (
        !window.confirm(
          "Exporter le journal pseudonymisé et le suivi du cabinet ? Conservez ce rapport dans un espace protégé.",
        )
      )
        return;
      const data = await api<Center>("/security/report", {});
      downloadBlob(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
        "peritumia-securite-" + data.issuedAt.slice(0, 10) + ".json",
      );
      say("Rapport généré.");
      await refresh();
    });
  const respond = (action: "acknowledge" | "pause" | "resume" | "incident") =>
    act(async () => {
      if (!center) return;
      const message = {
        acknowledge:
          "Prendre en charge toutes les alertes de cette revue, y compris celles hors de la liste récente ? Les traces resteront disponibles.",
        pause: "Suspendre tous les prochains envois IA de cet espace ?",
        resume:
          "Rétablir les transmissions IA dans le respect des autorisations de chaque dossier ?",
        incident:
          "Révoquer définitivement les liens clients, y compris les questionnaires avant ouverture, les abonnements aux agendas et les invitations de cet espace, puis suspendre les transmissions IA ?",
      }[action];
      if (!window.confirm(message)) return;
      set(
        await api<Center>(
          "/security/respond",
          action === "acknowledge"
            ? { action, through: center.events[0].id }
            : { action, revision: center.revision, confirmed: true },
        ),
      );
      say("Mesure enregistrée dans le journal.");
    });
  const save = (item: Assessment) =>
    act(async () => {
      const updated = await api<Assessment>("/security/check", item);
      set(
        (old) =>
          old && {
            ...old,
            checks: [...old.checks.filter((x) => x.id !== item.id), updated],
          },
      );
      say("Suivi enregistré.");
    });
  const coverage = center?.coverage;
  return (
    <div className="sc">
      <div className="security-heading">
        <h2>Centre de sécurité</h2>
        <div className="sc-actions">
          <button
            className="secondary"
            disabled={busy || loading}
            onClick={(event) => {
              refreshButton.current = event.currentTarget;
              void act(refresh);
            }}
          >
            <ArrowClockwise size={16} />
            Actualiser la revue
          </button>
          <button
            className="secondary"
            disabled={busy || !center}
            onClick={report}
          >
            <DownloadSimple size={16} />
            Exporter le rapport
          </button>
        </div>
      </div>
      {center && coverage && (
        <div className="sc-overview">
          <button onClick={() => go("Accès et appareils", true)}>
            <small>Clés d’accès</small>
            <strong>
              {coverage.enrolled} / {coverage.members} membres
            </strong>
          </button>
          <button onClick={() => go("Journal", true)}>
            <small>Alertes en attente</small>
            <strong className={center.alerts ? "sc-alert" : ""}>
              {center.alerts}
            </strong>
          </button>
          <button onClick={() => go("Vue d’ensemble", true)}>
            <small>Sauvegarde · {center.backup.hours} h</small>
            <strong>{freshness[center.backup.state]}</strong>
          </button>
          <button onClick={() => go("IA et incidents", true)}>
            <small>Transmissions IA</small>
            <strong>{center.paused ? "Suspendues" : "Selon les règles"}</strong>
          </button>
        </div>
      )}
      {center &&
        (!center.intact ||
          center.backup.state === "failure" ||
          center.backup.state === "stale") && (
          <div className="sc-alert" role="alert">
            {!center.intact ? "Intégrité du journal à vérifier. " : ""}
            {["stale", "failure"].includes(center.backup.state)
              ? "Vérifiez la dernière sauvegarde et prévenez le responsable de la reprise."
              : ""}
          </div>
        )}
      <div role="group" aria-label="Vues de sécurité" className="sc-nav">
        {sections.map((s) => (
          <button
            key={s}
            ref={s === "Accès et appareils" && tab === s ? target : undefined}
            onClick={() => go(s)}
            aria-pressed={tab === s}
          >
            {s}
          </button>
        ))}
      </div>
      {loading && <Busy text="Ouverture de la revue de sécurité…" />}
      {error && (
        <p
          role="alert"
          tabIndex={-1}
          ref={loading || !center ? undefined : focusResult}
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" tabIndex={-1} ref={focusResult}>
          {notice}
        </p>
      )}
      {tab === "Vue d’ensemble" && (
        <>
          <SecuritySettings server={server} onReady={onStorageReady} />
          {center && <Recovery destination={target} center={center} />}
        </>
      )}
      {tab === "Accès et appareils" && (
        <>
          {coverage && (
            <p>
              {coverage.securedAdmins} sur {coverage.admins} administrateurs
              disposent d’une clé d’accès.
            </p>
          )}
          <AccountSecurity onChange={() => void act(refresh)} />
          {center?.roster && (
            <section className="settings-panel security-panel">
              <h2>Couverture de l’espace</h2>
              <p>
                Les références des membres permettent de retrouver leurs
                événements dans le journal. Ce répertoire nominatif reste hors
                du rapport exporté.
              </p>
              <ul className="sc-journal">
                {center.roster.map((person) => (
                  <li key={person.actor}>
                    <span>
                      {person.role === "admin"
                        ? "Administration"
                        : person.role === "editor"
                          ? "Rédaction"
                          : "Lecture"}
                    </span>
                    <div>
                      <strong>{person.name}</strong>
                      <small>{person.actor}</small>
                    </div>
                    <span>
                      {person.enrolled ? "Clé inscrite" : "Aucune clé"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {tab === "Journal" && center && (
        <Journal
          center={center}
          busy={busy}
          respond={respond}
          destination={target}
          filter={filter}
          setFilter={setFilter}
        />
      )}
      {tab === "Contrôles" && center && (
        <Controls center={center} save={save} busy={busy} />
      )}
      {tab === "IA et incidents" && center && (
        <div className="security-grid">
          <section className="settings-panel security-panel">
            <h2 tabIndex={-1} ref={target}>
              Connexions et transmissions
            </h2>
            <p>
              Connexions API configurées dans cet espace ·{" "}
              {center.providers.map((p) => providerNames[p]).join(", ") ||
                "Aucune"}
              . Les comptes ChatGPT individuels restent distincts.
            </p>
            <form
              key={center.revision}
              className="sc-providers"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const blocked = providerIds.filter((id) => !data.has(id));
                void act(async () => {
                  if (
                    !window.confirm(
                      "Modifier les fournisseurs autorisés pour tout cet espace, y compris les demandes déjà préparées ?",
                    )
                  )
                    return;
                  set(
                    await api<Center>("/security/providers", {
                      revision: center.revision,
                      blocked,
                    }),
                  );
                  say("Autorisations mises à jour.");
                });
              }}
            >
              <fieldset disabled={busy}>
                <legend>Fournisseurs permis dans cet espace</legend>
                {providerIds.map((id) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      name={id}
                      defaultChecked={!center.blocked.includes(id)}
                    />
                    {providerNames[id]}
                  </label>
                ))}
              </fieldset>
              <button className="secondary" disabled={busy}>
                Enregistrer les autorisations
              </button>
            </form>
            <p>
              Les règles de chaque dossier restreignent les fournisseurs. La
              suspension s’applique aussi aux comptes ChatGPT et aux modèles
              locaux. Une requête déjà transmise ne peut pas être rappelée.
            </p>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => respond(center.paused ? "resume" : "pause")}
            >
              {center.paused
                ? "Réactiver les envois IA"
                : "Suspendre les envois IA"}
            </button>
          </section>
          <section className="settings-panel security-panel">
            <h2>Réagir à un incident</h2>
            <p>
              Prévenez le responsable, conservez les traces et retirez les accès
              des membres concernés. Une mesure d’urgence permet d’invalider
              tous les liens clients, y compris les questionnaires avant
              ouverture, les agendas et les invitations de cet espace et de
              suspendre l’IA.
            </p>
            <p>
              Les comptes restent actifs. Les liens révoqués devront être
              recréés.
            </p>
            <button
              className="secondary sc-alert"
              disabled={busy}
              onClick={() => respond("incident")}
            >
              <ShieldCheck size={18} />
              Révoquer les liens et suspendre l’IA
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
