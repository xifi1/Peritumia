import {
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  type FormEvent,
} from "react";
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
import {
  useInputDraft,
  useResumeInput,
  type ResumeRequest,
} from "./inputDrafts";
import { focusRow, Modal, useFocusReturn } from "./components";
import { DraftPreview } from "./ResumeWork";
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
function available(
  kind: Exclude<Action, "validate">,
  batch: Batch,
  data: Billing,
  today: string,
) {
  if (kind === "invoice") return !batch.invoice && batch.charges > 0;
  if (kind === "payment")
    return !!data.trialReceipts && !!batch.invoice && balance(batch) > 0;
  return (
    data.mayExport &&
    statusOf(batch, today) === "En retard" &&
    !batch.reminders.some((r) => r.date === today)
  );
}
function detail(batch: Batch) {
  return batch.invoice
    ? "Facture " +
        batch.invoice.reference +
        " · échéance du " +
        feeDate(batch.invoice.due)
    : "Préfacturation du " + feeDate(batch.date);
}
function paymentError(amount: string, remaining: number) {
  try {
    const cents = feeInCents(amount);
    if (!cents) return "Indiquez un montant supérieur à zéro.";
    if (cents > remaining)
      return (
        "Le montant ne peut pas dépasser le solde de " +
        formatFee(remaining) +
        "."
      );
  } catch (e) {
    return (e as Error).message;
  }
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
  const [preview, setPreview] = useState<ResumeRequest>();
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<{
    id: string;
    message: string;
  }>();
  const exportButton = useFocusReturn(exporting);
  const [notice, setNotice] = useState("");
  const panel = useRef<HTMLElement>(null);
  const focusBatch = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (operation || preview || focusBatch.current === undefined) return;
    const row = panel.current?.querySelector<HTMLElement>(
      '[data-batch="' + focusBatch.current + '"]',
    );
    (row ?? panel.current)?.focus();
    focusBatch.current = undefined;
  }, [operation, preview]);
  function apply(next: Billing) {
    setData(next);
    setLocked(new Set(lockedLines(next.batches).keys()));
  }
  useEffect(() => {
    const c = new AbortController();
    setError("");
    api<Billing>(path, undefined, "GET", c.signal)
      .then((result) => {
        if (c.signal.aborted) return;
        if (result.statementRevision !== statement.revision)
          setError("Le relevé a changé.");
        else apply(result);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [path, statement.revision]);

  const today = dayInParis();
  const stale = data && data.statementRevision !== statement.revision;
  // Keep the list in the layout while reloading after a local fee change.
  // Removing it moves the focused fee below the viewport when it returns.
  const refreshing = data && data.statementRevision < statement.revision;
  const eligible =
    data && allocate(statement.entries, data, {}, false).lines.length > 0;
  useResumeInput(matterId, (key, _, draft) => {
    if (!data || stale || !key.startsWith("prebill:") || operation || preview)
      return;
    const [, kind, id] = key.split(":");
    const batch = data.batches.find((b) => b.id === id);
    if (!readOnly && kind === "validate" && eligible) {
      setOperation({ kind });
    } else if (
      !readOnly &&
      batch &&
      (kind === "invoice" || kind === "payment" || kind === "reminder") &&
      available(kind, batch, data, today)
    ) {
      setOperation({ kind, batch });
    } else {
      setPreview(draft);
      focusBatch.current = batch?.id ?? "";
      return true;
    }
  });
  async function exportCsv(batch: Batch) {
    setNotice("");
    setExportError(undefined);
    setExporting(true);
    try {
      const response = await fetch("/api" + path + "/" + batch.id + "/export", {
        headers: { "x-peritumia-client": "local" },
      });
      if (!response.ok)
        throw new Error(
          (await response.json().catch(() => null))?.error ||
            "Export impossible.",
        );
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
      setExportError({ id: batch.id, message: (e as Error).message });
    } finally {
      setExporting(false);
    }
  }
  if (preview)
    return (
      <DraftPreview
        title="Ancienne saisie de préfacturation"
        context="Cette opération n’est plus disponible. Votre saisie reste consultable en lecture seule."
        draft={preview}
        onClose={() => setPreview(undefined)}
      />
    );
  if (error || (stale && !refreshing))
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
  return (
    <section
      ref={panel}
      tabIndex={-1}
      inert={refreshing}
      aria-busy={refreshing}
      className="prebilling"
      aria-label="Préfacturation et règlements"
    >
      <div className="section-heading piece-heading">
        <h3>Préfacturation et règlements</h3>
        {!readOnly && eligible && (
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
        <article
          key={batch.id}
          data-batch={batch.id}
          tabIndex={-1}
          aria-label={"PF-" + batch.number + " · " + detail(batch)}
          className="matter-note"
        >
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
                onClick={(event) => {
                  exportButton.current = event.currentTarget;
                  void exportCsv(batch);
                }}
              >
                Exporter en CSV
              </button>
            )}
          </div>
          {exportError?.id === batch.id && (
            <p role="alert">{exportError.message}</p>
          )}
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
              {available("invoice", batch, data, today) && (
                <button
                  className="text-button"
                  onClick={() => setOperation({ kind: "invoice", batch })}
                >
                  {actions.invoice}
                </button>
              )}
              {available("payment", batch, data, today) && (
                <button
                  className="text-button"
                  onClick={() => setOperation({ kind: "payment", batch })}
                >
                  {actions.payment}
                </button>
              )}
              {available("reminder", batch, data, today) && (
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
            focusBatch.current = operation.batch?.id ?? next.batches[0]?.id;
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
  // Only the values the user just reviewed are confirmed. Never persist consent.
  const [confirmed, setConfirmed] = useState(false);
  function replaceForm(next: typeof form) {
    setConfirmed(false);
    setError("");
    setForm(next);
  }
  const draft = useInputDraft(
    "prebill:" + kind + ":" + (batch?.id ?? ""),
    matterId,
    form,
    replaceForm,
    { requireLoaded: true },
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
  const amountError =
    kind === "payment" && batch && form.amount
      ? paymentError(form.amount, balance(batch))
      : undefined;
  const missingReason =
    !form.note.trim() &&
    plan.lines.some(
      (l) => (l.treatment === "gift" || l.treatment === "defer") && !l.reason,
    );
  const billable = plan.lines.some(
    (l) => l.treatment === "charge" || l.treatment === "gift",
  );
  const locked = lockedLines(data.batches);
  const hasAdvance =
    data.trialReceipts &&
    plan.charges > 0 &&
    statement.entries.some(
      (e) =>
        e.kind === "advance" &&
        e.date <= form.through &&
        (e.cents ?? 0) > (locked.get(e.id) ?? 0),
    );
  const canConfirm =
    !busy &&
    !stale &&
    draft.ready &&
    (kind !== "validate" || (!!form.through && billable && !missingReason)) &&
    (kind !== "payment" ||
      (!!form.amount && !amountError && !!form.reference.trim())) &&
    (kind !== "invoice" || (!!form.due && !!form.reference.trim())) &&
    (kind !== "reminder" || !!form.message.trim());
  function patch(changes: Partial<typeof form>) {
    replaceForm({ ...form, ...changes });
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canConfirm || !confirmed) return;
    setError("");
    setBusy(true);
    try {
      if (!(await draft.flush()))
        throw new Error(
          "Vérifiez l’enregistrement du brouillon avant de confirmer l’opération.",
        );
      const revision = draft.revision();
      if (draft.identity && revision === undefined)
        throw new Error("La version du brouillon est indisponible. Réessayez.");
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
              useAdvances: !!hasAdvance && useAdvances,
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
        inputDraft:
          draft.identity && revision !== undefined
            ? { ...draft.identity, revision }
            : undefined,
      });
      draft.consumed(revision);
      done(next);
    } catch (e) {
      setConfirmed(false);
      let changed = (e as { status?: number }).status === 409;
      // An existing payment reference in another matter also yields a 409.
      // Keep the form editable only after verifying the same bill is current.
      if (changed && kind === "payment" && batch) {
        const latest = await api<Billing>(path).catch(() => undefined);
        const bill = latest?.batches.find((b) => b.id === batch.id);
        if (
          latest &&
          bill &&
          latest.revision === form.expected &&
          latest.statementRevision === statement.revision &&
          available("payment", bill, latest, dayInParis())
        )
          changed = false;
      }
      setError((e as Error).message);
      setConflict(changed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={actions[kind]}
      onClose={close}
      closeDisabled={busy}
      wide={kind === "validate"}
    >
      <form
        className="modal-form prebilling-form"
        onSubmit={submit}
        inert={busy}
      >
        {draft.status}
        {stale && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error || "Le suivi a changé."}{" "}
            {conflict
              ? "Actualisez le suivi pour consulter les données à jour."
              : "Votre brouillon est affiché en lecture seule. Vérifiez le relevé avant d’effacer cette saisie."}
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
              {hasAdvance && (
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
                Provisions déduites · {formatFee(plan.advances)}
                <br />
                <strong>Net à payer · {formatFee(plan.total)} TTC</strong>
              </p>
              <small>
                La validation fige les lignes facturées ou offertes et les
                provisions utilisées. Les reports restent disponibles. Ce relevé
                ne vaut pas facture.
              </small>
              {!!plan.lines.length && !billable && (
                <p role="status">
                  Choisissez au moins une ligne à facturer ou à offrir.
                </p>
              )}
              {missingReason && (
                <p role="status">
                  Indiquez un motif pour chaque ligne offerte ou reportée, ou un
                  motif commun.
                </p>
              )}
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
                  aria-invalid={!!amountError}
                  aria-describedby={
                    amountError ? "prebilling-amount-error" : undefined
                  }
                  value={form.amount}
                  onChange={(e) => patch({ amount: e.target.value })}
                />
              </label>
              {amountError && (
                <p id="prebilling-amount-error" role="status">
                  {amountError}
                </p>
              )}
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
            <input
              type="checkbox"
              required
              checked={confirmed}
              disabled={!canConfirm}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            J’ai vérifié ces données et je confirme cette opération.
          </label>
        </fieldset>
        {!stale && error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => (stale ? refresh() : close())}
          >
            {stale ? "Actualiser" : "Fermer"}
          </button>
          <button className="primary" disabled={!canConfirm || !confirmed}>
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
