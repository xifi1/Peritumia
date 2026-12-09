import { useState } from "react";
import { api } from "./api";
import { Modal } from "./components";
import {
  workflowTemplates,
  type TeamTemplate,
  type WorkflowTemplate,
} from "../shared/workflows";

export default function TeamTemplateEditor({
  latest,
  onPublished,
  onClose,
}: {
  latest: TeamTemplate[];
  onPublished: (t: TeamTemplate) => void;
  onClose: () => void;
}) {
  const sources = [
    ...workflowTemplates.filter((t) => t.kind === "draft"),
    ...latest,
  ];
  const [source, setSource] = useState<WorkflowTemplate>(sources[0]);
  const [title, setTitle] = useState(source.title + " — cabinet");
  const [fields, setFields] = useState(source.fields);
  const [sections, setSections] = useState(source.sections);
  const [newFamily, setNewFamily] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const previous = latest.find((t) => t.id === source.id);
  function select(id: string) {
    const t = sources.find((item) => item.id === id)!;
    setNewFamily(crypto.randomUUID());
    setSource(t);
    setFields(t.fields);
    setSections(t.sections);
    setError("");
    setTitle(
      latest.some((item) => item.id === id) ? t.title : t.title + " — cabinet",
    );
  }
  return (
    <Modal
      title="Publier un modèle du cabinet"
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="piece-form team-template-editor"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const saved = await api<TeamTemplate>("/team-templates", {
              family: previous?.family ?? newFamily,
              baseId: previous?.baseId ?? source.id,
              previousId: previous?.id,
              title,
              fields,
              sections,
            });
            onPublished(saved);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="template-source">
          <label>
            Trame à adapter
            <select
              disabled={busy}
              value={source.id}
              onChange={(e) => select(e.target.value)}
            >
              <optgroup label="Trames de départ">
                {sources
                  .filter((t) => !("revision" in t))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </optgroup>
              {latest.length > 0 && (
                <optgroup label="Réviser un modèle publié">
                  {latest.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} · v{t.revision}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <label>
            Nom du modèle
            <input
              value={title}
              disabled={busy}
              required
              maxLength={180}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        </div>
        <nav
          className="template-editor-nav"
          aria-label="Accès rapide aux parties du modèle"
        >
          <button
            type="button"
            className="text-button"
            onClick={() =>
              document.getElementById("template-fields-heading")?.focus()
            }
          >
            Champs ({fields.length})
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() =>
              document.getElementById("template-sections-heading")?.focus()
            }
          >
            Rubriques ({sections.length})
          </button>
        </nav>
        <h3 id="template-fields-heading" tabIndex={-1}>
          Champs de préparation
        </h3>
        {fields.map((f, i) => {
          const change = (patch: Partial<typeof f>) =>
            setFields((old) =>
              old.map((v, j) => (j === i ? { ...v, ...patch } : v)),
            );
          return (
            <fieldset key={f.id} className="template-field" disabled={busy}>
              <legend>Champ {i + 1}</legend>
              <label>
                Libellé
                <input
                  required
                  maxLength={180}
                  value={f.label}
                  onChange={(e) => change({ label: e.target.value })}
                />
              </label>
              <label>
                Indication de saisie
                <input
                  maxLength={800}
                  value={f.placeholder}
                  onChange={(e) => change({ placeholder: e.target.value })}
                />
              </label>
              <label className="template-check">
                <input
                  type="checkbox"
                  checked={!!f.required}
                  onChange={(e) => change({ required: e.target.checked })}
                />
                Champ obligatoire
              </label>
              <button
                type="button"
                className="text-button"
                disabled={fields.length === 1}
                onClick={() => setFields(fields.filter((_, j) => j !== i))}
              >
                Retirer le champ {i + 1}
              </button>
            </fieldset>
          );
        })}
        <button
          type="button"
          className="secondary"
          disabled={busy || fields.length >= 15}
          onClick={() =>
            setFields([
              ...fields,
              {
                id: "f" + crypto.randomUUID(),
                label: "",
                placeholder: "",
                multiline: true,
              },
            ])
          }
        >
          Ajouter un champ
        </button>
        <h3 id="template-sections-heading" tabIndex={-1}>
          Rubriques du plan
        </h3>
        {sections.map((s, i) => (
          <fieldset key={i} className="template-field" disabled={busy}>
            <legend>Rubrique {i + 1}</legend>
            <label>
              Titre de rubrique
              <input
                required
                maxLength={180}
                value={s.title}
                onChange={(e) =>
                  setSections(
                    sections.map((v, j) =>
                      j === i ? { ...v, title: e.target.value } : v,
                    ),
                  )
                }
              />
            </label>
            <label>
              Consigne
              <textarea
                required
                maxLength={1500}
                value={s.instruction}
                onChange={(e) =>
                  setSections(
                    sections.map((v, j) =>
                      j === i ? { ...v, instruction: e.target.value } : v,
                    ),
                  )
                }
              />
            </label>
            <button
              type="button"
              className="text-button"
              disabled={sections.length === 1}
              onClick={() => setSections(sections.filter((_, j) => j !== i))}
            >
              Retirer la rubrique {i + 1}
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          className="secondary"
          disabled={busy || sections.length >= 30}
          onClick={() =>
            setSections([...sections, { title: "", instruction: "" }])
          }
        >
          Ajouter une rubrique
        </button>
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <span className="template-publication-note">
            Visible par les membres du cabinet après publication.
          </span>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Annuler
          </button>
          <button className="primary" disabled={busy}>
            Publier la version {(previous?.revision ?? 0) + 1}
          </button>
        </div>
      </form>
    </Modal>
  );
}
