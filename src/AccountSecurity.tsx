import { useEffect, useRef, useState, type FormEvent } from "react";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { api } from "./api";
import { focusRow, useFocusReturn } from "./components";
import "./account-security.css";

type Dashboard = {
  mandatory: boolean;
  keys: {
    id: string;
    name: string;
    created: number;
    lastUsed: number | null;
  }[];
  devices: {
    id: string;
    device: string;
    current: boolean;
    created: number;
    seen: number;
  }[];
};
export type Challenge =
  | {
      mode: "create";
      ticket: string;
      options: PublicKeyCredentialCreationOptionsJSON;
    }
  | {
      mode: "get";
      ticket: string;
      options: PublicKeyCredentialRequestOptionsJSON;
    };

export async function proof(step: Challenge) {
  if (!window.isSecureContext || !window.PublicKeyCredential)
    throw new Error(
      "Un navigateur compatible avec les clés d’accès est nécessaire. Utilisez HTTPS ou localhost.",
    );
  const { startRegistration, startAuthentication } =
    await import("@simplewebauthn/browser");
  try {
    const response =
      step.mode === "create"
        ? await startRegistration({ optionsJSON: step.options })
        : await startAuthentication({ optionsJSON: step.options });
    return { ticket: step.ticket, response };
  } catch {
    throw new Error(
      "La vérification n’a pas abouti. Utilisez votre appareil ou une autre clé enregistrée.",
    );
  }
}

type Request = { resolve: () => void; reject: (reason: Error) => void };
let ask: ((request: Request) => void) | undefined;
const cancelled = () =>
  new Error("Confirmation annulée. Aucune opération effectuée.");
export function confirmIdentity() {
  return new Promise<void>((resolve, reject) => {
    if (!ask) reject(cancelled());
    else ask({ resolve, reject });
  });
}

// Mounted once per signed-in workspace. A change of identity cancels pending requests.
export function IdentityConfirmation() {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<Request | undefined>(undefined);
  const [method, setMethod] = useState<"key" | "password">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    ask = (request) => {
      if (pending.current)
        return request.reject(
          new Error("Une autre vérification est déjà en cours."),
        );
      pending.current = request;
      setMethod(undefined);
      setError("");
      setBusy(false);
      dialog.current?.showModal();
      void api<Dashboard>("/account/security")
        .then((data) => {
          if (pending.current === request)
            setMethod(data.keys.length ? "key" : "password");
        })
        .catch((e) => {
          if (pending.current === request) setError(e.message);
        });
    };
    return () => {
      ask = undefined;
      pending.current?.reject(cancelled());
      pending.current = undefined;
    };
  }, []);
  function cancel() {
    pending.current?.reject(cancelled());
    pending.current = undefined;
    dialog.current?.close();
    setMethod(undefined);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const request = pending.current;
    if (!method || !request || busy) return;
    const body =
      method === "password"
        ? { password: new FormData(event.currentTarget).get("password") }
        : {};
    event.currentTarget.reset();
    setError("");
    setBusy(true);
    try {
      const data = await api<{ ok?: boolean; mfa?: Challenge }>(
        "/account/confirm",
        body,
      );
      if (pending.current !== request) return;
      if (data.mfa) {
        const response = await proof(data.mfa);
        if (pending.current !== request) return;
        await api("/account/confirm/complete", response);
      } else if (!data.ok) throw cancelled();
      if (pending.current !== request) return;
      pending.current = undefined;
      dialog.current?.close();
      setMethod(undefined);
      request.resolve();
    } catch (e: any) {
      if (pending.current === request) setError(e.message);
    } finally {
      if (pending.current === request) setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={cancel}
      aria-labelledby="check-identity-title"
      className="identity-dialog"
    >
      <form onSubmit={submit}>
        <h2 id="check-identity-title">Confirmer mon identité</h2>
        <p>
          Cette opération modifie des accès ou des données sensibles. Confirmez
          votre identité pour continuer.
        </p>
        {method === "password" && (
          <label>
            Mot de passe actuel
            <input
              name="password"
              autoFocus
              autoComplete="current-password"
              required
              type="password"
              maxLength={128}
            />
          </label>
        )}
        {error && (
          <p
            className="account-error"
            role="alert"
            tabIndex={-1}
            ref={focusRow}
          >
            {error}
          </p>
        )}
        <div className="identity-actions">
          <button type="button" className="secondary" onClick={cancel}>
            Annuler
          </button>
          <button
            type="submit"
            className="primary"
            disabled={!method || busy}
            ref={method === "key" ? focusRow : undefined}
          >
            {method === "key" ? "Utiliser ma clé" : "Confirmer"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export type SessionTime = { remaining: number; absolute: number };
export function SessionWarning({ session }: { session?: SessionTime }) {
  const [deadlines, setDeadlines] = useState<{
    end: number;
    absolute: number;
  }>();
  const [now, tick] = useState(Date.now);
  const [error, setError] = useState("");
  useEffect(() => {
    function reset(next: SessionTime) {
      const time = Date.now();
      setDeadlines({
        end: time + next.remaining,
        absolute: time + next.absolute,
      });
      tick(time);
      setError("");
    }
    if (session) reset(session);
    const active = (event: Event) =>
      reset((event as CustomEvent<SessionTime>).detail);
    window.addEventListener("peritumia-session-activity", active);
    return () =>
      window.removeEventListener("peritumia-session-activity", active);
  }, [session]);
  useEffect(() => {
    if (!deadlines) return;
    const update = () => {
      tick(Date.now());
      if (Date.now() >= deadlines.end)
        window.dispatchEvent(new Event("peritumia-auth-expired"));
    };
    const timer = setInterval(update, 5000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [deadlines]);
  if (!deadlines || deadlines.end - now > 120000) return null;
  const absolute = deadlines.absolute - now <= 120000;
  return (
    <aside className="identity-warning" role="alert">
      <strong>
        Fin de session dans moins{" "}
        {deadlines.end - now > 60000 ? "de deux minutes" : "d’une minute"}
      </strong>
      <p>
        {absolute
          ? "Votre session approche de sa durée maximale. Enregistrez vos documents puis reconnectez-vous."
          : "Enregistrez vos documents ou poursuivez votre session."}
      </p>
      {!absolute && (
        <button
          className="secondary"
          onClick={async () => {
            try {
              const data = await api<{ session: SessionTime }>(
                "/account/activity",
                {},
              );
              window.dispatchEvent(
                new CustomEvent("peritumia-session-activity", {
                  detail: data.session,
                }),
              );
            } catch (e: any) {
              setError(e.message);
            }
          }}
        >
          Poursuivre la session
        </button>
      )}
      {error && <p>{error}</p>}
    </aside>
  );
}

const date = (v: number) =>
  new Date(v).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export default function AccountSecurity({
  onChange,
}: {
  onChange?: () => void;
}) {
  const [data, setData] = useState<Dashboard>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState<"closed" | "open" | "cancelled">(
    "closed",
  );
  const refresh = useFocusReturn(busy);
  useEffect(() => {
    let live = true;
    void api<Dashboard>("/account/security")
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  async function act(work?: () => Promise<void>, message = "") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work?.();
      if (work) setNotice(message);
      if (work) onChange?.();
      setData(await api<Dashboard>("/account/security"));
      if (!work) setNotice(message);
    } catch (e: any) {
      refresh.current = null;
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const supported =
    !!window.PublicKeyCredential &&
    window.isSecureContext &&
    location.hostname !== "127.0.0.1";
  return (
    <div className="identity-panels">
      {error && (
        <p className="account-error" role="alert" tabIndex={-1} ref={focusRow}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" tabIndex={-1} ref={focusRow}>
          {notice}
        </p>
      )}
      {!data ? (
        error ? (
          <button
            className="secondary"
            onClick={() => void act(undefined, "Accès actualisés.")}
          >
            Actualiser mes accès
          </button>
        ) : (
          <p>Vérification des accès…</p>
        )
      ) : (
        <>
          <section
            className="settings-panel identity-panel"
            aria-labelledby="my-keys"
          >
            <h2 id="my-keys">Mes clés d’accès</h2>
            <p>
              {data.keys.length
                ? "La connexion exige votre mot de passe et une clé d’accès. Enregistrez une clé de secours sur un autre appareil."
                : "Activez la double authentification en ajoutant une clé de sécurité ou un appareil compatible."}
            </p>
            {data.keys.map((k) => (
              <div key={k.id} className="identity-row">
                <div>
                  <strong>{k.name}</strong>
                  <p>
                    Ajoutée le {date(k.created)}
                    {k.lastUsed && " · Utilisée le " + date(k.lastUsed)}
                  </p>
                </div>
                {data.keys.length > 1 && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Retirer cette clé et fermer les autres sessions du compte ?",
                        )
                      )
                        void act(async () => {
                          await api(
                            "/account/keys/" + k.id,
                            undefined,
                            "DELETE",
                          );
                        }, "Clé retirée. Vos autres sessions sont fermées.");
                    }}
                  >
                    Retirer
                  </button>
                )}
              </div>
            ))}
            {!supported ? (
              <p>
                Pour enregistrer une clé, utilisez un navigateur compatible sur
                le domaine HTTPS du cabinet ou sur localhost en mode local.
                {!data.mandatory && location.hostname === "127.0.0.1" && (
                  <>
                    {" "}
                    <a
                      href={"http://localhost:" + location.port + "/app"}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Se reconnecter sur localhost
                    </a>
                  </>
                )}
              </p>
            ) : adding === "open" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const name = new FormData(event.currentTarget).get("name");
                  void act(async () => {
                    const { mfa } = await api<{ mfa: Challenge }>(
                      "/account/keys/options",
                      {},
                    );
                    const answer = await proof(mfa);
                    await api("/account/keys/complete", { ...answer, name });
                    setAdding("closed");
                  }, "Clé enregistrée. Vos autres sessions sont fermées.");
                }}
              >
                <label>
                  Nom de la clé
                  <input
                    name="name"
                    autoFocus
                    disabled={busy}
                    required
                    maxLength={64}
                    placeholder="Ex. Clé de secours"
                  />
                </label>
                <p>
                  Conservez une seconde clé en lieu sûr. Le courriel de
                  récupération ne remplace jamais une clé. Les autres sessions
                  seront fermées.
                </p>
                <div className="identity-actions">
                  <button
                    className="secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setAdding("cancelled");
                    }}
                  >
                    Annuler
                  </button>
                  <button type="submit" className="primary" disabled={busy}>
                    Enregistrer la clé
                  </button>
                </div>
              </form>
            ) : (
              <button
                className="secondary"
                disabled={busy || data.keys.length >= 10}
                ref={adding === "cancelled" ? focusRow : undefined}
                onClick={() => {
                  setError("");
                  setNotice("");
                  setAdding("open");
                }}
              >
                Ajouter une clé d’accès
              </button>
            )}
          </section>
          <section
            className="settings-panel identity-panel"
            aria-labelledby="my-devices"
          >
            <h2 id="my-devices">Mes sessions</h2>
            <p>
              Ces sessions concernent tous vos espaces. Fermez celles que vous
              ne reconnaissez pas.
            </p>
            {data.devices.map((d) => (
              <div key={d.id} className="identity-row">
                <div>
                  <strong>
                    {d.device}
                    {d.current ? " · Cette session" : ""}
                  </strong>
                  <p>
                    Ouverte le {date(d.created)}
                    <br />
                    Dernière activité le {date(d.seen)}
                  </p>
                </div>
                {!d.current && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api("/account/sessions/revoke", { id: d.id });
                      }, "Session fermée.")
                    }
                  >
                    Fermer la session
                  </button>
                )}
              </div>
            ))}
            <button
              className="secondary"
              disabled={busy}
              onClick={(event) => {
                refresh.current = event.currentTarget;
                void act();
              }}
            >
              Actualiser les sessions
            </button>
          </section>
        </>
      )}
    </div>
  );
}
