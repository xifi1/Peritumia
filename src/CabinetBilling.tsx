import { useState } from "react";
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
import { Modal } from "./components";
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
  const stale = selection?.some(
    (i) =>
      revisions.get(i.bill.id) !== i.expected ||
      byId.get(i.m.id)?.clientId !== i.m.clientId,
  );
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
                      <summary>Règlements ({b.payments.length})</summary>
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
      {reversing && trialReceipts && (
        <ReversePayment
          reversal={reversing}
          close={() => reverse(undefined)}
          refresh={refresh}
        />
      )}
      {stale ? (
        <Modal
          workspace
          title="Sélection à vérifier"
          onClose={() => choose(undefined)}
        >
          <div className="hub-form">
            <p role="alert">
              Un dossier ou un règlement a changé. Vérifiez les soldes avant de
              reprendre la ventilation.
            </p>
            <button className="secondary" onClick={() => choose(undefined)}>
              Revoir les dossiers
            </button>
          </div>
        </Modal>
      ) : (
        selection && (
          <Allocation
            invoices={selection}
            close={() => choose(undefined)}
            refresh={refresh}
          />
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
  const total = cents(amount);
  const selected = invoices.filter(({ bill }) => !!values[bill.id]);
  const debtors = new Map(
    selected.map(({ m, bill }) => [
      m.clientId ?? m.id,
      { name: bill.client, title: m.title },
    ]),
  );
  const client = selected[0]?.bill.client ?? "";
  const receipt = {
    ...proof,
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
    (debtors.size > 1
      ? [...debtors.keys()].every((id) => bases[id]?.instructions?.trim())
      : !!receipt.instructions.trim()) &&
    (receipt.capacity === "client"
      ? debtors.size === 1
      : [...debtors.keys()].every((id) => mandates[id]?.trim())) &&
    !!reference.trim() &&
    !!date &&
    date <= dayInParis() &&
    !!total &&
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
            ...(debtors.size > 1 && bases[m.clientId ?? m.id]),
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
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="hub-form"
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
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                approve(false);
              }}
            />
          </label>
          <label>
            Montant reçu (€)
            <input
              required
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                enter(e.target.value);
                approve(false);
              }}
            />
          </label>
        </div>
        <p>
          Renseignez uniquement les factures concernées, dans la limite de 500.
          Vérifiez le client et le dossier de chaque ligne.
        </p>
        {invoices.map(({ bill: b, m }) => (
          <label key={b.id} className="hub-row">
            <span>
              <strong>
                {b.invoice.reference} · {b.client}
              </strong>{" "}
              · {m.title} {m.reference}
              <br />
              Solde de {formatFee(b.balance)} · Échéance le{" "}
              {feeDate(b.invoice.due)}
            </span>
            <input
              aria-label={
                "Montant pour " + b.invoice.reference + " · " + m.title + " (€)"
              }
              inputMode="decimal"
              placeholder="0,00 €"
              value={values[b.id] || ""}
              onChange={(e) => {
                set({ ...values, [b.id]: e.target.value });
                approve(false);
              }}
            />
          </label>
        ))}
        {selected.length > 0 && (
          <ReceiptFields
            receipt={receipt}
            client={client}
            change={(r) => {
              updateProof(r);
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
                    receipt={
                      bases[id] ?? { basis: "instructions", instructions: "" }
                    }
                    patch={(changes) => {
                      setBases({
                        ...bases,
                        [id]: {
                          ...(bases[id] ?? {
                            basis: "instructions",
                            instructions: "",
                          }),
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
          {!amount.trim()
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
            disabled={!ready || busy}
            onChange={(e) => approve(e.target.checked)}
          />
          J’ai vérifié le payeur, les débiteurs et la concordance de chaque
          affectation avec les justificatifs.
        </label>
        {error && <p role="alert">{error}</p>}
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
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const data = new FormData(form);
    save(true);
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
        correction: {
          reason: data.get("reason"),
          accounting: data.get("accounting"),
        },
      });
      close();
      refresh(
        "Versement annulé. En cas de nouvelle saisie, utilisez une référence distincte et rapprochez les écritures.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      save(false);
    }
  }
  return (
    <Modal
      workspace
      title="Annuler ce versement"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="hub-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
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
          <input name="reason" required maxLength={200} />
        </label>
        <label>
          Référence comptable de correction
          <input name="accounting" required maxLength={200} />
        </label>
        <label className="hub-check">
          <input type="checkbox" required />
          Je confirme l’annulation de l’ensemble du versement fictif.
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          Confirmer l’annulation
        </button>
      </form>
    </Modal>
  );
}
