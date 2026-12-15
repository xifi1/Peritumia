import InstalledSources from "./InstalledSources";
import { TrialEntry } from "./TrialWorkspace";
import { useFlushInputDrafts, useInputDraft } from "./inputDrafts";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import type { Identity, Role } from "./types";
import DepositNoticeSettings from "./DepositNoticeSettings";
const roles: Record<Role, string> = {
  admin: "Administrateur",
  editor: "Éditeur",
  reader: "Lecteur",
};
type Member = { id: string; name: string; email: string; role: Role };
type Invitation = { id: string; email: string; role: Role; expires: number };
export default function AccountSettings({
  identity,
  onIdentityChange,
  onLogout,
  blockTrial,
}: {
  identity: Identity;
  onIdentityChange: (v: Identity) => void;
  onLogout: () => Promise<void>;
  blockTrial?: boolean;
}) {
  const [data, setData] = useState<{
    members: Member[];
    invitations: Invitation[];
    mailEnabled?: boolean;
  }>({ members: [], invitations: [] });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const admin = identity.workspace.role === "admin",
    team = identity.workspace.kind === "team";
  const [invitationEmail, setInvitationEmail] = useState("");
  const [teamName, setTeamName] = useState("");
  const invitationDraft = useInputDraft(
    admin && team ? "account-invitation" : null,
    "",
    { invitationEmail },
    (saved) => setInvitationEmail(saved.invitationEmail),
  );
  const teamDraft = useInputDraft(
    "account-new-team",
    "",
    { teamName },
    (saved) => setTeamName(saved.teamName),
  );
  const refresh = async () => setData(await api("/account/members"));
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, [identity.workspace.id]);
  const flushDrafts = useFlushInputDrafts();
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function form(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget));
  }
  return (
    <div className="account-settings">
      {error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <section className="settings-panel">
        <h2>Mon compte</h2>
        <InstalledSources />
        <p>
          <strong>{identity.user.name}</strong> · {identity.user.email}
        </p>
        <label>
          Espace actif
          <select
            disabled={busy}
            aria-describedby="account-workspace-help"
            value={identity.workspace.id}
            onChange={(e) => {
              const workspaceId = e.target.value;
              void act(async () => {
                await flushDrafts();
                onIdentityChange(
                  await api("/account/workspace", { workspaceId }),
                );
              });
            }}
          >
            {identity.workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {roles[w.role]}
              </option>
            ))}
          </select>
        </label>
        <p>
          {identity.workspace.isTrial
            ? "Espace d’essai partagé. Les connexions à l’IA et à la messagerie sont désactivées. Certains services de recherche et l’éditeur peuvent utiliser le réseau."
            : team
              ? "Les connexions IA et Openlegi sont celles du cabinet. Elles sont administrées pour tous ses membres."
              : "Cet espace utilise exclusivement vos propres clés API et votre connexion Openlegi."}
        </p>
        <p className="field-help" id="account-workspace-help">
          Changer d’espace ferme le document ouvert. Enregistrez vos
          modifications au préalable.
        </p>
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              await flushDrafts();
              await onLogout();
            })
          }
        >
          Se déconnecter
        </button>
      </section>
      <TrialEntry
        identity={identity}
        disabled={busy || !!blockTrial}
        act={act}
        onIdentityChange={onIdentityChange}
      />
      {team && (
        <section className="settings-panel">
          <h2>{identity.workspace.name}</h2>
          <p>
            Les dossiers partagés sont visibles par tous les membres. Les
            dossiers privés et travaux sans dossier restent personnels.
          </p>
          <div className="account-members">
            {data.members.map((m) => (
              <div className="account-member" key={m.id}>
                <div>
                  <strong>
                    {m.name}
                    {m.id === identity.user.id ? " (vous)" : ""}
                  </strong>
                  <small>{m.email}</small>
                </div>
                {admin ? (
                  <>
                    <select
                      aria-label={`Rôle de ${m.name}`}
                      value={m.role}
                      disabled={busy}
                      onChange={(e) =>
                        void act(async () => {
                          await api(
                            `/account/members/${m.id}`,
                            { role: e.target.value },
                            "PATCH",
                          );
                          await refresh();
                          onIdentityChange(await api("/auth/me"));
                        })
                      }
                    >
                      {Object.entries(roles).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <button
                      className="danger-text"
                      disabled={busy}
                      onClick={() => {
                        void act(async () => {
                          const path = `/account/members/${m.id}`;
                          const summary = await api<{
                            links: number;
                            invitations: number;
                            calendars: number;
                            documents: number;
                          }>(path + "/departure");
                          if (
                            !confirm(
                              [
                                `Retirer ${m.name} du cabinet ?`,
                                "",
                                "L’accès au cabinet sera coupé. Les accès suivants seront révoqués.",
                                `Liens clients émis par ce membre · ${summary.links}`,
                                `Invitations en cours · ${summary.invitations}`,
                                `Abonnements à l’agenda · ${summary.calendars}`,
                                "",
                                `Pièces et brouillons conservés dans les dossiers partagés auxquels vous avez accès · ${summary.documents}`,
                                "Les questionnaires de premier contact de ce membre seront aussi fermés. Vérifiez séparément ses délégations externes et les copies déjà téléchargées.",
                              ].join("\n"),
                            )
                          )
                            return;
                          await api(path, undefined, "DELETE");
                          if (m.id === identity.user.id) return onLogout();
                          await refresh();
                          onIdentityChange(await api("/auth/me"));
                        });
                      }}
                    >
                      Retirer
                    </button>
                  </>
                ) : (
                  <span>{roles[m.role]}</span>
                )}
              </div>
            ))}
          </div>
          <p className="field-help">
            Administrateur : membres et connexions. Éditeur : création et
            modification. Lecteur : consultation et export.
          </p>
          {admin && (
            <>
              <h3>Inviter un membre</h3>
              <form
                onSubmit={(e) => {
                  const b = form(e);
                  void act(async () => {
                    const i = await api("/account/invitations", b);
                    await invitationDraft.clear();
                    setInvitationEmail("");
                    setLink(
                      i.sent
                        ? ""
                        : `${location.origin}/app#invitation=${encodeURIComponent(i.token)}`,
                    );
                    if (i.sent)
                      setNotice(
                        "Invitation confiée au serveur de messagerie. Demandez au membre de consulter sa boîte et les courriers indésirables.",
                      );
                    await refresh();
                  });
                }}
              >
                <fieldset disabled={busy}>
                  {invitationDraft.status}
                  <div className="form-grid">
                    <label>
                      E-mail du membre
                      <input
                        type="email"
                        name="email"
                        value={invitationEmail}
                        onChange={(e) => setInvitationEmail(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Rôle
                      <select name="role" defaultValue="editor">
                        {Object.entries(roles).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button className="primary">
                    {data.mailEnabled
                      ? "Envoyer l’invitation par e-mail"
                      : "Créer le lien d’invitation"}
                  </button>
                </fieldset>
              </form>
              {link && (
                <div className="invitation-link">
                  <label>
                    Lien d’invitation
                    <input
                      readOnly
                      value={link}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <button
                    className="secondary"
                    onClick={() =>
                      void act(async () => {
                        await navigator.clipboard.writeText(link);
                        setNotice("Lien copié.");
                      })
                    }
                  >
                    Copier le lien
                  </button>
                  <p className="field-help">
                    À transmettre au membre. Valable 7 jours, une seule
                    utilisation, pour cette adresse e-mail.
                  </p>
                </div>
              )}
              {data.invitations.map((i) => (
                <div className="account-member" key={i.id}>
                  <span>
                    {i.email} · {roles[i.role]}
                    <small>
                      Expire le{" "}
                      {new Date(i.expires).toLocaleDateString("fr-FR")}
                    </small>
                  </span>
                  <button
                    className="danger-text"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api(
                          `/account/invitations/${i.id}`,
                          undefined,
                          "DELETE",
                        );
                        setLink("");
                        await refresh();
                      })
                    }
                  >
                    Révoquer l’invitation
                  </button>
                </div>
              ))}
            </>
          )}
        </section>
      )}
      {admin && (
        <DepositNoticeSettings
          key={identity.workspace.id}
          workspaceId={identity.workspace.id}
          workspaceName={identity.workspace.name}
        />
      )}
      <section className="settings-panel">
        <h2>Créer un cabinet</h2>
        <p>
          Un nouvel espace avec ses propres dossiers, membres et connexions.
          Votre espace personnel est conservé.
        </p>
        <form
          onSubmit={(e) => {
            const b = form(e);
            void act(async () => {
              await flushDrafts();
              onIdentityChange(
                await api("/account/teams", {
                  ...b,
                  inputDraft:
                    teamDraft.revision() === undefined
                      ? undefined
                      : {
                          key: "account-new-team",
                          ...teamDraft.identity,
                          revision: teamDraft.revision(),
                        },
                }),
              );
            });
          }}
        >
          {teamDraft.status}
          <label>
            Nom du nouveau cabinet
            <input
              name="name"
              required
              maxLength={120}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </label>
          <button className="secondary" disabled={busy}>
            Créer le cabinet
          </button>
        </form>
      </section>
      <section className="settings-panel">
        <h2>Changer mon mot de passe</h2>
        <form
          onSubmit={(e) => {
            const b = form(e),
              element = e.currentTarget;
            void act(async () => {
              onIdentityChange(await api("/account/password", b));
              element.reset();
              setNotice(
                "Mot de passe modifié. Vos autres sessions ont été déconnectées.",
              );
            });
          }}
        >
          <label>
            Mot de passe actuel
            <input
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              required
            />
          </label>
          <label>
            Nouveau mot de passe
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={15}
              maxLength={128}
              aria-describedby="updated-password-help"
            />
          </label>
          <span id="updated-password-help" className="field-help">
            Au moins 15 caractères. Choisissez une phrase unique.
          </span>
          <button className="secondary" disabled={busy}>
            Modifier le mot de passe
          </button>
        </form>
      </section>
    </div>
  );
}
