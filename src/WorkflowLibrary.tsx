import TeamTemplateEditor from "./TeamTemplateEditor";
import {
  useDraftNavigation,
  useInputDraft,
  useResumeInput,
} from "./inputDrafts";
import CompanyUse from "./CompanyUse";
import { api } from "./api";
import ContractAssemblyForm from "./ContractAssemblyForm";
import {
  supportsAssembly,
  type ContractAssemblyRequest,
} from "../shared/contract-assembly";
import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  FileText,
  MagnifyingGlass,
  Paperclip,
  Plus,
  Sparkle,
} from "@phosphor-icons/react";
import {
  workflowTemplates,
  missingFields,
  type TeamTemplate,
  type PreparedWorkflow,
  type WorkflowTemplate,
} from "../shared/workflows";
import { Busy, Empty, Modal } from "./components";
import type { Matter, Piece } from "./types";

type Props = {
  custom: TeamTemplate[];
  manageTemplates: boolean;
  team: boolean;
  onPublish: (template: TeamTemplate) => void;
  matters: Matter[];
  pieces: Piece[];
  defaultMatterId: string;
  disabled: boolean;
  onPrepare: (value: PreparedWorkflow) => void;
  onOutline: (value: PreparedWorkflow) => Promise<void>;
  onAssemble: (request: ContractAssemblyRequest) => Promise<void>;
  onImport: (
    file: File,
    matterId: string,
    temporary: boolean,
  ) => Promise<Piece>;
};
export default function WorkflowLibrary(props: Props) {
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("Tous");
  const [selected, setSelected] = useState<WorkflowTemplate>();
  const [editing, setEditing] = useState<"create" | "manage" | null>(null);
  const [resume, setResume] = useState<{
    matterId: string;
    panel: "workflow" | "assembly" | "clause-guide";
    revision: number;
  }>();
  const [resumeError, setResumeError] = useState("");
  const { request } = useDraftNavigation();
  useResumeInput(request?.matterId ?? props.defaultMatterId, (key) => {
    if (!request || props.disabled) return;
    const [panel, id] = key.split(":");
    if (panel === "template-editor" && (id === "create" || id === "manage")) {
      setSelected(undefined);
      setResume(undefined);
      setResumeError(
        props.manageTemplates
          ? ""
          : "Vos droits actuels ne permettent plus de modifier les modèles de cet espace.",
      );
      if (props.manageTemplates) setEditing(id);
      return true;
    }
    if (
      panel !== "workflow" &&
      panel !== "assembly" &&
      panel !== "clause-guide"
    )
      return;
    const template = [...workflowTemplates, ...props.custom].find(
      (t) => t.id === id,
    );
    setEditing(null);
    if (
      !template ||
      (panel !== "workflow" && !supportsAssembly(template)) ||
      (panel === "clause-guide" && !props.manageTemplates)
    ) {
      setSelected(undefined);
      setResumeError(
        "Cette version du modèle ou son guide n’est plus disponible avec vos droits actuels.",
      );
      return true;
    }
    setResumeError("");
    setResume({
      matterId: request.matterId,
      panel,
      revision: request.revision,
    });
    setSelected(template);
    return true;
  });
  const families = new Map<string, TeamTemplate>();
  for (const t of props.custom)
    if ((families.get(t.family)?.revision ?? 0) < t.revision)
      families.set(t.family, t);
  const latest = [...families.values()];
  const catalog = [...latest, ...workflowTemplates];
  const searchText = (text: string) =>
    text
      .toLocaleLowerCase("fr")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[’'\p{Pd}\s]+/gu, " ")
      .trim();
  const term = searchText(query);
  const visible = catalog.filter(
    (t) =>
      (category === "Tous" || t.category === category) &&
      searchText(
        `${t.title} ${t.description} ${t.output} ${t.category}`,
      ).includes(term),
  );
  return (
    <div className="standard-content workflow-library">
      {resumeError && <p role="alert">{resumeError}</p>}
      <div className="page-heading">
        <div>
          <h1>Modèles juridiques</h1>
          <p>
            Choisissez un modèle pour rédiger un acte, comparer des contrats ou
            analyser un dossier.
          </p>
        </div>
        {props.manageTemplates && (
          <div className="button-row">
            <button className="primary" onClick={() => setEditing("create")}>
              <Plus size={16} aria-hidden="true" />
              Créer un modèle
            </button>
            <button className="secondary" onClick={() => setEditing("manage")}>
              {props.team
                ? "Gérer les modèles du cabinet"
                : "Gérer mes modèles"}
            </button>
          </div>
        )}
      </div>
      {editing && (
        <TeamTemplateEditor
          initialMode={editing}
          team={props.team}
          latest={latest}
          onClose={() => setEditing(null)}
          onPublished={(t) => {
            props.onPublish(t);
            setQuery("");
            setCategory("Tous");
            setEditing(null);
          }}
        />
      )}
      <div className="workflow-filters">
        <div
          className="workflow-tabs"
          role="group"
          aria-label="Catégorie de modèles"
        >
          {["Tous", "Contentieux", "Contrats", "Conseil"].map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <label className="workflow-search">
          <MagnifyingGlass size={18} />
          <input
            aria-label="Rechercher un modèle"
            ref={searchInput}
            type="search"
            placeholder="Rechercher un modèle…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <p className="workflow-count" role="status">
        {visible.length} modèle{visible.length > 1 ? "s" : ""}
        {visible.length !== catalog.length && ` sur ${catalog.length}`}
      </p>
      <div className="workflow-list">
        {visible.map((t) => (
          <button
            className="workflow-item"
            key={t.id}
            disabled={props.disabled}
            onClick={() => {
              setResume(undefined);
              setResumeError("");
              setSelected(t);
            }}
          >
            <div className="workflow-copy">
              <span className="eyebrow">
                {"revision" in t &&
                  `${props.team ? "Cabinet" : "Personnel"} · v${t.revision} · `}
                {t.category} · {t.kind === "draft" ? "Rédaction" : "Analyse"}
              </span>
              <h2>{t.title}</h2>
              <p>{t.description}</p>
            </div>
            <div className="workflow-result">
              <p>{t.output}</p>
              <small>
                {t.minDocuments
                  ? `${t.minDocuments} pièce${t.minDocuments > 1 ? "s" : ""} minimum`
                  : "Pièces facultatives"}
              </small>
            </div>
            <ArrowRight size={20} />
          </button>
        ))}
      </div>
      {!visible.length && (
        <Empty
          title="Aucun modèle trouvé"
          description="Essayez un autre terme ou une autre catégorie."
          action={
            <button
              className="secondary"
              onClick={() => {
                setQuery("");
                setCategory("Tous");
                searchInput.current?.focus();
              }}
            >
              Réinitialiser les filtres
            </button>
          }
        />
      )}
      {selected && (
        <Preparation
          key={JSON.stringify([selected.id, resume])}
          {...props}
          defaultMatterId={resume?.matterId ?? props.defaultMatterId}
          initialPanel={resume?.panel}
          template={selected}
          onClose={() => setSelected(undefined)}
        />
      )}
    </div>
  );
}
function Preparation({
  template,
  onClose,
  initialPanel,
  ...props
}: Props & {
  template: WorkflowTemplate;
  onClose: () => void;
  initialPanel?: "workflow" | "assembly" | "clause-guide";
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [matterId, setMatterId] = useState(props.defaultMatterId);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [temporaryPieces, setTemporaryPieces] = useState<Piece[]>([]);
  const [temporary, setTemporary] = useState(false);
  const [guided, setGuided] = useState(true);
  const [assembly, setAssembly] = useState(
    initialPanel === "assembly" || initialPanel === "clause-guide",
  );
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [collectedFor, setCollectedFor] = useState("");
  const candidates = [...props.pieces, ...temporaryPieces].filter(
    (p) => !matterId || p.matterId === matterId,
  );
  const comparison = template.id === "comparaison-contrats";
  const preparation = useInputDraft(
    temporary ? null : "workflow:" + template.id,
    matterId,
    { answers, documentIds, guided },
    (saved) => {
      setAnswers(saved.answers);
      setGuided(saved.guided);
      const available = saved.documentIds.map((id) =>
        candidates.some((p) => p.id === id) ? id : "",
      );
      setDocumentIds(comparison ? available : available.filter(Boolean));
    },
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const action = (
      (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement
    )?.value;
    const missing = missingFields(template, answers);
    if (missing.length) return setError(`Complétez : ${missing.join(", ")}.`);
    const ids = documentIds.filter(Boolean);
    if (
      new Set(ids).size !== ids.length ||
      ids.length < template.minDocuments ||
      (template.maxDocuments && ids.length > template.maxDocuments)
    )
      return setError(
        comparison
          ? "Choisissez deux documents distincts : une version de référence et une version à comparer."
          : `Sélectionnez au moins ${template.minDocuments} pièce(s) pour ce travail.`,
      );
    const value: PreparedWorkflow = {
      workflow: {
        templateId: template.id,
        answers,
        documentIds: ids,
        planApproved: false,
      },
      matterId,
      temporary,
      guided,
      temporaryPieces: temporaryPieces.filter((p) => ids.includes(p.id)),
    };
    if (action === "outline") {
      setWorking("Création de la trame…");
      try {
        await props.onOutline(value);
        void preparation.clear();
        onClose();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setWorking("");
      }
    } else {
      props.onPrepare(value);
      onClose();
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    setWorking("Lecture de la pièce…");
    setError("");
    try {
      const piece = await props.onImport(file, matterId, temporary);
      if (temporary) setTemporaryPieces((old) => [...old, piece]);
      setDocumentIds((old) =>
        comparison
          ? !old[0]
            ? [piece.id, old[1] || ""]
            : !old[1]
              ? [old[0], piece.id]
              : old
          : [...old, piece.id],
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  }
  function renderFields(clauseFieldNames = new Set<string>()) {
    return (
      <>
        <label>
          Dossier de travail
          <select
            value={matterId}
            onChange={(e) => {
              setMatterId(e.target.value);
              setAnswers({});
              setDocumentIds([]);
              setGuided(true);
              setCollectedFor("");
            }}
            disabled={!!working}
          >
            <option value="">Travail sans dossier</option>
            {props.matters.map((m) => (
              <option value={m.id} key={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        {preparation.status}
        {matterId && template.fields.length > 0 && (
          <CompanyUse
            key={matterId}
            matterId={matterId}
            fields={template.fields}
            disabled={!!working}
            onUse={(text, id) => {
              const field = template.fields.find((f) => f.id === id);
              if (!field) throw new Error("Choisissez un champ de ce modèle.");
              const next = [answers[id], text]
                .filter(Boolean)
                .join(field.multiline ? "\n" : " · ");
              if (next.length > 10000)
                throw new Error("Cette mention dépasse la limite du champ.");
              setAnswers((old) => ({ ...old, [id]: next }));
            }}
          />
        )}
        <div className="workflow-fields">
          {template.fields.map((f) => {
            const required = f.required || clauseFieldNames.has(f.label.trim());
            return (
              <label key={f.id}>
                {f.label}
                {required && (
                  <span className="required-mark" aria-hidden="true">
                    {" "}
                    *
                  </span>
                )}
                {f.multiline ? (
                  <textarea
                    required={required}
                    maxLength={10000}
                    placeholder={f.placeholder}
                    value={answers[f.id] || ""}
                    onChange={(e) =>
                      setAnswers((old) => ({ ...old, [f.id]: e.target.value }))
                    }
                    disabled={!!working}
                    rows={3}
                  />
                ) : (
                  <input
                    required={required}
                    maxLength={10000}
                    placeholder={f.placeholder}
                    value={answers[f.id] || ""}
                    onChange={(e) =>
                      setAnswers((old) => ({ ...old, [f.id]: e.target.value }))
                    }
                    disabled={!!working}
                  />
                )}
              </label>
            );
          })}
        </div>
      </>
    );
  }
  if (assembly)
    return (
      <ContractAssemblyForm
        key={JSON.stringify([template.id, matterId])}
        template={template}
        initialGuide={initialPanel === "clause-guide"}
        answers={answers}
        matterId={matterId}
        renderFields={renderFields}
        working={working}
        disabled={props.disabled}
        onBack={() => setAssembly(false)}
        onClose={onClose}
        onSubmit={async (request) => {
          setWorking("Création du contrat Word…");
          try {
            await props.onAssemble(request);
            void preparation.clear();
            onClose();
          } finally {
            setWorking("");
          }
        }}
      />
    );
  return (
    <Modal
      title={template.title}
      onClose={() => {
        if (!working) onClose();
      }}
      wide
    >
      <form className="workflow-preparation workflow-sheet" onSubmit={submit}>
        <div className="workflow-form-main">
          {!!template.expectedPieces?.length && (
            <details>
              <summary>
                Pièces attendues du modèle ({template.expectedPieces.length})
              </summary>
              <ul>
                {template.expectedPieces.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
              {matterId && !temporary && (
                <button
                  type="button"
                  className="secondary"
                  disabled={!!working || collectedFor === matterId}
                  onClick={async () => {
                    setWorking("Ajout des justificatifs…");
                    setError("");
                    try {
                      await api(
                        "/matters/" + matterId + "/client/requests/apply",
                        { templateId: template.id },
                      );
                      setCollectedFor(matterId);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setWorking("");
                    }
                  }}
                >
                  {collectedFor === matterId
                    ? "Liste ajoutée au dossier"
                    : "Suivre ces justificatifs dans le dossier"}
                </button>
              )}
            </details>
          )}
          {template.wordFile && (
            <p className="workflow-required-note">
              {props.team
                ? "Document Word du cabinet"
                : "Document Word personnel"}{" "}
              · {template.wordFile.name}
            </p>
          )}
          {template.fields.some((f) => f.required) && (
            <p className="workflow-required-note">
              Les champs marqués d’un astérisque sont obligatoires.
            </p>
          )}
          {supportsAssembly(template) && (
            <div className="workflow-assembly-entry">
              <button
                type="button"
                className="text-button"
                disabled={!!working || temporary}
                onClick={() => {
                  setError("");
                  setAssembly(true);
                }}
              >
                <BookOpen size={16} />
                Assembler avec le clausier
              </button>
              <p className="field-help">
                {temporary
                  ? "Désactivez la session temporaire pour enregistrer un contrat assemblé."
                  : "Choisissez les clauses publiées à intégrer au contrat Word."}
              </p>
            </div>
          )}
          {renderFields()}
          <div className="workflow-storage">
            <label className="workflow-temporary">
              <input
                type="checkbox"
                checked={temporary}
                aria-describedby="workflow-storage-help"
                onChange={(e) => {
                  setTemporary(e.target.checked);
                  if (temporary) setAnswers({});
                  setDocumentIds((old) =>
                    comparison
                      ? old.map((id) =>
                          temporaryPieces.some((p) => p.id === id) ? "" : id,
                        )
                      : old.filter(
                          (id) => !temporaryPieces.some((p) => p.id === id),
                        ),
                  );
                  setTemporaryPieces([]);
                }}
                disabled={!!working}
              />
              <span>Session temporaire</span>
            </label>
            <p className="field-help" id="workflow-storage-help">
              {temporary
                ? "Nouveaux imports et échanges non enregistrés. Une trame Word reste temporaire jusqu’à son enregistrement explicite."
                : "Les imports et les réponses seront conservés localement."}
            </p>
          </div>
          <fieldset className="workflow-attachments">
            <legend>
              <Paperclip size={16} />
              {template.minDocuments
                ? `Pièces de travail · ${template.minDocuments} au minimum`
                : "Pièces de travail · facultatives"}
            </legend>
            {comparison ? (
              <div className="workflow-version-fields">
                {["Version A — référence", "Version B — à comparer"].map(
                  (label, index) => (
                    <label key={label}>
                      {label}
                      <select
                        required
                        value={documentIds[index] || ""}
                        disabled={!!working}
                        onChange={(e) =>
                          setDocumentIds((old) => {
                            const next = [...old];
                            next[index] = e.target.value;
                            return next;
                          })
                        }
                      >
                        <option value="">Choisir un document</option>
                        {candidates.map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ),
                )}
              </div>
            ) : (
              <div className="workflow-piece-list">
                {candidates.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      disabled={!!working}
                      checked={documentIds.includes(p.id)}
                      onChange={(e) =>
                        setDocumentIds((old) =>
                          e.target.checked
                            ? [...old, p.id]
                            : old.filter((id) => id !== p.id),
                        )
                      }
                    />
                    <span>
                      {p.name}
                      <small>
                        {p.pages.length} page(s) extraite(s)
                        {temporaryPieces.some((t) => t.id === p.id)
                          ? " · temporaire"
                          : ""}
                      </small>
                    </span>
                  </label>
                ))}
                {!candidates.length && (
                  <p>
                    Aucune pièce disponible. Importez un document ou choisissez
                    un dossier.
                  </p>
                )}
              </div>
            )}
            <label className="workflow-upload">
              <Paperclip size={16} />
              Importer une pièce
              <input
                type="file"
                aria-label="Importer une pièce pour le modèle"
                accept=".pdf,.docx,.txt,.md"
                disabled={!!working}
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <small>PDF, Word, TXT ou Markdown · 20 Mo maximum</small>
          </fieldset>
        </div>
        <aside className="workflow-preview">
          <span className="eyebrow">Livrable attendu</span>
          <h3>{template.output}</h3>
          {template.sections.length > 0 && (
            <details className="workflow-plan">
              <summary>Consulter le plan du modèle</summary>
              <ol>
                {template.sections.map((s, i) => (
                  <li key={i}>
                    {s.title}
                    {template.wordLayout === "document" && s.instruction && (
                      <p className="field-help">{s.instruction}</p>
                    )}
                  </li>
                ))}
              </ol>
            </details>
          )}
          <fieldset className="workflow-mode">
            <legend>Travail avec l’assistant</legend>
            <label>
              <input
                type="radio"
                name="workflow-mode"
                checked={guided}
                onChange={() => setGuided(true)}
                disabled={!!working}
              />
              <span>
                Valider le plan d’abord
                <small>Questions, plan, puis votre validation.</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="workflow-mode"
                checked={!guided}
                onChange={() => setGuided(false)}
                disabled={!!working}
              />
              <span>
                {template.kind === "draft"
                  ? "Produire un premier projet"
                  : "Lancer directement l’analyse"}
                <small>Les informations absentes restent à compléter.</small>
              </span>
            </label>
          </fieldset>
        </aside>
        <div className="workflow-form-footer">
          {error && (
            <p role="alert" className="workflow-error">
              {error}
            </p>
          )}
          {working && <Busy text={working} />}
          <p className="workflow-required-note">
            {template.wordFile
              ? "Le document Word reprend le fichier importé et les réponses de cette fiche."
              : template.kind === "draft"
                ? "La trame Word reprend vos réponses et le plan. L’assistant ouvre une demande que vous pourrez relire avant l’envoi."
                : "Vous pourrez relire la demande dans l’assistant avant de l’envoyer."}
          </p>
          <div>
            {template.kind === "draft" && (
              <button
                className="primary"
                type="submit"
                value="outline"
                disabled={!!working || props.disabled}
              >
                <FileText size={16} />
                Créer une trame Word
              </button>
            )}
            <button
              className={template.kind === "draft" ? "secondary" : "primary"}
              type="submit"
              value="ai"
              disabled={!!working || props.disabled}
            >
              <Sparkle size={16} />
              Préparer avec l’IA
            </button>
            <button
              type="button"
              className="text-button"
              disabled={!!working}
              onClick={onClose}
            >
              Annuler
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
