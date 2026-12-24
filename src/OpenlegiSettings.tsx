import { useRef, useState, type FormEvent } from "react";
import { BookOpen, UploadSimple, Trash } from "@phosphor-icons/react";
import { api } from "./api";
import { focusRow } from "./components";
import RemovalButton from "./RemovalButton";
import {
  parseOpenlegiConfig,
  parseOpenlegiImport,
  type OpenlegiConfig,
  type OpenlegiStatus,
} from "../shared/openlegi";

export default function OpenlegiSettings({
  status,
  onChange,
  canManage,
  team,
  onSources,
  storageLocation,
}: {
  status?: OpenlegiStatus;
  canManage: boolean;
  team: boolean;
  storageLocation: string;
  onChange: (status: OpenlegiStatus) => void;
  onSources?: () => void;
}) {
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [imported, setImported] = useState<OpenlegiConfig>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);
  function resetFields() {
    setUrl("");
    setToken("");
    setImported(undefined);
    if (fileInput.current) fileInput.current.value = "";
  }
  async function importFile(file?: File) {
    const id = ++requestId.current;
    setError("");
    setNotice("");
    resetFields();
    if (!file) return;
    try {
      if (file.size > 65536)
        throw new Error("La configuration JSON dépasse 64 Ko.");
      const config = parseOpenlegiImport(await file.text());
      if (requestId.current !== id) return;
      setImported(config);
      setNotice(
        "Configuration importée. Cliquez sur Tester et enregistrer pour l’utiliser.",
      );
    } catch (error) {
      if (requestId.current === id) setError((error as Error).message);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    ++requestId.current;
    try {
      const config = imported ?? parseOpenlegiConfig({ url, token });
      const next = await api<OpenlegiStatus>("/openlegi/config", config);
      onChange(next);
      resetFields();
      setNotice("Votre connexion Openlegi est enregistrée pour cet espace.");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      onChange(await api<OpenlegiStatus>("/openlegi/connect", {}));
      setNotice("Votre connexion Openlegi a été vérifiée.");
    } catch (error) {
      setError((error as Error).message);
      const latest = await api<{ openlegi: OpenlegiStatus }>("/status").catch(
        () => undefined,
      );
      if (latest) onChange(latest.openlegi);
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    setError("");
    setNotice("");
    ++requestId.current;
    try {
      onChange(
        await api<OpenlegiStatus>("/openlegi/config", undefined, "DELETE"),
      );
      resetFields();
      setNotice("Votre connexion Openlegi a été supprimée de cet espace.");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="settings-panel openlegi-settings"
      aria-labelledby="openlegi-settings-title"
    >
      <header className="openlegi-heading">
        <h2 id="openlegi-settings-title">
          {team ? "Connexion Openlegi du cabinet" : "Votre connexion Openlegi"}
        </h2>
        {onSources && (
          <button
            className="text-button"
            type="button"
            disabled={busy}
            onClick={onSources}
          >
            Consulter les sources
          </button>
        )}
      </header>
      <p>
        {team
          ? "Tous les membres utilisent la connexion configurée par l’administrateur du cabinet."
          : "Ajoutez votre propre accès Openlegi pour vos recherches et les appels de l’assistant."}
      </p>
      <div className="connection-row">
        <BookOpen size={27} aria-hidden="true" />
        <div>
          <strong>
            {status?.connected
              ? "Connexion établie"
              : status?.configured
                ? "Connexion à vérifier"
                : "Aucune connexion configurée"}
          </strong>
          <small>
            {status?.tools || 0}{" "}
            {status?.tools === 1 ? "outil disponible" : "outils disponibles"}
          </small>
        </div>
        {status?.configured && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void verify()}
          >
            Vérifier la connexion
          </button>
        )}
      </div>
      {canManage && (
        <form onSubmit={(event) => void submit(event)}>
          <fieldset disabled={busy}>
            <legend>
              {status?.configured
                ? "Remplacer ma connexion"
                : "Configurer ma connexion"}
            </legend>
            {imported ? (
              <div className="openlegi-import-ready">
                <strong>Configuration MCP prête</strong>
                <p>
                  L’URL et les en-têtes ont été lus. Les identifiants restent
                  masqués.
                </p>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    ++requestId.current;
                    resetFields();
                    setNotice("");
                  }}
                >
                  Revenir à la saisie manuelle
                </button>
              </div>
            ) : (
              <>
                <label>
                  URL du serveur MCP
                  <input
                    type="url"
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    placeholder="https://votre-serveur-mcp.example/mcp"
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                </label>
                <label>
                  <span>
                    Token Openlegi <small>(facultatif)</small>
                  </span>
                  <input
                    type="password"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Votre token personnel"
                  />
                </label>
                <p className="field-help">
                  Utilisez l’URL et les identifiants fournis pour votre accès
                  Openlegi. HTTPS est requis, sauf pour un serveur local.
                </p>
              </>
            )}
            <div className="openlegi-form-actions">
              <button
                type="submit"
                className="primary"
                disabled={!imported && !url.trim()}
              >
                {busy ? "Connexion en cours…" : "Tester et enregistrer"}
              </button>
              <label className="secondary openlegi-import-button">
                <UploadSimple size={17} aria-hidden="true" />
                Importer un fichier JSON
                <input
                  ref={fileInput}
                  type="file"
                  accept=".json,application/json"
                  aria-label="Importer une configuration Openlegi JSON"
                  onChange={(event) => void importFile(event.target.files?.[0])}
                />
              </label>
            </div>
            <p className="field-help">
              Formats acceptés : une connexion avec « url » et « headers », ou
              une entrée Openlegi dans « mcpServers » / « mcp_servers ». Aucun
              programme du fichier n’est exécuté.
            </p>
          </fieldset>
        </form>
      )}
      {canManage && status?.configured && (
        <RemovalButton
          title="Supprimer la connexion Openlegi ?"
          detail={
            team
              ? "Les membres du cabinet ne pourront plus interroger Openlegi avec cette connexion."
              : "Vous devrez configurer de nouveau cet accès pour interroger Openlegi depuis cet espace."
          }
          action="Confirmer la suppression"
          className="secondary"
          disabled={busy}
          onConfirm={() => void disconnect()}
        >
          <Trash size={16} aria-hidden="true" />
          Supprimer ma connexion
        </RemovalButton>
      )}
      {error && (
        <p
          className="openlegi-form-error"
          role="alert"
          tabIndex={-1}
          ref={focusRow}
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          className="openlegi-form-notice"
          role="status"
          tabIndex={-1}
          ref={focusRow}
        >
          {notice}
        </p>
      )}
      <p className="field-help">
        Connexion chiffrée {storageLocation} et réservée à cet espace. Les
        identifiants ne sont jamais renvoyés au navigateur. Ils restent
        disponibles après déconnexion ou redémarrage.
      </p>
    </section>
  );
}
