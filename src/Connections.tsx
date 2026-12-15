import { useState, useRef, useEffect } from "react";
import { api as request } from "./api";
import type {
  CalendarPreview,
  ConnectionState,
  MailPreview,
  MailSource,
} from "../shared/connections";
import type { Deadline } from "../shared/deadlines";
import { useDraftStore, useInputDraft, useResumeInput } from "./inputDrafts";
import "./connections.css";

type Props =
  | { onMail: (f: File) => Promise<void>; mid?: never; disabled: boolean }
  | {
      mid: string;
      rows: Deadline[];
      hasPieces: boolean;
      onChoose: (e: CalendarPreview, d?: Deadline) => void;
      onMail?: never;
      disabled: boolean;
    };
const date = (v: string) =>
  Number.isNaN(Date.parse(v))
    ? "Date inconnue"
    : new Date(v).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
export default function Connections(props: Props) {
  const identity = useDraftStore()?.identity;
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function api<T>(url: string, body?: object): Promise<T> {
    if (!identity) throw new Error("Session à actualiser.");
    const signal = pending.current?.signal;
    const result = await request<T>(
      url + "?" + new URLSearchParams(identity),
      body,
      undefined,
      signal,
    );
    signal?.throwIfAborted();
    return result;
  }
  const [state, set] = useState<ConnectionState>(),
    [busy, lock] = useState(false),
    [error, warn] = useState(""),
    [status, info] = useState("");
  const [expanded, show] = useState(false);
  const [messages, display] = useState<{
    source: MailSource;
    revision: string;
    messages: MailPreview[];
  }>();
  const [calendar, agenda] = useState<{
    events: CalendarPreview[];
    copied: string[];
    eligible: string[];
    more: boolean;
  }>();
  const [device, confirm] = useState<{
    code: string;
    revision: string;
    expires: number;
  }>();
  const [host, setHost] = useState(""),
    [login, setLogin] = useState(""),
    [folder, setFolder] = useState("INBOX"),
    [password, secret] = useState("");
  const [mail, allowMail] = useState(!!props.onMail),
    [dates, allowDates] = useState(!!props.mid);
  const draft = useInputDraft(
    props.onMail && state?.hosts.length && !state.imap ? "imap-setup" : null,
    "",
    { host, login, folder },
    (saved) => {
      setHost(saved.host);
      setLogin(saved.login);
      setFolder(saved.folder);
    },
  );
  useResumeInput("", (key) => {
    if (key === "imap-setup" && props.onMail && !expanded) {
      show(true);
    }
  });
  useEffect(() => {
    if (
      expanded &&
      !props.disabled &&
      !state &&
      !busy &&
      !error &&
      !pending.current
    )
      void refresh();
  }, [expanded, props.disabled, busy, state, error]);
  async function call(work: () => Promise<void>) {
    if (busy || props.disabled) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    lock(true);
    warn("");
    info("");
    try {
      await work();
    } catch (e) {
      if (!ctrl.signal.aborted) warn((e as Error).message);
    } finally {
      if (pending.current === ctrl) {
        pending.current = null;
        lock(false);
      }
    }
  }
  function reset(v: ConnectionState) {
    set(v);
    confirm(undefined);
    display(undefined);
    agenda(undefined);
    secret("");
    allowMail(!!props.onMail || !!v.outlook?.mail);
    allowDates(!!props.mid || !!v.outlook?.calendar);
  }
  function refresh() {
    return call(async () => reset(await api("/connections")));
  }
  function disconnect(source: MailSource) {
    return call(async () => {
      reset(
        await api("/connections/disconnect", {
          source,
          revision: state?.[source]?.revision,
        }),
      );
      info(
        "Accès supprimé de Peritumia. Les copies déjà effectuées sont conservées.",
      );
    });
  }
  function list(source: MailSource) {
    if (!state?.[source]) return;
    const revision = state[source].revision;
    return call(async () => {
      display(undefined);
      const r = await api<{ messages: MailPreview[] }>("/connections/mail", {
        source,
        revision,
      });
      display({ source, revision, messages: r.messages });
    });
  }
  function read(m: MailPreview) {
    if (!messages || !props.onMail) return;
    const onMail = props.onMail;
    return call(async () => {
      const { eml } = await api<{ eml: string }>("/connections/mail", {
        source: messages.source,
        revision: messages.revision,
        id: m.id,
      });
      const bytes = Uint8Array.from(atob(eml), (v) => v.charCodeAt(0));
      await onMail(
        new File([bytes], "courriel.eml", { type: "message/rfc822" }),
      );
    });
  }
  const revision = state?.outlook?.revision;
  const loadDates = async () =>
    agenda(await api("/connections/calendar", { mid: props.mid, revision }));
  function send(d: Deadline) {
    if (
      !window.confirm(
        "Créer un événement privé dans Outlook le " +
          date(d.dueDate) +
          " avec le seul libellé « Échéance Peritumia · " +
          d.calendarCode +
          " » ?",
      )
    )
      return;
    void call(async () => {
      await api("/connections/export", {
        mid: props.mid,
        revision,
        id: d.id,
        expected: d.revision,
      });
      agenda((old) => old && { ...old, copied: [...old.copied, d.id] });
      info(
        "Date copiée. Les modifications restent à vérifier dans chaque agenda.",
      );
    });
  }
  return (
    <details
      className="control-body connect-panel"
      open={expanded}
      onToggle={(e) => {
        const open = e.currentTarget.open;
        show(open);
        if (!open) {
          info("");
          warn("");
          pending.current?.abort();
          pending.current = null;
          lock(false);
          set(undefined);
          display(undefined);
          agenda(undefined);
          secret("");
        }
      }}
    >
      <summary>
        {props.onMail
          ? "Depuis une boîte IMAP ou Outlook"
          : "Comparer avec l’agenda Outlook"}
      </summary>
      <div className="connect-stack" aria-busy={busy}>
        {error && (
          <div role="alert">
            {error}{" "}
            <button type="button" className="text-button" onClick={refresh}>
              Recharger
            </button>
          </div>
        )}
        {(status || busy) && (
          <small role="status">{busy ? "Connexion en cours…" : status}</small>
        )}
        {state && (
          <div className="connect-stack" inert={busy || props.disabled}>
            {props.onMail && (state.hosts.length > 0 || state.microsoft) && (
              <small>
                La consultation charge les en-têtes de 20 messages au maximum.
                Examiner un message transfère son contenu et ses pièces jointes
                au serveur du cabinet et à votre navigateur.
              </small>
            )}
            {props.mid && state.microsoft && (
              <small>
                La consultation charge les intitulés et les dates de 100
                rendez-vous au maximum, depuis hier et sur les 90 prochains
                jours. Déconnecter Microsoft ne retire pas les événements déjà
                copiés dans Outlook.
              </small>
            )}
            {props.onMail && (
              <>
                {state.imap ? (
                  <div className="control-actions">
                    <button className="secondary" onClick={() => list("imap")}>
                      Lire le dossier IMAP
                    </button>
                    <small>
                      {state.imap.login} · {state.imap.folder}
                    </small>
                    <button
                      className="text-button"
                      onClick={() => disconnect("imap")}
                    >
                      Déconnecter IMAP
                    </button>
                  </div>
                ) : state.hosts.length ? (
                  <details open={!state.outlook?.mail}>
                    <summary>Configurer une boîte IMAP</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void call(async () => {
                          const v = await api<ConnectionState>(
                            "/connections/imap",
                            {
                              host: host || state.hosts[0],
                              folder,
                              login,
                              password,
                            },
                          );
                          await draft.clear();
                          reset(v);
                          info("Boîte IMAP connectée en lecture seule.");
                        });
                      }}
                    >
                      <fieldset disabled={!draft.ready}>
                        <legend>IMAP en lecture seule</legend>
                        {draft.status}
                        <label>
                          Serveur autorisé
                          <select
                            required
                            value={host || state.hosts[0]}
                            onChange={(e) => setHost(e.target.value)}
                          >
                            {state.hosts.map((h) => (
                              <option key={h}>{h}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Identifiant IMAP
                          <input
                            required
                            maxLength={254}
                            autoComplete="off"
                            value={login}
                            onChange={(e) => setLogin(e.target.value)}
                          />
                        </label>
                        <label>
                          Dossier à consulter
                          <input
                            required
                            maxLength={150}
                            value={folder}
                            onChange={(e) => setFolder(e.target.value)}
                          />
                        </label>
                        <label>
                          Mot de passe d’application
                          <input
                            type="password"
                            autoComplete="new-password"
                            required
                            maxLength={512}
                            value={password}
                            onChange={(e) => secret(e.target.value)}
                          />
                        </label>
                        <small>
                          Connexion TLS sur le port 993. Le secret est exclu des
                          brouillons et conservé chiffré après vérification.
                        </small>
                        <button className="secondary">
                          Connecter la boîte IMAP
                        </button>
                      </fieldset>
                    </form>
                  </details>
                ) : (
                  <p>
                    IMAP désactivé. L’administrateur peut autoriser des serveurs
                    dans PERITUMIA_IMAP_HOSTS.
                  </p>
                )}
              </>
            )}
            {state.outlook && (
              <div className="control-actions">
                {props.onMail && state.outlook.mail && (
                  <button className="secondary" onClick={() => list("outlook")}>
                    Lire la boîte Outlook
                  </button>
                )}
                {props.mid && state.outlook.calendar && (
                  <button className="secondary" onClick={() => call(loadDates)}>
                    Consulter les rendez-vous
                  </button>
                )}
                <button
                  className="text-button"
                  onClick={() => disconnect("outlook")}
                >
                  Déconnecter Microsoft
                </button>
              </div>
            )}
            {!state.microsoft ? (
              <p>
                Outlook désactivé. L’administrateur peut renseigner
                PERITUMIA_MICROSOFT_CLIENT_ID.
              </p>
            ) : device ? (
              <div className="control-run">
                <strong>Code Microsoft · {device.code}</strong>
                <p>
                  Ouvrez{" "}
                  <a
                    href="https://microsoft.com/devicelogin"
                    target="_blank"
                    rel="noreferrer"
                  >
                    la page de connexion Microsoft
                  </a>{" "}
                  et saisissez ce code avant{" "}
                  {new Date(device.expires).toLocaleTimeString("fr-FR")}.
                  Vérifiez le nom de l’application et les accès demandés.
                </p>
                <div className="control-actions">
                  <button
                    className="secondary"
                    onClick={() =>
                      call(async () => {
                        const r = await api<{ state?: ConnectionState }>(
                          "/connections/confirm",
                          { revision: device.revision },
                        );
                        if (r.state) {
                          reset(r.state);
                          info("Compte Microsoft connecté.");
                        } else
                          info(
                            "En attente de votre autorisation. Réessayez dans quelques secondes.",
                          );
                      })
                    }
                  >
                    Vérifier la connexion
                  </button>
                  <button
                    className="text-button"
                    onClick={() =>
                      call(async () =>
                        reset(
                          await api("/connections/cancel", {
                            revision: device.revision,
                          }),
                        ),
                      )
                    }
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              !(props.mid ? state.outlook?.calendar : state.outlook?.mail) && (
                <fieldset>
                  <legend>Connexion Microsoft</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={mail}
                      onChange={(e) => allowMail(e.target.checked)}
                    />
                    Lire les courriels Outlook
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={dates}
                      onChange={(e) => allowDates(e.target.checked)}
                    />
                    Lire et écrire dans le calendrier Outlook
                  </label>
                  <small>
                    Accès personnel renouvelable, conservé chiffré sur votre
                    installation. La nouvelle connexion remplacera la
                    précédente.
                  </small>
                  <button
                    className="secondary"
                    disabled={!mail && !dates}
                    onClick={() =>
                      call(async () =>
                        confirm(
                          await api("/connections/device", {
                            mail,
                            calendar: dates,
                            previous: state.outlook?.revision,
                          }),
                        ),
                      )
                    }
                  >
                    Connecter Microsoft
                  </button>
                </fieldset>
              )
            )}
            {messages && (
              <>
                <small>
                  {messages.messages.length
                    ? "Les 20 derniers messages au maximum. Seul le message choisi sera ouvert pour vérification."
                    : "Aucun message dans ce dossier."}
                </small>
                <div className="connect-list">
                  {messages.messages.map((m) => (
                    <article key={m.id}>
                      <strong>{m.subject}</strong>
                      <small>
                        {m.from} · {date(m.date)}
                      </small>
                      {(m.size ?? 0) > 20 * 1024 * 1024 ? (
                        <small>Limite de 20 Mo dépassée</small>
                      ) : (
                        <button className="text-button" onClick={() => read(m)}>
                          Examiner ce message
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </>
            )}
            {props.mid && calendar && (
              <>
                <p>
                  {calendar.events.length
                    ? "Rendez-vous depuis hier et sur les 90 prochains jours."
                    : "Aucun rendez-vous dans la période."}{" "}
                  {calendar.more && "Les 100 premiers sont affichés."} Vérifiez
                  chaque date sur la pièce source avant confirmation.
                </p>
                <div className="connect-list">
                  {calendar.events.map((e) => {
                    const d = props.rows.find(
                      (r) => r.id === (e.localId || e.id),
                    );
                    return (
                      <article key={e.id}>
                        <strong>{e.label}</strong>
                        <small>
                          {date(e.date)} · {e.time}
                        </small>
                        {d && (
                          <small>
                            Dans ce dossier · {date(d.dueDate)} · {d.title}
                          </small>
                        )}
                        {d?.completed ? (
                          <small>Échéance traitée</small>
                        ) : d?.dueDate === e.date ? (
                          <small>Date identique</small>
                        ) : !d && !props.hasPieces ? (
                          <small>
                            Ajoutez d’abord une pièce source au dossier.
                          </small>
                        ) : (
                          <button
                            className="text-button"
                            onClick={() => props.onChoose(e, d)}
                          >
                            {d
                              ? "Examiner le changement de date"
                              : "Proposer une échéance"}
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
                {calendar.eligible.length > 0 && (
                  <>
                    <strong>Mes échéances à copier dans Outlook</strong>
                    <small>
                      Seuls la date et le repère sont envoyés. Une copie ne se
                      met pas à jour automatiquement.
                    </small>
                  </>
                )}
                <div className="connect-list">
                  {props.rows
                    .filter(
                      (d) =>
                        !d.completed &&
                        d.calendarCode &&
                        calendar.eligible.includes(d.id),
                    )
                    .map((d) => (
                      <article key={d.id}>
                        <span>
                          {d.title} · {date(d.dueDate)}
                        </span>
                        {calendar.copied.includes(d.id) ||
                        calendar.events.some((e) => e.id === d.id) ? (
                          <small>Déjà dans Outlook</small>
                        ) : (
                          <button
                            className="text-button"
                            onClick={() => send(d)}
                          >
                            Copier la date · {d.calendarCode}
                          </button>
                        )}
                      </article>
                    ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
