import TeamTemplateEditor from "./TeamTemplateEditor";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  FileText,
  MagnifyingGlass,
  Paperclip,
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
  onPublish: (template: TeamTemplate) => void;
  matters: Matter[];
  pieces: Piece[];
  defaultMatterId: string;
  disabled: boolean;
  onPrepare: (value: PreparedWorkflow) => void;
  onOutline: (value: PreparedWorkflow) => Promise<void>;
  onImport: (
    file: File,
    matterId: string,
    temporary: boolean,
  ) => Promise<Piece>;
};
export default function WorkflowLibrary(props: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tous");
  const [selected, setSelected] = useState<WorkflowTemplate>();
  const [editing, setEditing] = useState(false);
  const families = new Map<string, TeamTemplate>();
  for (const t of props.custom)
    if ((families.get(t.family)?.revision ?? 0) < t.revision)
      families.set(t.family, t);
  const latest = [...families.values()];
  const catalog = [...latest, ...workflowTemplates];
  const visible = catalog.filter(
    (t) =>
      (category === "Tous" || t.category === category) &&
      `${t.title} ${t.description}`
        .toLocaleLowerCase("fr")
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .includes(
          query
            .toLocaleLowerCase("fr")
            .normalize("NFD")
            .replace(/\p{Diacritic}/gu, ""),
        ),
  );
  return (
    <div className="standard-content workflow-library">
      <div className="page-heading">
        <div>
          <span className="eyebrow">UNE MÉTHODE POUR CHAQUE MISSION</span>
          <h1>Modèles juridiques</h1>
          <p>
            Cadrez votre travail, réunissez vos pièces et passez à la rédaction.
          </p>
        </div>
        <span className="workflow-count">
          {catalog.length} parcours · Droit français
        </span>
      </div>
      {props.manageTemplates && (
        <button className="secondary" onClick={() => setEditing(true)}>
          Gérer les modèles du cabinet
        </button>
      )}
      {editing && (
        <TeamTemplateEditor
          latest={latest}
          onClose={() => setEditing(false)}
          onPublished={(t) => {
            props.onPublish(t);
            setEditing(false);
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
            placeholder="Rechercher un modèle…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="workflow-list">
        {visible.map((t, i) => (
          <button
            className="workflow-item"
            key={t.id}
            disabled={props.disabled}
            onClick={() => setSelected(t)}
          >
            <span className="workflow-number">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div className="workflow-copy">
              <span className="eyebrow">
                {latest.some((v) => v.id === t.id) &&
                  `Cabinet · v${latest.find((v) => v.id === t.id)!.revision} · `}
                {t.category} · {t.kind === "draft" ? "Rédaction" : "Analyse"}
              </span>
              <h2>{t.title}</h2>
              <p>{t.description}</p>
            </div>
            <div className="workflow-result">
              <span>À L’ISSUE DU PARCOURS</span>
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
              }}
            >
              Réinitialiser les filtres
            </button>
          }
        />
      )}
      <div className="workflow-library-note">
        <BookOpen size={20} />
        <p>
          Les formulaires organisent les faits et le résultat attendu. Les
          références juridiques sont recherchées avec Openlegi lors du travail
          avec l’IA.
        </p>
      </div>
      {selected && (
        <Preparation
          key={selected.id}
          {...props}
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
  ...props
}: Props & { template: WorkflowTemplate; onClose: () => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [matterId, setMatterId] = useState(props.defaultMatterId);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [temporaryPieces, setTemporaryPieces] = useState<Piece[]>([]);
  const [temporary, setTemporary] = useState(false);
  const [guided, setGuided] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const candidates = [...props.pieces, ...temporaryPieces].filter(
    (p) => !matterId || p.matterId === matterId,
  );
  const comparison = template.id === "comparaison-contrats";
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
  return (
    <Modal
      title={template.title}
      onClose={() => {
        if (!working) onClose();
      }}
      wide
    >
      <form className="workflow-preparation" onSubmit={submit}>
        <div className="workflow-form-main">
          <p className="workflow-description">{template.description}</p>
          <label>
            Dossier de travail
            <select
              value={matterId}
              onChange={(e) => {
                setMatterId(e.target.value);
                setDocumentIds([]);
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
          <div className="workflow-fields">
            {template.fields.map((f) => (
              <label key={f.id}>
                {f.label}
                {f.required && (
                  <span className="required-mark" aria-hidden="true">
                    {" "}
                    *
                  </span>
                )}
                {f.multiline ? (
                  <textarea
                    required={f.required}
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
                    required={f.required}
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
            ))}
          </div>
          <fieldset className="workflow-attachments">
            <legend>
              <Paperclip size={16} />
              Pièces de travail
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
          <span className="eyebrow">VOTRE LIVRABLE</span>
          <h3>{template.output}</h3>
          <ol>
            {template.sections.map((s, i) => (
              <li key={i}>{s.title}</li>
            ))}
          </ol>
          <fieldset className="workflow-mode">
            <legend>Déroulement</legend>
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
                Produire un premier projet
                <small>Les informations absentes restent à compléter.</small>
              </span>
            </label>
          </fieldset>
          <label className="workflow-temporary">
            <input
              type="checkbox"
              checked={temporary}
              onChange={(e) => {
                setTemporary(e.target.checked);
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
          <p className="field-help">
            {temporary
              ? "Nouveaux imports et échanges non enregistrés. Une trame Word reste temporaire jusqu’à son enregistrement explicite."
              : "Les imports et les réponses seront conservés localement."}
          </p>
          {template.kind === "draft" && (
            <p className="workflow-outline-note">
              <FileText size={17} />
              Vous pouvez aussi créer une trame à compléter dans Euro-Office,
              sans utiliser d’IA.
            </p>
          )}
        </aside>
        <div className="workflow-form-footer">
          {error && (
            <p role="alert" className="workflow-error">
              {error}
            </p>
          )}
          {working && <Busy text={working} />}
          <span className="workflow-required-note">
            * Champs nécessaires à la préparation
          </span>
          <div>
            <button
              type="button"
              className="secondary"
              disabled={!!working}
              onClick={onClose}
            >
              Annuler
            </button>
            {template.kind === "draft" && (
              <button
                className="secondary"
                type="submit"
                value="outline"
                disabled={!!working || props.disabled}
              >
                <FileText size={16} />
                Créer une trame Word
              </button>
            )}
            <button
              className="primary"
              type="submit"
              value="ai"
              disabled={!!working || props.disabled}
            >
              <Sparkle size={16} />
              Préparer avec l’IA
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
