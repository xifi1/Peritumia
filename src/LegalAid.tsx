import { useInputDraft, useResumeInput } from "./inputDrafts";
import { dayInParis } from "../shared/prebilling";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Modal } from "./components";
import type { Matter } from "./types";
import {
  certificateStates,
  aidStage,
  aidNeedsFollowUp,
  aidRecordInvalid,
  weekEnd,
  type AidMission,
  type AidRow,
} from "../shared/matter-practice";
import { feeDate, feeInCents, formatFee } from "../shared/matter-fees";

const blank = (): AidMission => ({
  title: "",
  decision: "",
  certificate: "needed",
  certificateReference: "",
  correction: "",
  sentOn: "",
  followUpOn: "",
  contact: "",
  paidOn: "",
  paidCents: null,
});
type Props = {
  matters: Matter[];
  matterId?: string;
  readOnly: boolean;
  onMatter?: (id: string) => void;
};
export function LegalAid({ matters, matterId, readOnly, onMatter }: Props) {
  const [rows, setRows] = useState<AidRow[]>([]);
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "due">("due");
  const [editing, setEditing] = useState<AidRow>();
  const path = matterId ? "/matters/" + matterId + "/legal-aid" : "/legal-aid";
  useEffect(() => {
    let active = true;
    setLoaded(false);
    setError("");
    api<AidRow[]>(path)
      .then((value) => {
        if (active) {
          setRows(value);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [path, reload]);
  const until = weekEnd(new Date());
  const today = dayInParis();
  const due = (row: AidRow) =>
    aidRecordInvalid(row, today) ||
    (aidNeedsFollowUp(row, today) &&
      (row.followUpOn
        ? row.followUpOn <= until
        : row.certificate === "correction"));
  const shown = rows
    .filter((row) => matterId || filter === "all" || due(row))
    .sort(
      (a, b) =>
        Number(aidNeedsFollowUp(b, today)) -
          Number(aidNeedsFollowUp(a, today)) ||
        (a.followUpOn || "9999").localeCompare(b.followUpOn || "9999") ||
        a.title.localeCompare(b.title, "fr"),
    );
  function newMission(matterId: string, id: string = crypto.randomUUID()) {
    setEditing({ ...blank(), id, revision: 0, matterId });
  }
  useResumeInput(matterId ?? "", (key, values) => {
    if (!matterId || !loaded || readOnly || editing) return;
    if (key === "legal-aid-new") {
      const saved = (values as { form?: Partial<AidRow> } | null)?.form;
      newMission(
        matterId,
        saved?.matterId === matterId && typeof saved.id === "string"
          ? saved.id
          : undefined,
      );
      return;
    }
    const match = rows.find(
      (row) => key === `legal-aid-${row.id}-${row.revision}`,
    );
    if (match) setEditing(match);
  });
  const names = new Map(matters.map((m) => [m.id, m.title]));
  return (
    <section
      id={matterId ? "dossier-aide" : "suivi-aide"}
      className="matter-notebook"
      aria-label="Aide juridictionnelle"
    >
      <div className="section-heading piece-heading">
        <h2>Aide juridictionnelle</h2>
        {matterId && !readOnly && (
          <button className="secondary" onClick={() => newMission(matterId)}>
            Ajouter une mission
          </button>
        )}
      </div>
      <p className="field-help">
        Suivi interne de la rétribution. Vérifiez la décision et les
        justificatifs applicables avec la CARPA. Aucun document ni fonds n’est
        transmis ici.
      </p>
      {!matterId && (
        <label className="practice-filter">
          Afficher les missions
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
          >
            <option value="due">
              Relances jusqu’à dimanche et anomalies à vérifier
            </option>
            <option value="all">Toutes les missions</option>
          </select>
        </label>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setReload((n) => n + 1)}
          >
            Réessayer
          </button>
        </p>
      )}
      {!loaded && !error && <p role="status">Chargement des missions…</p>}
      {loaded && shown.length === 0 && (
        <p>
          {!matterId && filter === "due"
            ? "Aucune relance à effectuer d’ici dimanche."
            : "Aucune mission d’aide juridictionnelle enregistrée."}
        </p>
      )}
      {loaded &&
        shown.map((row) => (
          <article className="matter-note" key={row.matterId + row.id}>
            <h3>{row.title}</h3>
            {!matterId && (
              <button
                className="text-button"
                onClick={() => onMatter?.(row.matterId)}
              >
                {names.get(row.matterId) || "Ouvrir le dossier"}
              </button>
            )}
            <p>
              {aidStage(row)}
              {row.decision && " · Décision " + row.decision}
              {row.certificateReference && " · AFM " + row.certificateReference}
            </p>
            {row.certificate === "correction" && <p>{row.correction}</p>}
            {row.sentOn && row.sentOn <= today && (
              <p>Transmission à la CARPA le {feeDate(row.sentOn)}</p>
            )}
            {row.paidOn && !aidRecordInvalid(row, today) && (
              <p>
                Paiement le {feeDate(row.paidOn)}
                {row.paidCents !== null && " · " + formatFee(row.paidCents)}
              </p>
            )}
            {aidNeedsFollowUp(row, today) && (
              <p>
                {row.followUpOn
                  ? "Relance le " + feeDate(row.followUpOn)
                  : "Relance à planifier"}
                {row.contact && " · " + row.contact}
              </p>
            )}
            {!readOnly && (
              <button className="text-button" onClick={() => setEditing(row)}>
                Modifier la mission
              </button>
            )}
          </article>
        ))}
      {editing && (
        <AidEditor
          key={editing.id}
          row={editing}
          close={() => setEditing(undefined)}
          onReload={() => {
            setEditing(undefined);
            setReload((n) => n + 1);
          }}
          saved={(value) => {
            setRows((old) => [
              ...old.filter(
                (r) => r.id !== value.id || r.matterId !== value.matterId,
              ),
              value,
            ]);
            setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}

function AidEditor({
  row,
  close,
  onReload,
  saved,
}: {
  row: AidRow;
  close: () => void;
  onReload: () => void;
  saved: (row: AidRow) => void;
}) {
  const [form, setForm] = useState<AidMission>({ ...row });
  const [amount, setAmount] = useState(
    row.paidCents === null
      ? ""
      : (row.paidCents / 100).toFixed(2).replace(".", ","),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const autosave = useInputDraft(
    `legal-aid-${row.revision ? row.id + "-" + row.revision : "new"}`,
    row.matterId,
    { form, amount },
    (saved) => {
      setForm(saved.form);
      setAmount(saved.amount);
    },
  );
  const change = (patch: Partial<AidMission>) =>
    setForm((old) => ({ ...old, ...patch }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || stale) return;
    setBusy(true);
    setError("");
    try {
      const content = {
        ...form,
        paidCents: form.paidOn ? feeInCents(amount) : null,
        followUpOn:
          !form.paidOn || form.certificate === "correction"
            ? form.followUpOn
            : "",
      };
      if (content.paidCents === 0)
        throw new Error(
          "Indiquez un montant positif ou laissez le montant vide.",
        );
      if (content.paidOn && content.sentOn && content.paidOn < content.sentOn)
        throw new Error("Le paiement doit suivre la transmission.");
      const updated = await api<AidRow>(
        "/matters/" + row.matterId + "/legal-aid",
        {
          id: row.id,
          expected: row.revision,
          content,
        },
      );
      await autosave.clear();
      saved(updated);
    } catch (e) {
      setError((e as Error).message);
      setStale((e as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Mission d’aide juridictionnelle"
      onClose={() => {
        if (!busy) (stale ? onReload : close)();
      }}
    >
      <form className="modal-form" onSubmit={submit}>
        {autosave.status}
        <label>
          Intitulé de la mission
          <input
            required
            maxLength={150}
            value={form.title}
            onChange={(e) => change({ title: e.target.value })}
          />
        </label>
        <label>
          Référence de la décision d’aide
          <input
            maxLength={160}
            value={form.decision}
            onChange={(e) => change({ decision: e.target.value })}
          />
        </label>
        <label>
          Attestation de fin de mission
          <select
            value={form.certificate}
            onChange={(e) =>
              change({
                certificate: e.target.value as AidMission["certificate"],
              })
            }
          >
            {Object.entries(certificateStates).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Référence de l’attestation
          <input
            maxLength={160}
            value={form.certificateReference}
            onChange={(e) => change({ certificateReference: e.target.value })}
          />
        </label>
        {form.certificate === "correction" && (
          <label>
            Correction à demander
            <textarea
              required
              maxLength={500}
              value={form.correction}
              onChange={(e) => change({ correction: e.target.value })}
            />
          </label>
        )}
        <label>
          Transmission à la CARPA
          <input
            type="date"
            max={dayInParis()}
            value={form.sentOn}
            onChange={(e) => change({ sentOn: e.target.value })}
          />
        </label>
        <label>
          Date du paiement reçu
          <input
            type="date"
            min={form.sentOn || undefined}
            max={dayInParis()}
            value={form.paidOn}
            onChange={(e) => change({ paidOn: e.target.value })}
          />
        </label>
        {form.paidOn && (
          <label>
            Montant reçu en euros (facultatif)
            <input
              inputMode="decimal"
              maxLength={12}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        )}
        {(!form.paidOn || form.certificate === "correction") && (
          <>
            <label>
              Prochaine relance
              <input
                type="date"
                value={form.followUpOn}
                onChange={(e) => change({ followUpOn: e.target.value })}
              />
            </label>
            <label>
              Interlocuteur à relancer
              <input
                maxLength={180}
                placeholder="Greffe, CARPA…"
                value={form.contact}
                onChange={(e) => change({ contact: e.target.value })}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={stale ? onReload : close}
          >
            {stale ? "Recharger la fiche" : "Annuler"}
          </button>
          <button
            className="primary"
            disabled={busy || stale || !autosave.ready}
          >
            Enregistrer la mission
          </button>
        </div>
      </form>
    </Modal>
  );
}
