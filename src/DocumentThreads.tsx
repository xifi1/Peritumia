import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowClockwise, Chats } from "@phosphor-icons/react";
import type {
  Colleague,
  DocumentDiscussion,
  DocumentMention,
  DocumentThread,
} from "../shared/document-threads";
import type { Draft } from "./types";
import { api } from "./api";
import { documentText } from "./DocumentText";
import { Modal } from "./components";
import "./document-tools.css";

const formatDate = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function DocumentMentions({
  onOpen,
}: {
  onOpen: (draftId: string) => void;
}) {
  const [rows, setRows] = useState<DocumentMention[]>([]);
  useEffect(() => {
    let controller: AbortController | undefined;
    async function load() {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const mentions = await api<DocumentMention[]>(
          "/office/document-mentions",
          undefined,
          undefined,
          request.signal,
        );
        if (!request.signal.aborted) setRows(mentions);
      } catch {
        if (!request.signal.aborted) setRows([]);
      }
    }
    void load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener("focus", load);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, []);
  if (!rows.length) return null;
  return (
    <section className="pending-actions" aria-label="Mes mentions dans Word">
      <div className="pending-heading">
        <h2>Mes mentions dans Word</h2>
      </div>
      {rows.map((row) => (
        <button
          type="button"
          className="pending-row"
          key={row.draftId}
          onClick={() => onOpen(row.draftId)}
        >
          <Chats size={19} />
          <strong>{row.title}</strong>
          <span className="pending-subject">{row.matterTitle}</span>
          <span>{row.openCount} discussion(s) ouverte(s)</span>
          <ArrowRight size={17} />
        </button>
      ))}
    </section>
  );
}

type Comment = { message: string; mentions: string[] };

function Composer({
  candidates,
  busy,
  onCancel,
  onPost,
  label,
}: {
  candidates: Colleague[];
  busy: boolean;
  onCancel: () => void;
  onPost: (input: Comment) => void;
  label: string;
}) {
  const [message, setMessage] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  return (
    <form
      className="thread-composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && message.trim()) onPost({ message, mentions });
      }}
    >
      <label>
        {label}
        <textarea
          required
          value={message}
          rows={3}
          maxLength={4000}
          disabled={busy}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      {!!candidates.length && (
        <details>
          <summary>
            Mentionner des collègues
            {mentions.length ? " (" + mentions.length + ")" : ""}
          </summary>
          <p className="tools-note">
            Une mention s’affiche sur l’accueil du collègue jusqu’à résolution.
            Toute personne habilitée à lire ce document peut consulter la
            discussion.
          </p>
          {candidates.map((person) => (
            <label key={person.id}>
              <input
                type="checkbox"
                checked={mentions.includes(person.id)}
                disabled={
                  busy ||
                  (mentions.length >= 20 && !mentions.includes(person.id))
                }
                onChange={(e) =>
                  setMentions(
                    e.target.checked
                      ? [...mentions, person.id]
                      : mentions.filter((id) => id !== person.id),
                  )
                }
              />
              @{person.name}
            </label>
          ))}
        </details>
      )}
      <div className="tools-row">
        <button
          className="secondary"
          type="button"
          disabled={busy}
          onClick={onCancel}
        >
          Annuler
        </button>
        <button className="primary" disabled={busy || !message.trim()}>
          Publier le commentaire
        </button>
      </div>
    </form>
  );
}

export default function DocumentThreads({
  draft,
  dirty,
  readOnly,
  readSelection,
  locate,
  onClose,
}: {
  draft: Draft;
  dirty: boolean;
  readOnly: boolean;
  readSelection?: () => Promise<string>;
  locate?: (quote: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const url = "/office/drafts/" + draft.id + "/threads";
  const [data, setData] = useState<DocumentDiscussion>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [quote, setQuote] = useState("");
  const [reply, setReply] = useState<DocumentThread>();
  const [filter, setFilter] = useState("open");
  const [manual, setManual] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const request = new AbortController();
    setBusy(true);
    api<DocumentDiscussion>(url, undefined, undefined, request.signal)
      .then((result) => {
        if (!request.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch((e) => {
        if (!request.signal.aborted) {
          setError((e as Error).message);
          setData(undefined);
        }
      })
      .finally(() => {
        if (!request.signal.aborted) setBusy(false);
      });
    return () => request.abort();
  }, [url, refresh]);

  async function run(work: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function select() {
    void run(async () => {
      const area = text.current;
      const selection = (
        area
          ? area.value.slice(area.selectionStart, area.selectionEnd)
          : await readSelection?.()
      )
        ?.replace(/\r\n?/g, "\n")
        .trim();
      if (!selection || selection.length > 2000 || selection.includes("\n")) {
        throw new Error(
          "Sélectionnez un passage d’un seul paragraphe, de 1 à 2 000 caractères.",
        );
      }
      setQuote(selection);
    });
  }
  function post(body: unknown, next: string) {
    void run(async () => {
      const updated = await api<DocumentDiscussion>(url, body);
      setData(updated);
      setFilter(next);
      setReply(undefined);
      setQuote("");
      setManual(false);
    });
  }
  const writable = data?.writable && !readOnly;
  const fresh = data?.head && data.head.updatedAt === draft.updatedAt && !dirty;
  const composing = !!reply || !!quote;
  const threads = data?.threads.filter((t) =>
    filter === "resolved"
      ? t.resolved
      : !t.resolved && (filter === "open" || t.mentionsMe),
  );
  const actions = (thread: DocumentThread) => ({
    id: thread.id,
    expected: thread.revision,
  });
  const isManual = !readSelection || manual;

  return (
    <Modal
      title="Commentaires internes"
      wide
      workspace
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="thread-panel">
        <p className="tools-note">
          Ces discussions restent dans Peritumia, hors des exports Word et PDF
          et de l’espace client. Les annotations natives de Word font partie du
          fichier. Vérifiez-les avant toute transmission.
        </p>
        <div className="tools-row">
          <select
            aria-label="État des discussions"
            value={filter}
            disabled={busy || composing}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="open">Discussions ouvertes</option>
            <option value="mine">Mes mentions ouvertes</option>
            <option value="resolved">Discussions résolues</option>
          </select>
          <button
            className="text-button"
            disabled={busy || composing}
            onClick={() => setRefresh((n) => n + 1)}
          >
            <ArrowClockwise size={16} />
            Actualiser
          </button>
        </div>
        {busy && <p role="status">Chargement…</p>}
        {error && <p role="alert">{error}</p>}
        {writable &&
          !reply &&
          (!fresh ? (
            <p>
              Enregistrez vos modifications ou rouvrez la dernière version pour
              commenter une sélection.
            </p>
          ) : (
            <section className="thread-selection">
              {!quote ? (
                <>
                  {isManual ? (
                    <label>
                      Sélectionner dans le texte enregistré · version{" "}
                      {data?.head?.number}
                      <textarea
                        ref={text}
                        readOnly
                        rows={5}
                        value={documentText(draft.html)}
                      />
                    </label>
                  ) : (
                    <p>
                      Sélectionnez un passage dans Word avant d’ouvrir les
                      commentaires.
                    </p>
                  )}
                  <div className="tools-row">
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={select}
                    >
                      {isManual
                        ? "Reprendre la sélection du texte"
                        : "Commenter la sélection Word"}
                    </button>
                    {!!readSelection && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => setManual(!manual)}
                      >
                        {manual
                          ? "Utiliser la sélection Word"
                          : "Sélectionner dans le texte enregistré"}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <small>Version {data?.head?.number}</small>
                  <blockquote>{quote}</blockquote>
                  <Composer
                    label="Votre commentaire"
                    candidates={data!.candidates}
                    busy={busy}
                    onCancel={() => setQuote("")}
                    onPost={(input) =>
                      post(
                        {
                          ...input,
                          action: "start",
                          versionId: data!.head!.id,
                          quote,
                        },
                        "open",
                      )
                    }
                  />
                </>
              )}
            </section>
          ))}
        {!busy && threads?.length === 0 && (
          <p className="tools-note">Aucune discussion dans cette vue.</p>
        )}
        {threads?.map((thread) => (
          <article key={thread.id}>
            <div className="tools-row">
              <strong>
                Version {thread.number} ·{" "}
                {thread.resolved ? "Résolue" : "Ouverte"}
              </strong>
              {thread.mentionsMe && <small>Vous êtes mentionné</small>}
              {locate && (
                <button
                  className="text-button"
                  disabled={busy || composing}
                  onClick={() =>
                    void run(async () => {
                      if (!(await locate(thread.quote)))
                        throw new Error(
                          "Passage absent ou ambigu dans Word. Vérifiez la version " +
                            thread.number +
                            " dans l’historique.",
                        );
                      onClose();
                    })
                  }
                >
                  Retrouver dans Word
                </button>
              )}
            </div>
            <blockquote>{thread.quote}</blockquote>
            {thread.events.map((event, index) => (
              <div className="thread-event" key={index}>
                <div>
                  <strong>{event.author}</strong> ·{" "}
                  {formatDate.format(new Date(event.at))}
                  {event.action === "resolve" && " · A résolu la discussion"}
                  {event.action === "reopen" && " · A rouvert la discussion"}
                </div>
                {!!event.message && (
                  <p>
                    {event.mentions.map((member) => (
                      <strong key={member.id}>@{member.name} </strong>
                    ))}
                    {event.message}
                  </p>
                )}
              </div>
            ))}
            {writable &&
              (reply?.id === thread.id ? (
                <Composer
                  label="Votre réponse"
                  candidates={data!.candidates}
                  busy={busy}
                  onCancel={() => setReply(undefined)}
                  onPost={(input) =>
                    post(
                      { ...input, ...actions(thread), action: "comment" },
                      filter,
                    )
                  }
                />
              ) : (
                <div className="tools-row">
                  {!thread.resolved && (
                    <button
                      className="secondary"
                      disabled={busy || composing}
                      onClick={() => setReply(thread)}
                    >
                      Répondre
                    </button>
                  )}
                  <button
                    className="text-button"
                    disabled={busy || composing}
                    onClick={() =>
                      post(
                        {
                          ...actions(thread),
                          action: thread.resolved ? "reopen" : "resolve",
                        },
                        thread.resolved ? "open" : "resolved",
                      )
                    }
                  >
                    {thread.resolved
                      ? "Rouvrir la discussion"
                      : "Résoudre la discussion"}
                  </button>
                </div>
              ))}
          </article>
        ))}
      </div>
    </Modal>
  );
}
