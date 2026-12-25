import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowClockwise,
  CalendarBlank,
  FileText,
  FolderSimple,
  SealCheck,
} from "@phosphor-icons/react";
import {
  actionLabels,
  type PracticeAction,
  type Dashboard,
} from "../shared/practice-dashboard";
import { contractToday } from "../shared/signed-contracts";
import { formatFee } from "../shared/matter-fees";
import { api } from "./api";
import type { MatterSection } from "./MatterWorkspace";
import { DeskSearch, normalizeSearch } from "./DeskSearch";
import "./matter-directory.css";
import "./practice-dashboard.css";

type Props = {
  onMatter: (mid: string, section?: MatterSection, row?: string) => void;
  onContract: (mid: string, contractId: string, obligationId?: string) => void;
  onVersion: (draftId: string, versionId: string) => void;
};
const views = {
  work: "Charge de travail",
  dates: "Délais critiques",
  contracts: "Contrats",
  visas: "Visas en attente",
  inactive: "Sans activité",
  budget: "Temps et budgets",
};
const date = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
function duration(n: number) {
  return n
    ? (Math.floor(n / 60) ? Math.floor(n / 60) + " h " : "") +
        (n % 60 ? (n % 60) + " min" : "")
    : "—";
}
function PracticeTable({
  headers,
  title,
  children,
  empty,
  budget = false,
}: {
  headers: string[];
  title: string;
  children: ReactNode[];
  empty: string;
  budget?: boolean;
}) {
  if (!children.length)
    return (
      <p className="practice-empty" role="status">
        {empty}
      </p>
    );
  return (
    <table
      className={
        "directory-list practice-table" + (budget ? " practice-budget" : "")
      }
      aria-label={title}
    >
      <thead>
        <tr>
          {headers.map((name) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
const icons = {
  deadline: CalendarBlank,
  obligation: FileText,
  notice: FileText,
  procedure: FolderSimple,
  approval: SealCheck,
};

export default function PracticeDashboard({
  onMatter,
  onContract,
  onVersion,
}: Props) {
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState("");
  const [refresh, update] = useState(0);
  const [notice, setNotice] = useState<"idle" | "pending" | "done">("idle");
  const refreshing = notice === "pending";
  const refreshButton = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const [view, setView] = useState<keyof typeof views>("work");
  const [person, select] = useState("*");
  const [period, horizon] = useState(7);
  const [inactive, threshold] = useState(30);
  const [excess, onlyExcess] = useState(false);
  const [query, search] = useState("");
  useLayoutEffect(() => {
    if (
      error &&
      (document.activeElement === document.body ||
        document.activeElement === refreshButton.current)
    )
      alert.current?.focus();
  }, [error]);
  useEffect(() => {
    let active: AbortController | undefined;
    const load = () => {
      active?.abort();
      const request = new AbortController();
      active = request;
      void api<Dashboard>(
        "/practice-dashboard",
        undefined,
        undefined,
        request.signal,
      )
        .then((result) => {
          if (request.signal.aborted) return;
          setData(result);
          setError("");
          setNotice((current) => (current === "pending" ? "done" : "idle"));
        })
        .catch((e: Error) => {
          if (!request.signal.aborted) {
            setData(undefined);
            setError(e.message);
            setNotice("idle");
          }
        });
    };
    load();
    window.addEventListener("focus", load);
    const id = window.setInterval(() => {
      if (!document.hidden) load();
    }, 60000);
    return () => {
      active?.abort();
      window.removeEventListener("focus", load);
      window.clearInterval(id);
    };
  }, [refresh]);
  const today = contractToday();
  const days = (iso: string) =>
    Math.round((Date.parse(iso) - Date.parse(today)) / 86400000);
  const words = normalizeSearch(query).split(" ");
  const matters = (data?.matters ?? []).filter((m) => {
    const index = normalizeSearch(m.title);
    return words.every((word) => index.includes(word));
  });
  const titles = new Map(matters.map((m) => [m.id, m.title]));
  const all = (data?.actions ?? []).filter((a) => titles.has(a.matterId));
  const roster = [...(data?.members ?? [])];
  if (data?.actions.some((a) => !a.assigneeId))
    roster.push({ id: "", name: "Sans compte associé" });
  const people = roster
    .map((m) => ({
      ...m,
      count: all.filter((a) => a.assigneeId === m.id).length,
    }))
    .sort((a, b) => b.count - a.count);
  const due = all.filter((a) => a.dueDate && days(a.dueDate) <= period);
  const waiting = all
    .filter((a) => a.kind === "approval")
    .sort((a, b) =>
      a.kind === "approval" && b.kind === "approval"
        ? a.requestedAt.localeCompare(b.requestedAt)
        : 0,
    );
  const contracts = all.filter(
    (a) => a.kind === "obligation" || a.kind === "notice",
  );
  const stale = matters
    .filter(
      (m) =>
        m.lastActivity &&
        -days(contractToday(new Date(m.lastActivity))) >= inactive,
    )
    .sort((a, b) => a.lastActivity.localeCompare(b.lastActivity));
  const budgets = matters
    .filter((m) =>
      excess
        ? m.budget !== null && m.spent > m.budget
        : m.minutes || m.budget !== null || m.spent || m.missing,
    )
    .sort(
      (a, b) =>
        (b.budget ? b.spent / b.budget : 0) -
        (a.budget ? a.spent / a.budget : 0),
    );
  const team = [
    { id: "*", name: "Toute l’équipe", count: all.length },
    ...people,
  ];
  const selected = team.some((m) => m.id === person) ? person : "*";
  const workload = all.filter(
    (a) => selected === "*" || a.assigneeId === selected,
  );
  const actions =
    view === "work"
      ? workload
      : view === "dates"
        ? due
        : view === "visas"
          ? waiting
          : contracts;
  const counts = {
    work: workload.length,
    dates: due.length,
    contracts: contracts.length,
    visas: waiting.length,
    inactive: stale.length,
    budget: budgets.length,
  };
  const displayedMatters =
    view === "inactive" || view === "budget"
      ? counts[view]
      : new Set(actions.map((a) => a.matterId)).size;
  function open(a: PracticeAction) {
    switch (a.kind) {
      case "approval":
        return onVersion(a.draftId, a.id);
      case "obligation":
      case "notice":
        return onContract(
          a.matterId,
          a.contractId,
          a.kind === "obligation" ? a.id : undefined,
        );
      case "procedure":
        return onMatter(a.matterId, "gestion");
      case "deadline":
        return onMatter(a.matterId, "echeances", a.id);
    }
  }
  return (
    <div className="standard-content practice">
      <div className="matter-directory">
        <header className="directory-heading">
          <h1>Pilotage du cabinet</h1>
          {notice !== "idle" && (
            <span className="practice-refresh" role="status">
              {refreshing
                ? "Actualisation du pilotage…"
                : "Pilotage actualisé."}
            </span>
          )}
          <button
            ref={refreshButton}
            className="secondary"
            aria-label="Actualiser"
            aria-busy={refreshing}
            aria-disabled={refreshing}
            title="Actualiser"
            onClick={() => {
              if (refreshing) return;
              setNotice("pending");
              setError("");
              update((v) => v + 1);
            }}
          >
            <ArrowClockwise size={17} aria-hidden />
            <span>Actualiser</span>
          </button>
        </header>
        {error && (
          <p ref={alert} role="alert" tabIndex={-1}>
            {error}
          </p>
        )}
        {!data && !error && !refreshing && (
          <p role="status">Chargement des dossiers…</p>
        )}
        {data && (
          <>
            <nav
              className="directory-views practice-nav"
              aria-label="Vues du pilotage"
            >
              {(Object.keys(views) as (keyof typeof views)[]).map((id) => (
                <button
                  key={id}
                  aria-current={id === view ? "page" : undefined}
                  onClick={() => setView(id)}
                >
                  {views[id]} <span>{counts[id]}</span>
                </button>
              ))}
            </nav>
            <div className="directory-tools practice-tools">
              <DeskSearch
                label="Filtrer par dossier"
                value={query}
                onChange={search}
              />
              {view === "work" && (
                <select
                  className="practice-person"
                  aria-label="Collaborateur"
                  value={selected}
                  onChange={(e) => select(e.target.value)}
                >
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.count})
                    </option>
                  ))}
                </select>
              )}
              {view === "dates" && (
                <label>
                  En retard ou à venir sous
                  <select
                    aria-label="Horizon des échéances"
                    value={period}
                    onChange={(e) => horizon(Number(e.target.value))}
                  >
                    {[7, 14, 30].map((d) => (
                      <option key={d} value={d}>
                        {d} jours
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {view === "inactive" && (
                <label>
                  Sans activité depuis
                  <select
                    aria-label="Durée sans activité"
                    value={inactive}
                    onChange={(e) => threshold(Number(e.target.value))}
                  >
                    {[14, 30, 60, 90].map((d) => (
                      <option key={d} value={d}>
                        {d} jours
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {view === "budget" && (
                <label>
                  <input
                    type="checkbox"
                    checked={excess}
                    onChange={(e) => onlyExcess(e.target.checked)}
                  />
                  Budgets dépassés uniquement
                </label>
              )}
              <span aria-live="polite">
                {displayedMatters} dossier
                {displayedMatters > 1 ? "s affichés" : " affiché"}
              </span>
            </div>
            {view === "inactive" ? (
              <PracticeTable
                title="Dossiers sans activité"
                headers={["Dossier", "Dernière activité", "Inactivité"]}
                empty="Aucun dossier sans activité sur cette période."
              >
                {stale.map((m) => (
                  <tr className="directory-row practice-line" key={m.id}>
                    <td>
                      <button
                        className="directory-name"
                        onClick={() => onMatter(m.id)}
                      >
                        <FolderSimple size={18} aria-hidden />
                        <strong>{m.title}</strong>
                      </button>
                    </td>
                    <td>
                      <span className="practice-label">
                        Dernière activité ·{" "}
                      </span>
                      {date.format(new Date(m.lastActivity))}
                    </td>
                    <td>
                      {-days(contractToday(new Date(m.lastActivity)))} jours
                    </td>
                  </tr>
                ))}
              </PracticeTable>
            ) : view === "budget" ? (
              <>
                <p>
                  Les durées proviennent des chronomètres validés depuis la mise
                  en place du suivi. Le montant inclut toutes les prestations
                  chiffrées.
                </p>
                <PracticeTable
                  title="Temps validé et prestations"
                  budget
                  headers={[
                    "Dossier",
                    "Temps validé",
                    "Prestations",
                    "Budget",
                    "État",
                  ]}
                  empty={
                    excess
                      ? "Aucun dépassement."
                      : "Aucun budget ni temps validé sur ces dossiers."
                  }
                >
                  {budgets.map((m) => {
                    const over = m.budget !== null && m.spent > m.budget;
                    return (
                      <tr key={m.id} className="directory-row practice-line">
                        <td>
                          <button
                            className="directory-name"
                            onClick={() => onMatter(m.id, "honoraires")}
                          >
                            <FolderSimple size={18} aria-hidden />
                            <span>
                              <strong>{m.title}</strong>
                              {m.missing && "Montants à compléter"}
                            </span>
                          </button>
                        </td>
                        <td>
                          <span className="practice-label">Temps validé</span>
                          {duration(m.minutes)}
                        </td>
                        <td>
                          <span className="practice-label">Prestations</span>
                          {formatFee(m.spent)}
                        </td>
                        <td>
                          <span className="practice-label">Budget</span>
                          {m.budget !== null
                            ? formatFee(m.budget)
                            : "Sans budget"}
                        </td>
                        <td className={over ? "late" : ""}>
                          {m.alert}
                          {over &&
                            m.budget !== null &&
                            " de " + formatFee(m.spent - m.budget)}
                        </td>
                      </tr>
                    );
                  })}
                </PracticeTable>
              </>
            ) : (
              <div className={view === "work" ? "practice-split" : ""}>
                {view === "work" && (
                  <aside aria-label="Charge par collaborateur">
                    <h2>Collaborateurs</h2>
                    {team.map((m) => (
                      <button
                        key={m.id}
                        aria-pressed={selected === m.id}
                        onClick={() => select(m.id)}
                      >
                        <span>{m.name}</span>
                        <b>{m.count}</b>
                        {m.id !== "*" && (
                          <i aria-hidden>
                            <span
                              style={{
                                width:
                                  (100 * m.count) / (people[0]?.count || 1) +
                                  "%",
                              }}
                            />
                          </i>
                        )}
                      </button>
                    ))}
                  </aside>
                )}
                <div>
                  {view === "contracts" && (
                    <p>
                      Obligations validées en cours et préavis nécessitant une
                      décision ou une notification.
                    </p>
                  )}
                  <PracticeTable
                    title={view === "work" ? "Actions à traiter" : views[view]}
                    headers={[
                      "Action et dossier",
                      "Responsable",
                      view === "visas" ? "Demande" : "Date",
                    ]}
                    empty="Aucune action pour cette sélection."
                  >
                    {actions.map((a) => {
                      const Icon = icons[a.kind];
                      return (
                        <tr
                          className="directory-row practice-line"
                          key={a.kind + a.matterId + a.id}
                        >
                          <td>
                            <button
                              className="directory-name"
                              onClick={() => open(a)}
                            >
                              <Icon size={18} aria-hidden />
                              <span>
                                <strong>{a.title}</strong>
                                {actionLabels[a.kind]} ·{" "}
                                {titles.get(a.matterId)}
                              </span>
                            </button>
                          </td>
                          <td>{a.assigneeName}</td>
                          <td
                            className={
                              a.dueDate && a.dueDate < today ? "late" : ""
                            }
                          >
                            {a.dueDate
                              ? (a.dueDate < today ? "En retard · " : "") +
                                date.format(new Date(a.dueDate + "T12:00:00"))
                              : a.kind === "approval"
                                ? "Demandé le " +
                                  date.format(new Date(a.requestedAt))
                                : "Sans date"}
                          </td>
                        </tr>
                      );
                    })}
                  </PracticeTable>
                </div>
              </div>
            )}
            {view === "work" && (
              <p className="practice-note">
                Chaque action ouverte compte pour une unité, quelle que soit sa
                durée.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
