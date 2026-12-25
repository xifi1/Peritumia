import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";
import {
  feeDate,
  feeInCents,
  feeLabels,
  formatFee,
} from "../shared/matter-fees";
import { dayInParis } from "../shared/prebilling";
import type { CabinetAccount, CabinetMatter } from "../shared/cabinet";
import type { CabinetLinks } from "./CabinetHub";
import { Balances } from "./CabinetBalances";
import { DeskSearch, normalizeSearch } from "./DeskSearch";
import { focusRow, Modal } from "./components";
import { api } from "./api";
import {
  Instructions,
  type Basis,
  blankReceipt,
  ReceiptFields,
  ReceiptDetail,
  trialNotice,
} from "./ReceiptFields";

type Props = Pick<CabinetLinks, "onMatter"> & {
  trialReceipts: boolean;
  matters: CabinetMatter[];
  accounts: CabinetAccount[];
  refresh: (message?: string) => void;
};
type Bill = CabinetAccount["bills"][number];
type Invoice = {
  m: CabinetMatter;
  expected: number;
  bill: Bill & { invoice: NonNullable<Bill["invoice"]> };
};
const fields = {
  all: "Dossiers avec honoraires",
  ready: "Diligences et frais à préparer",
  advances: "Provisions disponibles",
  unlinked: "Factures à rattacher",
  waiting: "Encaissements attendus",
  late: "En retard",
};

export default function CabinetBilling({
  matters,
  trialReceipts,
  accounts,
  refresh,
  onMatter,
}: Props) {
  const [reversing, reverse] = useState<Reversal>();
  const [query, search] = useState("");
  const [filter, setFilter] = useState<keyof typeof fields>("all");
  const [selection, choose] = useState<Invoice[]>();
  const stateField = useRef<HTMLSelectElement>(null);
  const returning = useRef<{
    previous: CabinetAccount[];
    summary?: string;
  } | null>(null);
  // The dialog first restores its opener. A subsequent refresh can remove
  // that button or even the entire card from the filtered list.
  function saved(message?: string) {
    if (message)
      returning.current = { previous: accounts, summary: reversing?.summary };
    refresh(message);
  }
  useLayoutEffect(() => {
    const target = returning.current;
    if (!target || target.previous === accounts) return;
    returning.current = null;
    if (
      document.activeElement !== document.body &&
      !document.activeElement?.matches(":disabled")
    )
      return;
    const summary = target.summary && document.getElementById(target.summary);
    (summary || stateField.current)?.focus();
  }, [accounts]);
  const today = dayInParis();
  const byId = new Map(matters.map((m) => [m.id, m]));
  const terms = normalizeSearch(query).split(" ");
  const visible = accounts
    .flatMap((a) => {
      const m = byId.get(a.matterId);
      if (!m || (!a.lines.length && !a.bills.length && !a.provisions))
        return [];
      if (
        (filter === "ready" && !a.lines.length) ||
        (filter === "advances" && !a.provisions) ||
        (filter === "unlinked" && !a.bills.some((b) => !b.invoice)) ||
        (filter === "waiting" && !a.unpaid) ||
        (filter === "late" && !a.overdue)
      )
        return [];
      const key = normalizeSearch(
        [
          m.title,
          m.client,
          m.reference,
          ...a.bills.map((b) =>
            [
              b.client,
              b.invoice?.reference,
              ...b.payments.map((p) => p.reference),
            ].join(" "),
          ),
        ].join(" "),
      );
      return terms.every((t) => key.includes(t)) ? [{ m, a }] : [];
    })
    .sort(
      (a, b) =>
        b.a.overdue - a.a.overdue || a.m.client.localeCompare(b.m.client, "fr"),
    );
  const invoices = visible
    .flatMap(({ a, m }) =>
      m.closed
        ? []
        : a.bills.flatMap((bill): Invoice[] =>
            bill.invoice && bill.balance > 0
              ? [
                  {
                    m,
                    expected: a.revision,
                    bill: { ...bill, invoice: bill.invoice },
                  },
                ]
              : [],
          ),
    )
    .sort((a, b) => a.bill.invoice.due.localeCompare(b.bill.invoice.due));
  const revisions = new Map(invoices.map((i) => [i.bill.id, i.expected]));
  const stale =
    selection?.some(
      (i) =>
        revisions.get(i.bill.id) !== i.expected ||
        byId.get(i.m.id)?.clientId !== i.m.clientId ||
        byId.get(i.m.id)?.client !== i.m.client,
    ) ||
    reversing?.shares.some(
      ({ matterId, expected }) =>
        !byId.has(matterId) ||
        byId.get(matterId)?.closed ||
        accounts.find((a) => a.matterId === matterId)?.revision !== expected,
    );
  function close() {
    choose(undefined);
    reverse(undefined);
  }
  return (
    <>
      <div className="directory-tools practice-tools">
        <DeskSearch
          label="Client, dossier, facture ou règlement"
          placeholder="Dossier, facture, règlement…"
          value={query}
          onChange={search}
        />
        <select
          ref={stateField}
          value={filter}
          aria-label="État des dossiers"
          onChange={(e) => setFilter(e.target.value as keyof typeof fields)}
        >
          {Object.entries(fields).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="hub-head">
        <h2 aria-live="polite" aria-atomic="true">
          {visible.length} dossier{visible.length > 1 ? "s" : ""}
        </h2>
        {trialReceipts && (
          <button
            className="primary"
            disabled={!invoices.length}
            onClick={() => choose(invoices)}
          >
            Ventiler un règlement
          </button>
        )}
      </div>
      <p>{trialNotice(trialReceipts)}</p>
      <Balances rows={visible.map(({ a }) => a)} />
      <p>
        Totaux TTC des dossiers affichés, y compris les dossiers clos. Le suivi
        reprend les factures émises dans votre logiciel de facturation.
      </p>
      {!visible.length && (
        <p className="practice-empty">
          Aucun dossier à afficher pour cette sélection.
        </p>
      )}
      {visible.map(({ m, a }) => (
        <article className="hub-card" key={m.id}>
          <div className="hub-head">
            <h3>
              <button
                className="hub-open"
                onClick={() => onMatter(m.id, "honoraires")}
              >
                {m.title}
                <ArrowUpRight size={16} />
              </button>
            </h3>
            <span>
              {[m.client, m.reference, m.closed ? "Clos" : ""]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <p>
            À préparer · {formatFee(a.charges)} · Provisions disponibles ·{" "}
            {formatFee(a.provisions)}
          </p>
          {!!a.lines.length && (
            <details open={filter === "ready"}>
              <summary>
                {a.lines.length} ligne{a.lines.length > 1 ? "s" : ""} à préparer
                {a.missing ? " · Montants à compléter" : ""}
              </summary>
              {a.lines.map((l) => (
                <div className="hub-row" key={l.id}>
                  <div>
                    <strong>{l.label}</strong>
                    <br />
                    {feeLabels[l.kind]} · {feeDate(l.date)}
                    {l.deferred && " · Report antérieur"}
                  </div>
                  <span>{!l.cents ? "À chiffrer" : formatFee(l.cents)}</span>
                </div>
              ))}
            </details>
          )}
          {a.bills.map((b) => {
            const late = b.invoice && b.balance > 0 && b.invoice.due < today;
            return (
              <div key={b.id} className="hub-row">
                <div>
                  <strong>
                    {b.invoice
                      ? "Facture " + b.invoice.reference
                      : "Facture à rattacher"}
                  </strong>{" "}
                  · PF-{b.number}
                  <br />
                  {b.invoice
                    ? "Échéance le " + feeDate(b.invoice.due)
                    : "Préparée le " + feeDate(b.date)}
                  {b.client !== m.client && " · " + b.client}
                  {!!b.payments.length && (
                    <details>
                      <summary id={"payments-" + b.id}>
                        Règlements ({b.payments.length})
                      </summary>
                      {b.payments.map((p) => (
                        <p key={p.reference}>
                          {feeDate(p.date)} · {p.reference} ·{" "}
                          {formatFee(p.cents)}
                          {p.allocationId && " · Ventilé"}
                          <ReceiptDetail receipt={p.receipt} />
                          {p.reversal ? (
                            <strong>
                              {" "}
                              · Annulé le{" "}
                              {new Date(p.reversal.at).toLocaleString(
                                "fr-FR",
                              )}{" "}
                              · {p.reversal.reason} · Réf.{" "}
                              {p.reversal.accounting}
                            </strong>
                          ) : (
                            trialReceipts &&
                            !m.closed && (
                              <button
                                className="text-button"
                                onClick={() =>
                                  reverse({
                                    reference: p.reference,
                                    summary: "payments-" + b.id,
                                    shares: accounts.flatMap((account) =>
                                      account.bills.flatMap((bill) =>
                                        bill.payments
                                          .filter((part) =>
                                            p.allocationId
                                              ? part.allocationId ===
                                                p.allocationId
                                              : part === p,
                                          )
                                          .map((part) => ({
                                            batchId: bill.id,
                                            matterId: account.matterId,
                                            expected: account.revision,
                                            label: [
                                              byId.get(account.matterId)
                                                ?.reference,
                                              bill.client,
                                              bill.invoice?.reference,
                                              formatFee(part.cents),
                                            ].join(" · "),
                                          })),
                                      ),
                                    ),
                                  })
                                }
                              >
                                Annuler ce versement
                              </button>
                            )
                          )}
                        </p>
                      ))}
                    </details>
                  )}
                </div>
                <span className={late ? "late" : ""}>
                  {late && "En retard · "}
                  {b.balance ? formatFee(b.balance) : "Soldé"}
                </span>
              </div>
            );
          })}
          <div className="hub-actions">
            <button
              className="secondary"
              onClick={() => onMatter(m.id, "honoraires")}
            >
              {m.closed
                ? "Consulter les honoraires"
                : "Ouvrir la préfacturation"}
            </button>
            {trialReceipts && !m.closed && !!a.unpaid && (
              <button
                className="secondary"
                onClick={() => choose(invoices.filter((i) => i.m.id === m.id))}
              >
                Régler ce dossier
              </button>
            )}
          </div>
        </article>
      ))}
      {trialReceipts && reversing && !stale && (
        <ReversePayment reversal={reversing} close={close} refresh={saved} />
      )}
      {trialReceipts && stale ? (
        <Modal workspace title="Sélection à vérifier" onClose={close}>
          <div className="hub-form">
            <p role="alert" ref={focusRow} tabIndex={-1}>
              Un dossier ou un règlement a changé. Vérifiez que les dossiers
              concernés sont ouverts et que leurs soldes sont à jour.
            </p>
            <button className="secondary" onClick={close}>
              Revoir les dossiers
            </button>
          </div>
        </Modal>
      ) : (
        trialReceipts &&
        selection && (
          <Allocation invoices={selection} close={close} refresh={saved} />
        )
      )}
    </>
  );
}

const cents = (s: string) => {
  try {
    return feeInCents(s) ?? 0;
  } catch {
    return NaN;
  }
};
const emptyBasis: Basis = { basis: "instructions", instructions: "" };
function amountError(value: string, balance?: number) {
  if (!value.trim()) return "";
  const amount = cents(value);
  if (!(amount > 0))
    return "Saisissez un montant positif avec deux décimales au maximum.";
  if (balance !== undefined && amount > balance)
    return "Montant supérieur au solde de " + formatFee(balance) + ".";
  return "";
}
function Allocation({
  invoices,
  close,
  refresh,
}: {
  invoices: Invoice[];
  close: () => void;
  refresh: Props["refresh"];
}) {
  const [amount, enter] = useState("");
  const [date, setDate] = useState(dayInParis);
  const [reference, setReference] = useState("");
  const [values, set] = useState<Record<string, string>>({});
  const [bases, setBases] = useState<Record<string, Basis>>({});
  const [proof, updateProof] = useState(blankReceipt(""));
  const [mandates, setMandates] = useState<Record<string, string>>({});
  const [busy, save] = useState(false);
  const [error, setError] = useState("");
  const [confirm, approve] = useState(false);
  const errorId = useId();
  const amountProblem = amountError(amount);
  const future = date > dayInParis();
  const total = cents(amount);
  const selected = invoices.filter(({ bill }) => values[bill.id]?.trim());
  const debtors = new Map(
    selected.map(({ m, bill }) => [
      m.clientId ?? m.id,
      { name: bill.client, title: m.title },
    ]),
  );
  const client = selected[0]?.bill.client ?? "";
  const debtor = debtors.size === 1 ? [...debtors.keys()][0] : undefined;
  const receipt = {
    ...proof,
    ...(debtor ? (bases[debtor] ?? emptyBasis) : emptyBasis),
    payer: proof.capacity === "client" ? client : proof.payer,
  };
  const invalid = selected.some(
    ({ bill }) =>
      !(cents(values[bill.id]) > 0) || cents(values[bill.id]) > bill.balance,
  );
  const remaining =
    total - selected.reduce((s, i) => s + cents(values[i.bill.id]), 0);
  const ready =
    !!receipt.payer.trim() &&
    !!receipt.accounting.trim() &&
    [...debtors.keys()].every((id) => bases[id]?.instructions?.trim()) &&
    (receipt.capacity === "client"
      ? debtors.size === 1
      : [...debtors.keys()].every((id) => mandates[id]?.trim())) &&
    !!reference.trim() &&
    !!date &&
    !future &&
    total > 0 &&
    remaining === 0 &&
    !invalid &&
    selected.length <= 500;
  async function submit() {
    if (!ready || !confirm || busy) return;
    save(true);
    setError("");
    try {
      await api("/cabinet/billing", {
        reference,
        date,
        cents: total,
        confirmed: true,
        selections: selected.map(({ bill, m, expected }) => ({
          batchId: bill.id,
          clientId: m.clientId,
          receipt: {
            ...receipt,
            ...bases[m.clientId ?? m.id],
            mandate:
              receipt.capacity === "agent" ? mandates[m.clientId ?? m.id] : "",
          },
          matterId: m.id,
          expected,
          cents: cents(values[bill.id]),
        })),
      });
      close();
      refresh(
        "Règlement " +
          reference +
          " enregistré sur " +
          selected.length +
          " facture(s).",
      );
    } catch (e) {
      setError((e as Error).message);
      if ([403, 404, 409].includes((e as { status: number }).status)) refresh();
      approve(false);
    } finally {
      save(false);
    }
  }
  return (
    <Modal
      workspace
      wide
      title="Ventiler un règlement"
      onClose={close}
      closeDisabled={busy}
    >
      <form
        className="hub-form"
        inert={busy}
        onChange={() => setError("")}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="hub-fields">
          <label>
            Référence du règlement
            <input
              required
              maxLength={160}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                approve(false);
              }}
            />
          </label>
          <label>
            Date du versement
            <input
              required
              type="date"
              max={dayInParis()}
              aria-invalid={future}
              aria-describedby={future ? errorId + "-date" : undefined}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                approve(false);
              }}
            />
            {future && (
              <small className="late" id={errorId + "-date"}>
                La date du versement ne peut pas être future.
              </small>
            )}
          </label>
          <label>
            Montant reçu (€)
            <input
              required
              inputMode="decimal"
              aria-invalid={!!amountProblem}
              aria-describedby={amountProblem ? errorId : undefined}
              value={amount}
              onChange={(e) => {
                enter(e.target.value);
                approve(false);
              }}
            />
            {amountProblem && (
              <small className="late" id={errorId}>
                {amountProblem}
              </small>
            )}
          </label>
        </div>
        <p>
          Renseignez uniquement les factures concernées, dans la limite de 500.
          Vérifiez le client et le dossier de chaque ligne.
        </p>
        {invoices.map(({ bill: b, m }) => {
          const value = values[b.id] ?? "";
          const problem = amountError(value, b.balance);
          const messageId = errorId + "-" + b.id;
          return (
            <label key={b.id} className="hub-row">
              <span>
                <strong>
                  {b.invoice.reference} · {b.client}
                </strong>{" "}
                · {m.title} {m.reference}
                <br />
                Solde de {formatFee(b.balance)} · Échéance le{" "}
                {feeDate(b.invoice.due)}
                {problem && (
                  <small className="late" id={messageId}>
                    <br />
                    {problem}
                  </small>
                )}
              </span>
              <input
                aria-label={
                  "Montant pour " +
                  b.invoice.reference +
                  " · " +
                  m.title +
                  " (€)"
                }
                inputMode="decimal"
                placeholder="0,00 €"
                value={value}
                aria-invalid={!!problem}
                aria-describedby={problem ? messageId : undefined}
                onChange={(e) => {
                  set({ ...values, [b.id]: e.target.value });
                  approve(false);
                }}
              />
            </label>
          );
        })}
        {selected.length > 0 && (
          <ReceiptFields
            receipt={receipt}
            client={client}
            change={(r) => {
              if (r.payer !== receipt.payer || r.capacity !== receipt.capacity)
                setMandates({});
              updateProof(r);
              // Keep instructions attached to the same verified debtor,
              // including when the selection shrinks back to one invoice.
              if (debtor)
                setBases({
                  ...bases,
                  [debtor]: { basis: r.basis, instructions: r.instructions },
                });
              approve(false);
            }}
            requireAgent={debtors.size > 1}
            mandates={[...debtors].map(([id, d]) => (
              <fieldset key={id} className="hub-form">
                <legend>
                  {d.name} · {d.title}
                </legend>
                <label>
                  Référence du mandat vérifié pour {d.name}
                  <input
                    maxLength={200}
                    required
                    value={mandates[id] ?? ""}
                    onChange={(e) => {
                      setMandates({ ...mandates, [id]: e.target.value });
                      approve(false);
                    }}
                  />
                </label>
                {debtors.size > 1 && (
                  <Instructions
                    receipt={bases[id] ?? emptyBasis}
                    patch={(changes) => {
                      setBases({
                        ...bases,
                        [id]: {
                          ...(bases[id] ?? emptyBasis),
                          ...changes,
                        },
                      });
                      approve(false);
                    }}
                  />
                )}
              </fieldset>
            ))}
          />
        )}
        <p role="status">
          {selected.length > 500
            ? "Répartissez le règlement sur 500 factures au maximum."
            : !amount.trim()
              ? "Indiquez le montant reçu pour vérifier la répartition."
              : invalid || !Number.isFinite(remaining) || total <= 0
                ? "Utilisez des montants positifs à deux décimales au plus, sans dépasser les soldes."
                : remaining < 0
                  ? "En excédent · " + formatFee(-remaining)
                  : "Reste à répartir · " + formatFee(remaining)}{" "}
          · {selected.length} facture{selected.length > 1 ? "s" : ""}
        </p>
        <label className="hub-check">
          <input
            type="checkbox"
            checked={confirm}
            required
            disabled={!ready || busy}
            onChange={(e) => approve(e.target.checked)}
          />
          J’ai vérifié le payeur, les débiteurs et la concordance de chaque
          affectation avec les justificatifs.
        </label>
        {error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error}
          </p>
        )}
        <div className="hub-actions">
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={close}
          >
            Annuler
          </button>
          <button
            className="primary"
            type="submit"
            disabled={!ready || !confirm || busy}
          >
            Enregistrer le règlement
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Reversal = {
  reference: string;
  summary: string;
  shares: {
    batchId: string;
    matterId: string;
    expected: number;
    label: string;
  }[];
};
function ReversePayment({
  reversal,
  close,
  refresh,
}: {
  reversal: Reversal;
  close: () => void;
  refresh: Props["refresh"];
}) {
  const [busy, save] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState("");
  const [accounting, setAccounting] = useState("");
  const ready = !!reason.trim() && !!accounting.trim();
  async function submit() {
    if (busy || !ready || !confirmed) return;
    save(true);
    setError("");
    try {
      await api("/cabinet/billing", {
        kind: "reverse",
        reference: reversal.reference,
        confirmed: true,
        shares: reversal.shares.map(({ batchId, matterId, expected }) => ({
          batchId,
          matterId,
          expected,
        })),
        correction: { reason, accounting },
      });
      close();
      refresh(
        "Versement annulé. En cas de nouvelle saisie, utilisez une référence distincte et rapprochez les écritures.",
      );
    } catch (e) {
      setConfirmed(false);
      setError((e as Error).message);
      if ([403, 404, 409].includes((e as { status: number }).status)) refresh();
    } finally {
      save(false);
    }
  }
  return (
    <Modal
      workspace
      title="Annuler ce versement"
      onClose={close}
      closeDisabled={busy}
    >
      <form
        className="hub-form"
        onChange={() => setError("")}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <strong>
          {reversal.reference} · Annulation de toutes les affectations
        </strong>
        {reversal.shares.map((s) => (
          <p key={s.batchId}>{s.label}</p>
        ))}
        <p>
          Les soldes seront rétablis. L’historique conservera le versement et
          son annulation. Aucun mouvement bancaire.
        </p>
        <label>
          Motif de correction
          <input
            name="reason"
            required
            maxLength={200}
            disabled={busy}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setConfirmed(false);
            }}
          />
        </label>
        <label>
          Référence comptable de correction
          <input
            name="accounting"
            required
            maxLength={200}
            disabled={busy}
            value={accounting}
            onChange={(e) => {
              setAccounting(e.target.value);
              setConfirmed(false);
            }}
          />
        </label>
        <label className="hub-check">
          <input
            type="checkbox"
            required
            disabled={busy || !ready}
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Je confirme l’annulation de l’ensemble du versement fictif.
        </label>
        {error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error}
          </p>
        )}
        <div className="hub-actions">
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={close}
          >
            Retour
          </button>
          <button className="primary" disabled={busy || !ready || !confirmed}>
            Confirmer l’annulation
          </button>
        </div>
      </form>
    </Modal>
  );
}
