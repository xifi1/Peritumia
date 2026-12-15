import {
  isDepositPolicyUrl,
  type DepositPrivacyNotice,
} from "../shared/client-deposits";
import "./client-deposits.css";

export default function DepositNotice({
  notice,
  context = "deposit",
}: {
  notice?: DepositPrivacyNotice | null;
  context?: "deposit" | "questionnaire" | "portal";
}) {
  return (
    <section className="deposit-privacy" aria-label="Vos données personnelles">
      <h2>Vos données personnelles</h2>
      <p>
        {context === "deposit"
          ? "Lorsqu’un justificatif est accepté, son original est conservé dans le dossier."
          : context === "questionnaire"
            ? "Le cabinet recueille vos réponses pour examiner votre demande. Le brouillon est chiffré dans le navigateur avant sauvegarde sur son serveur. Le cabinet peut lire les réponses envoyées."
            : "Le cabinet traite vos échanges et enregistre les consultations, demandes de téléchargement, confirmations et signatures éventuelles pour suivre le dossier."}{" "}
        L’expiration du lien ferme l’accès. Les éléments déjà transmis au
        cabinet restent soumis à ses règles de conservation.
      </p>
      {notice ? (
        <>
          <dl>
            <dt>Cabinet responsable</dt>
            <dd>{notice.controllerName}</dd>
            <dt>Contact pour les données personnelles</dt>
            <dd>{notice.contact}</dd>
            {notice.processing && (
              <>
                <dt>Finalités et bases légales</dt>
                <dd>{notice.processing}</dd>
              </>
            )}
            {notice.recipients && (
              <>
                <dt>Destinataires et transferts</dt>
                <dd>{notice.recipients}</dd>
              </>
            )}
            <dt>Durée ou critères de conservation</dt>
            <dd>{notice.retention}</dd>
            {notice.rights && (
              <>
                <dt>Exercice des droits et précisions</dt>
                <dd>{notice.rights}</dd>
              </>
            )}
          </dl>
          {isDepositPolicyUrl(notice.policyUrl) && (
            <a href={notice.policyUrl} rel="noreferrer">
              Consulter la notice complète
            </a>
          )}
        </>
      ) : (
        <p>
          Avant de saisir ou d’envoyer des informations, demandez la notice du
          cabinet à la personne qui vous a envoyé ce lien.
        </p>
      )}
      <details>
        <summary>Vos droits auprès du cabinet</summary>
        <p>
          Vous pouvez demander l’accès à vos données, leur rectification et,
          selon les conditions applicables, leur effacement, la limitation du
          traitement ou la portabilité. Vous pouvez aussi, selon le cas, vous
          opposer au traitement ou retirer votre consentement pour l’avenir.
          Vous pouvez adresser une réclamation à la{" "}
          <a
            href="https://www.cnil.fr/fr/plaintes"
            target="_blank"
            rel="noreferrer"
          >
            CNIL
          </a>
          .
        </p>
      </details>
    </section>
  );
}
