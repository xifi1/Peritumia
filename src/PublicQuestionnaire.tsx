import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  activeAnswers,
  questions,
  questionnaireTitles,
  type Questionnaire,
  type Answers,
  type FormProgress,
} from "../shared/questionnaires";
import { portalDraftKey } from "./portalMessageDraft";
import { when } from "./PortalShared";
import "./questionnaires.css";

async function seal(key: CryptoKey, answers: Answers) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(answers)),
  );
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(result)));
}
async function recover(key: CryptoKey, sealed: string): Promise<Answers> {
  const bytes = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
  const result = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  );
  return JSON.parse(new TextDecoder().decode(result));
}

type Props = {
  template: Questionnaire;
  progress: FormProgress;
  token: string;
  busy: boolean;
  lock: () => void;
  onUnsaved: (unsaved: boolean) => void;
};
export function PublicQuestionnaire({
  template,
  progress,
  token,
  busy,
  lock,
  onUnsaved,
}: Props) {
  const [values, setValues] = useState<Answers>({});
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState("");
  const [sent, setSent] = useState(progress.submittedAt);
  const confirmation = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sent && !progress.submittedAt) confirmation.current?.focus();
  }, [sent, progress.submittedAt]);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(false);
  const [conflict, setConflict] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const afterAction = useRef(false);
  const savedNotice = useRef<HTMLElement>(null);
  const [posting, setPosting] = useState(false);
  useEffect(() => {
    if (!afterAction.current || posting || (!error && !saved)) return;
    afterAction.current = false;
    (error ? alert : savedNotice).current?.focus();
  }, [error, saved, posting]);
  const [confirmed, setConfirmed] = useState(false);
  const state = useRef<{
    key: CryptoKey;
    revision: number;
    pending?: Answers;
    writing?: Promise<boolean>;
    live: boolean;
  } | null>(null);
  useEffect(() => {
    let live = true;
    async function init() {
      if (progress.submittedAt) {
        setSent(progress.submittedAt);
        return;
      }
      try {
        const key = await portalDraftKey(token, "questionnaire");
        const restored = progress.sealed
          ? await recover(key, progress.sealed)
          : undefined;
        if (!live) return;
        state.current = { key, revision: progress.revision, live: true };
        if (restored) {
          setValues(restored);
          setSaved("Vos réponses ont été reprises.");
        }
        setReady(true);
      } catch {
        if (live)
          setError(
            "Impossible d’ouvrir le brouillon chiffré. Vérifiez que la connexion est sécurisée et actualisez l’espace.",
          );
      }
    }
    void init();
    return () => {
      live = false;
      if (state.current) state.current.live = false;
      onUnsaved(false);
    };
  }, [token, onUnsaved]);
  async function send(payload: object) {
    const response = await fetch("/api/client-portal/questionnaire", {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        "x-peritumia-client": "local",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      if (response.status === 404 && state.current?.live) lock();
      if (response.status === 409) {
        if (state.current?.live) setConflict(true);
        throw new Error(
          "Une autre saisie a été enregistrée. Conservez votre texte avant d’actualiser l’espace.",
        );
      }
      throw new Error(
        (await response.json().catch(() => null))?.error ||
          "Vérifiez votre connexion.",
      );
    }
    return (await response.json()) as {
      revision: number;
      submittedAt?: string;
    };
  }
  async function flush(): Promise<boolean> {
    const s = state.current;
    if (!s || conflict) return false;
    if (s.writing) return s.writing;
    if (!s.pending) return true;
    const write = async () => {
      while (s.pending) {
        const input = s.pending;
        s.pending = undefined;
        try {
          const sealed = await seal(s.key, input);
          const result = await send({
            kind: "draft",
            expected: s.revision,
            sealed,
          });
          s.revision = result.revision;
        } catch (e) {
          s.pending ??= input;
          if (s.live) {
            setSaved("");
            setConfirmed(false);
            setRetry(true);
            setError("Brouillon non enregistré. " + (e as Error).message);
          }
          return false;
        }
      }
      if (s.live) {
        onUnsaved(false);
        setRetry(false);
        setSaved(
          "Brouillon chiffré enregistré. Reprise avec votre lien et votre code.",
        );
        setError("");
      }
      return true;
    };
    s.writing = write().finally(() => {
      s.writing = undefined;
    });
    return s.writing;
  }
  function change(id: string, value: string) {
    const s = state.current;
    if (!s || posting || conflict) return;
    afterAction.current = false;
    const next = activeAnswers(template, { ...values, [id]: value });
    setValues(next);
    setConfirmed(false);
    setError("");
    setRetry(false);
    setSaved("Enregistrement…");
    onUnsaved(true);
    s.pending = next;
    void flush();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const s = state.current;
    if (!s || posting || busy || !confirmed || !complete || conflict || sent)
      return;
    setPosting(true);
    setConfirmed(false);
    afterAction.current = true;
    setError("");
    try {
      if (!(await flush()) || !s.live) return;
      const result = await send({
        kind: "submit",
        expected: s.revision,
        confirmed,
        answers: activeAnswers(template, values),
      });
      if (s.live) {
        afterAction.current = false;
        setSent(result.submittedAt);
        setValues({});
      }
    } catch (e) {
      if (s.live) setError((e as Error).message);
    } finally {
      if (s.live) setPosting(false);
    }
  }
  const { fields, pieces } = questions(template, values);
  const answered = fields.filter((f) => values[f.id]?.trim()).length;
  const complete = answered === fields.length;
  return (
    <section
      className="portal-section questionnaire"
      aria-label="Questionnaire"
    >
      <h2>{questionnaireTitles[template.kind]}</h2>
      {sent ? (
        <p role="status" tabIndex={-1} ref={confirmation}>
          Réponses transmises au cabinet le {when(sent)}.
        </p>
      ) : (
        <form className="portal-fields" onSubmit={submit}>
          <p>
            Votre brouillon est chiffré jusqu’à l’envoi. Vous pouvez reprendre
            la saisie avec le même accès. Répondez à chaque question et indiquez
            si une information vous manque.
          </p>
          {!ready && !error && (
            <small role="status">Ouverture du questionnaire…</small>
          )}
          <div className="portal-progress">
            <label>
              {answered} réponse{answered > 1 ? "s" : ""} sur {fields.length}
              <progress max={fields.length} value={answered} />
            </label>
          </div>
          <fieldset
            className="portal-fields"
            disabled={!ready || posting || busy}
          >
            {fields.map((f) => (
              <label key={f.id}>
                {f.label}
                {f.options ? (
                  <select
                    required
                    disabled={conflict}
                    value={values[f.id] ?? ""}
                    onChange={(e) => change(f.id, e.target.value)}
                  >
                    <option value="">Choisir une réponse</option>
                    {f.options.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ) : f.max ? (
                  <input
                    required
                    readOnly={conflict}
                    value={values[f.id] ?? ""}
                    maxLength={f.max}
                    onChange={(e) => change(f.id, e.target.value)}
                  />
                ) : (
                  <textarea
                    required
                    readOnly={conflict}
                    rows={3}
                    maxLength={1500}
                    value={values[f.id] ?? ""}
                    onChange={(e) => change(f.id, e.target.value)}
                  />
                )}
              </label>
            ))}
            {!!pieces.length && (
              <div>
                <strong>Justificatifs à préparer</strong>
                <ul>
                  {pieces.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <small>
                  Transmettez uniquement les documents pour lesquels le cabinet
                  a ouvert un dépôt.
                </small>
              </div>
            )}
            {!complete && (
              <small>
                Complétez toutes les réponses avant de confirmer l’envoi.
              </small>
            )}
            <label className="portal-check">
              <input
                type="checkbox"
                disabled={!complete || retry || conflict}
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                required
              />
              J’ai relu mes réponses et je souhaite les transmettre au cabinet.
            </label>
            <button className="primary" disabled={!confirmed}>
              {posting ? "Envoi en cours…" : "Transmettre mes réponses"}
            </button>
          </fieldset>
          {saved && (
            <small role="status" tabIndex={-1} ref={savedNotice}>
              {saved}
            </small>
          )}
          {error && (
            <p role="alert" tabIndex={-1} ref={alert}>
              {error}
            </p>
          )}
          {retry && !conflict && (
            <button
              type="button"
              className="secondary"
              disabled={busy || posting}
              onClick={() => {
                afterAction.current = true;
                setError("");
                setRetry(false);
                setSaved("");
                void flush();
              }}
            >
              Réessayer l’enregistrement
            </button>
          )}
        </form>
      )}
    </section>
  );
}
