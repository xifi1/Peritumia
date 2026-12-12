import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import type { PublicPortal, PortalDocument } from "../shared/client-portal";
import { downloadBlob } from "./download";
import { when, titleOf, FeeLines } from "./PortalShared";
import DepositNotice from "./DepositNotice";

type Props = { prefix: string; deposit: (key: string) => ReactNode };
export function PortalPage({ prefix, deposit }: Props) {
  const [portal, setPortal] = useState<PublicPortal>();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ id: string; text: string }>();
  const [target, setTarget] = useState("");
  const [feedback, setFeedback] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const nonce = useRef("");
  const request = useRef<AbortController | null>(null);
  function lock() {
    request.current?.abort();
    setBusy(false);
    setPortal(undefined);
    setToken("");
    setPreview(undefined);
    setMessage("");
    setTarget("");
    setFeedback("");
    setConsent(false);
    nonce.current = "";
  }
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (portal && Date.now() >= Date.parse(portal.expiresAt)) {
        lock();
        setError("Accès expiré. Contactez votre cabinet.");
      }
    }, 1000);
    window.addEventListener("pagehide", lock);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", lock);
    };
  }, [portal]);
  useEffect(() => {
    if (!token) return;
    let timeout: number;
    const reset = () => {
      clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        lock();
        setError("Espace fermé après 10 minutes d’inactivité.");
      }, 600_000);
    };
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [token]);
  useEffect(() => () => request.current?.abort(), []);
  async function perform(
    path: string,
    key: string,
    action: (r: Response) => Promise<void>,
    body?: unknown,
  ) {
    if (busy) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const r = await fetch("/api/client-portal" + path, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        credentials: "omit",
        headers: {
          "x-peritumia-client": "local",
          Authorization: "Bearer " + key,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (!r.ok) {
        if (r.status === 404) {
          lock();
          setError(
            "Accès indisponible. Vérifiez le lien et le code auprès du cabinet.",
          );
          return;
        }
        throw new Error((await r.json()).error || "La demande a échoué.");
      }
      if (!controller.signal.aborted) await action(r);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function open(key: string) {
    void perform("", key, async (r) => {
      const data = (await r.json()) as PublicPortal;
      setToken(key);
      setPortal(data);
      setPreview(undefined);
      if (!data.documents.some((d) => d.id === target)) setTarget("");
    });
  }
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") || "").trim();
    if (
      !/^[a-zA-Z0-9_-]{31}$/.test(prefix) ||
      !/^[a-zA-Z0-9_-]{12}$/.test(code)
    ) {
      setError("Vérifiez votre lien et le code à douze caractères.");
      return;
    }
    e.currentTarget.reset();
    open(prefix + code);
  }
  function send(confirm: boolean) {
    if (!confirm && !nonce.current) nonce.current = crypto.randomUUID();
    void perform(
      "/messages",
      token,
      async (r) => {
        setPortal(await r.json());
        setFeedback(
          confirm ? "Instruction confirmée." : "Message transmis au cabinet.",
        );
        if (!confirm) {
          setMessage("");
          setTarget("");
          nonce.current = "";
        }
      },
      confirm
        ? { kind: "confirm", text: "", nonce: crypto.randomUUID() }
        : {
            kind: "message",
            text: message,
            documentId: target || undefined,
            nonce: nonce.current,
          },
    );
  }
  function download(d: PortalDocument) {
    void perform("/documents/" + d.id + "/docx", token, async (r) =>
      downloadBlob(await r.blob(), "document-v" + d.number + ".docx"),
    );
  }
  const confirmed = portal?.messages.some((m) => m.kind === "confirm");
  return (
    <main className="client-deposit-page portal-public">
      <header className="deposit-brand portal-line">
        Peritumia{" "}
        {portal && (
          <button
            type="button"
            onClick={() => {
              lock();
              setError("");
            }}
          >
            Fermer l’espace
          </button>
        )}
      </header>
      <h1>Mon espace client</h1>
      {!portal ? (
        <section className="portal-login">
          <p>
            Pour consulter ce que le cabinet vous a transmis, saisissez le code
            reçu séparément. Ne communiquez ni le lien ni le code à un tiers.
          </p>
          <form onSubmit={login} className="portal-fields">
            <label>
              Code d’accès
              <input
                name="code"
                type="password"
                autoComplete="off"
                required
                maxLength={14}
                placeholder="12 caractères"
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? "Ouverture…" : "Ouvrir mon espace"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
        </section>
      ) : (
        <>
          <p>
            Publié le {when(portal.publishedAt)} · Accès jusqu’au{" "}
            {when(portal.expiresAt)}
          </p>
          <p>
            Fermeture automatique après 10 minutes d’inactivité. Les
            consultations, les demandes de téléchargement et les échanges sont
            enregistrés par le cabinet.
          </p>
          <button type="button" disabled={busy} onClick={() => open(token)}>
            Actualiser mon espace
          </button>
          {portal.next && (
            <section className="portal-section">
              <h2>Prochaines étapes</h2>
              <p>{portal.next}</p>
            </section>
          )}
          {portal.instruction && (
            <section className="portal-section">
              <h2>Instruction à confirmer</h2>
              <p>{portal.instruction}</p>
              {confirmed ? (
                <strong role="status">Instruction confirmée.</strong>
              ) : (
                <>
                  <label className="portal-check">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    Je confirme cette instruction au cabinet.
                  </label>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !consent}
                    onClick={() => send(true)}
                  >
                    Transmettre ma confirmation
                  </button>
                </>
              )}
              <p>
                La confirmation concerne uniquement le texte ci-dessus. Elle ne
                vaut pas signature d’un document.
              </p>
            </section>
          )}
          {portal.documents.length > 0 && (
            <section className="portal-section">
              <h2>Documents partagés</h2>
              {portal.documents.map((d) => (
                <article key={d.id}>
                  <strong>{titleOf(d)}</strong>
                  <small> · {when(d.createdAt)}</small>
                  <div className="portal-buttons">
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (preview?.id === d.id) setPreview(undefined);
                        else
                          void perform("/documents/" + d.id, token, async (r) =>
                            setPreview({ id: d.id, ...(await r.json()) }),
                          );
                      }}
                    >
                      {preview?.id === d.id
                        ? "Masquer le texte"
                        : "Consulter le texte"}
                    </button>
                    <button disabled={busy} onClick={() => download(d)}>
                      Télécharger le Word
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setTarget(d.id);
                        nonce.current = "";
                        document.getElementById("portal-comment")?.focus();
                      }}
                    >
                      Commenter
                    </button>
                  </div>
                  {preview?.id === d.id && (
                    <>
                      <small>
                        Texte extrait. Consultez le fichier Word pour la version
                        complète.
                      </small>
                      <p className="portal-text">
                        {preview.text || "Aucun texte extrait."}
                      </p>
                    </>
                  )}
                </article>
              ))}
            </section>
          )}
          {portal.fees && (
            <section className="portal-section">
              <FeeLines fees={portal.fees} />
            </section>
          )}
          {portal.labels.length > 0 && deposit(token)}
          <section className="portal-section">
            <h2>Écrire au cabinet</h2>
            <form
              className="portal-fields"
              onSubmit={(e) => {
                e.preventDefault();
                send(false);
              }}
            >
              <label>
                Objet
                <select
                  value={target}
                  disabled={busy}
                  onChange={(e) => {
                    setTarget(e.target.value);
                    nonce.current = "";
                  }}
                >
                  <option value="">Message ou instruction</option>
                  {portal.documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {titleOf(d)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Votre message
                <textarea
                  id="portal-comment"
                  disabled={busy}
                  rows={4}
                  required
                  maxLength={2000}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    nonce.current = "";
                  }}
                />
              </label>
              <button className="primary" disabled={busy || !message.trim()}>
                Envoyer au cabinet
              </button>
            </form>
            {feedback && <p role="status">{feedback}</p>}
            {portal.messages.map((m, i) => {
              const d = portal.documents.find((d) => d.id === m.documentId);
              return (
                <article key={i}>
                  <small>
                    {when(m.at)} ·{" "}
                    {d
                      ? titleOf(d)
                      : m.kind === "confirm"
                        ? "Confirmation"
                        : "Message"}
                  </small>
                  <p>{m.kind === "confirm" ? portal.instruction : m.text}</p>
                </article>
              );
            })}
          </section>
          <DepositNotice notice={portal.privacyNotice} />
          {error && (
            <p role="alert" className="portal-error">
              {error}
            </p>
          )}
        </>
      )}
    </main>
  );
}
