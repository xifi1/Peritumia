import InstalledSources from "./InstalledSources";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  depositFormats,
  depositLabels,
  depositMaxBytes,
  type DepositPortal,
} from "../shared/client-deposits";
import DepositNotice from "./DepositNotice";
import { PortalPage } from "./ClientPortalPage";
import "./client-deposits.css";

const currentToken = () => window.location.hash.slice(1);
function subscribeToken(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
export default function ClientDepositPortal() {
  const token = useSyncExternalStore(subscribeToken, currentToken);
  const portal = token.startsWith("espace/");
  useEffect(() => {
    document.title = portal
      ? "Espace client | Peritumia"
      : "Dépôt de justificatifs | Peritumia";
  }, [portal]);
  if (portal)
    return (
      <PortalPage
        key={token}
        prefix={token.slice(7)}
        deposit={(key) => <DepositForm token={key} embedded />}
      />
    );
  return <DepositForm key={token} token={token} />;
}
function DepositForm({
  token,
  embedded = false,
}: {
  token: string;
  embedded?: boolean;
}) {
  const Container = embedded ? "section" : "main";
  const activeUpload = useRef<AbortController | null>(null);
  useEffect(() => () => activeUpload.current?.abort(), []);
  const [data, setData] = useState<DepositPortal>();
  const [error, setError] = useState("");
  const [failedItem, setFailedItem] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailedItem("");
    setError("");
    async function read() {
      try {
        const result = await fetch("/api/client-deposits", {
          headers: {
            authorization: "Bearer " + token,
            "x-peritumia-client": "local",
          },
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store",
        });
        const value = await result.json();
        if (!result.ok) throw new Error(value.error || "Lien indisponible.");
        if (!controller.signal.aborted) {
          setData(value);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setError((e as Error).message);
          setData(undefined);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void read();
    return () => controller.abort();
  }, [token, revision]);
  async function submit(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get("file");
    setError("");
    setFailedItem(id);
    if (!(file instanceof File) || !file.size || file.size > depositMaxBytes) {
      setError("Choisissez un fichier non vide de 20 Mo maximum.");
      return;
    }
    setBusy(id);
    const controller = new AbortController();
    activeUpload.current = controller;
    try {
      const attempt = form.dataset.receipt || crypto.randomUUID();
      form.dataset.receipt = attempt;
      const response = await fetch("/api/client-deposits/" + id, {
        method: "POST",
        body,
        signal: controller.signal,
        headers: {
          authorization: "Bearer " + token,
          "x-peritumia-client": "local",
          "x-deposit-receipt": attempt,
          "x-deposit-round": data?.items.find((i) => i.id === id)?.round ?? "",
        },
        credentials: "omit",
        cache: "no-store",
      });
      const value = await response.json();
      if (!response.ok) {
        if (response.status === 404) setData(undefined);
        throw new Error(value.error || "Le dépôt a échoué.");
      }
      if (!controller.signal.aborted) setData(value);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy("");
    }
  }
  return (
    <Container className={embedded ? "portal-section" : "client-deposit-page"}>
      {embedded ? (
        <h2>Déposer mes justificatifs</h2>
      ) : (
        <>
          <p className="deposit-brand">Peritumia</p>
          <h1>Déposer mes justificatifs</h1>
        </>
      )}
      {loading && <p role="status">Ouverture du dépôt…</p>}
      {error && !data?.items.some((item) => item.id === failedItem) && (
        <p role="alert" className="workflow-error">
          {error}
        </p>
      )}
      {data && (
        <>
          {!embedded && (
            <>
              <p>
                Le cabinet vous invite à transmettre les documents ci-dessous.
                Le lien expire le{" "}
                {new Date(data.expiresAt).toLocaleString("fr-FR")}.
              </p>
              <DepositNotice notice={data.privacyNotice} />
            </>
          )}
          <ul className="deposit-public-items">
            {data.items.map((item) => (
              <li key={item.id}>
                {embedded ? <h3>{item.label}</h3> : <h2>{item.label}</h2>}
                <p role="status">
                  {busy === item.id
                    ? "Vérification en cours. Gardez cette page ouverte."
                    : depositLabels[item.state]}
                </p>
                {item.message && (
                  <p>
                    <strong>Message du cabinet</strong> · {item.message}
                  </p>
                )}
                {(item.state === "waiting" || item.state === "redo") && (
                  <form onSubmit={(event) => void submit(event, item.id)}>
                    <label>
                      Fichier pour {item.label}
                      <input
                        required
                        disabled={!!busy}
                        type="file"
                        name="file"
                        aria-describedby={
                          "deposit-formats-" +
                          item.id +
                          (failedItem === item.id && error
                            ? " deposit-error-" + item.id
                            : "")
                        }
                        aria-invalid={failedItem === item.id && !!error}
                        accept={depositFormats}
                        onChange={(event) => {
                          if (failedItem === item.id) setError("");
                          if (event.target.form)
                            delete event.target.form.dataset.receipt;
                        }}
                      />
                    </label>
                    <small id={"deposit-formats-" + item.id}>
                      PDF, Word (.docx), texte, JPEG ou PNG · 20 Mo maximum
                    </small>
                    <button className="primary" disabled={!!busy}>
                      {busy === item.id
                        ? "Envoi et vérification…"
                        : "Transmettre le fichier"}
                    </button>
                  </form>
                )}
                {error && failedItem === item.id && (
                  <p
                    id={"deposit-error-" + item.id}
                    role="alert"
                    className="workflow-error"
                  >
                    {error}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {!data.items.length && <p>Aucun justificatif à transmettre.</p>}
        </>
      )}
      {!loading && (
        <button
          className="secondary"
          disabled={!!busy}
          onClick={() => setRevision((n) => n + 1)}
        >
          Actualiser le dépôt
        </button>
      )}
      {!embedded && <InstalledSources />}
    </Container>
  );
}
