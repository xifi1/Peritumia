import {
  isDepositPolicyUrl,
  type DepositPrivacyNotice,
} from "../shared/client-deposits";
import "./client-deposits.css";

export default function DepositNotice({
  notice,
}: {
  notice?: DepositPrivacyNotice | null;
}) {
  return (
    <section className="deposit-privacy" aria-label="Vos données personnelles">
      <h2>Vos données personnelles</h2>
      <p>
        Lorsqu’un justificatif est accepté, son original est conservé dans le
        dossier. L’expiration du lien ferme l’accès au dépôt.
      </p>
      {notice ? (
        <>
          <dl>
            <dt>Cabinet responsable</dt>
            <dd>{notice.controllerName}</dd>
            <dt>Contact pour les données personnelles</dt>
            <dd>{notice.contact}</dd>
            <dt>Durée ou critères de conservation</dt>
            <dd>{notice.retention}</dd>
          </dl>
          {isDepositPolicyUrl(notice.policyUrl) && (
            <a href={notice.policyUrl} rel="noreferrer">
              Consulter la notice complète
            </a>
          )}
        </>
      ) : (
        <p>
          Pour connaître la durée de conservation de vos pièces ou exercer vos
          droits, contactez la personne qui vous a envoyé ce lien.
        </p>
      )}
    </section>
  );
}
