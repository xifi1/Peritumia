import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { FileText, Minus, Plus } from "@phosphor-icons/react";
import { api } from "./api";
import { focusRow, Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import { latestPublishedClauses, type Clause } from "../shared/clauses";
import {
  publicationKey,
  type ClauseGuide,
  type ClauseSelection,
  type GuideAccess,
} from "../shared/clause-guide";
import type { AssemblySlot } from "../shared/contract-assembly";
import type { WorkflowTemplate } from "../shared/workflows";

type Props = {
  template: WorkflowTemplate;
  slots: AssemblySlot[];
  catalogue: Clause[];
  guide: ClauseGuide;
  selection: ClauseSelection[];
  onSaved: (guide: GuideAccess) => void;
  onClose: () => void;
};

export default function ClauseGuideEditor({
  template,
  slots,
  catalogue,
  guide,
  selection,
  onSaved,
  onClose,
}: Props) {
  const [form, setForm] = useState<ClauseGuide>(guide);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const formElement = useRef<HTMLFormElement>(null);
  function focusField(name: string) {
    requestAnimationFrame(() => {
      formElement.current
        ?.querySelector<HTMLElement>(`[data-guide-focus="${name}"]`)
        ?.focus();
    });
  }
  const draft = useInputDraft(
    "clause-guide:" + template.id,
    "",
    { form },
    (saved) => {
      setForm(saved.form);
      setConflict(false);
      setError("");
    },
    { requireLoaded: true },
  );
  const stale = conflict || form.revision !== guide.revision;
  useLayoutEffect(() => {
    formElement.current
      ?.querySelector<HTMLButtonElement>(".guide-navigation button")
      ?.focus();
  }, []);
  async function close() {
    if (working) return;
    if (await draft.flush()) onClose();
    else setError("Vérifiez votre brouillon avant de fermer le guide.");
  }
  const latest = [...latestPublishedClauses(catalogue).values()];
  const sorted = (clauses: Clause[]) =>
    clauses.sort(
      (a, b) => a.title.localeCompare(b.title, "fr") || b.revision - a.revision,
    );
  const clauseOptions = sorted(latest).map((c) => (
    <option key={c.id} value={c.id}>
      {c.title}
    </option>
  ));
  async function save(e: FormEvent) {
    e.preventDefault();
    if (working || stale || !draft.ready) return;
    setWorking(true);
    setError("");
    try {
      if (!(await draft.flush()))
        throw new Error(
          "Vérifiez votre brouillon avant d’enregistrer le guide.",
        );
      const version = draft.revision();
      const inputDraft =
        version !== undefined && draft.identity
          ? { ...draft.identity, revision: version }
          : undefined;
      const { revision, ...rules } = form;
      const result = await api<GuideAccess>(
        "/clause-guides/" + encodeURIComponent(template.id),
        { expected: revision, rules, inputDraft },
      );
      draft.consumed(inputDraft?.revision);
      onSaved(result);
    } catch (e) {
      setError((e as Error).message);
      setConflict(
        (e as { status?: number }).status === 409 &&
          (e as Error).message.startsWith("Le guide a changé"),
      );
    } finally {
      setWorking(false);
    }
  }
  function updateSet(
    index: number,
    patch: Partial<ClauseGuide["sets"][number]>,
  ) {
    setForm({
      ...form,
      sets: form.sets.map((set, i) =>
        i === index ? { ...set, ...patch } : set,
      ),
    });
  }
  return (
    <Modal
      workspace
      title="Guide du clausier"
      wide
      onClose={close}
      closeDisabled={working}
    >
      <form
        className="clause-guide-editor"
        ref={formElement}
        onSubmit={save}
        inert={working}
        aria-busy={working}
      >
        <div className="assembly-context">
          <p>
            <FileText size={17} aria-hidden="true" />
            {template.title}
          </p>
          <span>
            {guide.revision
              ? "Guide du cabinet · v" + guide.revision
              : "Premier guide du cabinet"}
          </span>
        </div>
        <nav className="guide-navigation" aria-label="Rubriques du guide">
          <button type="button" onClick={() => focusField("required")}>
            Obligations
          </button>
          <button type="button" onClick={() => focusField("incompatible")}>
            Incompatibilités
          </button>
          <button type="button" onClick={() => focusField("sets")}>
            Ensembles
          </button>
        </nav>
        {draft.status}
        {stale && !error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            Le guide a changé pendant votre préparation. Vous pouvez relire vos
            choix, puis revenir à l’assemblage et actualiser les règles du
            cabinet.
          </p>
        )}
        <fieldset
          disabled={working || stale || !draft.ready}
          className="guide-section"
        >
          <legend data-guide-focus="required" tabIndex={-1}>
            Clauses obligatoires
          </legend>
          <p>
            Pour chaque obligation, choisissez la rubrique et la clause à y
            insérer. Toutes ses révisions publiées sont admises.
          </p>
          {form.required.map((rule, i) => (
            <div className="guide-rule" key={i}>
              <label>
                Rubrique obligatoire {i + 1}
                <select
                  data-guide-focus={"required-" + i}
                  required
                  value={rule.slot}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      required: form.required.map((r, j) =>
                        i === j ? { ...r, slot: e.target.value } : r,
                      ),
                    })
                  }
                >
                  <option value="">Choisir une rubrique</option>
                  {slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Clause obligatoire {i + 1}
                <select
                  required
                  value={rule.id}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      required: form.required.map((r, j) =>
                        i === j ? { ...r, id: e.target.value } : r,
                      ),
                    })
                  }
                >
                  <option value="">Choisir une clause</option>
                  {clauseOptions}
                </select>
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setForm({
                    ...form,
                    required: form.required.filter((_, j) => j !== i),
                  });
                  focusField(
                    i + 1 < form.required.length
                      ? "required-" + i
                      : "required-add",
                  );
                }}
                aria-label={"Retirer l’obligation " + (i + 1)}
              >
                <Minus size={14} aria-hidden="true" /> Retirer
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            data-guide-focus="required-add"
            disabled={!latest.length || form.required.length >= slots.length}
            onClick={() => {
              setForm({
                ...form,
                required: [...form.required, { slot: "", id: "" }],
              });
              focusField("required-" + form.required.length);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            Ajouter une obligation
          </button>
        </fieldset>
        <fieldset
          disabled={working || stale || !draft.ready}
          className="guide-section"
        >
          <legend data-guide-focus="incompatible" tabIndex={-1}>
            Clauses incompatibles
          </legend>
          <p>
            Les deux clauses d’une paire ne peuvent pas figurer ensemble dans un
            contrat assemblé avec ce modèle.
          </p>
          {form.incompatible.map((pair, i) => (
            <div className="guide-rule" key={i}>
              {(["first", "second"] as const).map((key) => (
                <label key={key}>
                  {key === "first" ? "Première clause" : "Seconde clause"} ·
                  paire {i + 1}
                  <select
                    data-guide-focus={
                      key === "first" ? "incompatible-" + i : undefined
                    }
                    required
                    value={pair[key]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        incompatible: form.incompatible.map((p, j) =>
                          i === j ? { ...p, [key]: e.target.value } : p,
                        ),
                      })
                    }
                  >
                    <option value="">Choisir une clause</option>
                    {clauseOptions}
                  </select>
                </label>
              ))}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setForm({
                    ...form,
                    incompatible: form.incompatible.filter((_, j) => i !== j),
                  });
                  focusField(
                    i + 1 < form.incompatible.length
                      ? "incompatible-" + i
                      : "incompatible-add",
                  );
                }}
                aria-label={"Retirer la paire " + (i + 1)}
              >
                <Minus size={14} aria-hidden="true" /> Retirer
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            data-guide-focus="incompatible-add"
            disabled={latest.length < 2 || form.incompatible.length >= 150}
            onClick={() => {
              setForm({
                ...form,
                incompatible: [...form.incompatible, { first: "", second: "" }],
              });
              focusField("incompatible-" + form.incompatible.length);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            Ajouter une incompatibilité
          </button>
        </fieldset>
        <fieldset
          disabled={working || stale || !draft.ready}
          className="guide-section"
        >
          <legend data-guide-focus="sets" tabIndex={-1}>
            Ensembles du cabinet
          </legend>
          <p>
            Un ensemble conserve les rubriques et les révisions choisies. Les
            valeurs saisies pour un client restent dans son dossier.
          </p>
          {form.sets.map((set, i) => (
            <fieldset className="guide-set" key={set.id}>
              <legend>{set.name || "Nouvel ensemble"}</legend>
              <label>
                Nom de l’ensemble {i + 1}
                <input
                  data-guide-focus={"set-" + i}
                  required
                  maxLength={100}
                  value={set.name}
                  onChange={(e) => updateSet(i, { name: e.target.value })}
                />
              </label>
              <div className="guide-set-slots">
                {slots.map((slot) => {
                  const current = set.selections.find(
                    (s) => s.slot === slot.id,
                  );
                  const options = catalogue.filter(
                    (c) =>
                      latest.some(
                        (l) => l.id === c.id && l.revision === c.revision,
                      ) ||
                      (current?.id === c.id && current.revision === c.revision),
                  );
                  return (
                    <label key={slot.id}>
                      {slot.label}
                      <select
                        value={current ? publicationKey(current) : ""}
                        onChange={(e) => {
                          const next = options.find(
                            (c) => publicationKey(c) === e.target.value,
                          );
                          const selections = set.selections.filter(
                            (s) => s.slot !== slot.id,
                          );
                          if (next)
                            selections.push({
                              slot: slot.id,
                              id: next.id,
                              revision: next.revision,
                            });
                          updateSet(i, { selections });
                        }}
                      >
                        <option value="">Aucune clause</option>
                        {sorted(options).map((c) => (
                          <option
                            key={publicationKey(c)}
                            value={publicationKey(c)}
                          >
                            {c.title} · v{c.revision}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setForm({
                    ...form,
                    sets: form.sets.filter((_, j) => j !== i),
                  });
                  focusField(i + 1 < form.sets.length ? "set-" + i : "set-add");
                }}
              >
                Retirer cet ensemble
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="secondary"
            data-guide-focus="set-add"
            disabled={!latest.length || form.sets.length >= 40}
            onClick={() => {
              setForm({
                ...form,
                sets: [
                  ...form.sets,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    selections: [...selection],
                  },
                ],
              });
              focusField("set-" + form.sets.length);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            {selection.length
              ? "Créer un ensemble avec la sélection"
              : "Créer un ensemble"}
          </button>
        </fieldset>
        {error && (
          <p role="alert" ref={focusRow} tabIndex={-1}>
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={working}
            onClick={close}
          >
            Revenir à l’assemblage
          </button>
          <button
            className="primary"
            disabled={working || stale || !draft.ready}
          >
            Enregistrer le guide
          </button>
        </div>
      </form>
    </Modal>
  );
}
