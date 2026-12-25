import InstalledSources from "./InstalledSources";
import { TrialEntry } from "./TrialWorkspace";
import { useFlushInputDrafts, useInputDraft } from "./inputDrafts";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { focusRow, useFocusReturn } from "./components";
import type { Identity, Role } from "./types";
import DepositNoticeSettings from "./DepositNoticeSettings";
const roles: Record<Role, string> = {
  admin: "Administrateur",
  editor: "Éditeur",
  reader: "Lecteur",
};
type Member = { id: string; name: string; email: string; role: Role };
type Invitation = { id: string; email: string; role: Role; expires: number };
type TeamData = {
  members: Member[];
  invitations: Invitation[];
  mailEnabled: boolean;
};
type InviteDraft = { invitationEmail: string; invitationRole?: Role };
const emptyInvite: InviteDraft = { invitationEmail: "" };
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
  const [data, setData] = useState<TeamData>();
  const [memberError, setMemberError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const returnTo = useFocusReturn(busy);
  const [link, setLink] = useState<{
    id: string;
    url: string;
    email: string;
  }>();
  const admin = identity.workspace.role === "admin",
    team = identity.workspace.kind === "team";
  const [invite, setInvite] = useState(emptyInvite);
  const [teamName, setTeamName] = useState("");
  function editInvite(value: InviteDraft) {
    setLink(undefined);
    setInvite(value);
  }
  const invitationDraft = useInputDraft(
    admin && team ? "account-invitation" : null,
    "",
    invite,
    editInvite,
    { requireLoaded: true },
  );
  const teamDraft = useInputDraft(
    "account-new-team",
    "",
    { teamName },
    (saved) => setTeamName(saved.teamName),
    { requireLoaded: true },
  );
  async function refresh(signal?: AbortSignal) {
    setMemberError("");
    try {
      const current = await api<TeamData>(
        "/account/members",
        undefined,
        "GET",
        signal,
      );
      if (signal?.aborted) return;
      setData(current);
      return true;
    } catch (e) {
      if (signal?.aborted) return;
      setData(undefined);
      setMemberError((e as Error).message);
    }
  }
  useEffect(() => {
    if (!team) return;
    const request = new AbortController();
    void refresh(request.signal);
    return () => request.abort();
  }, [identity.workspace.id, team]);
  const flushDrafts = useFlushInputDrafts();
  async function act(work: () => Promise<void>) {
    if (busy) return;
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
        <p role="alert" className="account-error" tabIndex={-1} ref={focusRow}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" tabIndex={-1} ref={focusRow}>
          {notice}
        </p>
      )}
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
            {memberError ? (
              <>
                <p
                  role="alert"
                  className="account-error"
                  tabIndex={-1}
                  ref={focusRow}
                >
                  {memberError}
                </p>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      if (await refresh()) setNotice("Membres actualisés.");
                    })
                  }
                >
                  Actualiser les membres
                </button>
              </>
            ) : (
              !data && (
                <p role="status">Chargement des membres et des invitations…</p>
              )
            )}
            {data?.members.map((m) => (
              <div className="account-member" key={m.id}>
                <div id={`member-${m.id}`}>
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
                      aria-describedby={`member-${m.id}`}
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
                          setNotice("Rôle mis à jour.");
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
                      aria-describedby={`member-${m.id}`}
                      onClick={(event) => {
                        returnTo.current = event.currentTarget;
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
                          setNotice("Membre retiré du cabinet.");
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
            Les administrateurs gèrent les membres et les connexions. Les
            éditeurs créent et modifient les contenus. Les lecteurs peuvent
            consulter et exporter les documents, sans accès aux conversations
            IA.
          </p>
          {admin && (
            <>
              <h3>Inviter un membre</h3>
              <form
                onSubmit={(e) => {
                  const b = form(e);
                  if (busy || !data || !invitationDraft.ready) return;
                  void act(async () => {
                    if (!(await invitationDraft.flush()))
                      throw new Error(
                        "Vérifiez votre brouillon avant de créer ou d’envoyer une invitation.",
                      );
                    const i = await api("/account/invitations", b);
                    await invitationDraft.clearSubmitted?.();
                    setInvite(emptyInvite);
                    setLink(
                      i.sent
                        ? undefined
                        : {
                            id: i.id,
                            email: invite.invitationEmail,
                            url: `${location.origin}/app#invitation=${encodeURIComponent(i.token)}`,
                          },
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
                        disabled={!invitationDraft.ready}
                        value={invite.invitationEmail}
                        onChange={(e) =>
                          editInvite(
                            e.target.value
                              ? { ...invite, invitationEmail: e.target.value }
                              : emptyInvite,
                          )
                        }
                        required
                      />
                    </label>
                    <label>
                      Rôle
                      <select
                        name="role"
                        disabled={!invitationDraft.ready}
                        value={
                          invite.invitationRole &&
                          Object.hasOwn(roles, invite.invitationRole)
                            ? invite.invitationRole
                            : "editor"
                        }
                        onChange={(e) =>
                          editInvite({
                            ...invite,
                            invitationRole: e.target.value as Role,
                          })
                        }
                      >
                        {Object.entries(roles).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {data && (
                    <button
                      className="primary"
                      disabled={!invitationDraft.ready}
                    >
                      {data.mailEnabled
                        ? "Envoyer l’invitation par e-mail"
                        : "Créer le lien d’invitation"}
                    </button>
                  )}
                </fieldset>
              </form>
              {link && (
                <div className="invitation-link">
                  <label>
                    Lien d’invitation
                    <input
                      readOnly
                      ref={focusRow}
                      aria-describedby="invitation-destination"
                      value={link.url}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await navigator.clipboard.writeText(link.url);
                        setNotice("Lien copié.");
                      })
                    }
                  >
                    Copier le lien
                  </button>
                  <p className="field-help" id="invitation-destination">
                    À transmettre à {link.email}. Ce lien est valable 7 jours et
                    utilisable une seule fois.
                  </p>
                </div>
              )}
              {data?.invitations.map((i) => (
                <div className="account-member" key={i.id}>
                  <span id={`invitation-${i.id}`}>
                    {i.email} · {roles[i.role]}
                    <small>
                      Expire le{" "}
                      {new Date(i.expires).toLocaleDateString("fr-FR")}
                    </small>
                  </span>
                  <button
                    className="danger-text"
                    aria-describedby={`invitation-${i.id}`}
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api(
                          `/account/invitations/${i.id}`,
                          undefined,
                          "DELETE",
                        );
                        if (link?.id === i.id) setLink(undefined);
                        setNotice("Invitation révoquée.");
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
            if (busy || !teamDraft.ready) return;
            void act(async () => {
              if (!(await teamDraft.flush()))
                throw new Error(
                  "Vérifiez votre brouillon avant de créer un cabinet.",
                );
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
              disabled={busy || !teamDraft.ready}
              required
              maxLength={120}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </label>
          <button className="secondary" disabled={busy || !teamDraft.ready}>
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
