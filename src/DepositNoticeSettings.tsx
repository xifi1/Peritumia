import { useInputDraft } from "./inputDrafts";
import { useEffect, useState } from "react";
import {
  isDepositPolicyUrl,
  type DepositNoticeSettings as NoticeSettings,
  type DepositPrivacyNotice,
} from "../shared/client-deposits";
import { api } from "./api";
import DepositNotice from "./DepositNotice";

function emptyNotice(workspaceName: string): DepositPrivacyNotice {
  return {
    controllerName: workspaceName,
    contact: "",
    retention: "",
    policyUrl: "",
  };
}

export default function DepositNoticeSettings({
  workspaceId,
  workspaceName,
}: {
  workspaceId: string;
  workspaceName: string;
}) {
  const path = `/account/deposit-notice/${encodeURIComponent(workspaceId)}`;
  const [settings, setSettings] = useState<NoticeSettings>();
  const [draft, setDraft] = useState<DepositPrivacyNotice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setSettings(undefined);
    setError("");
    setMessage("");
    setConflict(false);
    api<NoticeSettings>(path, undefined, "GET", request.signal)
      .then((result) => {
        if (request.signal.aborted) return;
        setSettings(result);
        setDraft(result.notice ?? emptyNotice(workspaceName));
      })
      .catch((cause: Error) => {
        if (!request.signal.aborted) setError(cause.message);
      });
    return () => request.abort();
  }, [path, workspaceName, reload]);

  const autosave = useInputDraft(
    settings && draft ? "deposit-notice-" + settings.revision : null,
    "",
    { draft },
    (saved) => setDraft(saved.draft),
  );
  function edit(field: keyof DepositPrivacyNotice, value: string) {
    if (!draft) return;
    setMessage("");
    if (!conflict) setError("");
    setDraft({ ...draft, [field]: value });
  }

  async function save(notice: DepositPrivacyNotice | null) {
    if (!settings || busy || conflict) return;
    setError("");
    setMessage("");
    if (
      notice?.policyUrl.trim() &&
      !isDepositPolicyUrl(notice.policyUrl.trim())
    ) {
      setError(
        "Indiquez une adresse HTTP ou HTTPS sans identifiants pour la notice complète.",
      );
      return;
    }
    setBusy(true);
    try {
      const saved = await api<NoticeSettings>(
        path,
        { expected: settings.revision, notice },
        "PUT",
      );
      await autosave.clear();
      setSettings(saved);
      setDraft(saved.notice ?? emptyNotice(workspaceName));
      setMessage(
        saved.notice
          ? "Notice publiée sur les dépôts, questionnaires et espaces clients."
          : "Notice retirée des dépôts, questionnaires et espaces clients.",
      );
    } catch (cause) {
      setError((cause as Error).message);
      setConflict((cause as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="settings-panel"
      aria-label="Notice de confidentialité des dépôts"
    >
      <h2>Confidentialité des dépôts et espaces clients</h2>
      <p>
        Cette notice s’affiche aussi avant la saisie des questionnaires, y
        compris au premier contact, et dans les espaces clients déjà ouverts
        lors de leur prochaine consultation. Elle est commune à tous les liens
        de cet espace. N’y inscrivez aucune information propre à un client.
      </p>
      <p>
        Avant tout échange réel, précisez chaque usage ou fournissez une notice
        complète séparée dès le premier contact. Indiquez les coordonnées du
        délégué à la protection des données si vous en avez désigné un.
      </p>
      {error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {((!settings && error) || conflict) && (
        <button className="secondary" onClick={() => setReload((n) => n + 1)}>
          {conflict ? "Recharger la version publiée" : "Réessayer"}
        </button>
      )}
      {!settings && !error && <p role="status">Chargement de la notice…</p>}
      {settings && draft && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save(draft);
          }}
        >
          {autosave.status}
          <fieldset disabled={busy}>
            <label>
              Nom du cabinet
              <input
                required
                maxLength={120}
                value={draft.controllerName}
                onChange={(e) => edit("controllerName", e.target.value)}
              />
            </label>
            <label>
              Contact pour les données personnelles
              <input
                required
                maxLength={300}
                value={draft.contact}
                onChange={(e) => edit("contact", e.target.value)}
              />
            </label>
            <label>
              Finalités et bases légales
              <textarea
                maxLength={2500}
                rows={3}
                placeholder="Pour chaque usage, indiquez la finalité, la base applicable, les éventuels intérêts légitimes et les conséquences d’une réponse manquante."
                value={draft.processing ?? ""}
                onChange={(e) => edit("processing", e.target.value)}
              />
            </label>
            <label>
              Destinataires et transferts hors de l’EEE
              <textarea
                maxLength={2000}
                rows={3}
                placeholder="Services habilités, prestataires, pays, garanties et moyen d’en obtenir copie."
                value={draft.recipients ?? ""}
                onChange={(e) => edit("recipients", e.target.value)}
              />
            </label>
            <label>
              Durée ou critères de conservation
              <textarea
                required
                maxLength={1500}
                rows={3}
                value={draft.retention}
                onChange={(e) => edit("retention", e.target.value)}
              />
            </label>
            <label>
              Exercice des droits et précisions du cabinet
              <textarea
                maxLength={2000}
                rows={3}
                placeholder="Modalités pratiques, contacts, droits selon la base légale et éventuelles limites."
                value={draft.rights ?? ""}
                onChange={(e) => edit("rights", e.target.value)}
              />
            </label>
            <label>
              Lien vers la notice complète (facultatif)
              <input
                type="url"
                maxLength={2048}
                value={draft.policyUrl}
                onChange={(e) => edit("policyUrl", e.target.value)}
              />
            </label>
            <details className="deposit-notice-preview">
              <summary>Aperçu côté client</summary>
              <DepositNotice notice={draft} />
            </details>
            <div className="button-row">
              <button type="submit" className="primary" disabled={conflict}>
                Publier la notice
              </button>
              {settings.notice && (
                <button
                  type="button"
                  className="danger-text"
                  disabled={conflict}
                  onClick={() => {
                    if (
                      confirm(
                        "Retirer la notice de tous les dépôts, questionnaires et espaces clients ? Les clients seront invités à contacter l’expéditeur.",
                      )
                    )
                      void save(null);
                  }}
                >
                  Retirer la notice
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
