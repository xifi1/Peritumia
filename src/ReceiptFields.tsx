import type { Receipt } from "../shared/matter-fees";

export const blankReceipt = (client: string): Receipt => ({
  payer: client,
  capacity: "client",
  mandate: "",
  basis: "instructions",
  instructions: "",
  accounting: "",
});

export function ReceiptFields({
  receipt,
  change,
  client,
  mandates,
  requireAgent = false,
}: {
  receipt: Receipt;
  change: (value: Receipt) => void;
  client: string;
  requireAgent?: boolean;
  mandates?: React.ReactNode;
}) {
  const patch = (values: Partial<Receipt>) => change({ ...receipt, ...values });
  return (
    <>
      <p>
        Essai fictif uniquement. Saisissez les références de contrôle sans
        recopier de coordonnées bancaires.
      </p>
      <label>
        Qualité du payeur
        <select
          value={receipt.capacity}
          onChange={(e) => {
            const capacity = e.target.value as Receipt["capacity"];
            patch({
              capacity,
              payer: capacity === "client" ? client : "",
              mandate: "",
            });
          }}
        >
          <option value="client" disabled={requireAgent}>
            Client débiteur
          </option>
          <option value="agent">Mandataire du ou des débiteurs</option>
        </select>
      </label>
      {requireAgent && (
        <p>
          Débiteurs distincts ou identités non rapprochées. Vérifiez le mandat
          de chacun, ou rapprochez les dossiers du même client depuis « Fiches
          clients ».
        </p>
      )}
      <label>
        Nom du payeur
        <input
          required
          maxLength={200}
          value={receipt.payer}
          readOnly={receipt.capacity === "client"}
          onChange={(e) => patch({ payer: e.target.value })}
        />
      </label>
      {receipt.capacity === "agent" &&
        (mandates ?? (
          <label>
            Référence du mandat vérifié pour {client}
            <input
              required
              maxLength={200}
              value={receipt.mandate}
              onChange={(e) => patch({ mandate: e.target.value })}
            />
          </label>
        ))}
      {!requireAgent && <Instructions receipt={receipt} patch={patch} />}
      <label>
        Référence comptable de rapprochement
        <input
          required
          maxLength={200}
          value={receipt.accounting}
          onChange={(e) => patch({ accounting: e.target.value })}
        />
      </label>
    </>
  );
}

export function ReceiptDetail({ receipt }: { receipt?: Receipt }) {
  if (!receipt) return null;
  return (
    <small>
      {" "}
      · {receipt.capacity === "client" ? "Client" : "Mandataire"} ·{" "}
      {receipt.payer}
      {receipt.mandate && " · Mandat " + receipt.mandate} ·{" "}
      {receipt.basis === "default" ? "Ordre légal" : "Instructions"} ·{" "}
      {receipt.instructions} · Réf. comptable {receipt.accounting}
    </small>
  );
}

export const trialNotice = (trial?: boolean) =>
  trial
    ? "Essai fictif uniquement. Aucun paiement bancaire ni enregistrement comptable automatique."
    : "Les règlements et provisions se saisissent dans votre logiciel comptable. Leur simulation est réservée au cabinet d’essai fictif. Vérifiez tout solde dans votre comptabilité avant de relancer.";

export type Basis = Pick<Receipt, "basis" | "instructions">;
export function Instructions({
  receipt,
  patch,
}: {
  receipt: Basis;
  patch: (updated: Partial<Basis>) => void;
}) {
  return (
    <>
      <label>
        Fondement de l’imputation
        <select
          value={receipt.basis}
          onChange={(e) =>
            patch({
              basis: e.target.value as Receipt["basis"],
              instructions: "",
            })
          }
        >
          <option value="instructions">Instructions du débiteur</option>
          <option value="default">
            Sans instructions · ordre légal vérifié
          </option>
        </select>
      </label>
      {receipt.basis === "default" && (
        <small>
          Pour les dettes d’un même débiteur, vérifiez l’exigibilité, son
          intérêt, l’ancienneté puis le prorata à égalité (article 1342-10 du
          Code civil).
        </small>
      )}
      <label>
        {receipt.basis === "default"
          ? "Justification de l’ordre retenu"
          : "Référence des instructions vérifiées"}
        <input
          required
          maxLength={200}
          value={receipt.instructions}
          onChange={(e) => patch({ instructions: e.target.value })}
        />
      </label>
    </>
  );
}
