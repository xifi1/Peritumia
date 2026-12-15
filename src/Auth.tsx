import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import App from "./App";
import { InputDraftProvider } from "./inputDrafts";
import {
  IdentityConfirmation,
  proof,
  SessionWarning,
  type Challenge,
  type SessionTime,
} from "./AccountSecurity";
import AccountLayout from "./AccountLayout";
import AccountRecovery, { type RecoveryAction } from "./AccountRecovery";
import { api } from "./api";
import type { Identity } from "./types";
import "./accounts.css";

function readAccountLink() {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  return {
    invitation: fragment.get("invitation") || query.get("invitation") || "",
    reset: fragment.get("reset") || "",
    verify: fragment.get("verify") || "",
  };
}
export default function Auth() {
  const [linkData, setLinkData] = useState(readAccountLink);
  const [recovery, setRecovery] = useState<RecoveryAction | "">(() =>
    linkData.reset ? "reset" : linkData.verify ? "verify" : "",
  );
  const [mfa, setMfa] = useState<Challenge>();
  const [notice, setNotice] = useState("");
  const [serverMode, setServerMode] = useState(false);
  const [mailEnabled, setMailEnabled] = useState(false);
  useEffect(() => {
    if (linkData.invitation || linkData.reset || linkData.verify)
      history.replaceState(null, "", "/app");
  }, [linkData]);
  const [identity, updateIdentity] = useState<
    Identity & { session?: SessionTime }
  >();
  const revision = useRef(0);
  function setIdentity(value: Identity | undefined) {
    revision.current++;
    updateIdentity(value);
  }
  const [loading, setLoading] = useState(true);
  const [register, setRegister] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);
  const switchingForm = useRef(false);
  useLayoutEffect(() => {
    if (!switchingForm.current) return;
    switchingForm.current = false;
    firstField.current?.focus();
  }, [register]);
  const [firstAccount, setFirstAccount] = useState(false);
  const [legacyClaimRequired, setLegacyClaimRequired] = useState(false);
  const [kind, setKind] = useState("individual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState(() => linkData.invitation);
  const [invite, setInvite] = useState<{
    workspaceName: string;
    email: string;
    role: string;
  }>();
  useEffect(() => {
    const followLink = () => {
      const next = readAccountLink();
      if (!next.invitation && !next.reset && !next.verify) return;
      setMfa(undefined);
      setLinkData(next);
      setToken(next.invitation);
      setInvite(undefined);
      setRecovery(next.reset ? "reset" : next.verify ? "verify" : "");
      setError("");
      setNotice("");
    };
    window.addEventListener("hashchange", followLink);
    window.addEventListener("popstate", followLink);
    return () => {
      window.removeEventListener("hashchange", followLink);
      window.removeEventListener("popstate", followLink);
    };
  }, []);
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const version = revision.current;
      try {
        const result = await api<Identity>("/auth/me");
        if (alive && revision.current === version) updateIdentity(result);
      } catch (e: any) {
        if (alive && revision.current === version && e.status === 401) {
          updateIdentity(undefined);
          setFirstAccount(!!e.firstAccount);
          setLegacyClaimRequired(!!e.legacyClaimRequired);
          setServerMode(!!e.serverMode);
          setMailEnabled(!!e.mailEnabled);
        } else if (alive && revision.current === version) setError(e.message);
      } finally {
        if (alive) setLoading(false);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 30000);
    const expired = () => {
      setIdentity(undefined);
      void refresh();
    };
    window.addEventListener("peritumia-auth-expired", expired);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("peritumia-auth-expired", expired);
    };
  }, []);
  const activeUser = identity?.user.id;
  useEffect(() => {
    if (!activeUser) return;
    let last = 0;
    const activity = () => {
      if (Date.now() - last < 30_000) return;
      last = Date.now();
      void api<{ session: SessionTime }>("/account/activity", {})
        .then((r) =>
          window.dispatchEvent(
            new CustomEvent("peritumia-session-activity", {
              detail: r.session,
            }),
          ),
        )
        .catch(() => {
          last = 0;
        });
    };
    const trustedActivity = (event: Event) => {
      if (event.isTrusted) activity();
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const name of events)
      window.addEventListener(name, trustedActivity, {
        passive: true,
        capture: true,
      });
    window.addEventListener("peritumia-office-activity", activity);
    return () => {
      for (const name of events)
        window.removeEventListener(name, trustedActivity, true);
      window.removeEventListener("peritumia-office-activity", activity);
    };
  }, [activeUser]);
  useEffect(() => {
    let alive = true;
    if (token)
      api("/auth/invitation", { token })
        .then((value) => {
          if (alive) setInvite(value);
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    return () => {
      alive = false;
    };
  }, [token]);
  function consumed() {
    setToken("");
    setInvite(undefined);
    history.replaceState(null, "", "/app");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    revision.current++;
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const next = await api<
        Identity & { verificationRequired?: boolean; mfa?: Challenge }
      >(register ? "/auth/register" : "/auth/login", {
        ...form,
        kind,
        ...(register && token ? { invitation: token } : {}),
      });
      if (next.mfa) {
        setMfa(next.mfa);
        setFirstAccount(false);
        setNotice("");
      } else if (next.verificationRequired) {
        setFirstAccount(false);
        setNotice(
          "Compte créé. Consultez votre messagerie pour vérifier votre adresse avant de vous connecter. Vous pouvez demander un nouveau lien ci-dessous.",
        );
      } else setIdentity(next);
      if (register && token) consumed();
      setRegister(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    revision.current++;
    await api("/auth/logout", {});
    window.dispatchEvent(new Event("peritumia-auth-expired"));
    setIdentity(undefined);
    setRegister(false);
    setError("");
  }
  if (loading)
    return (
      <div className="auth-screen" role="status">
        Ouverture de votre espace…
      </div>
    );
  if (recovery)
    return (
      <AccountRecovery
        key={`${recovery}:${linkData.reset}:${linkData.verify}`}
        action={recovery}
        token={recovery === "reset" ? linkData.reset : linkData.verify}
        onBack={(message) => {
          setRecovery("");
          setRegister(false);
          setError("");
          setNotice(message || "");
          if (message) setIdentity(undefined);
        }}
      />
    );
  if (mfa && !identity)
    return (
      <AccountLayout
        title={
          mfa.mode === "create"
            ? "Inscrire votre clé d’accès"
            : "Confirmer la connexion"
        }
        description={
          mfa.mode === "create"
            ? "Utilisez le déverrouillage d’un appareil ou une clé de sécurité physique pour protéger votre compte."
            : "Validez votre présence avec une clé d’accès enregistrée sur ce compte."
        }
      >
        {error && (
          <p role="alert" className="account-error">
            {error}
          </p>
        )}
        <p>
          {mfa.mode === "create"
            ? "Vous pourrez ajouter une clé de secours dans les paramètres. Un e-mail ne permet pas de remplacer une clé perdue."
            : "Votre mot de passe seul ne suffit pas pour ouvrir les dossiers."}
        </p>
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            revision.current++;
            try {
              const answer = await proof(mfa);
              const next = await api<Identity & { mfa?: Challenge }>(
                "/auth/complete",
                answer,
              );
              setMfa(next.mfa);
              if (!next.mfa) setIdentity(next);
            } catch (e: any) {
              if (e.status) {
                setMfa(undefined);
                setError(
                  "La vérification n’a pas abouti. Reconnectez-vous pour réessayer.",
                );
              } else setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy
            ? "Vérification…"
            : mfa.mode === "create"
              ? "Inscrire ma clé"
              : "Utiliser ma clé"}
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setMfa(undefined);
            setError("");
          }}
        >
          Retour à la connexion
        </button>
      </AccountLayout>
    );
  if (identity && !token)
    return (
      <>
        <IdentityConfirmation key={identity.user.id + identity.workspace.id} />
        <SessionWarning session={identity.session} />
        <InputDraftProvider
          key={`${identity.user.id}:${identity.workspace.id}:${identity.workspace.role}:${identity.accessEpoch ?? 0}`}
          identity={identity}
        >
          <App
            identity={identity}
            onIdentityChange={setIdentity}
            onLogout={logout}
          />
        </InputDraftProvider>
      </>
    );
  return (
    <AccountLayout
      title={
        identity
          ? "Rejoindre le cabinet"
          : register
            ? "Créer votre compte"
            : token
              ? "Rejoindre le cabinet"
              : "Bienvenue"
      }
      description={
        identity
          ? "Acceptez l’invitation pour accéder aux dossiers partagés du cabinet."
          : register
            ? token
              ? "Créez votre compte pour rejoindre le cabinet qui vous invite."
              : "Créez un espace individuel ou un espace commun pour votre cabinet."
            : token
              ? "Connectez-vous ou créez un compte avec l’adresse indiquée dans votre invitation."
              : "Connectez-vous pour retrouver vos dossiers et vos connexions."
      }
    >
      {invite && (
        <p className="auth-invitation">
          Invitation à rejoindre <strong>{invite.workspaceName}</strong> pour{" "}
          {invite.email}.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      {identity ? (
        <>
          <IdentityConfirmation
            key={identity.user.id + identity.workspace.id}
          />
          <p>Vous êtes connecté avec {identity.user.email}.</p>
          <button
            className="primary"
            disabled={busy || !invite}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                setIdentity(
                  await api("/account/invitations/accept", { token }),
                );
                consumed();
              } catch (e: any) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Accepter l’invitation
          </button>
          <button className="secondary" onClick={() => void logout()}>
            Changer de compte
          </button>
          <button className="text-button" onClick={consumed}>
            Revenir à mon espace
          </button>
        </>
      ) : (
        <>
          <form onSubmit={submit}>
            {register && (
              <label>
                Nom complet
                <input
                  name="name"
                  ref={firstField}
                  required
                  autoComplete="name"
                  maxLength={100}
                />
              </label>
            )}
            <label>
              Adresse e-mail
              <input
                name="email"
                ref={register ? undefined : firstField}
                type="email"
                required
                autoComplete="username"
                defaultValue={invite?.email}
                key={invite?.email || "email"}
              />
            </label>
            <label>
              Mot de passe
              <input
                key={register ? "new-password" : "current-password"}
                name="password"
                type="password"
                required
                minLength={register ? 15 : 1}
                maxLength={128}
                aria-describedby={register ? "auth-password-help" : undefined}
                autoComplete={register ? "new-password" : "current-password"}
              />
            </label>
            {register && (
              <p className="field-help" id="auth-password-help">
                Au moins 15 caractères. Choisissez une phrase unique.
              </p>
            )}
            {register && !token && (
              <>
                <label>
                  Type de compte
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    <option value="individual">Individuel</option>
                    <option value="team">Cabinet / équipe</option>
                  </select>
                </label>
                {kind === "team" && (
                  <label>
                    Nom du cabinet
                    <input name="workspaceName" required maxLength={120} />
                  </label>
                )}
              </>
            )}
            {register &&
              firstAccount &&
              (serverMode || legacyClaimRequired) && (
                <label>
                  {legacyClaimRequired
                    ? "Code de reprise du pilote"
                    : "Code d’installation"}
                  <input
                    name="setupToken"
                    type="password"
                    required
                    autoComplete="off"
                    maxLength={256}
                  />
                  <span className="field-help">
                    {legacyClaimRequired
                      ? "Lisez le fichier legacy-claim.key dans le répertoire de données de cette installation."
                      : "Fourni par l’administrateur qui a installé le serveur."}
                  </span>
                </label>
              )}
            {register && firstAccount && legacyClaimRequired && (
              <p className="field-help">
                Premier compte : les données existantes du pilote seront
                reprises dans votre espace personnel privé.
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy
                ? "Patientez…"
                : register
                  ? "Créer mon compte"
                  : "Se connecter"}
            </button>
          </form>
          <div className="auth-options">
            {token && (
              <button
                className="text-button"
                onClick={() => {
                  consumed();
                  setRegister(false);
                  setError("");
                  setNotice("");
                }}
              >
                Continuer sans cette invitation
              </button>
            )}
            {(!serverMode || firstAccount || token || register) && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => {
                  switchingForm.current = true;
                  setRegister(!register);
                  setError("");
                }}
              >
                {register ? "J’ai déjà un compte" : "Créer un compte"}
              </button>
            )}
            {!register && serverMode && !firstAccount && !token && (
              <p className="field-help">
                Pour créer un compte, demandez une invitation à votre cabinet.
              </p>
            )}
            {!register && mailEnabled && (
              <>
                <button
                  className="text-button"
                  onClick={() => setRecovery("forgot")}
                >
                  Mot de passe oublié ?
                </button>
                <button
                  className="text-button"
                  onClick={() => setRecovery("verification")}
                >
                  Renvoyer le lien de vérification
                </button>
              </>
            )}
          </div>
        </>
      )}
      <p className="auth-footnote">
        Vos identifiants de connexion sont propres à cette installation
        Peritumia.
      </p>
    </AccountLayout>
  );
}
