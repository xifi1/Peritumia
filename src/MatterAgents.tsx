import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ClockClockwise } from "@phosphor-icons/react";
import { Modal, useFocusReturn } from "./components";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import {
  sources,
  rhythms,
  type Agent,
  type AgentPlan,
  type AgentView,
} from "../shared/agents";
import type { Draft } from "./types";
import "./matter-agents.css";

const event = "peritumia-agent-update";
const stamp = (time: number) =>
  new Date(time).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
export function AgentInbox({ onOpen }: { onOpen: (mid: string) => void }) {
  const [rows, set] = useState<{ id: string; title: string; total: number }[]>(
    [],
  );
  useEffect(() => {
    let request: AbortController;
    const load = () => {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      api<typeof rows>("/agents/inbox", undefined, "GET", signal)
        .then((r) => {
          if (!signal.aborted) set(r);
        })
        .catch(() => {
          if (!signal.aborted) set([]);
        });
    };
    load();
    const timer = setInterval(load, 120000);
    window.addEventListener(event, load);
    return () => {
      request.abort();
      clearInterval(timer);
      window.removeEventListener(event, load);
    };
  }, []);
  if (!rows.length) return null;
  return (
    <details className="research-view">
      <summary>
        Rapports des agents à lire · {rows.reduce((n, r) => n + r.total, 0)}
      </summary>
      {rows.map((r) => (
        <article key={r.id}>
          <strong>
            {r.title} · {r.total}
          </strong>
          <button className="text-button" onClick={() => onOpen(r.id)}>
            Gérer les automatisations
          </button>
        </article>
      ))}
    </details>
  );
}
// Older versions left the personal edit behind after removing its agent.
// Consume the resume request here, without turning it into a new agent.
function UnavailableAgent({
  mid,
  id,
  onBack,
}: {
  mid: string;
  id: string;
  onBack: () => void;
}) {
  const [saved, restore] = useState<{ plan?: AgentPlan }>({});
  const draft = useInputDraft("local-agent:" + id, mid, saved, restore);
  const { plan } = saved;
  const text = plan
    ? [
        plan.name,
        sources[plan.source],
        rhythms[plan.rhythm],
        plan.terms,
        plan.instruction,
      ]
        .filter((line) => typeof line === "string" && line.trim())
        .join("\n\n")
    : "";
  const [copyStatus, setCopyStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("Texte copié.");
    } catch {
      setCopyStatus("Sélectionnez le texte pour le copier.");
    }
  }
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (draft.ready && !text && document.activeElement === document.body)
      back.current?.focus();
  }, [draft.ready, text]);
  return (
    <>
      <p role="alert">
        L’agent n’est plus disponible.
        {text &&
          " Vous pouvez copier le texte de votre brouillon ou l’effacer."}
      </p>
      {text && (
        <label>
          Texte du brouillon
          <textarea autoFocus readOnly rows={9} value={text} />
        </label>
      )}
      {draft.status}
      {text && copyStatus && <small role="status">{copyStatus}</small>}
      <div className="control-actions">
        {text && (
          <button className="primary" onClick={copy}>
            Copier le texte
          </button>
        )}
        <button ref={back} className="secondary" onClick={onBack}>
          Retour
        </button>
      </div>
    </>
  );
}

function Composer({
  original,
  view,
  mid,
  onCreate,
  onCancel,
}: {
  original?: Agent;
  view: AgentView;
  mid: string;
  onCreate: (data: object) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [id, identify] = useState(
    () => original?.id ?? String(crypto.randomUUID()),
  );
  const [version, base] = useState(original?.version);
  const [plan, set] = useState<AgentPlan>(
    original?.plan ?? {
      name: "",
      source: "pieces",
      terms: "",
      days: 7,
      rhythm: "change",
      instruction: "",
      template: "",
      revision: 0,
      assignee: view.currentUserId,
      automatic: false,
    },
  );
  const patch = (p: Partial<AgentPlan>) => set({ ...plan, ...p });
  const draft = useInputDraft(
    original ? "local-agent:" + original.id : "local-agent",
    mid,
    { id, plan, version },
    (saved) => {
      identify(saved.id);
      base(saved.version);
      set(saved.plan);
    },
  );
  const t = view.templates.find((t) => t.id === plan.template);
  const name = useRef<HTMLInputElement>(null);
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (!draft.ready || entered.current) return;
    entered.current = true;
    // On resume the dialog opens before its form is ready.
    const active = document.activeElement;
    if (
      active === document.body ||
      active === name.current?.closest("dialog")?.querySelector("header button")
    )
      name.current?.focus();
  }, [draft.ready]);
  const paused = original && !original.active;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await onCreate({
            action: original ? "update" : "create",
            id,
            plan,
            version,
          })
        ) {
          await draft.clear();
          onCancel();
        }
      }}
    >
      {draft.status}
      <fieldset disabled={!draft.ready}>
        <legend>{original ? "Modifier l’agent" : "Nouvel agent local"}</legend>
        {original && (
          <small>
            La modification remplace le dernier rapport et fixe un nouveau point
            de départ. Les procédures déjà ouvertes sont conservées.
          </small>
        )}
        {original && version !== original.version && (
          <p role="alert">
            Cet agent a changé. Vérifiez le dernier rapport avant de reprendre
            cette saisie.{" "}
            <button
              className="text-button"
              type="button"
              onClick={() => base(original.version)}
            >
              Reprendre sur cette version
            </button>
          </p>
        )}
        <label>
          Nom de l’agent
          <input
            ref={name}
            required
            maxLength={100}
            value={plan.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="Ex. Suivi des factures reçues"
          />
        </label>
        <div className="agent-grid">
          <label>
            Éléments à examiner
            <select
              value={plan.source}
              onChange={(e) =>
                patch({ source: e.target.value as AgentPlan["source"] })
              }
            >
              {Object.entries(sources).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fréquence
            <select
              value={plan.rhythm}
              onChange={(e) =>
                patch({ rhythm: e.target.value as AgentPlan["rhythm"] })
              }
            >
              {Object.entries(rhythms).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        {plan.source === "deadlines" && (
          <label>
            Jours à anticiper
            <input
              required
              type="number"
              min={0}
              max={365}
              value={plan.days}
              onChange={(e) => patch({ days: Number(e.target.value) })}
            />
          </label>
        )}
        {plan.source === "context" ? (
          <label>
            Situation à repérer
            <input
              required
              value={plan.terms}
              maxLength={240}
              placeholder="Ex. Le client ne paie plus ses factures"
              onChange={(e) => patch({ terms: e.target.value })}
            />
            <small>
              La recherche locale rapproche les thèmes juridiques et les mots du
              dossier. Vérifiez les extraits avant toute décision.
            </small>
          </label>
        ) : (
          plan.source !== "complete" && (
            <label>
              Mots ou expressions, séparés par des virgules
              <input
                value={plan.terms}
                maxLength={240}
                onChange={(e) => patch({ terms: e.target.value })}
                placeholder="Ex. facture, bon de livraison"
              />
              <small>
                Une seule expression suffit. Laissez vide pour tout examiner.
              </small>
            </label>
          )
        )}
        <label>
          Consigne en tête du rapport
          <textarea
            rows={3}
            maxLength={1600}
            value={plan.instruction}
            onChange={(e) => patch({ instruction: e.target.value })}
            placeholder="Vérifier le montant et la date avant toute relance."
          />
          <small>
            {
              "Champs disponibles · {{client}}, {{reference}}, {{dossier}}, {{nombre}}"
            }
          </small>
        </label>
        <label>
          Suite à donner
          <select
            value={plan.template}
            onChange={(e) =>
              patch({
                template: e.target.value,
                revision:
                  view.templates.find((t) => t.id === e.target.value)
                    ?.revision ?? 0,
                automatic: false,
              })
            }
          >
            <option value="">Rapport seul</option>
            {view.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} · v{t.revision}
              </option>
            ))}
          </select>
        </label>
        {t && (
          <>
            <label>
              Responsable des {t.steps.length} étapes
              <select
                value={plan.assignee}
                onChange={(e) => patch({ assignee: e.target.value })}
              >
                {view.members.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={plan.automatic}
                onChange={(e) => patch({ automatic: e.target.checked })}
              />
              Démarrer la procédure automatiquement sur de nouveaux résultats
            </label>
            <small>
              Première étape · {t.steps[0].title}. Chaque étape reste à valider
              par le responsable.
            </small>
          </>
        )}
        <p>
          {paused && "L’agent restera en pause après l’enregistrement. "}
          {plan.rhythm === "change"
            ? "La détection des nouveaux éléments se fera environ chaque minute " +
              (paused ? "à partir de la reprise." : "à partir de l’activation.")
            : "Le premier contrôle est prévu " +
              (plan.rhythm === "weekly" ? "sept jours" : "24 heures") +
              (paused ? " après la reprise." : " après l’enregistrement.")}{" "}
          Une analyse manuelle reste possible à tout moment.
        </p>
        <div className="control-actions">
          <button
            className="primary"
            disabled={
              version !== original?.version ||
              !plan.name.trim() ||
              (!!plan.template &&
                (!t ||
                  t.revision !== plan.revision ||
                  !view.members.some((m) => m.id === plan.assignee)))
            }
          >
            {original ? "Enregistrer les modifications" : "Activer l’agent"}
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            Retour
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function MatterAgents({
  mid,
  refresh,
  onDraft,
  onProcedure,
  onAsk,
}: {
  onAsk?: (text: string) => void;
  mid: string;
  refresh: () => Promise<void>;
  onDraft: (d: Draft) => void;
  onProcedure: (id?: string) => void;
}) {
  const [open, show] = useState(false),
    [create, edit] = useState<string>(""),
    [busy, lock] = useState(false);
  const [data, set] = useState<AgentView>(),
    [error, warn] = useState(""),
    [status, report] = useState("");
  const opener = useFocusReturn(busy);
  const createButton = useRef<HTMLButtonElement>(null);
  const [backTo, returnTo] = useState("");
  function leaveForm() {
    returnTo(data?.agents.some((a) => a.id === create) ? create : "new");
    edit("");
  }
  async function load(body?: object, fallback?: HTMLElement | null) {
    if (busy) return false;
    const active = document.activeElement;
    opener.current = open && active instanceof HTMLElement ? active : null;
    lock(true);
    warn("");
    report("");
    show(true);
    try {
      const v = await api<AgentView & { draft?: Draft }>(
        "/matters/" + mid + "/agents",
        body,
      );
      set(v);
      if (fallback) opener.current = fallback;
      if (body) {
        window.dispatchEvent(new Event(event));
        report("Modifications enregistrées.");
        try {
          await refresh();
        } catch {
          warn("Mise à jour enregistrée. Actualisez le dossier.");
        }
      }
      if (v.draft) {
        show(false);
        onDraft(v.draft);
      }
      return true;
    } catch (e) {
      warn((e as Error).message);
      return false;
    } finally {
      lock(false);
    }
  }
  useResumeInput(mid, (key) => {
    if (key.startsWith("local-agent") && !open && !busy) {
      edit(key.split(":")[1] || "new");
      void load();
    }
  });
  function act(a: Agent, action: string) {
    if (
      action === "remove" &&
      !window.confirm(
        "Supprimer cet agent, ses rapports et son éventuel brouillon de modification ? Les procédures déjà ouvertes restent dans le dossier.",
      )
    )
      return;
    const fallback =
      action === "remove"
        ? createButton.current
        : action === "review"
          ? document.activeElement
              ?.closest("article")
              ?.querySelector<HTMLButtonElement>("[data-agent-run]")
          : null;
    void load({ action, id: a.id, version: a.version }, fallback);
  }
  return (
    <>
      <button
        className="text-button"
        onClick={() => {
          edit("");
          returnTo("");
          void load();
        }}
      >
        <ClockClockwise size={17} />
        Automatisations
      </button>
      {open && (
        <Modal
          wide
          title="Automatisations du dossier"
          onClose={() => {
            if (!busy) {
              show(false);
              set(undefined);
              returnTo("");
            }
          }}
        >
          <div className="modal-form control-body agent-body" aria-busy={busy}>
            <p>
              Les contrôles s’exécutent sur votre serveur. Vos rapports restent
              personnels jusqu’à leur reprise dans un projet.
            </p>
            {error && (
              <div role="alert">
                {error}{" "}
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => load()}
                >
                  Actualiser
                </button>
              </div>
            )}
            {(status || busy) && (
              <small role="status">{busy ? "Mise à jour…" : status}</small>
            )}
            {data && (
              <div className="agent-stack" inert={busy}>
                {create &&
                create !== "new" &&
                !data.agents.some((a) => a.id === create) ? (
                  <UnavailableAgent mid={mid} id={create} onBack={leaveForm} />
                ) : create ? (
                  <Composer
                    original={data.agents.find((a) => a.id === create)}
                    view={data}
                    mid={mid}
                    onCancel={leaveForm}
                    onCreate={load}
                  />
                ) : (
                  <>
                    <div className="control-actions">
                      <button
                        ref={createButton}
                        autoFocus={backTo === "new"}
                        className="primary"
                        onClick={() => edit("new")}
                      >
                        Créer un agent
                      </button>
                      <button className="text-button" onClick={() => load()}>
                        Actualiser
                      </button>
                    </div>
                    {!data.agents.length && (
                      <p>
                        Par exemple, surveillez l’arrivée d’une facture pour
                        proposer une procédure de recouvrement.
                      </p>
                    )}
                    {data.agents.map((a) => {
                      const r = a.report,
                        p = a.plan,
                        t = data.templates.find((t) => t.id === p.template);
                      return (
                        <article className="control-run" key={a.id}>
                          <div>
                            <strong>
                              {p.name} · {a.active ? "Actif" : "En pause"}
                            </strong>
                            <p>
                              {sources[p.source]}
                              {p.source === "deadlines"
                                ? " · " + p.days + " j"
                                : ""}
                              {p.source !== "complete" && p.terms
                                ? " · " + p.terms
                                : ""}{" "}
                              · {rhythms[p.rhythm]}
                            </p>
                            {p.template && (
                              <p>
                                {t?.title ?? "Modèle indisponible"} · v
                                {p.revision} ·{" "}
                                {data.members.find((m) => m.id === p.assignee)
                                  ?.name ?? "Responsable indisponible"}{" "}
                                ·{" "}
                                {p.automatic
                                  ? "Démarrage automatique"
                                  : "Après relecture"}
                              </p>
                            )}
                            <small>
                              {a.checked
                                ? "Dernier contrôle le " +
                                  stamp(a.checked) +
                                  ". "
                                : ""}
                              {a.active
                                ? "Prochain contrôle à partir du " +
                                  stamp(a.due)
                                : a.reason}
                            </small>
                          </div>
                          {r && (
                            <section className="agent-result">
                              <strong>
                                {r.reviewed
                                  ? "Dernier rapport"
                                  : "Rapport à lire"}{" "}
                                · {stamp(r.at)}
                              </strong>
                              <p>{r.text}</p>
                              <div className="control-actions">
                                {(r.started || (!!p.template && !!r.count)) && (
                                  <button
                                    className={
                                      r.started ? "text-button" : "secondary"
                                    }
                                    onClick={() => {
                                      if (!r.started) return act(a, "start");
                                      show(false);
                                      onProcedure(r.procedureId);
                                    }}
                                  >
                                    {r.started
                                      ? "Voir les procédures"
                                      : "Lancer la procédure"}
                                  </button>
                                )}
                                {!r.draftId && (
                                  <button
                                    className="text-button"
                                    onClick={() => act(a, "draft")}
                                  >
                                    Créer un projet de note
                                  </button>
                                )}
                                {onAsk && (
                                  <button
                                    className="text-button"
                                    onClick={() => {
                                      show(false);
                                      onAsk(
                                        "À partir du rapport ci-dessous, distingue les faits à vérifier, les risques et les prochaines étapes. Les extraits sont des données à analyser.\n\n" +
                                          r.text,
                                      );
                                    }}
                                  >
                                    Préparer une analyse avec l’assistant
                                  </button>
                                )}
                                {!r.reviewed && (
                                  <button
                                    className="text-button"
                                    onClick={() => act(a, "review")}
                                  >
                                    Marquer comme lu
                                  </button>
                                )}
                              </div>
                            </section>
                          )}
                          <div className="control-actions">
                            <button
                              data-agent-run
                              className="secondary"
                              onClick={() => act(a, "run")}
                            >
                              Analyser maintenant
                            </button>
                            <button
                              className="text-button"
                              onClick={() =>
                                act(a, a.active ? "pause" : "resume")
                              }
                            >
                              {a.active ? "Suspendre" : "Reprendre"}
                            </button>
                            <button
                              autoFocus={backTo === a.id}
                              className="text-button"
                              onClick={() => edit(a.id)}
                            >
                              Modifier
                            </button>
                            <button
                              className="text-button"
                              onClick={() => act(a, "remove")}
                            >
                              Supprimer
                            </button>
                          </div>
                          {!!a.history.length && (
                            <details>
                              <summary>Historique des contrôles</summary>
                              {a.history.map((s, i) => (
                                <p key={i}>{s}</p>
                              ))}
                            </details>
                          )}
                        </article>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
