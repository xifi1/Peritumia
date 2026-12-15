import { ArrowUpRight, Buildings } from "@phosphor-icons/react";
import { useState } from "react";
import { api } from "./api";
import { useFlushInputDrafts } from "./inputDrafts";
import type { Identity, Matter } from "./types";
import type { MatterSection } from "./MatterWorkspace";
import "./trial-workspace.css";

export function TrialEntry({
  identity,
  disabled,
  act,
  onIdentityChange,
}: {
  identity: Identity;
  disabled: boolean;
  act: (work: () => Promise<void>) => Promise<void>;
  onIdentityChange: (value: Identity) => void;
}) {
  const flush = useFlushInputDrafts();
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  if (identity.workspace.isTrial) {
    const owner =
      identity.localTrial &&
      identity.workspace.role === "admin" &&
      identity.trialWorkspaceId === identity.workspace.id;
    return (
      <section className="trial-entry" aria-label="Gestion de l’essai">
        <Buildings size={22} aria-hidden />
        <div>
          <strong>Cabinet fictif partagé</strong>
          <p>
            Les imports et modifications persistent dans la base et ses
            sauvegardes. N’utilisez que des données fictives. Les invitations se
            font par lien, sans envoi automatique de courriel. Réservez les
            liens à vos testeurs.
          </p>
          {owner && confirming && (
            <div className="trial-confirm">
              <p>
                Cette action irréversible efface l’espace d’essai, y compris les
                dossiers privés, pièces et travaux de tous ses membres. Les
                comptes, autres espaces, journaux de sécurité, sauvegardes et
                copies téléchargées sont conservés.
              </p>
              <label>
                Saisissez EFFACER pour confirmer
                <input
                  autoComplete="off"
                  disabled={disabled}
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="secondary"
                disabled={disabled}
                onClick={() => {
                  setConfirmation("");
                  setConfirming(false);
                }}
              >
                Annuler
              </button>
              <button
                type="button"
                className="danger"
                disabled={disabled || confirmation !== "EFFACER"}
                onClick={() =>
                  void act(async () => {
                    await flush();
                    onIdentityChange(
                      await api<Identity>(
                        "/account/teams/trial",
                        {
                          workspaceId: identity.workspace.id,
                          confirmation,
                        },
                        "DELETE",
                      ),
                    );
                  })
                }
              >
                Confirmer l’effacement
              </button>
            </div>
          )}
        </div>
        {owner && !confirming && (
          <button
            type="button"
            className="secondary"
            disabled={disabled}
            onClick={() => setConfirming(true)}
          >
            Effacer l’essai
          </button>
        )}
      </section>
    );
  }
  if (!identity.localTrial || identity.workspace.role === "reader") return null;
  const existing = !!identity.trialWorkspaceId;
  return (
    <section className="trial-entry" aria-label="Essai local">
      <Buildings size={22} aria-hidden />
      <div>
        <strong>Cabinet des Alizés</strong>
        <p>
          {existing
            ? "Retrouvez vos essais dans un espace distinct. Vos modifications y sont conservées."
            : "Essayez deux dossiers fictifs sans clé IA. Un espace distinct sera créé sur cette installation et inclus dans ses sauvegardes. N’y importez aucun dossier réel."}
        </p>
      </div>
      <button
        type="button"
        className="secondary"
        disabled={disabled}
        onClick={() =>
          void act(async () => {
            await flush();
            onIdentityChange(
              await api<Identity>("/account/teams/trial", {
                workspaceId: identity.workspace.id,
                confirmed: true,
              }),
            );
          })
        }
      >
        {existing ? "Reprendre l’essai" : "Essayer avec des dossiers fictifs"}
      </button>
    </section>
  );
}

export function TrialGuide({
  matters,
  onMatter,
  onBilling,
  onAccount,
}: {
  matters: Matter[];
  onMatter: (id: string, section: MatterSection) => void;
  onBilling?: () => void;
  onAccount: () => void;
}) {
  const example = matters.find((m) => m.reference === "ESSAI-01");
  return (
    <section className="trial-guide" aria-label="Parcours d’essai">
      <div>
        <strong>Vous travaillez dans le cabinet d’essai.</strong>
        <p>
          Données fictives uniquement. Les imports et modifications restent
          enregistrés et peuvent être sauvegardés. Les membres invités voient
          les dossiers partagés.
        </p>
      </div>
      <div className="trial-links">
        {example && (
          <>
            <button onClick={() => onMatter(example.id, "analyse")}>
              Vérifier la date de livraison <ArrowUpRight />
            </button>
            <button onClick={() => onMatter(example.id, "execution")}>
              Relire le jugement <ArrowUpRight />
            </button>
          </>
        )}
        {onBilling && (
          <button onClick={onBilling}>
            Répartir un règlement <ArrowUpRight />
          </button>
        )}
        <button onClick={onAccount}>
          Changer d’espace <ArrowUpRight />
        </button>
      </div>
    </section>
  );
}
