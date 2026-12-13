import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useRef, useState } from "react";
import { focusRow } from "./components";
import { api } from "./api";
import type { ResearchAlerts } from "../shared/research";
import { codes } from "../shared/citation-audit";
import "./research.css";

const when = (ts: number) =>
  new Date(ts).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
const event = "peritumia-research-alerts";
export default function ResearchInbox({
  onOpen,
}: {
  onOpen: (id: string) => void;
}) {
  const [rows, setRows] = useState<ResearchAlerts["alerts"]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let request: AbortController;
    function load() {
      request?.abort();
      request = new AbortController();
      const signal = request.signal;
      api<ResearchAlerts["alerts"]>(
        "/matters/research/inbox",
        undefined,
        "GET",
        signal,
      )
        .then((v) => {
          if (!signal.aborted) {
            setRows(v);
            setError(false);
          }
        })
        .catch(() => {
          if (!signal.aborted) setError(true);
        });
    }
    load();
    const timer = setInterval(load, 120000);
    window.addEventListener(event, load);
    return () => {
      clearInterval(timer);
      request.abort();
      window.removeEventListener(event, load);
    };
  }, []);
  if (error) return <p>Les alertes de veille sont indisponibles.</p>;
  if (!rows.length) return null;
  return (
    <details className="research-view">
      <summary>Alertes de veille · {rows.length}</summary>
      {rows.map((r) => (
        <article key={r.id}>
          <strong>
            {r.matter} · {r.label}
          </strong>
          <p>{r.message}</p>
          <small>
            {when(r.at)} · {r.assignee}
          </small>
          <button className="text-button" onClick={() => onOpen(r.matterId)}>
            Ouvrir le dossier
          </button>
        </article>
      ))}
    </details>
  );
}

export function ScheduledResearch({ mid }: { mid: string }) {
  const [data, setData] = useState<ResearchAlerts>();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [key, setKey] = useState(""),
    [days, setDays] = useState(1),
    [consent, agree] = useState(false);
  const [code, setCode] = useState<string>(codes[0]),
    [number, setNumber] = useState("");
  const panel = useRef<HTMLDetailsElement>(null);
  const article = useRef<HTMLDetailsElement>(null);
  useResumeInput(mid, (requested, values) => {
    if (requested !== "scheduled-research" || !panel.current) return;
    if (!panel.current.open) {
      panel.current.open = true;
      focusRow(panel.current.querySelector("summary"));
    }
    if (!data?.writable) return;
    if (article.current && values && "number" in values && values.number) {
      article.current.open = true;
      focusRow(article.current.querySelector("summary"));
    }
    return true;
  });
  const autosave = useInputDraft(
    data?.writable ? "scheduled-research" : null,
    mid,
    { key, days, code, number },
    (saved) => {
      setKey(saved.key);
      setDays(saved.days);
      setCode(saved.code);
      setNumber(saved.number);
      agree(false);
    },
  );
  const path = "/matters/" + mid + "/research/";
  async function load(body?: unknown, article = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    agree(false);
    try {
      const result = await api<ResearchAlerts>(
        path + (article ? "article" : "alerts"),
        body,
      );
      if (
        body &&
        typeof body === "object" &&
        "action" in body &&
        body.action === "subscribe"
      ) {
        await autosave.clear();
        setNumber("");
        setCode(codes[0]);
        setDays(1);
      }
      setData(result);
      if (body)
        setKey(
          article
            ? result.options.find((o) => o.key.startsWith("o:"))?.key || ""
            : "",
        );
      if (article && !result.options.some((o) => o.key.startsWith("o:")))
        setError("Configurez Openlegi dans les paramètres de l’espace.");
      if (body && !article) window.dispatchEvent(new Event(event));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const selected = data?.options.find((o) => o.key === key);
  return (
    <details
      ref={panel}
      className="judilibre-watch research-view"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>Programmer les veilles et traiter les alertes</summary>
      <p>
        Le serveur doit rester actif. Chaque programmation s’exécute dans les
        minutes suivantes, puis à la fréquence choisie. Les contrôles portent
        sur les réponses reçues. Les pages suivantes restent à vérifier
        manuellement.
      </p>
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => void load()}
      >
        {busy ? "Actualisation…" : "Actualiser la liste locale"}
      </button>
      {data && (
        <>
          {data.writable && (
            <fieldset disabled={busy}>
              <legend>Nouvelle programmation</legend>
              {autosave.status}
              <p>
                Créez une veille Judilibre ou rattachez une entreprise au
                dossier pour les retrouver ici. Les articles du corpus LEGI
                restent suivis après chaque import local.
              </p>
              <details ref={article}>
                <summary>Préparer le suivi d’un article via Openlegi</summary>
                <div className="research-line">
                  <label>
                    Code
                    <select
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    >
                      {codes.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Article
                    <input
                      maxLength={54}
                      value={number}
                      placeholder="Ex. 1217"
                      onChange={(e) => setNumber(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!number.trim()}
                    onClick={() =>
                      void load(
                        {
                          code,
                          number: number.toUpperCase().replace(/[. ]/g, ""),
                        },
                        true,
                      )
                    }
                  >
                    Préparer le suivi localement
                  </button>
                </div>
              </details>
              <div className="research-line">
                <label>
                  Source à surveiller
                  <select
                    value={key}
                    onChange={(e) => {
                      setKey(e.target.value);
                      agree(false);
                    }}
                  >
                    <option value="">Choisir une source</option>
                    {data.options.map((o) => (
                      <option
                        value={o.key}
                        key={o.key}
                        disabled={data.schedules.some((s) => s.key === o.key)}
                      >
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Fréquence
                  <select
                    value={days}
                    onChange={(e) => {
                      setDays(Number(e.target.value));
                      agree(false);
                    }}
                  >
                    <option value={1}>Chaque jour</option>
                    <option value={7}>Chaque semaine</option>
                  </select>
                </label>
              </div>
              {selected && (
                <>
                  <p>
                    <strong>{selected.label}</strong>
                    <br />
                    {selected.detail}
                  </p>
                  <label className="research-consent">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => agree(e.target.checked)}
                    />
                    J’autorise la transmission périodique de ces critères au
                    service indiqué, même après déconnexion, jusqu’à l’arrêt du
                    suivi.
                  </label>
                  <button
                    type="button"
                    className="primary"
                    disabled={!consent}
                    onClick={() =>
                      void load({
                        action: "subscribe",
                        key,
                        days,
                        consent,
                        fingerprint: selected.fingerprint,
                      })
                    }
                  >
                    Activer la veille programmée
                  </button>
                </>
              )}
            </fieldset>
          )}
          {data.schedules.map((s) => (
            <article key={s.id}>
              <strong>{s.label}</strong>
              <small>
                {s.days === 1 ? "Chaque jour" : "Chaque semaine"} ·{" "}
                {s.last
                  ? "Dernier contrôle le " + when(s.last)
                  : "Premier contrôle en attente"}
                {s.state === "active" &&
                  " · Prochain passage à partir du " + when(s.next)}
              </small>
              {s.error && <p>{s.error}</p>}
              {data.writable && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => void load({ action: "remove", id: s.id })}
                >
                  Arrêter cette programmation
                </button>
              )}
            </article>
          ))}
          <h4>
            Alertes du dossier · {data.alerts.filter((a) => !a.read).length} à
            traiter
          </h4>
          {data.alerts.map((a) => (
            <article key={a.id}>
              <strong>
                {a.label} · {a.read ? "Traitée" : "À traiter"}
              </strong>
              <p>{a.message}</p>
              <small>
                {when(a.at)} · {a.assignee}
              </small>
              {data.writable && (
                <div className="research-line">
                  <label>
                    Responsable
                    <select
                      disabled={busy}
                      value={a.assigned}
                      onChange={(e) =>
                        void load({
                          action: "assign",
                          id: a.id,
                          assigned: e.target.value,
                        })
                      }
                    >
                      {!data.members.some((m) => m.id === a.assigned) && (
                        <option value={a.assigned}>À réattribuer</option>
                      )}
                      {data.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    className="secondary"
                    onClick={() =>
                      void load({ action: "read", id: a.id, read: !a.read })
                    }
                  >
                    {a.read ? "Rouvrir" : "Marquer comme traitée"}
                  </button>
                </div>
              )}
            </article>
          ))}
        </>
      )}
    </details>
  );
}
