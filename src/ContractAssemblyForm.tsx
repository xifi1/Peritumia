import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowClockwise,
  ArrowUp,
  BookOpen,
  FileText,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import {
  clauseFields,
  fillClause,
  latestPublishedClauses,
  type Clause,
} from "../shared/clauses";
import {
  assemblyClauseLimit,
  assemblyFieldLimit,
  assemblyFieldValues,
  assemblySlots,
  type ContractAssemblyRequest,
} from "../shared/contract-assembly";
import { missingFields, type WorkflowTemplate } from "../shared/workflows";
import { api } from "./api";
import { Busy, focusRow, Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import ClauseGuideEditor from "./ClauseGuideEditor";
import ClauseSuggestions, { initialChoices } from "./ClauseSuggestions";
import "./clause-guide.css";
import {
  selectionConflicts,
  publicationKey,
  type GuideAccess,
} from "../shared/clause-guide";

type Props = {
  template: WorkflowTemplate;
  initialGuide?: boolean;
  answers: Record<string, string>;
  matterId: string;
  renderFields: (clauseFields: Set<string>, hasClauses: boolean) => ReactNode;
  working: string;
  disabled: boolean;
  onBack: () => void;
  onClose: () => void;
  onSubmit: (request: ContractAssemblyRequest) => Promise<void>;
};

export default function ContractAssemblyForm({
  template,
  initialGuide = false,
  answers,
  matterId,
  renderFields,
  working,
  disabled,
  onBack,
  onClose,
  onSubmit,
}: Props) {
  const [catalogue, setCatalogue] = useState<Clause[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Record<string, string>>({});
  const [inputs, setInputs] = useState(new Map<string, string>());
  const [choices, setChoices] = useState(initialChoices);
  const [settings, setSettings] = useState<GuideAccess>();
  const [managing, setManaging] = useState(initialGuide);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const busy = submitting || !!working;
  const context = useRef<HTMLParagraphElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const previewLink = useRef<HTMLButtonElement>(null);
  const manageButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const refreshing = useRef(false);
  const returningToAssembly = useRef(false);
  function closeGuide() {
    returningToAssembly.current = true;
    setManaging(false);
  }
  useLayoutEffect(() => {
    if (!managing && returningToAssembly.current) {
      returningToAssembly.current = false;
      manageButton.current?.focus();
    } else {
      context.current?.focus();
    }
  }, [managing]);
  const draft = useInputDraft(
    "assembly:" + template.id,
    matterId,
    { selectedIds, inputs: [...inputs], choices },
    (saved) => {
      setSelectedIds(saved.selectedIds);
      setInputs(new Map(saved.inputs));
      setChoices(saved.choices ?? initialChoices);
    },
    { requireLoaded: true },
  );

  function refresh() {
    refreshing.current = true;
    setLoading(true);
    setError("");
    setAttempt((n) => n + 1);
  }
  useLayoutEffect(() => {
    if (!refreshing.current || loading || disabled || !draft.ready) return;
    refreshing.current = false;
    if (!loadError) refreshButton.current?.focus();
  }, [loading, disabled, draft.ready, loadError]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    Promise.all([
      api<Clause[]>("/clauses"),
      api<GuideAccess>("/clause-guides/" + encodeURIComponent(template.id)),
    ])
      .then(([rows, config]) => {
        if (active) {
          setSettings(config);
          setCatalogue(
            rows
              .filter((c) => c.status === "published")
              .sort((a, b) => a.title.localeCompare(b.title, "fr")),
          );
        }
      })
      .catch((e) => {
        if (active) setLoadError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt, template.id]);

  const slots = assemblySlots(template);
  const latest = latestPublishedClauses(catalogue);
  const selected = slots.flatMap((slot) => {
    const clause = catalogue.find(
      (c) => publicationKey(c) === selectedIds[slot.id],
    );
    return clause ? [{ slot, clause }] : [];
  });
  const selections = selected.map(({ slot, clause }) => ({
    slot: slot.id,
    id: clause.id,
    revision: clause.revision,
  }));
  const guideIssues = settings
    ? selectionConflicts(settings.guide, selections, latest, slots)
    : [];
  const unavailable =
    !loading &&
    !loadError &&
    selected.length < Object.values(selectedIds).filter(Boolean).length;
  const duplicate =
    new Set(selections.map((s) => s.id)).size !== selections.length;
  const names = new Set(
    selected.flatMap(({ clause }) => clauseFields(clause.body)),
  );
  const modelFields = new Set(template.fields.map((f) => f.label));
  const extraFields = [...names]
    .filter((name) => !modelFields.has(name))
    .map((name) => ({
      name,
      value: inputs.get(name) ?? "",
    }));
  const values = assemblyFieldValues(template, answers, extraFields);
  const previewValues = new Map(
    [...names].map((name) => [name, values.get(name) || "{{" + name + "}}"]),
  );
  const previews = selected.map(({ slot, clause }) => {
    try {
      return {
        slot,
        clause,
        text: fillClause(clause.body, previewValues, assemblyClauseLimit),
        error: "",
      };
    } catch (e) {
      return { slot, clause, text: "", error: (e as Error).message };
    }
  });
  const exceedsLimit = previews.some((p) => p.error);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      busy ||
      !selected.length ||
      exceedsLimit ||
      unavailable ||
      duplicate ||
      !draft.ready ||
      loading ||
      disabled ||
      !settings ||
      loadError ||
      guideIssues.length
    )
      return;
    const missing = new Set([
      ...missingFields(template, answers),
      ...[...names].filter((name) => !values.get(name)),
    ]);
    if (missing.size)
      return setError(
        "Renseignez les champs suivants : " + [...missing].join(", ") + ".",
      );
    setSubmitting(true);
    setError("");
    try {
      if (!(await draft.flush()))
        throw new Error(
          "Vérifiez l’enregistrement du brouillon de l’assemblage avant de créer le contrat.",
        );
      const revision = draft.revision();
      const inputDraft =
        draft.identity && revision !== undefined
          ? { ...draft.identity, revision }
          : undefined;
      await onSubmit({
        inputDraft,
        templateId: template.id,
        guideRevision: settings.guide.revision,
        matterId,
        answers,
        selections,
        fields: extraFields,
      });
      draft.consumed(inputDraft?.revision);
    } catch (e) {
      setError((e as Error).message);
      if ((e as { status?: number }).status === 409) setAttempt((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  }
  if (managing && settings?.canManage)
    return (
      <ClauseGuideEditor
        template={template}
        slots={slots}
        catalogue={catalogue}
        guide={settings.guide}
        selection={selections}
        onSaved={(result) => {
          setSettings(result);
          closeGuide();
          setError("");
        }}
        onClose={closeGuide}
      />
    );
  return (
    <Modal
      workspace
      title="Assembler le contrat Word"
      closeDisabled={busy}
      onClose={onClose}
      wide
    >
      <form
        className="workflow-preparation workflow-sheet contract-assembly"
        onSubmit={submit}
        inert={busy}
        aria-busy={busy}
      >
        <div className="workflow-form-main">
          <div className="assembly-context">
            <p ref={context} tabIndex={-1}>
              <FileText size={17} aria-hidden="true" />
              {template.title}
            </p>
            <button
              type="button"
              className="text-button assembly-preview-link"
              ref={previewLink}
              onClick={() => previewHeading.current?.focus()}
            >
              <BookOpen size={16} aria-hidden="true" />
              Aperçu des clauses
              {selected.length ? " (" + selected.length + ")" : ""}
            </button>
          </div>
          {draft.status}
          {managing && settings && !settings.canManage && (
            <p role="alert">
              Vos droits actuels permettent de consulter les règles de ce
              modèle. Leur modification est réservée aux administrateurs.
            </p>
          )}
          {settings && !loadError && !loading && (
            <fieldset
              className="assembly-guide"
              disabled={!!working || !draft.ready || disabled}
            >
              <legend>Guide du clausier</legend>
              <ClauseSuggestions
                template={template}
                guide={settings.guide}
                slots={slots}
                catalogue={catalogue}
                choices={choices}
                onChange={setChoices}
                selected={selections}
                onApply={(items) => {
                  setSelectedIds(
                    Object.fromEntries(
                      items.map((s) => [s.slot, publicationKey(s)]),
                    ),
                  );
                  setError("");
                }}
              />
              {(!!settings.guide.required.length ||
                !!settings.guide.incompatible.length) && (
                <details>
                  <summary>
                    Règles du cabinet · version {settings.guide.revision}
                  </summary>
                  <ul>
                    {settings.guide.required.map((r) => (
                      <li key={r.slot}>
                        Obligatoire dans «{" "}
                        {slots.find((s) => s.id === r.slot)?.label} » ·{" "}
                        {latest.get(r.id)?.title}
                      </li>
                    ))}
                    {settings.guide.incompatible.map((p) => (
                      <li key={p.first + p.second}>
                        Incompatibles · {latest.get(p.first)?.title} et{" "}
                        {latest.get(p.second)?.title}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="assembly-guide-tools">
                {settings.canManage && (
                  <button
                    type="button"
                    className="text-button"
                    ref={manageButton}
                    onClick={() => setManaging(true)}
                  >
                    <SlidersHorizontal size={16} aria-hidden="true" />
                    Gérer le guide du clausier
                  </button>
                )}
                <button
                  type="button"
                  className="text-button"
                  aria-label="Actualiser les règles et les publications"
                  title="Actualiser les règles et les publications"
                  ref={refreshButton}
                  onClick={refresh}
                >
                  <ArrowClockwise size={16} aria-hidden="true" />
                  Actualiser
                </button>
              </div>
            </fieldset>
          )}
          {!!guideIssues.length && (
            <div role="status" className="clause-guide-issues">
              <strong>Règles à satisfaire avant la création du Word</strong>
              <ul>
                {guideIssues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
          <fieldset
            className="assembly-selection"
            disabled={!!working || !draft.ready}
          >
            <legend>Clauses du contrat</legend>
            <p className="field-help">
              Choisissez les rubriques du contrat et une variante publiée pour
              chacune. Le texte du modèle est conservé.
            </p>
            {loading ? (
              <Busy text="Chargement du clausier…" />
            ) : loadError ? (
              <>
                <p
                  className="workflow-error"
                  role="alert"
                  ref={focusRow}
                  tabIndex={-1}
                >
                  {loadError}
                </p>
                <button className="secondary" type="button" onClick={refresh}>
                  Réessayer
                </button>
              </>
            ) : !catalogue.length ? (
              <p>
                Aucune clause publiée dans cet espace. Pour en ajouter, ouvrez
                le clausier depuis l’éditeur Word et faites publier une
                variante.
              </p>
            ) : (
              <div className="workflow-fields">
                {slots.map((slot) => {
                  const current = selected.find(
                    (s) => s.slot.id === slot.id,
                  )?.clause;
                  const groups = new Map<string, Clause[]>();
                  if (slot.family) groups.set(slot.family, []);
                  const options = [...latest.values()];
                  if (
                    current &&
                    latest.get(current.id)?.revision !== current.revision
                  )
                    options.unshift(current);
                  for (const clause of options) {
                    const family =
                      slot.family &&
                      clause.family.localeCompare(slot.family, "fr", {
                        sensitivity: "base",
                      }) === 0
                        ? slot.family
                        : clause.family;
                    if (!groups.has(family)) groups.set(family, []);
                    groups.get(family)!.push(clause);
                  }
                  const optionValue = (c: Clause) =>
                    latest.get(c.id)?.revision === c.revision
                      ? c.id
                      : publicationKey(c);
                  return (
                    <div key={slot.id}>
                      {slot.sectionIndex >= 0 && (
                        <span className="field-help">
                          Rubrique {slot.sectionIndex + 1}
                          {slot.subheading &&
                            ` · ${template.sections[slot.sectionIndex].title}`}
                        </span>
                      )}
                      <label>
                        {slot.label}
                        <select
                          aria-label={slot.label}
                          value={
                            current
                              ? optionValue(current)
                              : selectedIds[slot.id] || ""
                          }
                          onChange={(e) => {
                            const choice = options.find(
                              (c) => optionValue(c) === e.target.value,
                            );
                            const next = { ...selectedIds };
                            if (choice) next[slot.id] = publicationKey(choice);
                            else delete next[slot.id];
                            setSelectedIds(next);
                            setError("");
                          }}
                        >
                          <option value="">Aucune clause</option>
                          {!current && selectedIds[slot.id] && (
                            <option value={selectedIds[slot.id]} disabled>
                              Révision indisponible
                            </option>
                          )}
                          {[...groups]
                            .filter(([, clauses]) => clauses.length)
                            .map(([family, clauses]) => (
                              <optgroup key={family} label={family}>
                                {clauses.map((clause) => (
                                  <option
                                    key={publicationKey(clause)}
                                    value={optionValue(clause)}
                                    disabled={selected.some(
                                      (s) =>
                                        s.clause.id === clause.id &&
                                        s.slot.id !== slot.id,
                                    )}
                                  >
                                    {clause.title} · v{clause.revision} ·{" "}
                                    {clause.contract}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                        </select>
                      </label>
                      {current && (
                        <p className="field-help">
                          {current.party} · {current.guidance}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </fieldset>
          {renderFields(
            names,
            Object.values(selectedIds).some(Boolean) ||
              [...inputs.values()].some(Boolean) ||
              Object.values(choices).some(Boolean),
          )}
          {!!extraFields.length && (
            <fieldset disabled={!!working || !draft.ready}>
              <legend>Champs obligatoires des clauses</legend>
              <div className="workflow-fields">
                {extraFields.map(({ name, value }) => (
                  <label key={name}>
                    {name}
                    <input
                      required
                      maxLength={assemblyFieldLimit}
                      value={value}
                      onChange={(e) => {
                        const next = new Map(inputs);
                        if (e.target.value) next.set(name, e.target.value);
                        else next.delete(name);
                        setInputs(next);
                      }}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
        <aside
          className="workflow-preview assembly-preview"
          aria-label="Aperçu des clauses"
        >
          <h3 ref={previewHeading} tabIndex={-1}>
            Aperçu des clauses
          </h3>
          {!selected.length && (
            <p>
              Les clauses choisies apparaîtront ici avec les informations
              saisies.
            </p>
          )}
          {previews.map(({ slot, clause, text, error }) => (
            <section key={slot.id}>
              <span className="eyebrow">
                {slot.sectionIndex >= 0 && `${slot.sectionIndex + 1}. `}
                {slot.subheading &&
                  `${template.sections[slot.sectionIndex].title} · `}
                {slot.label}
              </span>
              <h4>
                {clause.title} · v{clause.revision}
              </h4>
              {error ? (
                <p className="workflow-error" role="alert">
                  {error}
                </p>
              ) : (
                <p className="assembly-clause-text">{text}</p>
              )}
            </section>
          ))}
          <details>
            <summary>Plan du modèle</summary>
            <ol>
              {template.sections.map((s, i) => (
                <li key={i}>{s.title}</li>
              ))}
            </ol>
          </details>
          <button
            type="button"
            className="text-button assembly-preview-link"
            onClick={() => previewLink.current?.focus()}
          >
            <ArrowUp size={15} aria-hidden="true" />
            Revenir à la sélection
          </button>
        </aside>
        <div className="workflow-form-footer">
          {unavailable && (
            <div className="workflow-error" role="alert">
              Une révision ou une rubrique est indisponible. Modifiez la
              sélection avant de créer le document.
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setSelectedIds(
                    Object.fromEntries(
                      selected.map(({ slot, clause }) => [
                        slot.id,
                        publicationKey(clause),
                      ]),
                    ),
                  );
                  context.current?.focus();
                }}
              >
                Retirer les choix indisponibles
              </button>
            </div>
          )}
          {duplicate && (
            <p className="workflow-error" role="alert">
              Une clause est utilisée dans plusieurs rubriques. Conservez une
              seule variante de cette clause.
            </p>
          )}
          {error && (
            <p
              className="workflow-error"
              role="alert"
              ref={focusRow}
              tabIndex={-1}
            >
              {error}
            </p>
          )}
          {working && <Busy text={working} />}
          <p className="workflow-required-note">
            Le contrat sera enregistré dans{" "}
            {matterId ? "le dossier choisi" : "vos documents"} et ouvert dans
            l’éditeur Word. La création se fait sans IA.
          </p>
          <div>
            <button
              type="submit"
              className="primary"
              disabled={
                !!working ||
                disabled ||
                loading ||
                !!loadError ||
                !settings ||
                !!guideIssues.length ||
                !draft.ready ||
                unavailable ||
                duplicate ||
                !selected.length ||
                exceedsLimit
              }
            >
              <FileText size={16} />
              Créer le contrat Word
            </button>
            <button
              type="button"
              className="text-button"
              onClick={onBack}
              disabled={!!working}
            >
              Retour à la préparation
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
