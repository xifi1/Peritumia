import { useId, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";
import type { Absences, CabinetMatter, Coverage } from "../shared/cabinet";
import { feeDate } from "../shared/matter-fees";
import { dayInParis } from "../shared/prebilling";
import type { CabinetLinks } from "./CabinetHub";
import { Modal } from "./components";
import { api } from "./api";

type Props = Pick<CabinetLinks, "onMatter" | "onVersion"> & {
  matters: CabinetMatter[];
  data: Absences;
  refresh: (message?: string) => void;
};

function period(c: Coverage) {
  return (
    "Du " +
    feeDate(c.start) +
    " au " +
    feeDate(c.end) +
    " · " +
    [c.deadlines && "Échéances", c.approvals && "Visas"]
      .filter(Boolean)
      .join(" et ")
  );
}

export default function CabinetAbsences({
  data,
  matters,
  refresh,
  onMatter,
  onVersion,
}: Props) {
  const [dialog, open] = useState<"new" | Coverage>();
  const [busy, saving] = useState(false);
  const [error, setError] = useState("");
  const today = dayInParis();
  const byId = new Map(matters.map((m) => [m.id, m]));
  const current = data.periods.filter(
    (c) => (!c.cancelled || c.accessLost) && c.end >= today,
  );
  const history = data.periods.filter(
    (c) => (c.cancelled && !c.accessLost) || c.end < today,
  );
  function close() {
    open(undefined);
    setError("");
  }
  async function submit(action: unknown, message: string) {
    saving(true);
    setError("");
    try {
      await api("/cabinet/absences", action);
      close();
      refresh(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving(false);
    }
  }
  function tasks(t: Pick<Coverage, "deadlines" | "approvals">) {
    return [t.deadlines && "échéances", t.approvals && "visas"]
      .filter(Boolean)
      .join(" et ");
  }
  function card(c: Coverage) {
    const m = byId.get(c.matterId);
    if (!m) return null;
    const active = !c.cancelled && c.end >= today;
    return (
      <article className="hub-card" key={c.id}>
        <div className="hub-head">
          <h3>
            {c.outgoing ? "Relais par " : "Je remplace "}
            {c.colleague}
          </h3>
          <span>
            {c.cancelled
              ? "Interrompue"
              : !active
                ? "Terminée"
                : c.start > today
                  ? "Prévue"
                  : "En cours"}
          </span>
        </div>
        <p>{period(c)}</p>
        {c.circular && (
          <p role="alert" className="hub-history">
            <strong>Relais circulaire · {tasks(c.circular)}.</strong> Une boucle
            de délégations existe pendant cette période. Interrompez le relais
            concerné et choisissez un rédacteur disponible.
          </p>
        )}
        {c.accessLost && (
          <p role="alert" className="hub-history">
            <strong>Relais interrompu · {tasks(c.accessLost)}.</strong> Votre
            remplaçant a perdu ses droits. Vous gardez les tâches. Vérifiez la
            période restant à couvrir et prévoyez un nouveau relais.
          </p>
        )}
        {data.gaps
          .filter((g) => g.coverageId === c.id)
          .map((g) => (
            <div key={g.versionId} role="alert" className="hub-history">
              <strong>Visa sans relais · </strong>
              <button
                className="text-button"
                onClick={() => onVersion(g.draftId, g.versionId)}
              >
                {g.title} · version {g.versionNumber}
              </button>
              <p>
                Le remplaçant ne peut pas viser cette version. Le titulaire
                garde la tâche.{" "}
                {g.alternatives.length
                  ? "Autres relecteurs possibles · " +
                    g.alternatives.join(", ") +
                    "."
                  : "Aucun autre relecteur disponible sur cette période."}
              </p>
              <p>
                {c.accessLost
                  ? "Prévenez le demandeur ou désignez un nouveau remplaçant."
                  : "Prévenez le demandeur pour réattribuer le visa ou interrompez ce relais avant de choisir un autre rédacteur."}
              </p>
            </div>
          ))}
        <div className="hub-head">
          <button
            className="hub-open"
            onClick={() =>
              onMatter(m.id, c.deadlines ? "echeances" : "travaux")
            }
          >
            {m.title}
            <ArrowUpRight size={16} />
          </button>
          {active && (
            <button className="secondary" onClick={() => open(c)}>
              Interrompre
            </button>
          )}
        </div>
      </article>
    );
  }
  return (
    <>
      <div className="hub-head hub-intro">
        <h2>Délégations en cours et à venir</h2>
        <button
          className="primary"
          disabled={!data.candidates.length}
          onClick={() => open("new")}
        >
          Prévoir une absence
        </button>
      </div>
      <p>
        Les échéances et visas éligibles apparaissent dans « À traiter » chez
        votre collègue. Vous conservez vos tâches. Les dossiers privés restent
        exclus. Ce relais interne ne confère ni mandat, ni pouvoir de signature,
        ni qualité d’avocat. Il ne remplace pas la suppléance organisée avec le
        bâtonnier.
      </p>
      {!data.candidates.length && (
        <p>
          Un dossier partagé et un autre rédacteur habilité sont nécessaires
          pour organiser un relais.
        </p>
      )}
      {current.length ? (
        current.map(card)
      ) : (
        <p className="practice-empty">Aucune délégation prévue.</p>
      )}
      {!!history.length && (
        <details>
          <summary>Délégations terminées ({history.length})</summary>
          {history.map(card)}
        </details>
      )}
      {dialog && (
        <Modal
          workspace
          title={
            dialog === "new"
              ? "Prévoir une absence"
              : "Interrompre cette délégation ?"
          }
          onClose={() => {
            if (!busy) close();
          }}
        >
          {dialog === "new" ? (
            <Plan
              data={data}
              busy={busy}
              error={error}
              byId={byId}
              submit={submit}
            />
          ) : (
            <div className="hub-form">
              <strong>
                {byId.get(dialog.matterId)?.title} · {dialog.colleague}
              </strong>
              <p>
                {period(dialog)}. Les tâches en attente restent attribuées au
                titulaire. Les décisions déjà enregistrées sont conservées.
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="hub-actions">
                <button className="secondary" disabled={busy} onClick={close}>
                  Annuler
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void submit(
                      { kind: "revoke", id: dialog.id },
                      "Délégation interrompue.",
                    )
                  }
                >
                  Confirmer l’interruption
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

function Plan({
  data,
  busy,
  error,
  byId,
  submit,
}: {
  data: Absences;
  busy: boolean;
  error: string;
  byId: Map<string, CabinetMatter>;
  submit: (body: unknown, message: string) => Promise<void>;
}) {
  const [start, from] = useState(dayInParis);
  const [end, until] = useState(dayInParis);
  const [substitute, select] = useState("");
  const [ids, check] = useState<string[]>([]);
  const [deadlines, dates] = useState(true);
  const [approvals, visas] = useState(false);
  const [confirmed, confirm] = useState(false);
  const warningId = useId();
  const eligible =
    data.candidates
      .find((c) => c.id === substitute)
      ?.matterIds.filter((id) => byId.has(id)) ?? [];
  const blocked = approvals
    ? (data.candidates
        .find((c) => c.id === substitute)
        ?.blocked.filter((b) => ids.includes(b.matterId)) ?? [])
    : [];
  const valid =
    start >= dayInParis() &&
    end >= start &&
    (deadlines || approvals) &&
    !!ids.length &&
    ids.length <= 500 &&
    ids.every((id) => eligible.includes(id));
  return (
    <form
      className="hub-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && confirmed && !busy)
          void submit(
            {
              kind: "create",
              substitute,
              matterIds: ids,
              start,
              end,
              deadlines,
              approvals,
              confirmed,
            },
            "Délégation enregistrée.",
          );
      }}
    >
      <div className="hub-fields">
        <label>
          Début inclus
          <input
            type="date"
            required
            min={dayInParis()}
            value={start}
            onChange={(e) => {
              from(e.target.value);
              if (end < e.target.value) until(e.target.value);
              confirm(false);
            }}
          />
        </label>
        <label>
          Fin incluse
          <input
            type="date"
            required
            min={start}
            value={end}
            onChange={(e) => {
              until(e.target.value);
              confirm(false);
            }}
          />
        </label>
      </div>
      <label>
        Collègue remplaçant
        <select
          value={substitute}
          required
          onChange={(e) => {
            select(e.target.value);
            check([]);
            confirm(false);
          }}
        >
          <option value="">Choisir un collègue</option>
          {data.candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.email}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Tâches pendant l’absence</legend>
        <label className="hub-check">
          <input
            type="checkbox"
            checked={deadlines}
            onChange={(e) => {
              dates(e.target.checked);
              confirm(false);
            }}
          />
          Échéances du dossier et rappels
        </label>
        <label className="hub-check">
          <input
            type="checkbox"
            checked={approvals}
            onChange={(e) => {
              visas(e.target.checked);
              confirm(false);
            }}
          />
          Visas sur les versions Word
        </label>
      </fieldset>
      {!!eligible.length && (
        <fieldset>
          <legend>Dossiers partagés ({ids.length} sélectionnés)</legend>
          <div className="hub-select">
            {eligible.map((id) => {
              const m = byId.get(id)!;
              return (
                <label className="hub-check" key={id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(id)}
                    onChange={(e) => {
                      check(
                        e.target.checked
                          ? [...ids, id]
                          : ids.filter((k) => k !== id),
                      );
                      confirm(false);
                    }}
                  />
                  {[m.title, m.reference].filter(Boolean).join(" · ")}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {!!blocked.length && (
        <p role="alert" id={warningId}>
          Visas sans relais · {blocked.map((b) => b.title).join(", ")}. Vous
          gardez ces visas si vous confirmez la délégation. Pour les confier à
          un autre rédacteur, changez de remplaçant ou demandez leur
          réattribution.
        </p>
      )}
      <p>
        Dates incluses, heure de Paris. Les tâches en attente et les nouvelles
        demandes sont concernées. Le remplaçant intervient en son nom et ne peut
        pas viser sa propre demande.
      </p>
      <label className="hub-check">
        <input
          type="checkbox"
          checked={confirmed}
          required
          aria-describedby={blocked.length ? warningId : undefined}
          disabled={!valid || busy}
          onChange={(e) => confirm(e.target.checked)}
        />
        Je confirme le collègue, la période et les dossiers.
      </label>
      {error && <p role="alert">{error}</p>}
      <button
        className="primary"
        type="submit"
        disabled={!valid || !confirmed || busy}
      >
        Enregistrer la délégation
      </button>
    </form>
  );
}
