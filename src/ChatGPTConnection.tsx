import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";
import { api } from "./api";
import type { OpenAIOAuthStatus } from "./types";
import chatGPTLogo from "./assets/chatgpt-logo-white.svg";

export function ChatGPTUsageLink() {
  return (
    <a
      href="https://chatgpt.com/settings/usage"
      target="_blank"
      rel="noreferrer"
    >
      Gérer mon utilisation ChatGPT{" "}
      <ArrowUpRight size={14} aria-hidden="true" />
    </a>
  );
}

export function ChatGPTConnection({
  status,
  readOnly,
  disabled,
  onChange,
}: {
  status?: OpenAIOAuthStatus;
  readOnly: boolean;
  disabled: boolean;
  onChange: (value: OpenAIOAuthStatus) => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [manualLink, setManualLink] = useState("");
  const [revocationNeeded, setRevocationNeeded] = useState(false);
  const operation = useRef(0);

  useEffect(() => {
    if (!status?.pending) return;
    const generation = operation.current;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const next = await api<OpenAIOAuthStatus>(
          "/openai/oauth",
          undefined,
          "GET",
          controller.signal,
        );
        if (controller.signal.aborted || generation !== operation.current)
          return;
        onChange(next);
        setError("");
        if (!next.pending) {
          setManualLink("");
          return;
        }
      } catch (e) {
        if (controller.signal.aborted || generation !== operation.current)
          return;
        setError((e as Error).message);
      }
      timer = setTimeout(check, 2000);
    }
    timer = setTimeout(check, 1000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [status?.pending, onChange]);

  async function connect() {
    if (!status) return;
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    setError("");
    setRevocationNeeded(false);
    setWorking(true);
    try {
      const result = await api<{ url: string }>("/openai/oauth/start", {});
      const url = new URL(result.url);
      if (url.origin !== "https://auth.openai.com")
        throw new Error("L’adresse de connexion OpenAI est invalide.");
      if (popup && !popup.closed) popup.location.replace(url.href);
      else setManualLink(url.href);
      onChange({ ...status, pending: true, error: undefined });
    } catch (e) {
      popup?.close();
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  async function disconnect() {
    if (!status) return;
    setWorking(true);
    setError("");
    try {
      const { revoked } = await api<{ revoked: boolean }>(
        "/openai/oauth",
        undefined,
        "DELETE",
      );
      operation.current++;
      setManualLink("");
      setRevocationNeeded(!revoked);
      onChange({
        available: status.available,
        pending: false,
        connected: false,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="chatgpt-connection">
      <p>
        Les demandes utilisent le quota ou les crédits de votre compte ChatGPT
        éligible. Ce compte vous est personnel dans cet espace.
      </p>
      {status?.connected && (
        <p role="status">
          <strong>Compte ChatGPT connecté</strong>
          {status.email && <> · {status.email}</>}
        </p>
      )}
      {!status?.connected && status?.registered && (
        <p>
          Compte ChatGPT enregistré{status.email && <> · {status.email}</>}.
          Autorisez l’utilisation du forfait pour reprendre les demandes.
        </p>
      )}
      {readOnly && (
        <p>
          Votre rôle de lecteur permet uniquement la consultation de cet espace.
        </p>
      )}
      {status?.pending && (
        <p role="status">
          Autorisation en attente dans ChatGPT. Revenez ici après avoir validé
          l’accès au forfait.
        </p>
      )}
      {manualLink && status?.pending && (
        <a href={manualLink} target="_blank" rel="noreferrer">
          Ouvrir la connexion ChatGPT dans un nouvel onglet
        </a>
      )}
      {!status?.available && status && (
        <p>
          {status.unavailableReason ||
            "La connexion au forfait ChatGPT est indisponible sur cette installation."}
        </p>
      )}
      {status?.available && !status.pending && !readOnly && (
        <button
          type="button"
          className={status.connected ? "secondary" : "chatgpt-signin"}
          data-oai-siwc-button=""
          disabled={working || disabled}
          onClick={() => void connect()}
        >
          {!status.connected && (
            <img src={chatGPTLogo} width="20" height="20" alt="" />
          )}
          {status.connected
            ? "Reconnecter mon compte ChatGPT"
            : "Continuer avec ChatGPT"}
        </button>
      )}
      {(status?.registered || status?.connected || status?.pending) && (
        <div className="button-row">
          {status.connected && <ChatGPTUsageLink />}
          <button
            type="button"
            className="danger-text"
            disabled={working || disabled || readOnly}
            onClick={() => void disconnect()}
          >
            {status.connected
              ? "Déconnecter mon compte ChatGPT"
              : status.registered
                ? "Retirer le compte enregistré"
                : "Annuler la connexion"}
          </button>
        </div>
      )}
      {revocationNeeded && (
        <p role="status">
          La connexion a été retirée de Peritumia. Pour révoquer l’autorisation
          chez OpenAI, ouvrez les réglages de votre compte. <ChatGPTUsageLink />
        </p>
      )}
      {(error || status?.error) && (
        <p className="account-error" role="alert">
          {error || status?.error}
        </p>
      )}
    </div>
  );
}
