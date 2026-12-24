import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  PencilSimple,
  Plus,
} from "@phosphor-icons/react";
import { api, uploadForm } from "./api";
import { useInputDraft } from "./inputDrafts";
import { focusRow, Markdown, Modal } from "./components";
import TemplateWordFile from "./TemplateWordFile";
import "./team-template-editor.css";
import {
  workflowOutline,
  workflowSectionError,
  workflowSectionText,
  workflowTemplates,
  type TeamTemplate,
  type WorkflowField,
  type WorkflowTemplate,
} from "../shared/workflows";

type Section = WorkflowTemplate["sections"][number];
type WordFile = NonNullable<WorkflowTemplate["wordFile"]>;
type EditorMode = "create" | "manage";

function emptyField(): WorkflowField {
  return {
    id: "f" + crypto.randomUUID(),
    label: "",
    placeholder: "",
    multiline: true,
  };
}

function editableTemplate(
  team: boolean,
  source?: WorkflowTemplate,
  revision = false,
) {
  const fields = source?.fields ?? [emptyField()];
  const suffix = team ? " — cabinet" : " — adaptation personnelle";
  return {
    family: crypto.randomUUID(),
    title: source ? source.title + (revision ? "" : suffix) : "",
    category: source?.category ?? "Conseil",
    description: source?.description ?? "",
    output: source?.output ?? "",
    wordFile: source?.wordFile,
    wordLayout: source?.wordLayout,
    checklist: (source?.expectedPieces ?? []).join("\n"),
    fields,
    boundLabels: Object.fromEntries(fields.map((f) => [f.id, f.label.trim()])),
    sections: (source?.sections ?? [{ title: "", instruction: "" }]).map(
      (section) => ({ ...section, editorKey: crypto.randomUUID() }),
    ),
  };
}
type Draft = ReturnType<typeof editableTemplate>;

function distinctLabels(fields: WorkflowField[]) {
  const keys = fields.map((f) =>
    f.label.trim().normalize("NFC").toLocaleLowerCase("fr"),
  );
  return fields.map(
    (_, i) => keys.indexOf(keys[i]) === keys.lastIndexOf(keys[i]),
  );
}

const tokenPattern = /\{\{([^{}\r\n]+)\}\}/g;
const uninsertable = /[{}\r\n]/;

function bindFields(draft: Draft, fields: WorkflowField[]): Partial<Draft> {
  const distinct = distinctLabels(fields);
  if (fields.some((f, i) => !distinct[i] || !f.label.trim())) return { fields };

  const replacements = new Map<string, string>();
  const boundLabels = { ...draft.boundLabels };
  for (const field of fields) {
    const next = field.label.trim();
    const previous = boundLabels[field.id];
    // An uninsertable label still names a preparation field. Keep its former
    // binding until its text tokens have been corrected.
    if (
      previous &&
      previous !== next &&
      uninsertable.test(next) &&
      draft.sections.some((s) =>
        Array.from((s.body ?? "").matchAll(tokenPattern)).some(
          (m) => m[1].trim().normalize("NFC") === previous.normalize("NFC"),
        ),
      )
    )
      return { fields };
    if (previous && previous !== next)
      replacements.set(previous.normalize("NFC"), next);
    boundLabels[field.id] = next;
  }

  // Resolve the complete set in one pass so swapping two field names
  // preserves both bindings. Never substitute into an already rewritten token.
  const sections = !replacements.size
    ? draft.sections
    : draft.sections.map((s) => {
        if (!s.body) return s;
        const body = s.body.replace(tokenPattern, (original, label: string) => {
          const replacement = replacements.get(label.trim().normalize("NFC"));
          return replacement === undefined
            ? original
            : "{{" + replacement + "}}";
        });
        return body === s.body ? s : { ...s, body };
      });
  return { fields, boundLabels, sections };
}

function SectionEditor({
  section,
  fields,
  options,
  index,
  count,
  allowEmpty,
  onChange,
  onMove,
  onRemove,
  disabled,
  picked,
  onPick,
}: {
  section: Section;
  fields: WorkflowField[];
  options: WorkflowField[];
  index: number;
  count: number;
  allowEmpty: boolean;
  onChange: (patch: Partial<Section>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  disabled: boolean;
  picked: string;
  onPick: (id: string) => void;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [insertionError, setInsertionError] = useState("");
  const bodyErrorId = useId();
  const bodyError =
    (section.body?.length ?? 0) > 6000
      ? "Le texte de la rubrique est limité à 6 000 caractères."
      : workflowSectionError(section, fields);
  useEffect(() => {
    textarea.current?.setCustomValidity(bodyError ?? "");
  }, [bodyError]);
  const field = options.find((f) => f.id === picked) ?? options[0];
  const body = section.body ?? "";
  function insertField() {
    const input = textarea.current;
    if (!field || !input) return;
    const token = "{{" + field.label.trim() + "}}";
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (body.length - (end - start) + token.length > input.maxLength) {
      setInsertionError(
        "Le texte de la rubrique est limité à 6 000 caractères.",
      );
      return;
    }
    setInsertionError("");
    input.setRangeText(token, start, end, "end");
    onChange({ body: input.value });
    input.focus();
  }
  return (
    <fieldset className="template-field" disabled={disabled}>
      <legend>Rubrique {index + 1}</legend>
      <label>
        Titre de rubrique
        <input
          data-section-title={index}
          required
          maxLength={180}
          value={section.title}
          onChange={(e) => onChange({ title: e.target.value })}
        />
      </label>
      <label>
        Texte de la rubrique
        <textarea
          ref={textarea}
          maxLength={6000}
          rows={4}
          value={body}
          placeholder="Rédigez le passage à reprendre dans le document."
          aria-invalid={Boolean(bodyError)}
          aria-describedby={
            bodyError || insertionError ? bodyErrorId : undefined
          }
          onChange={(e) => {
            setInsertionError("");
            onChange({ body: e.target.value });
          }}
        />
      </label>
      {(bodyError || insertionError) && (
        <p className="workflow-error" id={bodyErrorId} role="alert">
          {bodyError || insertionError}
        </p>
      )}
      {options.length > 0 && (
        <div className="template-insertion">
          <label>
            Champ à insérer
            <select value={field.id} onChange={(e) => onPick(e.target.value)}>
              {options.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="secondary" onClick={insertField}>
            <Plus size={15} aria-hidden /> Insérer le champ
          </button>
        </div>
      )}
      <label>
        Consigne
        <textarea
          required={!body.trim()}
          maxLength={1500}
          rows={2}
          value={section.instruction}
          placeholder="Indiquez au rédacteur ce qu’il doit compléter ou vérifier."
          onChange={(e) => onChange({ instruction: e.target.value })}
        />
      </label>
      <div className="template-row-actions">
        <button
          type="button"
          className="text-button"
          disabled={index === 0}
          aria-label={`Monter la rubrique ${index + 1}`}
          onClick={() => onMove(-1)}
        >
          <ArrowUp size={15} aria-hidden />
          Monter
        </button>
        <button
          type="button"
          className="text-button"
          disabled={index === count - 1}
          aria-label={`Descendre la rubrique ${index + 1}`}
          onClick={() => onMove(1)}
        >
          <ArrowDown size={15} aria-hidden />
          Descendre
        </button>
        <button
          type="button"
          className="text-button"
          disabled={count === 1 && !allowEmpty}
          onClick={onRemove}
        >
          Retirer la rubrique {index + 1}
        </button>
      </div>
    </fieldset>
  );
}

function TemplatePreview({
  draft,
  team,
  answers,
  setAnswer,
  file,
  revisionId,
}: {
  draft: Draft;
  team: boolean;
  answers: Record<string, string>;
  setAnswer: (id: string, value: string) => void;
  file?: File;
  revisionId?: string;
}) {
  const template: WorkflowTemplate = {
    ...draft,
    id: "template-preview",
    title: draft.title.trim() || "Modèle sans titre",
    taskId: "research",
    kind: "draft",
    minDocuments: 0,
  };
  let text = "";
  let wordSections: string[] = [];
  let error = "";
  try {
    if (draft.wordFile) {
      wordSections = draft.sections.map((s) =>
        workflowSectionText(s, draft.fields, answers),
      );
    } else
      text = workflowOutline(
        {
          templateId: template.id,
          answers,
          documentIds: [],
          planApproved: false,
        },
        [template],
      );
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <div className="template-preview-layout">
      {draft.fields.length > 0 && (
        <fieldset className="template-field template-preview-answers">
          <legend>Réponses d’essai</legend>
          <p>Ces réponses servent uniquement à l’aperçu.</p>
          {draft.fields.map((f, index) => {
            const Input = f.multiline ? "textarea" : "input";
            return (
              <label key={f.id}>
                {f.label || `Champ ${index + 1}`}
                <Input
                  placeholder={f.placeholder}
                  value={answers[f.id] ?? ""}
                  maxLength={10000}
                  onChange={(e) => setAnswer(f.id, e.target.value)}
                />
              </label>
            );
          })}
        </fieldset>
      )}
      <section
        className="template-preview-document"
        aria-label={
          draft.wordFile
            ? "Aperçu du contenu à insérer"
            : "Aperçu de la trame Word"
        }
      >
        {draft.wordFile && (
          <>
            <TemplateWordFile
              team={team}
              info={draft.wordFile}
              file={file}
              revisionId={revisionId}
              busy={false}
            />
            <p>
              Ouvrez le fichier source pour consulter la mise en page. Le
              document généré reprendra vos réponses aux emplacements prévus
              dans Word.
            </p>
          </>
        )}
        {error ? (
          <p role="alert">{error}</p>
        ) : draft.wordFile ? (
          draft.sections.map((s, i) => (
            <div key={s.editorKey} className="template-section-preview">
              <h3>{s.title}</h3>
              <p>{wordSections[i]}</p>
              {draft.wordLayout !== "document" && s.instruction && (
                <em>{s.instruction}</em>
              )}
            </div>
          ))
        ) : (
          <Markdown text={text} />
        )}
      </section>
    </div>
  );
}

export default function TeamTemplateEditor({
  initialMode,
  team,
  latest,
  onPublished,
  onClose,
}: {
  initialMode: EditorMode;
  team: boolean;
  latest: TeamTemplate[];
  onPublished: (t: TeamTemplate) => void;
  onClose: () => void;
}) {
  const builtIns = workflowTemplates.filter((t) => t.kind === "draft");
  const [source, setSource] = useState<
    WorkflowTemplate | TeamTemplate | undefined
  >(initialMode === "manage" ? builtIns[0] : undefined);
  const [draft, setDraft] = useState(() => editableTemplate(team, source));
  const [newFile, setNewFile] = useState<File>();
  const [fileDigest, setFileDigest] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [dirty, setDirty] = useState(false);
  const [pickedFields, setPickedFields] = useState<Record<string, string>>({});
  const snapshot = {
    draft,
    source,
    answers,
    preview,
    pickedFields,
    fileDigest,
    dirty,
    ready,
  };
  // Browsing an existing model or toggling the preview alone is not an edit.
  const [initial] = useState(snapshot);
  const focusNext = useRef<string | null>("start");
  const autosave = useInputDraft(
    "template-editor:" + initialMode,
    "",
    dirty || fileDigest || Object.values(answers).some(Boolean)
      ? snapshot
      : initial,
    (saved) => {
      focusNext.current = "start";
      setError("");
      setDraft(saved.draft);
      setSource(saved.source);
      setAnswers(saved.answers);
      setPreview(saved.preview);
      setPickedFields(saved.pickedFields);
      setFileDigest(saved.fileDigest);
      setNewFile(undefined);
      setDirty(saved.dirty);
      setReady(saved.ready);
    },
    { requireLoaded: true },
  );
  const changing = publishing || inspecting || closing;
  const busy = changing || !autosave.ready;
  useLayoutEffect(() => {
    const destination = focusNext.current;
    if (busy || !destination) return;
    focusNext.current = null;
    const target =
      destination === "start"
        ? preview
          ? previewButton.current
          : form.current?.querySelector<HTMLElement>("[data-template-start]")
        : form.current?.querySelector<HTMLElement>(destination);
    if (!target) return;
    target.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === target)
        target.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [busy, draft, initialMode, preview]);
  const missingFile = Boolean(fileDigest && !newFile);
  function confirmDiscard() {
    return (
      (!dirty && !Object.values(answers).some(Boolean)) ||
      window.confirm("Abandonner les modifications apportées à ce modèle ?")
    );
  }
  async function close() {
    if (changing) return;
    setClosing(true);
    try {
      if (
        (await autosave.flush()) ||
        window.confirm(
          "Certaines modifications n’ont pas été enregistrées. Fermer le modèle malgré le risque de les perdre ?",
        )
      )
        onClose();
      else focusNext.current = ".input-draft button";
    } finally {
      setClosing(false);
    }
  }
  const previous = source && "family" in source ? source : undefined;
  const newer =
    previous &&
    latest.find(
      (t) => t.family === previous.family && t.revision > previous.revision,
    );
  const revisions =
    previous && !latest.some((t) => t.id === previous.id)
      ? [previous, ...latest]
      : latest;
  function select(id: string) {
    if (!confirmDiscard()) return;
    setDirty(false);
    const next =
      revisions.find((t) => t.id === id) ??
      builtIns.find((item) => item.id === id);
    setSource(next);
    setDraft(editableTemplate(team, next, Boolean(next && "family" in next)));
    setNewFile(undefined);
    setFileDigest("");
    setPickedFields({});
    setError("");
    setAnswers({});
    setReady(false);
  }
  function update(patch: Partial<Draft>) {
    setDraft((old) => ({ ...old, ...patch }));
    setDirty(true);
    setError("");
  }
  async function importWordFile(file: File) {
    if (!/\.(docx|dotx)$/i.test(file.name))
      throw new Error("Choisissez un document DOCX ou un modèle DOTX.");
    if (file.size > 10 * 1024 * 1024)
      throw new Error("Le fichier Word dépasse la limite de 10 Mo.");
    setInspecting(true);
    try {
      const { digest, ...info } = await uploadForm<
        WordFile & { digest: string }
      >("/api/team-templates/inspect", file, {});
      if (missingFile) {
        if (digest !== fileDigest)
          throw new Error(
            `Choisissez le fichier original « ${draft.wordFile?.name} » ou retirez-le pour utiliser un autre document.`,
          );
        setNewFile(new File([file], draft.wordFile!.name, { type: file.type }));
        return;
      }
      const fields = draft.fields.filter(
        (f) => f.label.trim() || f.placeholder.trim() || f.required,
      );
      for (const label of info.fields) {
        const key = label.trim().normalize("NFC").toLocaleLowerCase("fr");
        const index = fields.findIndex(
          (f) =>
            f.label.trim().normalize("NFC").toLocaleLowerCase("fr") === key,
        );
        if (index >= 0) fields[index] = { ...fields[index], label };
        else
          fields.push({
            ...emptyField(),
            label,
            required: true,
            multiline: false,
          });
      }
      if (fields.length > 15)
        throw new Error(
          "Le fichier et la fiche réunissent plus de 15 champs. Retirez les champs inutilisés ou adaptez le document Word.",
        );
      const sections = draft.sections.filter(
        (s) => s.title.trim() || s.instruction.trim() || s.body?.trim(),
      );
      const title =
        info.name
          .replace(/\.(docx|dotx)$/i, "")
          .trim()
          .slice(0, 180) || "Document Word";
      update({
        sections,
        ...bindFields({ ...draft, sections }, fields),
        title: draft.title.trim() ? draft.title : title,
        output: draft.output.trim() ? draft.output : title,
        description: draft.description.trim()
          ? draft.description
          : `Préparer le document « ${title} ».`,
        wordFile: info,
      });
      setNewFile(file);
      setFileDigest(digest);
    } finally {
      focusNext.current = '.template-word-file input[type="file"]';
      setInspecting(false);
    }
  }
  function removeWordFile() {
    focusNext.current = '.template-word-file input[type="file"]';
    setNewFile(undefined);
    setFileDigest("");
    update({
      wordFile: undefined,
      fields: draft.fields.length ? draft.fields : [emptyField()],
      sections: draft.sections.length
        ? draft.sections
        : [
            {
              editorKey: crypto.randomUUID(),
              title: "",
              instruction: "",
            },
          ],
    });
  }
  const distinct = distinctLabels(draft.fields);
  const wordLabels = new Set(
    draft.wordFile?.fields.map((label) => label.trim().normalize("NFC")),
  );
  const wordFieldIds = new Set(
    draft.fields
      .filter((f) => wordLabels.has(draft.boundLabels[f.id]?.normalize("NFC")))
      .map((f) => f.id),
  );
  const labelErrors = draft.fields.map((f, i) => {
    if (!distinct[i] && f.label.trim()) return "Ce libellé est déjà utilisé.";
    if (
      uninsertable.test(f.label) &&
      draft.boundLabels[f.id] !== f.label.trim()
    )
      return "Choisissez un libellé sans accolades pour conserver ses références dans le texte.";
    return "";
  });
  const unresolvedFields = draft.fields.some(
    (f) => (draft.boundLabels[f.id] ?? "") !== f.label.trim(),
  );
  const bindingError =
    labelErrors.find(Boolean) ||
    (unresolvedFields
      ? "Terminez la saisie des libellés pour retrouver les champs dans le texte."
      : "");
  const options = draft.fields.filter(
    (f, i) =>
      f.label.trim() &&
      distinct[i] &&
      !uninsertable.test(f.label) &&
      draft.boundLabels[f.id] === f.label.trim(),
  );
  function changeField(index: number, patch: Partial<WorkflowField>) {
    const fields = draft.fields.map((f, i) =>
      i === index ? { ...f, ...patch } : f,
    );
    update(patch.label === undefined ? { fields } : bindFields(draft, fields));
  }
  function changeSections(sections: Draft["sections"]) {
    update({ sections, ...bindFields({ ...draft, sections }, draft.fields) });
  }
  function moveSection(index: number, direction: -1 | 1) {
    const sections = [...draft.sections];
    const dest = index + direction;
    [sections[index], sections[dest]] = [sections[dest], sections[index]];
    focusNext.current = '[data-section-title="' + dest + '"]';
    update({ sections });
  }
  async function publish() {
    if (busy || missingFile || newer || (preview && !ready)) return;
    if (bindingError) return setError(bindingError);
    setPublishing(true);
    setError("");
    try {
      if (!(await autosave.flush())) {
        focusNext.current = ".input-draft button";
        return;
      }
      const revision = autosave.revision();
      const inputDraft =
        revision !== undefined && autosave.identity
          ? { ...autosave.identity, revision }
          : undefined;
      const template = {
        inputDraft,
        family: previous?.family ?? draft.family,
        baseId: previous ? previous.baseId : (source?.id ?? null),
        previousId: previous?.id,
        title: draft.title,
        category: draft.category,
        description: draft.description,
        output: draft.output,
        fields: draft.fields,
        expectedPieces: draft.checklist
          .split("\n")
          .map((label) => label.trim())
          .filter(Boolean),
        sections: draft.sections.map(({ editorKey, ...s }) => s),
        ...(previous?.wordFile && !draft.wordFile && { removeWordFile: true }),
      };
      const saved = newFile
        ? await uploadForm<TeamTemplate>("/api/team-templates", newFile, {
            template: JSON.stringify(template),
          })
        : await api<TeamTemplate>("/team-templates", template);
      autosave.consumed(inputDraft?.revision);
      onPublished(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPublishing(false);
    }
  }
  return (
    <Modal
      title={`${initialMode === "create" ? "Créer" : "Publier"} un modèle ${team ? "du cabinet" : "personnel"}`}
      wide
      closeDisabled={changing}
      onClose={close}
    >
      <form
        ref={form}
        inert={changing}
        aria-busy={changing}
        className="piece-form team-template-editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (!preview) void publish();
        }}
      >
        {autosave.status}
        {newer && (
          <p role="alert" className="workflow-error">
            La version {newer.revision} de ce modèle a déjà été publiée. Votre
            brouillon de la version {previous?.revision} reste disponible.
            Conservez vos modifications avant de choisir la nouvelle version
            dans « Trame à adapter ».
          </p>
        )}
        {missingFile && (
          <p role="status">
            Pour publier ce modèle, sélectionnez à nouveau le fichier «{" "}
            {draft.wordFile?.name} » dans la fiche. Vos champs et rubriques ont
            été conservés.
          </p>
        )}
        <nav
          className="template-editor-nav"
          aria-label="Accès rapide aux parties du modèle"
        >
          {!preview && (
            <>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  document.getElementById("template-fields-heading")?.focus()
                }
              >
                Champs ({draft.fields.length})
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  document.getElementById("template-sections-heading")?.focus()
                }
              >
                Rubriques ({draft.sections.length})
              </button>
            </>
          )}
          <button
            ref={previewButton}
            type="button"
            className="secondary template-preview-toggle"
            disabled={busy}
            onClick={() => {
              if (!preview)
                setReady(
                  !bindingError && Boolean(form.current?.checkValidity()),
                );
              setPreview(!preview);
              requestAnimationFrame(() => previewButton.current?.focus());
            }}
          >
            {preview ? (
              <PencilSimple size={16} aria-hidden />
            ) : (
              <Eye size={16} aria-hidden />
            )}
            {preview ? "Modifier le modèle" : "Aperçu du modèle"}
          </button>
        </nav>
        {preview ? (
          bindingError ? (
            <p className="workflow-error" role="alert">
              {bindingError}
            </p>
          ) : (
            <TemplatePreview
              draft={draft}
              team={team}
              answers={answers}
              file={newFile}
              revisionId={fileDigest ? undefined : previous?.id}
              setAnswer={(id, value) =>
                setAnswers((old) => ({ ...old, [id]: value }))
              }
            />
          )
        ) : (
          <>
            {initialMode === "manage" && (
              <label>
                Trame à adapter
                <select
                  data-template-start=""
                  disabled={busy}
                  value={source?.id}
                  onChange={(e) => select(e.target.value)}
                >
                  <optgroup label="Trames de départ">
                    {builtIns.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </optgroup>
                  {revisions.length > 0 && (
                    <optgroup label="Réviser un modèle publié">
                      {revisions.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} · v{t.revision}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            )}
            <TemplateWordFile
              key={draft.family}
              team={team}
              info={draft.wordFile}
              file={newFile}
              revisionId={fileDigest ? undefined : previous?.id}
              busy={busy}
              onChoose={importWordFile}
              onRemove={removeWordFile}
            />
            {inspecting && <p role="status">Lecture du fichier Word…</p>}
            <div className="template-source">
              <label>
                Nom du modèle
                <input
                  data-template-start=""
                  value={draft.title}
                  disabled={busy}
                  required
                  maxLength={180}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              <label>
                Catégorie
                <select
                  value={draft.category}
                  disabled={busy}
                  onChange={(e) =>
                    update({
                      category: e.target.value as WorkflowTemplate["category"],
                    })
                  }
                >
                  {["Contentieux", "Contrats", "Conseil"].map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label>
                Description
                <textarea
                  value={draft.description}
                  disabled={busy}
                  required
                  maxLength={800}
                  placeholder="Quand utiliser ce modèle ?"
                  rows={2}
                  onChange={(e) => update({ description: e.target.value })}
                />
              </label>
              <label>
                Livrable attendu
                <input
                  value={draft.output}
                  disabled={busy}
                  required
                  maxLength={300}
                  placeholder="Ex. Lettre de mission"
                  onChange={(e) => update({ output: e.target.value })}
                />
              </label>
            </div>
            <label>
              Pièces attendues du modèle
              <textarea
                value={draft.checklist}
                disabled={busy}
                rows={3}
                maxLength={18100}
                placeholder="Un justificatif par ligne"
                onChange={(e) => update({ checklist: e.target.value })}
              />
              <small>
                Cette liste peut être ajoutée au suivi d’un dossier.
              </small>
            </label>
            <h3 id="template-fields-heading" tabIndex={-1}>
              Champs de préparation
            </h3>
            {draft.fields.map((f, i) => (
              <fieldset key={f.id} className="template-field" disabled={busy}>
                <legend>Champ {i + 1}</legend>
                <div className="template-source">
                  <label>
                    Libellé
                    <input
                      data-field-label={i}
                      required
                      maxLength={180}
                      value={f.label}
                      readOnly={wordFieldIds.has(f.id)}
                      aria-invalid={Boolean(labelErrors[i])}
                      aria-describedby={
                        labelErrors[i] ? f.id + "-label-error" : undefined
                      }
                      ref={(input) => {
                        input?.setCustomValidity(labelErrors[i]);
                      }}
                      onChange={(e) =>
                        changeField(i, { label: e.target.value })
                      }
                    />
                    {wordFieldIds.has(f.id) && (
                      <small className="template-file-hint">
                        Libellé repris du fichier Word.
                      </small>
                    )}
                  </label>
                  {labelErrors[i] && (
                    <p className="workflow-error" id={f.id + "-label-error"}>
                      {labelErrors[i]}
                    </p>
                  )}
                  <label>
                    Indication de saisie
                    <input
                      maxLength={800}
                      value={f.placeholder}
                      onChange={(e) =>
                        changeField(i, { placeholder: e.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="template-row-actions">
                  <label className="template-check">
                    <input
                      type="checkbox"
                      checked={!!f.required}
                      onChange={(e) =>
                        changeField(i, { required: e.target.checked })
                      }
                    />
                    Champ obligatoire
                  </label>
                  <label className="template-check">
                    <input
                      type="checkbox"
                      checked={!!f.multiline}
                      onChange={(e) =>
                        changeField(i, { multiline: e.target.checked })
                      }
                    />
                    Réponse sur plusieurs lignes
                  </label>
                  <button
                    type="button"
                    className="text-button"
                    disabled={
                      wordFieldIds.has(f.id) ||
                      (!draft.wordFile && draft.fields.length === 1)
                    }
                    onClick={() => {
                      focusNext.current = "[data-add-field]";
                      setAnswers((old) =>
                        Object.fromEntries(
                          Object.entries(old).filter(([id]) => id !== f.id),
                        ),
                      );
                      setPickedFields((old) =>
                        Object.fromEntries(
                          Object.entries(old).filter(([, id]) => id !== f.id),
                        ),
                      );
                      update(
                        bindFields(
                          draft,
                          draft.fields.filter((_, j) => j !== i),
                        ),
                      );
                    }}
                  >
                    Retirer le champ {i + 1}
                  </button>
                </div>
              </fieldset>
            ))}
            <button
              type="button"
              className="secondary"
              data-add-field=""
              disabled={busy || draft.fields.length >= 15}
              onClick={() => {
                focusNext.current =
                  '[data-field-label="' + draft.fields.length + '"]';
                update({ fields: [...draft.fields, emptyField()] });
              }}
            >
              <Plus size={15} aria-hidden />
              Ajouter un champ
            </button>
            <h3 id="template-sections-heading" tabIndex={-1}>
              Rubriques du plan
            </h3>
            {draft.sections.map((section, i) => (
              <SectionEditor
                key={section.editorKey}
                section={section}
                fields={draft.fields}
                options={options}
                index={i}
                count={draft.sections.length}
                allowEmpty={Boolean(draft.wordFile)}
                disabled={busy}
                picked={pickedFields[section.editorKey] ?? ""}
                onPick={(id) =>
                  setPickedFields((old) => ({
                    ...old,
                    [section.editorKey]: id,
                  }))
                }
                onChange={(patch) =>
                  changeSections(
                    draft.sections.map((s, j) =>
                      i === j ? { ...s, ...patch } : s,
                    ),
                  )
                }
                onMove={(direction) => moveSection(i, direction)}
                onRemove={() => {
                  focusNext.current = "[data-add-section]";
                  setPickedFields((old) =>
                    Object.fromEntries(
                      Object.entries(old).filter(
                        ([id]) => id !== section.editorKey,
                      ),
                    ),
                  );
                  changeSections(draft.sections.filter((_, j) => j !== i));
                }}
              />
            ))}
            <button
              type="button"
              className="secondary"
              data-add-section=""
              disabled={busy || draft.sections.length >= 30}
              onClick={() => {
                focusNext.current =
                  '[data-section-title="' + draft.sections.length + '"]';
                update({
                  sections: [
                    ...draft.sections,
                    {
                      editorKey: crypto.randomUUID(),
                      title: "",
                      instruction: "",
                    },
                  ],
                });
              }}
            >
              <Plus size={15} aria-hidden />
              Ajouter une rubrique
            </button>
          </>
        )}
        {error && (
          <p
            role="alert"
            className="workflow-error"
            ref={focusRow}
            tabIndex={-1}
          >
            {error}
          </p>
        )}
        <div className="modal-footer">
          <span className="template-publication-note">
            {preview && !ready
              ? "Complétez la fiche du modèle pour le publier."
              : team
                ? "Visible par les membres du cabinet après publication."
                : "Ce modèle sera disponible dans votre espace personnel."}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={changing}
            onClick={close}
          >
            Fermer le modèle
          </button>
          <button
            className="primary"
            type={preview ? "button" : "submit"}
            onClick={preview ? publish : undefined}
            disabled={busy || missingFile || !!newer || (preview && !ready)}
          >
            Publier la version {(previous?.revision ?? 0) + 1}
          </button>
        </div>
      </form>
    </Modal>
  );
}
