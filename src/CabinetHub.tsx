import { Balances } from "./CabinetBalances";
import { useState, useEffect, type ReactNode } from "react";
import {
  ArrowClockwise,
  ArrowLeft,
  ArrowUpRight,
  Users,
} from "@phosphor-icons/react";
import {
  clientKey,
  type CabinetDirectory,
  type CabinetMatter,
  type ClientRecord,
  type Absences,
  type CabinetAccount,
} from "../shared/cabinet";
import { eventLabels } from "../shared/client-portal";
import { feeDate, formatFee } from "../shared/matter-fees";
import type { MatterSection } from "./MatterWorkspace";
import { api } from "./api";
import { Modal } from "./components";
import { DeskSearch, normalizeSearch } from "./DeskSearch";
import CabinetBilling from "./CabinetBilling";
import CabinetAbsences from "./CabinetAbsences";
import "./matter-directory.css";
import "./practice-dashboard.css";
import "./cabinet-hub.css";

const views = {
  clients: "Fiches clients",
  billing: "Facturation",
  absences: "Mes absences",
};
type View = keyof typeof views;
export type CabinetLinks = {
  onMatter: (mid: string, section?: MatterSection, row?: string) => void;
  onContract: (mid: string, contractId: string, obligationId?: string) => void;
  onVersion: (draftId: string, versionId: string) => void;
};
type Props = CabinetLinks & { view: View; onView: (view: View) => void };

function Resource<T>({
  path,
  revision,
  children,
}: {
  path: string;
  revision: number;
  children: (data: T) => ReactNode;
}) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setError("");
    api<T>("/cabinet" + path, undefined, "GET", c.signal)
      .then((result) => {
        if (!c.signal.aborted) setData(result);
      })
      .catch((e: Error) => {
        if (!c.signal.aborted) {
          setData(undefined);
          setError(e.message);
        }
      });
    return () => c.abort();
  }, [path, revision]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Chargement…</p>;
  return <>{children(data)}</>;
}

export default function CabinetHub({ view, onView, ...links }: Props) {
  const [revision, update] = useState(0);
  const [notice, setNotice] = useState("");
  const refresh = (message = "") => {
    setNotice(message);
    update((i) => i + 1);
  };
  useEffect(() => {
    setNotice("");
  }, [view]);
  useEffect(() => {
    const focus = () => update((i) => i + 1);
    window.addEventListener("focus", focus);
    const timer = window.setInterval(() => {
      if (!document.hidden) focus();
    }, 60000);
    return () => {
      window.removeEventListener("focus", focus);
      window.clearInterval(timer);
    };
  }, []);
  return (
    <div className="standard-content practice cabinet-hub">
      <div className="matter-directory">
        <header className="directory-heading">
          <h1>Clients et cabinet</h1>
          <button
            className="secondary"
            type="button"
            aria-label="Actualiser le cabinet"
            onClick={() => refresh()}
          >
            <ArrowClockwise size={17} aria-hidden />
            <span>Actualiser</span>
          </button>
        </header>
        <Resource<CabinetDirectory> path="" revision={revision}>
          {(directory) => {
            const { admin, canDelegate, matters } = directory;
            const enabled: View[] = ["clients"];
            if (admin) enabled.push("billing");
            if (canDelegate) enabled.push("absences");
            const selected = enabled.includes(view) ? view : "clients";
            return (
              <>
                <nav
                  className="directory-views practice-nav"
                  aria-label="Vues du cabinet"
                >
                  {enabled.map((id) => (
                    <button
                      type="button"
                      key={id}
                      aria-current={selected === id ? "page" : undefined}
                      onClick={() => onView(id)}
                    >
                      {views[id]}
                    </button>
                  ))}
                </nav>
                {notice && (
                  <p className="hub-notice" role="status">
                    {notice}
                  </p>
                )}
                {selected === "clients" && (
                  <Clients
                    trialReceipts={directory.trialReceipts}
                    matters={matters}
                    admin={admin}
                    refresh={refresh}
                    revision={revision}
                    {...links}
                  />
                )}
                {selected === "billing" && (
                  <Resource<CabinetAccount[]>
                    path="/billing"
                    revision={revision}
                  >
                    {(accounts) => (
                      <CabinetBilling
                        trialReceipts={directory.trialReceipts}
                        matters={matters}
                        accounts={accounts}
                        onMatter={links.onMatter}
                        refresh={refresh}
                      />
                    )}
                  </Resource>
                )}
                {selected === "absences" && (
                  <Resource<Absences> path="/absences" revision={revision}>
                    {(data) => (
                      <CabinetAbsences
                        onVersion={links.onVersion}
                        data={data}
                        matters={matters}
                        onMatter={links.onMatter}
                        refresh={refresh}
                      />
                    )}
                  </Resource>
                )}
              </>
            );
          }}
        </Resource>
      </div>
    </div>
  );
}

function Clients({
  matters,
  revision,
  admin,
  trialReceipts,
  refresh,
  ...links
}: CabinetLinks & {
  matters: CabinetMatter[];
  revision: number;
  admin: boolean;
  trialReceipts: boolean;
  refresh: (message?: string) => void;
}) {
  const [query, search] = useState("");
  const [id, select] = useState("");
  const groups = new Map<string, CabinetMatter[]>();
  for (const m of matters) {
    const key = m.clientId ?? m.id;
    const group = groups.get(key) ?? [];
    group.push(m);
    groups.set(key, group);
  }
  const terms = normalizeSearch(query).split(" ");
  const results = [...groups.values()]
    .filter((items) => {
      const index = normalizeSearch(
        items
          .map((m) => [m.client, m.title, m.reference, m.contacts].join(" "))
          .join(" "),
      );
      return terms.every((t) => index.includes(t));
    })
    .sort(([a], [b]) => a.client.localeCompare(b.client, "fr"));
  const selected = matters.find((m) => m.id === id);
  if (selected)
    return (
      <>
        <button className="text-button hub-back" onClick={() => select("")}>
          <ArrowLeft size={16} />
          Toutes les fiches
        </button>
        <h2>{selected.client || selected.title}</h2>
        {admin && selected.client && (
          <IdentityControls
            key={
              JSON.stringify(
                matters.map((m) => [m.id, m.clientId, m.client, m.contacts]),
              ) + id
            }
            matters={matters}
            source={selected}
            refresh={refresh}
          />
        )}
        <Resource<ClientRecord[]>
          key={id + selected.clientId}
          path={"/clients/" + id}
          revision={revision}
        >
          {(records) => {
            const valid = records.flatMap((r) => {
              const m = matters.find((m) => m.id === r.matterId);
              return m &&
                (m.id === id ||
                  (!!m.clientId && m.clientId === selected.clientId))
                ? [{ m, r }]
                : [];
            });
            return (
              <>
                <ClientBalances
                  key={JSON.stringify(
                    valid.map(({ m }) => [
                      m.id,
                      m.client,
                      m.contacts,
                      m.reference,
                    ]),
                  )}
                  records={valid}
                />
                {admin && !trialReceipts && (
                  <p>
                    Les soldes ignorent les versements enregistrés à
                    l’extérieur. Vérifiez-les dans votre logiciel comptable.
                  </p>
                )}
                {valid.map(({ m, r }) => (
                  <ClientMatter key={m.id} matter={m} record={r} {...links} />
                ))}
              </>
            );
          }}
        </Resource>
      </>
    );
  return (
    <>
      <div className="directory-tools practice-tools">
        <DeskSearch
          value={query}
          onChange={search}
          label="Rechercher un client, un contact ou un dossier"
          placeholder="Client, contact ou dossier…"
        />
        <span aria-live="polite">
          {results.length} fiche{results.length > 1 ? "s" : ""}
        </span>
      </div>
      {!results.length ? (
        <p className="practice-empty">
          {matters.length
            ? "Aucun résultat pour cette recherche."
            : "Les fiches seront créées à partir de vos dossiers."}
        </p>
      ) : (
        <table className="directory-list" aria-label="Fiches clients">
          <thead>
            <tr>
              <th>Client et dossiers</th>
              <th>En cours</th>
              <th>Clos</th>
            </tr>
          </thead>
          <tbody>
            {results.map((group) => {
              const first = group[0],
                closed = group.filter((m) => m.closed).length;
              return (
                <tr className="directory-row" key={first.id}>
                  <td>
                    <button
                      className="directory-name"
                      onClick={() => select(first.id)}
                    >
                      <Users size={18} aria-hidden />
                      <span>
                        <strong>{first.client || "Client à renseigner"}</strong>
                        {group
                          .slice(0, 2)
                          .map((m) =>
                            [m.title, m.reference, m.contacts]
                              .filter(Boolean)
                              .join(" · "),
                          )
                          .join(" · ")}
                        {group.length > 2 && "…"}
                      </span>
                    </button>
                  </td>
                  <td>
                    <span className="practice-label">En cours · </span>
                    {group.length - closed}
                  </td>
                  <td className="directory-count">
                    <span>Clos · </span>
                    {closed}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

function IdentityControls({
  source,
  matters,
  refresh,
}: {
  source: CabinetMatter;
  matters: CabinetMatter[];
  refresh: (message?: string) => void;
}) {
  const [dialog, open] = useState(false);
  const [target, select] = useState("");
  const [error, setError] = useState("");
  const [busy, save] = useState(false);
  const [confirmed, confirm] = useState(false);
  const matches = matters
    .filter((m) => m.id !== source.id && m.client && !m.clientId)
    .sort(
      (a, b) =>
        Number(clientKey(b.client) === clientKey(source.client)) -
        Number(clientKey(a.client) === clientKey(source.client)),
    );
  const linked = matters.filter(
    (m) => source.clientId && source.clientId === m.clientId,
  );
  const candidate = matters.find((m) => m.id === target);
  const unlink = !!candidate?.clientId;
  const describe = (m: CabinetMatter) =>
    [m.client, m.title, m.reference, m.contacts].filter(Boolean).join(" · ");
  const info = (m: CabinetMatter) => ({
    id: m.id,
    clientId: m.clientId,
    client: m.client,
    contacts: m.contacts,
  });
  async function submit() {
    if (!candidate || !confirmed || busy) return;
    save(true);
    try {
      await api(
        "/cabinet/clients",
        unlink
          ? { kind: "unlink", source: info(candidate), confirmed: true }
          : {
              kind: "link",
              source: info(source),
              target: info(candidate),
              confirmed: true,
            },
      );
      open(false);
      refresh(
        unlink ? "Dossier séparé." : "Identité rapprochée après vérification.",
      );
    } catch (e) {
      setError((e as Error).message);
      confirm(false);
    } finally {
      save(false);
    }
  }
  if (!matches.length && !linked.length) return null;
  return (
    <div className="hub-actions">
      <button
        className="secondary"
        onClick={() => {
          open(true);
          select("");
          setError("");
          confirm(false);
        }}
      >
        Rapprocher ou séparer des dossiers
      </button>
      {dialog && (
        <Modal
          workspace
          title="Vérifier l’identité du client"
          onClose={() => {
            if (!busy) open(false);
          }}
        >
          <form
            className="hub-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p>Fiche ouverte · {describe(source)}</p>
            <p>
              Comparez les références et les coordonnées sur vos justificatifs.
              Le même nom ne suffit pas.
            </p>
            <label>
              Dossier à vérifier
              <select
                required
                value={target}
                onChange={(e) => {
                  select(e.target.value);
                  confirm(false);
                  setError("");
                }}
              >
                <option value="">Choisir un dossier</option>
                {!!matches.length && (
                  <optgroup label="Rattacher à cette fiche">
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {describe(m)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {!!linked.length && (
                  <optgroup label="Séparer de cette fiche">
                    {linked.map((m) => (
                      <option key={m.id} value={m.id}>
                        {describe(m)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            {candidate && <p>{describe(candidate)}</p>}
            <label className="hub-check">
              <input
                type="checkbox"
                required
                disabled={!candidate}
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              {unlink
                ? "Je confirme la séparation de ce dossier."
                : "J’ai vérifié que ces dossiers concernent le même client."}
            </label>
            <p>
              Ce choix modifie la fiche du cabinet. Les droits et les pièces de
              chaque dossier restent inchangés.
            </p>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={!confirmed || busy}>
              {unlink ? "Séparer le dossier" : "Rattacher le dossier"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function ClientBalances({
  records,
}: {
  records: { m: CabinetMatter; r: ClientRecord }[];
}) {
  const [selected, select] = useState<string[]>([]);
  if (records.length === 1)
    return records[0].r.fees ? <Balances rows={[records[0].r.fees]} /> : null;
  const rows = records.flatMap(({ m, r }) =>
    selected.includes(m.id) && r.fees ? [r.fees] : [],
  );
  return (
    <>
      <p>
        Ces dossiers ont été rapprochés après vérification. Vérifiez les
        coordonnées avant de cumuler les honoraires.
      </p>
      {records.some(({ r }) => r.fees) && (
        <fieldset className="hub-form hub-select-fees">
          <legend>Calculer les totaux des dossiers vérifiés</legend>
          {records.map(({ m }) => (
            <label key={m.id} className="hub-check">
              <input
                type="checkbox"
                checked={selected.includes(m.id)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...selected, m.id]
                      : selected.filter((id) => id !== m.id),
                  )
                }
              />
              {[m.title, m.reference, m.contacts].filter(Boolean).join(" · ")}
            </label>
          ))}
          {!!rows.length && <Balances rows={rows} />}
        </fieldset>
      )}
    </>
  );
}

function ClientMatter({
  matter: m,
  record: r,
  onMatter,
  onContract,
}: CabinetLinks & { matter: CabinetMatter; record: ClientRecord }) {
  return (
    <article className="hub-card">
      <div className="hub-head">
        <h3>
          <button className="hub-open" onClick={() => onMatter(m.id)}>
            {m.title} <ArrowUpRight size={16} />
          </button>
        </h3>
        <span>
          {[
            m.reference,
            m.closed ? "Clos" : "En cours",
            m.shared ? "Partagé" : "Privé",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <p className="hub-contact">
        <strong>Interlocuteurs</strong> ·{" "}
        {m.contacts || "Aucune coordonnée dans le dossier."}
      </p>
      <div className="hub-actions">
        <button
          className="secondary"
          onClick={() => onMatter(m.id, "honoraires")}
        >
          Honoraires
          {r.fees && " · " + formatFee(r.fees.unpaid) + " à encaisser"}
        </button>
        <button className="secondary" onClick={() => onMatter(m.id, "client")}>
          Suivi client
        </button>
        <button
          className="secondary"
          onClick={() => onMatter(m.id, "contrats-signes")}
        >
          Contrats signés ({r.contracts.length})
        </button>
      </div>
      {r.contracts.map((c) => (
        <button
          key={c.id}
          className="hub-row"
          onClick={() => onContract(m.id, c.id)}
        >
          <strong>{c.title}</strong>
          <span>
            {c.owner}
            {c.noticeBy && " · Préavis le " + feeDate(c.noticeBy)}
          </span>
          <ArrowUpRight size={15} />
        </button>
      ))}
      <details>
        <summary>
          Échanges du dossier ({r.exchanges.length + r.messages.length})
        </summary>
        {!r.messages.length && !r.exchanges.length && (
          <p>Aucun échange dans l’espace client ni message classé.</p>
        )}
        {r.exchanges.map((e, i) => (
          <div className="hub-history" key={i}>
            <strong>{eventLabels[e.kind]}</strong> · {e.recipient} ·{" "}
            {new Date(e.at).toLocaleString("fr-FR")}
            {e.text && <p>{e.text}</p>}
          </div>
        ))}
        {r.messages.map((msg) => (
          <button
            className="hub-row"
            key={msg.id}
            onClick={() => onMatter(m.id, "pieces", msg.id)}
          >
            <strong>{msg.title}</strong>
            <span>{[msg.sender, msg.date].filter(Boolean).join(" · ")}</span>
            <ArrowUpRight size={15} />
          </button>
        ))}
      </details>
    </article>
  );
}
