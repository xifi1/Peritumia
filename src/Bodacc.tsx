import { useEffect, useState } from "react";
import { useInputDraft } from "./inputDrafts";
import {
  bodaccCriteria,
  bodaccDate,
  bodaccFamilies,
  bodaccHistorySize,
  bodaccPageSize,
  bodaccSource,
  type BodaccBoard,
  type BodaccCheck,
  type BodaccFamily,
  type BodaccFilters,
  type BodaccItem,
} from "../shared/bodacc";
import { api } from "./api";
import "./bodacc.css";

type Props = {
  matterId: string;
  siren: string;
  readOnly: boolean;
  onChange: () => void;
};
type LocalView = {
  checkId?: string;
  family?: BodaccFamily;
  unread?: "1";
  page?: number;
  historyPage?: number;
};
const stamp = (time: string) =>
  new Date(time).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const notices = (n: number) => (n === 1 ? "1 annonce" : n + " annonces");
const fresh = (n: number) =>
  n === 1 ? "1 nouvelle annonce" : n + " nouvelles annonces";

function Family({
  value,
  change,
  label,
}: {
  value?: BodaccFamily;
  change: (value?: BodaccFamily) => void;
  label: string;
}) {
  return (
    <label>
      {label}
      <select
        value={value ?? ""}
        onChange={(event) =>
          change((event.target.value || undefined) as BodaccFamily | undefined)
        }
      >
        <option value="">Toutes les familles</option>
        {Object.entries(bodaccFamilies).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
function CheckSummary({ entry }: { entry: BodaccCheck }) {
  const kept = entry.received - entry.ignored;
  return (
    <div className="bodacc-report">
      <strong>{fresh(entry.added)}</strong>
      <span>
        {entry.changed
          ? entry.changed +
            (entry.changed === 1 ? " modifiée · " : " modifiées · ")
          : ""}
        {kept} {kept === 1 ? "retenue" : "retenues"} sur {entry.received}{" "}
        {entry.received === 1 ? "reçue" : "reçues"} · {entry.total} au total
      </span>
      <small>
        Consultation du {stamp(entry.checkedAt)} · page {entry.page + 1} ·{" "}
        {bodaccCriteria(entry.filters)}
      </small>
      {entry.ignored > 0 && (
        <small>
          Résultats écartés (doublon, registre absent ou incohérence) ·{" "}
          {entry.ignored}
        </small>
      )}
      {entry.total > entry.received && (
        <small>
          Résultats partiels.{" "}
          {entry.hasMore
            ? "Consultez les autres pages ou précisez la période."
            : (entry.page + 1) * bodaccPageSize < entry.total
              ? "Limite de pagination atteinte. Précisez la période."
              : "Les autres publications se trouvent sur les pages précédentes."}
        </small>
      )}
    </div>
  );
}
function Notice({
  item,
  busy,
  mark,
}: {
  item: BodaccItem;
  busy: boolean;
  mark?: () => void;
}) {
  return (
    <article className="bodacc-notice">
      <div className="bodacc-row">
        <strong>{item.title}</strong>
        <small>
          {item.type} · {item.id}
        </small>
      </div>
      <div>
        Parution du {bodaccDate(item.published)}
        {item.eventDate ? " · Jugement du " + bodaccDate(item.eventDate) : ""}
      </div>
      {item.court && <span>{item.court}</span>}
      {item.multiCompany && (
        <p className="bodacc-warning">
          Cette annonce comporte d’autres références de registre. Vérifiez le
          rôle de l’entreprise dans la publication.
        </p>
      )}
      <small>
        {item.historical
          ? "Données antérieures · annonce actualisée depuis"
          : item.readAt
            ? "Lue le " + stamp(item.readAt)
            : "À lire"}
        {item.fresh
          ? " · Première détection"
          : item.changed
            ? " · Contenu modifié"
            : ""}{" "}
        · Relevée le {stamp(item.lastSeen)}
      </small>
      <div className="bodacc-row">
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          Ouvrir l’avis sur bodacc.fr
        </a>
        {mark && !item.historical && (
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={mark}
          >
            {item.readAt ? "Marquer à lire" : "Marquer comme lue"}
          </button>
        )}
      </div>
    </article>
  );
}

function Board({ matterId, siren, readOnly, onChange }: Props) {
  const [board, setBoard] = useState<BodaccBoard>();
  const [filters, setFilters] = useState<BodaccFilters>({});
  const [local, setLocal] = useState<LocalView>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const path = "/matters/" + matterId + "/companies/" + siren + "/bodacc";
  const criteria = useInputDraft(
    board && !readOnly ? "bodacc-search:" + siren : null,
    matterId,
    { filters },
    (saved) => setFilters(saved.filters),
  );
  useEffect(() => {
    const request = new AbortController();
    api<BodaccBoard>(path, undefined, "GET", request.signal)
      .then((result) => {
        if (!request.signal.aborted) {
          setBoard(result);
          setFilters(result.last?.filters ?? {});
        }
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!request.signal.aborted) setBusy(false);
      });
    return () => request.abort();
  }, [path]);
  async function load(params: LocalView, operation?: unknown) {
    if (busy) return;
    setError("");
    setBusy(true);
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params))
      if (value !== undefined) query.set(key, String(value));
    try {
      const data = await api<BodaccBoard>(
        path + (operation ? "" : "?" + query),
        operation,
      );
      setBoard(data);
      setLocal(
        data.selected
          ? { checkId: data.selected.id, historyPage: data.historyPage }
          : { ...params, page: data.page, historyPage: data.historyPage },
      );
      if (operation) onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function check(page: number) {
    if (!board || readOnly) return;
    void load(
      {},
      {
        action: "check",
        consent: true,
        companyId: board.companyId,
        page,
        filters,
      },
    );
  }
  const invalid = !!(filters.from && filters.to && filters.from > filters.to);
  const report = board?.selected ?? board?.last;
  const same =
    report &&
    (["family", "from", "to"] as const).every(
      (k) => report.filters[k] === filters[k],
    );
  return (
    <section
      className="bodacc-watch"
      aria-label={"Annonces BODACC du SIREN " + siren}
    >
      <div className="bodacc-row">
        <h4>Annonces BODACC</h4>
        {board && (
          <small>
            {notices(board.count)} conservée{board.count === 1 ? "" : "s"} ·{" "}
            {board.unread} à lire
          </small>
        )}
      </div>
      {board && !readOnly && (
        <>
          <p>
            Seuls le SIREN {siren}, les filtres et la pagination seront transmis
            au BODACC. Hors veille programmée, chaque page est consultée à votre
            demande.
          </p>
          {criteria.status}
          <fieldset disabled={busy || !criteria.ready} className="bodacc-query">
            <legend>Recherche dans les publications</legend>
            <Family
              label="Famille d’annonces"
              value={filters.family}
              change={(family) => setFilters({ ...filters, family })}
            />
            <label>
              Parution du
              <input
                type="date"
                value={filters.from ?? ""}
                onChange={(e) =>
                  setFilters({ ...filters, from: e.target.value || undefined })
                }
              />
            </label>
            <label>
              Au
              <input
                type="date"
                value={filters.to ?? ""}
                onChange={(e) =>
                  setFilters({ ...filters, to: e.target.value || undefined })
                }
              />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={invalid}
              onClick={() => check(0)}
            >
              Interroger le BODACC
            </button>
            {report && same && report.hasMore && (
              <button
                type="button"
                className="secondary"
                disabled={invalid}
                onClick={() => check(report.page + 1)}
              >
                Interroger la page {report.page + 2}
              </button>
            )}
          </fieldset>
          {invalid && (
            <p role="alert">
              La première date doit précéder ou égaler la seconde.
            </p>
          )}
        </>
      )}
      {busy && <p role="status">Chargement des annonces…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => void load({})}
          >
            Recharger l’historique local
          </button>
        </p>
      )}
      {board && !board.last && (
        <p>Aucune interrogation enregistrée dans ce dossier.</p>
      )}
      {board && report && (
        <>
          <strong>
            {board.selected
              ? "Interrogation affichée"
              : "Dernière interrogation"}
          </strong>
          <CheckSummary entry={report} />
          <details>
            <summary>Historique BODACC ({board.checkCount})</summary>
            {board.checks.map((entry) => (
              <div className="bodacc-history" key={entry.id}>
                <div>
                  {stamp(entry.checkedAt)} · {bodaccCriteria(entry.filters)} ·
                  page {entry.page + 1}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  className="text-button"
                  onClick={() =>
                    void load({
                      checkId: entry.id,
                      historyPage: board.historyPage,
                    })
                  }
                >
                  Revoir les résultats ({entry.received - entry.ignored})
                </button>
              </div>
            ))}
            {board.checkCount > bodaccHistorySize && (
              <div className="bodacc-row">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || !board.historyPage}
                  onClick={() =>
                    void load({ ...local, historyPage: board.historyPage - 1 })
                  }
                >
                  Consultations plus récentes
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={
                    busy ||
                    (board.historyPage + 1) * bodaccHistorySize >=
                      board.checkCount
                  }
                  onClick={() =>
                    void load({ ...local, historyPage: board.historyPage + 1 })
                  }
                >
                  Consultations précédentes
                </button>
              </div>
            )}
          </details>
          <div className="bodacc-row">
            {board.selected ? (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => void load({})}
              >
                Toutes les annonces conservées
              </button>
            ) : (
              <>
                <Family
                  label="Filtrer les annonces conservées"
                  value={local.family}
                  change={(family) => void load({ ...local, family, page: 0 })}
                />
                <label>
                  Lecture
                  <select
                    disabled={busy}
                    value={board.unreadOnly ? "1" : "all"}
                    onChange={(e) =>
                      void load({
                        ...local,
                        unread: e.target.value === "1" ? "1" : undefined,
                        page: 0,
                      })
                    }
                  >
                    <option value="all">Toutes</option>
                    <option value="1">À lire</option>
                  </select>
                </label>
              </>
            )}
          </div>
          {!board.items.length && (
            <p>Aucune annonce retenue pour cette sélection.</p>
          )}
          {board.items.map((item) => (
            <Notice
              item={item}
              key={item.id}
              busy={busy}
              mark={
                readOnly
                  ? undefined
                  : () =>
                      void load(local, {
                        action: "read",
                        id: item.id,
                        revision: item.revision,
                        companyId: board.companyId,
                        view: local,
                        read: !item.readAt,
                      })
              }
            />
          ))}
          {!board.selected && board.filteredCount > bodaccPageSize && (
            <div className="bodacc-row">
              <button
                type="button"
                className="text-button"
                disabled={busy || !board.page}
                onClick={() => void load({ ...local, page: board.page - 1 })}
              >
                Précédente
              </button>
              <small>
                Page {board.page + 1} sur{" "}
                {Math.ceil(board.filteredCount / bodaccPageSize)}
              </small>
              <button
                type="button"
                className="text-button"
                disabled={
                  busy ||
                  (board.page + 1) * bodaccPageSize >= board.filteredCount
                }
                onClick={() => void load({ ...local, page: board.page + 1 })}
              >
                Suivante
              </button>
            </div>
          )}
        </>
      )}
      <small>
        Source ·{" "}
        <a target="_blank" rel="noopener noreferrer" href={bodaccSource}>
          BODACC, DILA
        </a>
        . Vérifiez l’annonce d’origine et ses éventuels rectificatifs avant de
        conclure sur la situation actuelle de l’entreprise.
      </small>
    </section>
  );
}
export default function Bodacc(props: Props) {
  return <Board {...props} key={props.matterId + "/" + props.siren} />;
}
