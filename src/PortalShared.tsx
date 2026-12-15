import type { PortalFees, PortalDocument } from "../shared/client-portal";
import { feeDate, feeLabels, formatFee } from "../shared/matter-fees";
import "./client-portal.css";
export const when = (date: string) =>
  new Date(date).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const titleOf = (doc: PortalDocument) =>
  doc.title +
  " · v" +
  doc.number +
  " · " +
  (doc.final ? "Définitif" : "Projet");
export function FeeLines({ fees }: { fees: PortalFees }) {
  return (
    <details className="portal-fees">
      <summary>
        Relevé d’activité · honoraires · révision {fees.revision}
      </summary>
      <p>
        Montants TTC. Ce relevé ne vaut ni facture ni compte définitif. Il ne
        présente pas les règlements de factures ni le solde. Avant tout
        règlement définitif, consultez le compte détaillé remis séparément par
        le cabinet.
      </p>
      {fees.lines.map((l, i) => (
        <div className="portal-line" key={i}>
          <div>
            <small>
              {feeDate(l.date)} · {feeLabels[l.kind]}
            </small>
            <div>{l.label}</div>
          </div>
          <strong>
            {l.cents === null ? "Montant à préciser" : formatFee(l.cents)}
          </strong>
        </div>
      ))}
    </details>
  );
}
