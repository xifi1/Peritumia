import type { FeeSummary } from "../shared/cabinet";
import { formatFee } from "../shared/matter-fees";
export function Balances({ rows }: { rows: FeeSummary[] }) {
  const sum = (key: Exclude<keyof FeeSummary, "matterId">) =>
    rows.reduce((s, r) => s + r[key], 0);
  const missing = sum("missing");
  const overdue = sum("overdue");
  return (
    <>
      <dl className="hub-balances">
        <div>
          <dt>À préparer</dt>
          <dd>{formatFee(sum("charges"))}</dd>
        </div>
        <div>
          <dt>Provisions disponibles</dt>
          <dd>{formatFee(sum("provisions"))}</dd>
        </div>
        <div>
          <dt>Factures à rattacher</dt>
          <dd>{formatFee(sum("awaitingInvoice"))}</dd>
        </div>
        <div>
          <dt>Reste à encaisser</dt>
          <dd>{formatFee(sum("unpaid"))}</dd>
        </div>
        <div>
          <dt>Dont en retard</dt>
          <dd className={overdue ? "late" : ""}>{formatFee(overdue)}</dd>
        </div>
      </dl>
      {missing > 0 && (
        <p className="late">
          {missing} ligne{missing > 1 ? "s" : ""} à chiffrer avant facturation.
        </p>
      )}
    </>
  );
}
