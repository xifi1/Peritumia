import { useState, useEffect, type FormEvent } from "react";
import {
  feeDate,
  feeInCents,
  feeLabels,
  formatFee,
  type FeeStatement,
} from "../shared/matter-fees";
import {
  allocate,
  balance,
  dayInParis,
  lockedLines,
  statusOf,
  treatmentLabels,
  type Billing,
  type Batch,
  type Treatment,
} from "../shared/prebilling";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { Modal } from "./components";
import { downloadBlob } from "./download";
import "./prebilling.css";
import { blankReceipt, ReceiptFields, ReceiptDetail } from "./ReceiptFields";

type Props = {
  matterId: string;
  statement: FeeStatement;
  readOnly: boolean;
  setLocked: (ids: Set<string>) => void;
  refresh: () => void;
};
const actions = {
  validate: "Préparer la préfacturation",
  invoice: "Rattacher une facture",
  payment: "Enregistrer un règlement",
  reminder: "Préparer une relance",
};
type Action = keyof typeof actions;
type Operation = { kind: Action; batch?: Batch };
function detail(batch: Batch) {
  return batch.invoice
    ? "Facture " +
        batch.invoice.reference +
        " · échéance du " +
        feeDate(batch.invoice.due)
    : "Préfacturation du " + feeDate(batch.date);
}

export default function Prebilling({
  matterId,
  statement,
  readOnly,
  setLocked,
  refresh,
}: Props) {
  const path = "/matters/" + matterId + "/fees/prebilling";
  const [data, setData] = useState<Billing>();
  const [operation, setOperation] = useState<Operation>();
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  function apply(next: Billing) {
    setData(next);
    setLocked(new Set(lockedLines(next.batches).keys()));
  }
  useEffect(() => {
    const c = new AbortController();
    api<Billing>(path, undefined, "GET", c.signal)
      .then((result) => {
        if (!c.signal.aborted) apply(result);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [path, statement.revision]);

  useResumeInput(matterId, (key) => {
    if (!data || !key.startsWith("prebill:") || readOnly || operation) return;
    const [, kind, id] = key.split(":");
    const batch = data.batches.find((b) => b.id === id);
    if (kind === "payment" && !data.trialReceipts) return;
    if (kind === "validate" || (Object.hasOwn(actions, kind) && batch))
      setOperation({ kind: kind as Action, batch });
  });
  async function exportCsv(batch: Batch) {
    setError("");
    setExporting(true);
    try {
      const response = await fetch("/api" + path + "/" + batch.id + "/export", {
        headers: { "x-peritumia-client": "local" },
      });
      if (!response.ok)
        throw new Error((await response.json()).error || "Export impossible.");
      downloadBlob(
        await response.blob(),
        "prefacturation-" + batch.id + ".csv",
      );
      setData(
        (current) =>
          current && {
            ...current,
            exports: {
              ...current.exports,
              [batch.id]: (current.exports?.[batch.id] ?? 0) + 1,
            },
          },
      );
      setNotice(
        "PF-" +
          batch.number +
          " exportée. Pour un nouvel import, rapprochez les identifiants de préfacture et de ligne.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  const stale = data && data.statementRevision !== statement.revision;
  if (error || stale)
    return (
      <p role="alert">
        {error || "Le relevé a changé."}{" "}
        <button type="button" className="text-button" onClick={refresh}>
          Actualiser le suivi
        </button>
      </p>
    );
  if (
    !data ||
    (!data.batches.length &&
      !statement.entries.some(
        (e) => e.kind === "expense" || e.kind === "service",
      ))
  )
    return null;
  const eligible = allocate(statement.entries, data, {}, false).lines.length;
  const today = dayInParis();
  return (
    <section className="prebilling" aria-label="Préfacturation et règlements">
      <div className="section-heading piece-heading">
        <h3>Préfacturation et règlements</h3>
        {!readOnly && eligible > 0 && (
          <button
            className="secondary"
            onClick={() => setOperation({ kind: "validate" })}
          >
            {actions.validate}
          </button>
        )}
      </div>
      {!data.batches.length && (
        <p>Choisissez les diligences et les frais à facturer.</p>
      )}
      {notice && <p role="status">{notice}</p>}
      {data.batches.map((batch) => (
        <article key={batch.id} className="matter-note">
          <div className="prebill-line">
            <div>
              <small>
                PF-{batch.number} · {detail(batch)}
                {!!data.exports?.[batch.id] &&
                  (data.exports[batch.id] === 1
                    ? " · 1 export CSV demandé"
                    : " · " + data.exports[batch.id] + " exports CSV demandés")}
              </small>
              <h3>
                {statusOf(batch, today)} · {formatFee(balance(batch))} TTC
              </h3>
            </div>
            {data.mayExport && (
              <button
                className="secondary"
                disabled={exporting}
                onClick={() => void exportCsv(batch)}
              >
                Exporter en CSV
              </button>
            )}
          </div>
          <details>
            <summary>Voir les lignes et l’historique</summary>
            {batch.lines.map((l) => (
              <p key={l.id}>
                {l.label} · {treatmentLabels[l.treatment]} ·{" "}
                {formatFee(l.amount)}
                {l.minutes
                  ? " · " +
                    l.minutes +
                    " min travaillées, " +
                    (l.treatment === "charge" ? l.minutes : 0) +
                    " min facturées"
                  : ""}
                {l.reason && " · " + l.reason}
              </p>
            ))}
            {batch.note && <p>Motif commun · {batch.note}</p>}
            <p>
              Montant initial · {formatFee(batch.charges)} TTC
              <br />
              Provisions déduites · {formatFee(batch.advances)}
            </p>
            {batch.payments.map((p) => (
              <p key={p.reference}>
                Règlement du {feeDate(p.date)} · {p.reference} ·{" "}
                {formatFee(p.cents)}
                {p.allocationId && " · Versement ventilé"}
                <ReceiptDetail receipt={p.receipt} />
                {p.reversal ? (
                  <strong>
                    {" "}
                    · Annulé le{" "}
                    {new Date(p.reversal.at).toLocaleString("fr-FR")} ·{" "}
                    {p.reversal.reason} · Réf. {p.reversal.accounting}
                  </strong>
                ) : (
                  data.trialReceipts && (
                    <small>
                      {" "}
                      · Correction par un administrateur dans Clients et cabinet
                      → Facturation.
                    </small>
                  )
                )}
              </p>
            ))}
            {batch.reminders.map((r) => (
              <p key={r.date}>
                Relance préparée le {feeDate(r.date)} · {formatFee(r.balance)}
                <br />
                {r.message}
              </p>
            ))}
          </details>
          {!readOnly && (
            <div className="matter-work-actions">
              {!batch.invoice && !!batch.charges && (
                <button
                  className="text-button"
                  onClick={() => setOperation({ kind: "invoice", batch })}
                >
                  {actions.invoice}
                </button>
              )}
              {data.trialReceipts && batch.invoice && balance(batch) > 0 && (
                <button
                  className="text-button"
                  onClick={() => setOperation({ kind: "payment", batch })}
                >
                  {actions.payment}
                </button>
              )}
              {data.mayExport &&
                statusOf(batch, today) === "En retard" &&
                !batch.reminders.some((r) => r.date === today) && (
                  <button
                    className="text-button"
                    onClick={() => setOperation({ kind: "reminder", batch })}
                  >
                    {actions.reminder}
                  </button>
                )}
            </div>
          )}
          {batch.reminders.at(-1)?.date === today &&
            batch.reminders.at(-1)?.balance === balance(batch) && (
              <details open>
                <summary>Relance du jour à transmettre manuellement</summary>
                <p>{batch.reminders.at(-1)?.message}</p>
                <small>Aucun envoi automatique.</small>
              </details>
            )}
        </article>
      ))}
      {operation && !readOnly && (
        <BillingForm
          {...{ operation, data, matterId, statement, path }}
          close={() => setOperation(undefined)}
          refresh={refresh}
          done={(next) => {
            apply(next);
            setOperation(undefined);
            setNotice(
              operation.kind === "reminder"
                ? "Relance préparée. Relisez le texte avant de le transmettre."
                : "Suivi mis à jour.",
            );
          }}
        />
      )}
    </section>
  );
}
function BillingForm({
  operation: { kind, batch },
  data,
  matterId,
  statement,
  path,
  close,
  refresh,
  done,
}: {
  operation: Operation;
  data: Billing;
  matterId: string;
  statement: FeeStatement;
  path: string;
  close: () => void;
  refresh: () => void;
  done: (data: Billing) => void;
}) {
  const [form, setForm] = useState({
    expected: data.revision,
    statement: statement.revision,
    through: dayInParis(),
    decisions: {} as Record<string, Treatment>,
    reasons: {} as Record<string, string>,
    useAdvances: !!data.trialReceipts,
    receipt: blankReceipt(batch?.client ?? ""),
    note: "",
    date: dayInParis(),
    amount: "",
    due: "",
    reference: "",
    message:
      kind === "reminder" && batch?.invoice
        ? "Madame, Monsieur,\n\nSauf erreur de notre part, un solde de " +
          formatFee(balance(batch)) +
          " reste dû au titre de la facture " +
          batch.invoice.reference +
          ", arrivée à échéance le " +
          feeDate(batch.invoice.due) +
          ". Pourriez-vous nous préciser la date de règlement prévue ? Si vous avez déjà réglé cette somme, merci de nous communiquer la référence du paiement.\n\nBien cordialement,"
        : "",
  });
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const draft = useInputDraft(
    "prebill:" + kind + ":" + (batch?.id ?? ""),
    matterId,
    form,
    setForm,
  );
  const plan = allocate(
    statement.entries,
    data,
    form.decisions,
    !!data.trialReceipts && form.useAdvances,
    form.reasons,
    form.through,
  );
  const stale =
    conflict ||
    form.expected !== data.revision ||
    (kind === "validate" && form.statement !== statement.revision);
  function patch(changes: Partial<typeof form>) {
    setForm({ ...form, ...changes });
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || stale || !draft.ready) return;
    setError("");
    setBusy(true);
    try {
      const {
        expected,
        statement,
        decisions,
        reasons,
        through,
        useAdvances,
        note,
        date,
        due,
        amount,
        reference,
        message,
      } = form;
      const id = batch?.id;
      const selected = Object.fromEntries(
        Object.entries(decisions).filter(([id]) =>
          plan.lines.some((l) => l.id === id),
        ),
      );
      const action =
        kind === "validate"
          ? {
              kind,
              statement,
              decisions: selected,
              reasons,
              through,
              useAdvances: !!data.trialReceipts && useAdvances,
              note,
            }
          : kind === "invoice"
            ? { kind, id, due, reference }
            : kind === "payment"
              ? {
                  kind,
                  id,
                  date,
                  reference,
                  cents: feeInCents(amount),
                  receipt: form.receipt,
                }
              : { kind, id, message };
      const next = await api<Billing>(path, {
        expected,
        action,
        confirmed: true,
      });
      await draft.clear();
      done(next);
    } catch (e) {
      setError((e as Error).message);
      setConflict((e as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={actions[kind]}
      onClose={() => {
        if (!busy) close();
      }}
      wide={kind === "validate"}
    >
      <form className="modal-form prebilling-form" onSubmit={submit}>
        {draft.status}
        {stale && (
          <p role="alert">
            Le suivi a changé. Vérifiez le relevé et effacez le brouillon
            obsolète avant de reprendre.
          </p>
        )}
        <fieldset
          className="workflow-fields"
          disabled={busy || !draft.ready || stale}
        >
          {batch && (
            <p>
              PF-{batch.number} · {detail(batch)}
              <br />
              <strong>Solde · {formatFee(balance(batch))} TTC</strong>
            </p>
          )}
          {kind === "validate" && (
            <>
              <label>
                Inclure les lignes jusqu’au
                <input
                  type="date"
                  required
                  value={form.through}
                  onChange={(e) => patch({ through: e.target.value })}
                />
              </label>
              {!plan.lines.length && (
                <p>Aucune diligence ni aucun frais disponible à cette date.</p>
              )}
              {plan.lines
                .filter((l) => l.treatment !== "advance")
                .map((l) => (
                  <div key={l.id} className="prebill-entry">
                    <div className="prebill-line">
                      <div>
                        <small>
                          {feeDate(l.date)} · {feeLabels[l.kind]}
                        </small>
                        <strong>{l.label}</strong>
                        {l.cents
                          ? formatFee(l.cents) + " TTC"
                          : "Montant à renseigner dans le relevé"}
                        {l.minutes && (
                          <div>
                            {l.minutes} min travaillées ·{" "}
                            {l.treatment === "charge" ? l.minutes : 0} min
                            facturées
                          </div>
                        )}
                      </div>
                      <label>
                        Décision
                        <select
                          aria-label={"Décision pour " + l.label}
                          value={l.treatment}
                          onChange={(e) =>
                            patch({
                              decisions: {
                                ...form.decisions,
                                [l.id]: e.target.value as Treatment,
                              },
                            })
                          }
                        >
                          <option value="charge" disabled={!l.cents}>
                            Facturer
                          </option>
                          <option value="gift">Offrir</option>
                          <option value="defer">Reporter</option>
                        </select>
                      </label>
                    </div>
                    {l.treatment !== "charge" && (
                      <label>
                        Motif pour {l.label}
                        <input
                          placeholder="Ou utiliser le motif commun"
                          maxLength={300}
                          value={form.reasons[l.id] ?? ""}
                          onChange={(e) =>
                            patch({
                              reasons: {
                                ...form.reasons,
                                [l.id]: e.target.value,
                              },
                            })
                          }
                        />
                      </label>
                    )}
                  </div>
                ))}
              {plan.lines.some(
                (l) => l.treatment === "defer" || l.treatment === "gift",
              ) && (
                <label>
                  Motif commun aux lignes offertes ou reportées
                  <textarea
                    maxLength={1500}
                    rows={2}
                    value={form.note}
                    onChange={(e) => patch({ note: e.target.value })}
                  />
                </label>
              )}
              {data.trialReceipts && (
                <label className="prebill-check">
                  <input
                    type="checkbox"
                    checked={form.useAdvances}
                    onChange={(e) => patch({ useAdvances: e.target.checked })}
                  />
                  Déduire les provisions disponibles, de la plus ancienne à la
                  plus récente, dans la limite du montant dû.
                </label>
              )}
              {plan.lines
                .filter((l) => l.treatment === "advance")
                .map((l) => (
                  <small key={l.id}>
                    {l.label} · {formatFee(l.amount)} imputés
                  </small>
                ))}
              <p>
                À facturer · {formatFee(plan.charges)} TTC
                <br />
                Provisions · − {formatFee(plan.advances)}
                <br />
                <strong>Net à payer · {formatFee(plan.total)} TTC</strong>
              </p>
              <small>
                La validation fige les lignes facturées ou offertes et les
                provisions utilisées. Les reports restent disponibles. Ce relevé
                ne vaut pas facture.
              </small>
            </>
          )}
          {(kind === "payment" || kind === "invoice") && (
            <label>
              {kind === "invoice"
                ? "Référence de la facture émise"
                : "Référence unique du règlement"}
              <input
                required
                maxLength={160}
                value={form.reference}
                onChange={(e) => patch({ reference: e.target.value })}
              />
            </label>
          )}
          {kind === "invoice" && (
            <label>
              Date d’échéance
              <input
                type="date"
                required
                value={form.due}
                onChange={(e) => patch({ due: e.target.value })}
              />
            </label>
          )}
          {kind === "payment" && (
            <>
              <ReceiptFields
                client={batch!.client}
                receipt={form.receipt ?? blankReceipt(batch!.client)}
                change={(receipt) => patch({ receipt })}
              />
              <label>
                Montant reçu en euros
                <input
                  inputMode="decimal"
                  required
                  value={form.amount}
                  onChange={(e) => patch({ amount: e.target.value })}
                />
              </label>
              <label>
                Date du règlement
                <input
                  type="date"
                  required
                  max={dayInParis()}
                  value={form.date}
                  onChange={(e) => patch({ date: e.target.value })}
                />
              </label>
            </>
          )}
          {kind === "reminder" && (
            <>
              <label>
                Texte à transmettre manuellement
                <textarea
                  required
                  rows={8}
                  maxLength={2500}
                  value={form.message}
                  onChange={(e) => patch({ message: e.target.value })}
                />
              </label>
              <small>
                Vérifiez les paiements récents et le destinataire. Aucun message
                ne sera envoyé.
              </small>
            </>
          )}
          <label className="prebill-check">
            <input type="checkbox" required />
            J’ai vérifié ces données et je confirme cette opération.
          </label>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => (stale ? refresh() : close())}
          >
            {stale ? "Actualiser" : "Fermer"}
          </button>
          <button
            className="primary"
            disabled={
              busy ||
              stale ||
              !draft.ready ||
              (kind === "validate" && !plan.lines.length)
            }
          >
            {kind === "validate"
              ? "Valider la préfacturation"
              : kind === "reminder"
                ? "Confirmer la relance"
                : actions[kind]}
          </button>
        </div>
      </form>
    </Modal>
  );
}
