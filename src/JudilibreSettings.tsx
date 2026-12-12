import { useState, useEffect, type FormEvent } from "react";
import { Scales, Trash } from "@phosphor-icons/react";
import type { JudilibreStatus } from "../shared/judilibre";
import { Busy } from "./components";
import { api } from "./api";
import "./judilibre.css";

const modes = {
  key: "Clé d’API PISTE (KeyId)",
  oauth: "OAuth 2.0 PISTE (client credentials)",
};
export const environments = {
  sandbox: "Bac à sable",
  production: "Production",
};

// Reading the local configuration must never probe the provider automatically.
export function useJudilibreStatus() {
  const [status, setStatus] = useState<JudilibreStatus>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    api<JudilibreStatus>("/judilibre/status", undefined, "GET", request.signal)
      .then((s) => {
        if (!request.signal.aborted) setStatus(s);
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(e.message);
      });
    return () => request.abort();
  }, [attempt]);
  const placeholder = error ? (
    <p role="alert" className="judi-alert">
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
    <Busy text="Lecture des paramètres Judilibre…" />
  );
  return { status, setStatus, placeholder };
}

export default function JudilibreSettings({
  canManage,
  onSearch,
}: {
  canManage: boolean;
  onSearch: () => void;
}) {
  const { status, setStatus, placeholder } = useJudilibreStatus();
  return (
    <section
      className="settings-panel judi-settings"
      aria-label="Connexion Judilibre"
    >
      <header className="judi-line">
        <h2>Connexion Judilibre</h2>
        {status?.configured && (
          <button type="button" className="text-button" onClick={onSearch}>
            Rechercher sur Judilibre
          </button>
        )}
      </header>
      <p>
        La connexion PISTE permet de consulter les décisions judiciaires
        diffusées par la Cour de cassation. Elle s’applique à cet espace et
        fonctionne indépendamment d’Openlegi.
      </p>
      {status ? (
        <Connection
          status={status}
          setStatus={setStatus}
          canManage={canManage}
        />
      ) : (
        placeholder
      )}
    </section>
  );
}

function Connection({
  status,
  setStatus,
  canManage,
}: {
  status: JudilibreStatus;
  setStatus: (s: JudilibreStatus) => void;
  canManage: boolean;
}) {
  const [mode, setMode] = useState(status.mode);
  const [environment, setEnvironment] = useState(status.environment);
  const [keyId, setKeyId] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState<"save" | "test" | "delete">();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const filled =
    mode === "key"
      ? !!keyId.trim()
      : !!clientId.trim() && !!clientSecret.trim();
  const clear = () => {
    setKeyId("");
    setClientId("");
    setClientSecret("");
  };
  function reset() {
    setError("");
    setNotice("");
    setConfirm(false);
  }
  async function operate(action: "save" | "test" | "delete") {
    if (!canManage || busy) return;
    reset();
    setBusy(action);
    try {
      if (action === "test") {
        await api("/judilibre/test", {});
        setNotice("La connexion Judilibre enregistrée fonctionne.");
        return;
      }
      const credentials =
        mode === "key"
          ? { environment, mode, keyId: keyId.trim() }
          : {
              environment,
              mode,
              clientId: clientId.trim(),
              clientSecret: clientSecret.trim(),
            };
      const next = await api<JudilibreStatus>(
        "/judilibre/settings",
        action === "save" ? credentials : undefined,
        action === "save" ? "POST" : "DELETE",
      );
      setStatus(next);
      setEnvironment(next.environment);
      setMode(next.mode);
      setNotice(
        action === "delete"
          ? "Connexion Judilibre supprimée de cet espace."
          : "Accès enregistré. Testez la connexion pour vérifier les identifiants.",
      );
    } catch (e) {
      // Never include a submitted credential in a message visible on this page.
      const message = (e as Error).message;
      setError(
        [keyId, clientId, clientSecret].some(
          (value) => value.trim() && message.includes(value.trim()),
        )
          ? "Impossible de vérifier ces identifiants PISTE."
          : message,
      );
    } finally {
      if (action !== "test") clear();
      setBusy(undefined);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (filled) void operate("save");
  }
  return (
    <>
      <div className="judi-connection">
        <Scales size={24} aria-hidden="true" />
        <div>
          <strong>
            {status.configured
              ? "Accès Judilibre enregistré"
              : "Aucun accès Judilibre enregistré"}
          </strong>
          <p>
            {status.configured
              ? environments[status.environment] + " · " + modes[status.mode]
              : "La recherche nécessite une application PISTE avec accès à Judilibre."}
          </p>
        </div>
        {canManage && status.configured && (
          <button
            className="secondary"
            disabled={!!busy}
            type="button"
            onClick={() => void operate("test")}
          >
            {busy === "test"
              ? "Test en cours…"
              : "Tester la connexion enregistrée"}
          </button>
        )}
      </div>
      {notice && (
        <p role="status" className="judi-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="judi-alert">
          {error}
        </p>
      )}
      {!canManage ? (
        <p>
          Un administrateur de cet espace peut configurer, tester ou supprimer
          la connexion.
        </p>
      ) : (
        <>
          <form onSubmit={submit} autoComplete="off">
            <fieldset disabled={!!busy || confirm}>
              <legend>
                {status.configured
                  ? "Remplacer les identifiants Judilibre"
                  : "Configurer Judilibre"}
              </legend>
              <div className="judi-credentials">
                <label>
                  Environnement PISTE
                  <select
                    value={environment}
                    onChange={(e) => {
                      reset();
                      clear();
                      setEnvironment(
                        e.target.value as JudilibreStatus["environment"],
                      );
                    }}
                  >
                    {Object.entries(environments).map(([v, name]) => (
                      <option key={v} value={v}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Authentification PISTE
                  <select
                    value={mode}
                    onChange={(e) => {
                      reset();
                      clear();
                      setMode(e.target.value as JudilibreStatus["mode"]);
                    }}
                  >
                    {Object.entries(modes).map(([v, name]) => (
                      <option key={v} value={v}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                {mode === "key" ? (
                  <label className="judi-full">
                    Clé d’API PISTE (KeyId)
                    <input
                      required
                      maxLength={2048}
                      autoComplete="off"
                      type="password"
                      spellCheck={false}
                      value={keyId}
                      onChange={(e) => setKeyId(e.target.value)}
                    />
                  </label>
                ) : (
                  <>
                    <label>
                      Identifiant client (Client ID)
                      <input
                        required
                        maxLength={2048}
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="none"
                        value={clientId}
                        onChange={(e) => setClientId(e.target.value)}
                      />
                    </label>
                    <label>
                      Secret client (Client Secret)
                      <input
                        required
                        maxLength={2048}
                        autoComplete="off"
                        type="password"
                        spellCheck={false}
                        value={clientSecret}
                        onChange={(e) => setClientSecret(e.target.value)}
                      />
                    </label>
                  </>
                )}
              </div>
              <p className="judi-hint">
                {environment === "sandbox"
                  ? "Le bac à sable est réservé aux essais. "
                  : ""}
                L’enregistrement ne contacte pas Judilibre. Le test vérifie
                l’accès auprès du service sans transmettre de recherche.
              </p>
              <button className="primary" disabled={!filled}>
                {busy === "save"
                  ? "Enregistrement…"
                  : status.configured
                    ? "Remplacer l’accès Judilibre"
                    : "Enregistrer l’accès Judilibre"}
              </button>
            </fieldset>
          </form>
          {status.configured && (
            <div className="judi-actions">
              {confirm ? (
                <>
                  <p>
                    Les personnes qui utilisent cet espace ne pourront plus
                    interroger Judilibre avec cette connexion.
                  </p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setConfirm(false)}
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void operate("delete")}
                  >
                    Confirmer la suppression
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="text-button"
                  disabled={!!busy}
                  onClick={() => {
                    reset();
                    setConfirm(true);
                  }}
                >
                  <Trash size={15} aria-hidden="true" /> Supprimer la connexion
                  Judilibre
                </button>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
