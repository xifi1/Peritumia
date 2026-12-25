import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LockSimple, ListChecks } from "@phosphor-icons/react";
import { api } from "./api";
import { Modal } from "./components";
import type { Matter, Draft } from "./types";
import { providerIds, providerNames } from "../shared/providers";
import type { MatterPolicy, PolicyView } from "../shared/matter-policy";
import {
  stepLabels,
  type Procedure,
  type ProcedureStep,
  type ProcedureView,
} from "../shared/procedures";
import { MatterAgents } from "./MatterAgents";
import "./matter-controls.css";
type Props = {
  matter: Matter;
  user: string;
  readOnly: boolean;
  refresh: () => Promise<void>;
  drafts: Draft[];
  onAsk?: (text: string) => void;
  onDraft: (draft: Draft) => void;
  onVersion: (draftId: string, id: string) => void;
};
const stamp = (time: string) => new Date(time).toLocaleString("fr-FR");
function Rules({
  view,
  user,
  team,
  save,
}: {
  view: PolicyView;
  user: string;
  team: boolean;
  save: (p: MatterPolicy) => void;
}) {
  const [p, set] = useState(view.policy);
  const update = (patch: Partial<MatterPolicy>) => set({ ...p, ...patch });
  const writers = view.members.filter(
    (r) => r.role !== "reader" && (!p.members || p.members.includes(r.id)),
  );
  return (
    <>
      <p>
        Les règles s’appliquent aux membres et aux fichiers de ce dossier. Le
        nom du client et les variantes à masquer doivent être vérifiés avant
        tout envoi.
      </p>
      <fieldset disabled={!view.editable}>
        {team && (
          <>
            <legend>Accès au dossier</legend>
            <label>
              <input
                type="checkbox"
                checked={!!p.members}
                onChange={(e) =>
                  update({
                    members: e.target.checked
                      ? [...new Set([user, view.ownerId])]
                      : null,
                    exporter: null,
                  })
                }
              />{" "}
              Limiter l’accès aux membres sélectionnés
            </label>
            {p.members &&
              view.members.map((r) => (
                <label key={r.id}>
                  <input
                    type="checkbox"
                    checked={p.members!.includes(r.id)}
                    disabled={r.id === view.ownerId || r.id === user}
                    onChange={(e) =>
                      update({
                        members: e.target.checked
                          ? [...p.members!, r.id]
                          : p.members!.filter((id) => id !== r.id),
                        exporter: p.exporter === r.id ? null : p.exporter,
                      })
                    }
                  />
                  {r.name} ·{" "}
                  {r.role === "reader"
                    ? "Lecture"
                    : r.role === "editor"
                      ? "Rédaction"
                      : "Administration"}
                </label>
              ))}
          </>
        )}
        <label>
          Responsable des exports
          <select
            value={p.exporter ?? ""}
            onChange={(e) => update({ exporter: e.target.value || null })}
          >
            <option value="">Tous les membres autorisés</option>
            {writers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {team && (
          <label>
            <input
              type="checkbox"
              checked={p.doubleApproval}
              onChange={(e) => update({ doubleApproval: e.target.checked })}
            />{" "}
            Exiger deux visas distincts pour exporter une version Word
          </label>
        )}
        {p.doubleApproval && (
          <small>
            Trois rédacteurs sont nécessaires. Utilisez l’historique pour
            demander les visas successifs puis télécharger la version approuvée.
          </small>
        )}
      </fieldset>
      <fieldset disabled={!view.editable}>
        <legend>Assistance IA</legend>
        <label>
          <input
            type="checkbox"
            checked={!!p.confidential}
            onChange={(e) =>
              update(
                e.target.checked
                  ? { confidential: true, ai: "none", maskClient: true }
                  : { confidential: false },
              )
            }
          />{" "}
          Mode confidentiel renforcé
        </label>
        {p.confidential && (
          <small>
            Les envois IA externes et les liens de dépôt simples sont interdits.
            L’activation révoque les liens clients existants. Pour partager,
            vérifiez l’identité du destinataire puis communiquez le code de
            l’espace client sur un autre canal.
          </small>
        )}
        <label>
          Connexions autorisées
          <select
            value={p.ai}
            onChange={(e) =>
              update({ ai: e.target.value as MatterPolicy["ai"] })
            }
          >
            {!p.confidential && (
              <option value="allowed">Fournisseurs sélectionnés</option>
            )}
            <option value="local">
              Ollama sur le serveur local uniquement
            </option>
            <option value="none">Interdire l’IA</option>
          </select>
        </label>
        {p.ai === "local" && (
          <small>
            Désactivez les fonctions cloud du serveur Ollama et vérifiez les
            alias de modèles et les relais réseau. Une adresse locale ne
            garantit pas que le traitement reste sur le serveur.
          </small>
        )}
        {p.ai === "allowed" && (
          <div className="control-actions">
            {providerIds.map((id) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={p.providers.includes(id)}
                  onChange={(e) =>
                    update({
                      providers: e.target.checked
                        ? [...p.providers, id]
                        : p.providers.filter((i) => i !== id),
                    })
                  }
                />
                {providerNames[id]}
              </label>
            ))}
          </div>
        )}
        {p.ai !== "none" && (
          <label>
            <input
              type="checkbox"
              checked={p.maskClient}
              disabled={p.confidential}
              onChange={(e) => update({ maskClient: e.target.checked })}
            />{" "}
            Masquer obligatoirement le nom du client dans les demandes
          </label>
        )}
      </fieldset>
      {view.editable && (
        <>
          <small>
            Enregistrez les documents ouverts avant de modifier les règles. Les
            sessions Word du dossier seront fermées.
          </small>
          <button
            className="primary"
            onClick={() => {
              if (
                view.policy.confidential !== p.confidential &&
                !window.confirm(
                  p.confidential
                    ? "Activer le mode confidentiel et révoquer les liens clients existants ?"
                    : "Retirer la protection renforcée de ce dossier ?",
                )
              )
                return;
              save(p);
            }}
          >
            Enregistrer les règles
          </button>
        </>
      )}
      {view.editable && (
        <details>
          <summary>Journal du dossier · 100 derniers événements</summary>
          {view.audit.map((e) => (
            <p key={e.id}>
              {e.event}
              <br />
              <small>
                {stamp(e.at)} · {e.who}
              </small>
            </p>
          ))}
        </details>
      )}
    </>
  );
}
const blankStep = (): ProcedureStep => ({
  id: crypto.randomUUID(),
  title: "",
  kind: "task",
});
function Builder({
  draftKey,
  matterId,
  initial,
  save,
  close,
}: {
  draftKey: string;
  matterId: string;
  initial: Procedure;
  save: (p: Procedure) => Promise<boolean>;
  close: () => void;
}) {
  const [p, set] = useState(initial);
  const autosave = useInputDraft(draftKey, matterId, { p }, (saved) =>
    set(saved.p),
  );
  const steps = p.steps;
  const patch = (i: number, fields: Partial<ProcedureStep>) =>
    set({
      ...p,
      steps: steps.map((s, k) => (k === i ? { ...s, ...fields } : s)),
    });
  function arrange(i: number, to?: number) {
    const list = steps.slice();
    const [item] = list.splice(i, 1);
    if (to !== undefined) list.splice(to, 0, item);
    set({
      ...p,
      steps: list.map((s, j) => {
        const valid = (v?: string) =>
          v === "end" || list.slice(j + 1).some((l) => l.id === v)
            ? v
            : undefined;
        return { ...s, yes: valid(s.yes), no: valid(s.no) };
      }),
    });
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save(p)) await autosave.clear();
      }}
    >
      {autosave.status}
      <p>
        Le modèle est partagé dans l’espace de travail. Utilisez des champs
        génériques et vérifiez les renvois après chaque déplacement.
      </p>
      <label>
        Nom du modèle
        <input
          required
          maxLength={150}
          value={p.title}
          onChange={(e) => set({ ...p, title: e.target.value })}
        />
      </label>
      {steps.map((s, i) => (
        <fieldset key={s.id}>
          <legend>Étape {i + 1}</legend>
          <label>
            Action
            <select
              value={s.kind}
              onChange={(e) =>
                patch(i, {
                  kind: e.target.value as ProcedureStep["kind"],
                  yes: undefined,
                  no: undefined,
                  text: undefined,
                })
              }
            >
              {Object.entries(stepLabels).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Intitulé
            <input
              required
              maxLength={150}
              value={s.title}
              onChange={(e) => patch(i, { title: e.target.value })}
            />
          </label>
          {s.kind === "draft" && (
            <label>
              Texte du projet · {"{{client}}, {{reference}}, {{dossier}}"}
              <textarea
                required
                rows={6}
                maxLength={8000}
                value={s.text || ""}
                onChange={(e) => patch(i, { text: e.target.value })}
              />
            </label>
          )}
          {s.kind === "choice" &&
            (["yes", "no"] as const).map((k) => (
              <label key={k}>
                {k === "yes" ? "Si oui" : "Si non"}
                <select
                  value={s[k] || ""}
                  onChange={(e) =>
                    patch(i, { [k]: e.target.value || undefined })
                  }
                >
                  <option value="">Étape suivante</option>
                  {steps.slice(i + 1).map((t, j) => (
                    <option key={t.id} value={t.id}>
                      {i + j + 2}. {t.title}
                    </option>
                  ))}
                  <option value="end">Terminer</option>
                </select>
              </label>
            ))}
          <div className="control-actions">
            <button
              type="button"
              className="text-button"
              disabled={!i}
              onClick={() => arrange(i, i - 1)}
            >
              Monter
            </button>
            <button
              type="button"
              className="text-button"
              disabled={i === steps.length - 1}
              onClick={() => arrange(i, i + 1)}
            >
              Descendre
            </button>
            <button
              type="button"
              className="danger-text"
              disabled={steps.length < 2}
              onClick={() => arrange(i)}
            >
              Retirer l’étape
            </button>
          </div>
        </fieldset>
      ))}
      <div className="control-actions">
        <button
          type="button"
          className="secondary"
          disabled={steps.length >= 30}
          onClick={() => set({ ...p, steps: [...steps, blankStep()] })}
        >
          Ajouter une étape
        </button>
        <button className="primary">Enregistrer le modèle</button>
        <button type="button" className="text-button" onClick={close}>
          Annuler
        </button>
      </div>
    </form>
  );
}
type Run = ProcedureView["runs"][number];
function Running({
  run: r,
  view,
  act,
  props,
}: {
  run: Run;
  view: ProcedureView;
  act: (cmd: object, focusId?: string) => Promise<boolean>;
  props: Props;
}) {
  const [note, setNote] = useState("");
  const [stop, setStop] = useState(false);
  const [saving, setSaving] = useState(false);
  const [noteError, setNoteError] = useState("");
  const stopActions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (stop) stopActions.current?.scrollIntoView({ block: "nearest" });
  }, [stop]);
  const s = r.plan.steps[r.point],
    assigned = r.assignments[r.point],
    mine = assigned === props.user;
  const noteField = useRef<HTMLTextAreaElement>(null);
  const noteKey = "procedure-note-" + r.id + "-" + r.revision;
  useResumeInput(props.matter.id, (key) => {
    if (key === noteKey && noteField.current) noteField.current.focus();
  });
  const canNote =
    s && mine && !props.readOnly && (s.kind !== "piece" || r.received);
  const autosave = useInputDraft(
    canNote ? noteKey : null,
    props.matter.id,
    { note },
    (saved) => setNote(saved.note),
    { requireLoaded: true },
  );
  const draft = props.drafts.find((d) => d.id === r.draftId);
  const call = async (action: string, data: object = {}) => {
    if (saving) return;
    setSaving(true);
    setNoteError("");
    try {
      const finish = canNote && (action === "validate" || action === "cancel");
      if (finish && (!autosave.ready || !(await autosave.flush()))) {
        setNoteError(
          "Vérifiez l’enregistrement de la note avant de poursuivre.",
        );
        return;
      }
      const revision = finish ? autosave.revision() : undefined;
      // Revision zero guards against a first autosave from another tab.
      const inputDraft =
        revision !== undefined && autosave.identity
          ? { ...autosave.identity, revision }
          : undefined;
      if (
        await act(
          { action, id: r.id, revision: r.revision, ...data, inputDraft },
          r.id,
        )
      )
        autosave.consumed(inputDraft?.revision);
    } finally {
      setSaving(false);
    }
  };
  const label = !s
    ? "Terminée"
    : s.kind === "draft"
      ? "Créer le projet"
      : s.kind === "review"
        ? "Valider après relecture"
        : "Terminer l’étape";
  return (
    <section className="control-run" data-procedure-id={r.id}>
      <strong>
        {r.plan.title} ·{" "}
        {s
          ? r.point + 1 + " / " + r.plan.steps.length
          : r.cancelled
            ? "Arrêtée"
            : "Terminée"}
      </strong>
      {s && (
        <>
          <p>
            {stepLabels[s.kind]} · {s.title}
          </p>
          <label>
            Responsable
            <select
              value={assigned}
              disabled={saving || props.readOnly || (!mine && !view.manager)}
              onChange={(e) => call("assign", { user: e.target.value })}
            >
              {!view.members.some((m) => m.id === assigned) && (
                <option value={assigned}>À réattribuer</option>
              )}
              {view.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {r.version && r.draftId && (
        <div className="control-actions">
          {draft && (
            <button className="secondary" onClick={() => props.onDraft(draft)}>
              Ouvrir le projet
            </button>
          )}
          <button
            className="text-button"
            onClick={() => props.onVersion(r.draftId!, r.version!.id)}
          >
            Relire la version {r.version.number}
          </button>
        </div>
      )}
      {s && mine && !props.readOnly && (
        <>
          {s.kind === "piece" && !r.received ? (
            r.requestId ? (
              <p tabIndex={-1} data-step-target>
                Confirmez la réception dans le suivi client, puis rouvrez la
                procédure.
              </p>
            ) : (
              <button
                data-step-target
                className="primary"
                onClick={() => call("prepare")}
              >
                Ajouter au suivi client
              </button>
            )
          ) : (
            <>
              {s.kind === "draft" && (
                <details>
                  <summary>Aperçu du modèle</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>{s.text}</p>
                </details>
              )}
              {autosave.status}
              <label>
                Note de suivi (facultative)
                <textarea
                  ref={noteField}
                  data-step-target
                  readOnly={saving || !autosave.ready}
                  rows={2}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="control-actions">
                {s.kind === "choice" ? (
                  [true, false].map((answer) => (
                    <button
                      className="secondary"
                      key={String(answer)}
                      onClick={() => call("validate", { answer, note })}
                    >
                      {answer ? "Oui" : "Non"}
                    </button>
                  ))
                ) : (
                  <button
                    className="primary"
                    onClick={() =>
                      call("validate", { version: r.version?.id, note })
                    }
                  >
                    {label}
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}
      {noteError && <p role="alert">{noteError}</p>}
      <details>
        {/* Rapid toggles can coalesce into one native toggle event. */}
        <summary data-step-target onClick={() => setStop(false)}>
          Historique des étapes
        </summary>
        {r.log.map((l, i) => (
          <p key={i}>
            {l.action}
            {l.note && " · " + l.note}
            <br />
            <small>
              {l.who} · {stamp(l.at)}
            </small>
          </p>
        ))}
        {s && !props.readOnly && (mine || view.manager) && (
          <>
            {stop && (
              <p role="status">
                L’arrêt est définitif. L’historique des étapes est conservé.
                {note && " Votre note de suivi en cours sera effacée."}
              </p>
            )}
            <div className="control-actions procedure-stop" ref={stopActions}>
              <button
                className={stop ? "secondary" : "danger-text"}
                onClick={() => setStop(!stop)}
              >
                {stop ? "Poursuivre la procédure" : "Arrêter la procédure"}
              </button>
              {stop && (
                <button className="danger" onClick={() => call("cancel")}>
                  Confirmer l’arrêt
                </button>
              )}
            </div>
          </>
        )}
      </details>
    </section>
  );
}
function Plans({
  view,
  submit,
  props,
}: {
  view: ProcedureView;
  submit: (cmd: object, focusId?: string) => Promise<boolean>;
  props: Props;
}) {
  const [edit, setEdit] = useState<{ draftKey: string; plan: Procedure }>();
  const startPanel = useRef<HTMLDetailsElement>(null);
  const [selected, select] = useState(view.templates[0].id);
  const [owners, assign] = useState<Record<string, string>>({});
  const plan =
    view.templates.find((t) => t.id === selected) ?? view.templates[0];
  function editTemplate(key: string) {
    const current = view.templates.find(
      (t) =>
        key === "procedure-template-" + t.id + "-" + t.revision && t.editable,
    );
    if (current) setEdit({ draftKey: key, plan: current });
    else if (key === "procedure-template-new")
      setEdit({
        draftKey: key,
        plan: {
          id: crypto.randomUUID(),
          title: "",
          revision: 0,
          steps: [blankStep()],
        },
      });
    else {
      const original = view.templates.find(
        (t) => key === "procedure-template-copy-" + t.id,
      );
      if (original)
        setEdit({
          draftKey: key,
          plan: {
            ...original,
            id: crypto.randomUUID(),
            title: original.title + " · copie",
            revision: 0,
          },
        });
    }
  }
  useResumeInput(props.matter.id, (key) => {
    if (props.readOnly || edit) return;
    if (key === "procedure-start" && startPanel.current) {
      startPanel.current.open = true;
      startPanel.current.querySelector("select")?.focus();
    } else if (key.startsWith("procedure-template-")) editTemplate(key);
  });
  const autosave = useInputDraft(
    props.readOnly || edit ? null : "procedure-start",
    props.matter.id,
    { selected, owners },
    (saved) => {
      select(saved.selected);
      assign(saved.owners);
    },
  );
  if (edit)
    return (
      <Builder
        draftKey={edit.draftKey}
        matterId={props.matter.id}
        initial={edit.plan}
        close={() => setEdit(undefined)}
        save={async (plan) => {
          if (await submit({ action: "save", plan })) {
            select(plan.id);
            setEdit(undefined);
            assign({});
            return true;
          }
          return false;
        }}
      />
    );
  return (
    <>
      {view.runs.map((r) => (
        <Running
          key={r.id + r.revision}
          run={r}
          view={view}
          act={submit}
          props={props}
        />
      ))}
      {!props.readOnly && (
        <details
          ref={startPanel}
          open={!view.runs.some((r) => r.plan.steps[r.point])}
        >
          <summary>Lancer une procédure</summary>
          {autosave.status}
          <p>
            Les étapes sont confirmées une par une. Aucun courrier n’est envoyé
            automatiquement.
          </p>
          <label>
            Modèle de procédure
            <select
              value={plan.id}
              onChange={(e) => {
                select(e.target.value);
                assign({});
              }}
            >
              {view.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} · v{t.revision}
                </option>
              ))}
            </select>
          </label>
          <div className="control-actions">
            <button
              className="text-button"
              onClick={() => editTemplate("procedure-template-new")}
            >
              Nouveau modèle
            </button>
            <button
              className="text-button"
              onClick={() => editTemplate("procedure-template-copy-" + plan.id)}
            >
              Dupliquer
            </button>
            {plan.editable && (
              <button
                className="text-button"
                onClick={() =>
                  editTemplate(
                    "procedure-template-" + plan.id + "-" + plan.revision,
                  )
                }
              >
                Modifier le modèle
              </button>
            )}
          </div>
          {plan.steps.map((s, i) => (
            <label key={s.id}>
              {i + 1}. {s.title}
              <select
                value={owners[s.id] ?? props.user}
                onChange={(e) => assign({ ...owners, [s.id]: e.target.value })}
              >
                {view.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button
            className="primary"
            onClick={async () => {
              const id = crypto.randomUUID();
              if (
                await submit(
                  {
                    action: "start",
                    id,
                    template: plan.id,
                    revision: plan.revision,
                    assignments: plan.steps.map(
                      (s) => owners[s.id] ?? props.user,
                    ),
                  },
                  id,
                )
              )
                await autosave.clear();
            }}
          >
            Démarrer la procédure
          </button>
        </details>
      )}
    </>
  );
}
export default function MatterControls(props: Props) {
  const { matter, user } = props,
    base = "/matters/" + matter.id;
  const [view, setView] = useState<PolicyView>();
  const [runs, setRuns] = useState<ProcedureView>();
  const [open, show] = useState<"policy" | "procedures">();
  const [busy, work] = useState(false);
  const [error, warn] = useState("");
  const [notice, report] = useState("");
  const panel = useRef<HTMLFieldSetElement>(null);
  const nextRun = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (busy) return;
    const id = nextRun.current;
    nextRun.current = undefined;
    if (!id || open !== "procedures" || !panel.current) return;
    const active = document.activeElement;
    if (
      active !== document.body &&
      active !== panel.current.closest("dialog")?.querySelector("header button")
    )
      return;
    // The section is remounted after each revision. Follow the run, not its
    // position in the list, once the fieldset is enabled again.
    panel.current
      .querySelector<HTMLElement>(
        `[data-procedure-id="${CSS.escape(id)}"] [data-step-target]`,
      )
      ?.focus();
  }, [busy, open]);
  useEffect(() => {
    const ctrl = new AbortController();
    api<PolicyView>(base + "/policy?open=1", undefined, undefined, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted)
          setView((old) =>
            old && old.policy.revision >= result.policy.revision ? old : result,
          );
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [base]);
  useResumeInput(matter.id, (key) => {
    if (
      !props.readOnly &&
      key.startsWith("procedure-") &&
      open !== "procedures" &&
      !busy
    )
      void load("procedures");
  });
  async function load(
    kind: "policy" | "procedures",
    body?: object,
    focusId?: string,
  ) {
    show(kind);
    work(true);
    warn("");
    report("");
    try {
      if (kind === "policy")
        setView(await api<PolicyView>(base + "/policy", body));
      else {
        setRuns(await api<ProcedureView>(base + "/procedures", body));
        nextRun.current = focusId;
      }
      if (body) {
        report(
          kind === "policy" ? "Règles enregistrées." : "Procédure enregistrée.",
        );
        try {
          await props.refresh();
        } catch {
          warn(
            "Enregistrement effectué. Actualisez le dossier pour voir les changements.",
          );
        }
      }
      return true;
    } catch (e) {
      warn((e as Error).message);
      return false;
    } finally {
      work(false);
    }
  }
  return (
    <div className="control-actions matter-controls">
      <button className="text-button" onClick={() => load("policy")}>
        <LockSimple size={16} />
        Confidentialité du dossier
      </button>
      <button className="text-button" onClick={() => load("procedures")}>
        <ListChecks size={17} />
        Procédures
      </button>
      {!props.readOnly && (
        <MatterAgents
          key={matter.id}
          mid={matter.id}
          refresh={props.refresh}
          onAsk={props.onAsk}
          onDraft={props.onDraft}
          onProcedure={(id) => void load("procedures", undefined, id)}
        />
      )}
      {view?.policy.doubleApproval && <small>Double visa</small>}
      {open && (
        <Modal
          wide
          workspace={open === "procedures"}
          title={
            open === "policy"
              ? "Confidentialité du dossier"
              : "Procédures du dossier"
          }
          onClose={() => {
            if (!busy) {
              show(undefined);
              setRuns(undefined);
            }
          }}
        >
          <fieldset ref={panel} className="control-body" disabled={busy}>
            {busy && <p role="status">Chargement…</p>}
            {!busy && notice && <p role="status">{notice}</p>}
            {error && (
              <p role="alert">
                {error}{" "}
                <button className="text-button" onClick={() => load(open)}>
                  Actualiser
                </button>
              </p>
            )}
            {open === "policy" && view && (
              <Rules
                key={view.policy.revision}
                view={view}
                team={matter.visibility === "team"}
                user={user}
                save={(p) => load("policy", p)}
              />
            )}
            {open === "procedures" && runs && (
              <Plans
                view={runs}
                submit={(cmd, id) => load("procedures", cmd, id)}
                props={{
                  ...props,
                  onDraft: (d) => {
                    show(undefined);
                    props.onDraft(d);
                  },
                  onVersion: (d, v) => {
                    show(undefined);
                    props.onVersion(d, v);
                  },
                }}
              />
            )}
          </fieldset>
        </Modal>
      )}
    </div>
  );
}
