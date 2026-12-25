import { useEffect, useRef, useState } from "react";
import type { InpiEnvironment, InpiStatus } from "../shared/inpi";
import { api } from "./api";
import { Busy, focusRow } from "./components";
import "./company-search.css";

export const inpiEnvironments = {
  production: "Production",
  sandbox: "Préproduction",
};
export function useInpiStatus() {
  const [status, setStatus] = useState<InpiStatus>();
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<InpiStatus>("/inpi/status", undefined, "GET", c.signal)
      .then((s) => {
        if (!c.signal.aborted) setStatus(s);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [attempt]);
  const placeholder = error ? (
    <p role="alert" className="company-error">
      {error}{" "}
      <button
        type="button"
        className="text-button"
        onClick={() => {
          setError("");
          retry((n) => n + 1);
        }}
      >
        Réessayer
      </button>
    </p>
  ) : (
    <Busy text="Lecture des paramètres INPI…" />
  );
  return { status, setStatus, placeholder };
}

export default function InpiSettings({ canManage }: { canManage: boolean }) {
  const { status, setStatus, placeholder } = useInpiStatus();
  const [environment, setEnvironment] = useState<InpiEnvironment>();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState(false);
  const remove = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState<"save" | "test" | "delete">();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function clearCredentials() {
    setUsername("");
    setPassword("");
  }
  function cancelRemoval() {
    setConfirm(false);
    requestAnimationFrame(() => remove.current?.focus());
  }
  const valid = !!username.trim() && !!password.trim();
  async function run(action: "save" | "test" | "delete") {
    if (
      !status ||
      !canManage ||
      busy ||
      (action !== "delete" && confirm) ||
      (action === "save" && !valid)
    )
      return;
    setBusy(action);
    setConfirm(false);
    setNotice("");
    setError("");
    try {
      if (action === "test") {
        await api("/inpi/test", {});
        setNotice("La connexion INPI enregistrée fonctionne.");
        return;
      }
      const next = await api<InpiStatus>(
        "/inpi/settings",
        action === "save"
          ? {
              environment: environment ?? status.environment,
              username: username.trim(),
              password,
            }
          : undefined,
        action === "save" ? "POST" : "DELETE",
      );
      setStatus(next);
      setEnvironment(undefined);
      setNotice(
        action === "delete"
          ? "Connexion INPI supprimée de cet espace."
          : "Identifiants enregistrés. Testez la connexion INPI pour vérifier l’accès.",
      );
    } catch (e) {
      const message = (e as Error).message;
      setError(
        [username.trim(), password.trim()].some((v) => v && message.includes(v))
          ? "L’INPI a refusé la connexion. Vérifiez les identifiants."
          : message,
      );
    } finally {
      if (action !== "test") clearCredentials();
      setBusy(undefined);
    }
  }
  return (
    <section
      className="settings-panel inpi-settings"
      aria-label="Connexion INPI"
    >
      <h2>Connexion INPI</h2>
      <p>
        Consultez les actes et comptes annuels publics d’une entreprise depuis
        un dossier. Les membres de cet espace utilisent la même connexion. La
        recherche d’entreprises reste disponible sans identifiants INPI.
      </p>
      {!status ? (
        placeholder
      ) : (
        <>
          <div className="company-line">
            <strong>
              {status.configured
                ? "Accès INPI enregistré · " +
                  inpiEnvironments[status.environment]
                : "Aucun accès INPI enregistré"}
            </strong>
            {canManage && status.configured && (
              <button
                type="button"
                className="secondary"
                disabled={!!busy || confirm}
                onClick={() => void run("test")}
              >
                {busy === "test"
                  ? "Test en cours…"
                  : "Tester la connexion INPI"}
              </button>
            )}
          </div>
          {notice && (
            <p role="status" tabIndex={-1} ref={focusRow}>
              {notice}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="company-error"
              tabIndex={-1}
              ref={focusRow}
            >
              {error}
            </p>
          )}
          {!canManage ? (
            <p>Un administrateur peut gérer la connexion de cet espace.</p>
          ) : (
            <>
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("save");
                }}
              >
                <fieldset disabled={!!busy || confirm}>
                  <legend>
                    {status.configured
                      ? "Remplacer les identifiants"
                      : "Configurer l’accès"}
                  </legend>
                  <label>
                    Environnement INPI
                    <select
                      value={environment ?? status.environment}
                      onChange={(e) => {
                        clearCredentials();
                        setNotice("");
                        setError("");
                        setEnvironment(e.target.value as InpiEnvironment);
                      }}
                    >
                      {Object.entries(inpiEnvironments).map(([v, label]) => (
                        <option key={v} value={v}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Identifiant INPI
                    <input
                      required
                      type="email"
                      maxLength={254}
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize="none"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </label>
                  <label>
                    Mot de passe INPI
                    <input
                      required
                      type="password"
                      maxLength={2048}
                      autoComplete="off"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <p className="company-help">
                    {(environment ?? status.environment) === "sandbox" &&
                      "La préproduction sert uniquement aux essais. "}
                    L’enregistrement ne contacte pas l’INPI. Le test vérifie les
                    identifiants déjà enregistrés.
                  </p>
                  <button className="primary" disabled={!valid}>
                    {busy === "save"
                      ? "Enregistrement…"
                      : status.configured
                        ? "Remplacer l’accès INPI"
                        : "Enregistrer l’accès INPI"}
                  </button>
                </fieldset>
              </form>
              {status.configured &&
                (confirm ? (
                  <div
                    className="company-controls"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        cancelRemoval();
                      }
                    }}
                  >
                    <p>
                      Les membres de cet espace ne pourront plus interroger
                      l’INPI. Les pièces déjà importées resteront dans les
                      dossiers.
                    </p>
                    <button
                      type="button"
                      className="secondary"
                      ref={focusRow}
                      onClick={cancelRemoval}
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => void run("delete")}
                    >
                      Confirmer la suppression
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="text-button"
                    disabled={!!busy}
                    ref={remove}
                    onClick={() => {
                      setConfirm(true);
                      setNotice("");
                      setError("");
                    }}
                  >
                    Supprimer la connexion INPI
                  </button>
                ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
