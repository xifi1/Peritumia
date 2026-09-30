import { useEffect, useRef, useState, type FormEvent } from "react";
import App from "./App";
import { api } from "./api";
import type { Identity } from "./types";
import "./accounts.css";

export default function Auth() {
  const [identity, updateIdentity] = useState<Identity>();
  const revision = useRef(0);
  function setIdentity(value: Identity | undefined) {
    revision.current++;
    updateIdentity(value);
  }
  const [loading, setLoading] = useState(true);
  const [register, setRegister] = useState(false);
  const [firstAccount, setFirstAccount] = useState(false);
  const [kind, setKind] = useState("individual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState(
    () => new URLSearchParams(location.search).get("invitation") || "",
  );
  const [invite, setInvite] = useState<{
    workspaceName: string;
    email: string;
    role: string;
  }>();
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
  useEffect(() => {
    let alive = true;
    if (token)
      api(`/auth/invitation/${encodeURIComponent(token)}`)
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
      const next = await api<Identity>(
        register ? "/auth/register" : "/auth/login",
        { ...form, kind, ...(register && token ? { invitation: token } : {}) },
      );
      setIdentity(next);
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
  if (identity && !token)
    return (
      <App
        key={`${identity.user.id}:${identity.workspace.id}:${identity.workspace.role}`}
        identity={identity}
        onIdentityChange={setIdentity}
        onLogout={logout}
      />
    );
  return (
    <main className="auth-screen">
      <a className="auth-brand" href="/">
        Peritumia
      </a>
      <section className="auth-card">
        <span className="eyebrow">VOTRE ESPACE JURIDIQUE</span>
        <h1>
          {identity
            ? "Rejoindre le cabinet"
            : register
              ? "Créer votre compte"
              : "Bienvenue"}
        </h1>
        {invite && (
          <p>
            Invitation à rejoindre <strong>{invite.workspaceName}</strong> pour{" "}
            {invite.email}.
          </p>
        )}
        {error && (
          <p className="account-error" role="alert">
            {error}
          </p>
        )}
        {identity ? (
          <>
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
            <p>
              {register
                ? "Un compte individuel ou un espace commun pour votre cabinet."
                : "Connectez-vous pour retrouver vos dossiers et vos connexions."}
            </p>
            <form onSubmit={submit}>
              {register && (
                <label>
                  Nom complet
                  <input
                    name="name"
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
                  name="password"
                  type="password"
                  required
                  minLength={register ? 12 : 1}
                  maxLength={128}
                  autoComplete={register ? "new-password" : "current-password"}
                />
              </label>
              {register && (
                <p className="field-help">Au moins 12 caractères.</p>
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
              {register && firstAccount && (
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
            <button
              className="text-button"
              onClick={() => {
                setRegister(!register);
                setError("");
              }}
            >
              {register ? "J’ai déjà un compte" : "Créer un compte"}
            </button>
          </>
        )}
        <p className="field-help">
          Installation locale de test · Vos identifiants de connexion sont
          propres à cette installation.
        </p>
      </section>
    </main>
  );
}
