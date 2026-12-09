import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { FileText } from "@phosphor-icons/react";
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
  type AssemblySlotId,
  type ContractAssemblyRequest,
} from "../shared/contract-assembly";
import { missingFields, type WorkflowTemplate } from "../shared/workflows";
import { api } from "./api";
import { Busy, Modal } from "./components";

type Props = {
  template: WorkflowTemplate;
  answers: Record<string, string>;
  matterId: string;
  renderFields: (clauseFields: Set<string>) => ReactNode;
  working: string;
  disabled: boolean;
  onBack: () => void;
  onClose: () => void;
  onSubmit: (request: ContractAssemblyRequest) => Promise<void>;
};

export default function ContractAssemblyForm({
  template,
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
  const [selectedIds, setSelectedIds] = useState<
    Partial<Record<AssemblySlotId, string>>
  >({});
  const [inputs, setInputs] = useState(new Map<string, string>());
  const [error, setError] = useState("");
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    api<Clause[]>("/clauses")
      .then((rows) => {
        if (active)
          setCatalogue(
            [...latestPublishedClauses(rows).values()].sort((a, b) =>
              a.title.localeCompare(b.title, "fr"),
            ),
          );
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
  }, [attempt]);

  const selected = assemblySlots.flatMap((slot) => {
    const clause = catalogue.find((c) => c.id === selectedIds[slot.id]);
    return clause ? [{ slot, clause }] : [];
  });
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
      submitting.current ||
      !selected.length ||
      exceedsLimit ||
      loading ||
      disabled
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
    submitting.current = true;
    setError("");
    try {
      await onSubmit({
        templateId: template.id,
        matterId,
        answers,
        selections: selected.map(({ slot, clause }) => ({
          slot: slot.id,
          id: clause.id,
          revision: clause.revision,
        })),
        fields: extraFields,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
    }
  }
  return (
    <Modal
      title="Assembler le contrat Word"
      onClose={() => {
        if (!working) onClose();
      }}
      wide
    >
      <form className="workflow-preparation workflow-sheet" onSubmit={submit}>
        <div className="workflow-form-main">
          <p className="workflow-assembly-source">Modèle · {template.title}</p>
          <fieldset className="assembly-selection" disabled={!!working}>
            <legend>Clauses du contrat</legend>
            <p className="field-help">
              Choisissez au moins une variante publiée. Les rubriques laissées
              vides porteront la mention « À compléter » dans Word.
            </p>
            {loading ? (
              <Busy text="Chargement du clausier…" />
            ) : loadError ? (
              <>
                <p className="workflow-error" role="alert">
                  {loadError}
                </p>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                >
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
                {assemblySlots.map((slot) => {
                  const groups: { label: string; clauses: Clause[] }[] = [
                    { label: slot.family, clauses: [] },
                    { label: "Autres familles", clauses: [] },
                  ];
                  for (const clause of catalogue) {
                    const sameFamily =
                      clause.family.localeCompare(slot.family, "fr", {
                        sensitivity: "base",
                      }) === 0;
                    groups[sameFamily ? 0 : 1].clauses.push(clause);
                  }
                  const current = selected.find(
                    (s) => s.slot.id === slot.id,
                  )?.clause;
                  return (
                    <div key={slot.id}>
                      <label>
                        {slot.label}
                        <select
                          aria-label={slot.label}
                          value={selectedIds[slot.id] || ""}
                          onChange={(e) => {
                            setSelectedIds({
                              ...selectedIds,
                              [slot.id]: e.target.value,
                            });
                            setError("");
                          }}
                        >
                          <option value="">Aucune clause</option>
                          {groups
                            .filter((g) => g.clauses.length)
                            .map((group) => (
                              <optgroup key={group.label} label={group.label}>
                                {group.clauses.map((clause) => (
                                  <option
                                    key={clause.id}
                                    value={clause.id}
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
          {renderFields(names)}
          {!!extraFields.length && (
            <fieldset disabled={!!working}>
              <legend>Champs obligatoires des clauses</legend>
              <div className="workflow-fields">
                {extraFields.map(({ name, value }) => (
                  <label key={name}>
                    {name}
                    <input
                      required
                      maxLength={assemblyFieldLimit}
                      value={value}
                      onChange={(e) =>
                        setInputs(new Map(inputs).set(name, e.target.value))
                      }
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
          <h3>Aperçu des clauses</h3>
          {!selected.length && (
            <p>
              Les clauses choisies apparaîtront ici avec les informations
              saisies.
            </p>
          )}
          {previews.map(({ slot, clause, text, error }) => (
            <section key={slot.id}>
              <span className="eyebrow">{slot.label}</span>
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
        </aside>
        <div className="workflow-form-footer">
          {error && (
            <p className="workflow-error" role="alert">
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
