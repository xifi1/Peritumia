import { clauseExampleGroups, clauseExamples } from "../shared/clause-examples";
import {
  validClauseFields,
  negotiationPositions,
  positionLabels,
  type NegotiationPosition,
  type Clause,
  type ClauseText,
} from "../shared/clauses";

export const emptyClause: ClauseText = {
  title: "",
  family: "",
  contract: "",
  party: "",
  body: "",
  guidance: "",
};
const labels = {
  title: "Titre de la variante",
  family: "Famille",
  contract: "Type de contrat",
  party: "Partie représentée",
} as const;

export default function ClauseForm({
  source,
  selection,
  form,
  example,
  onChange,
  onSave,
  onCancel,
}: {
  source?: Clause;
  selection?: string;
  form: ClauseText;
  example: string;
  onChange: (form: ClauseText, example: string) => void;
  onSave: (content: ClauseText) => void;
  onCancel: () => void;
}) {
  const valid = validClauseFields(form.body);
  const initial =
    clauseExamples.find((c) => c.title === example) ?? emptyClause;
  const modified =
    (Object.keys(emptyClause) as (keyof ClauseText)[]).some(
      (k) => form[k] !== initial[k],
    ) || form.position !== initial.position;
  const setForm = (next: ClauseText) => onChange(next, example);
  return (
    <form
      className="piece-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave(form);
      }}
    >
      <h3>{source ? "Réviser la clause" : "Nouvelle clause"}</h3>
      {!source && !selection && (
        <label>
          Point de départ
          <select
            value={example}
            onChange={(e) => {
              if (
                modified &&
                !window.confirm(
                  "Changer le point de départ remplacera votre saisie. Continuer ?",
                )
              )
                return;
              onChange(
                clauseExamples.find((c) => c.title === e.target.value) ??
                  emptyClause,
                e.target.value,
              );
            }}
          >
            <option value="">Clause vierge</option>
            {clauseExampleGroups.map(({ contract, examples }) => (
              <optgroup key={contract} label={contract}>
                {examples.map((c) => (
                  <option key={c.title} value={c.title}>
                    {c.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <div className="clause-fields">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
          <label key={k}>
            {labels[k]}
            <input
              required
              maxLength={k === "title" ? 160 : 120}
              value={form[k]}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label>
        Position de négociation
        <select
          value={form.position ?? ""}
          onChange={(e) =>
            setForm({
              ...form,
              position: (e.target.value || undefined) as
                NegotiationPosition | undefined,
            })
          }
        >
          <option value="">Non renseignée</option>
          {negotiationPositions.map((p) => (
            <option key={p} value={p}>
              {positionLabels[p]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Quand l’utiliser
        <textarea
          required
          maxLength={2500}
          rows={2}
          value={form.guidance}
          onChange={(e) => setForm({ ...form, guidance: e.target.value })}
        />
      </label>
      <label>
        Texte de la clause
        <textarea
          required
          maxLength={16000}
          aria-invalid={!valid}
          rows={6}
          value={form.body}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
        />
      </label>
      <small>
        Remplacez les données du dossier par des champs, par exemple{" "}
        {"{{Nom du client}}"}, avant de partager le brouillon dans cet espace.
      </small>
      {!valid && (
        <p role="alert">
          Chaque champ doit porter un nom entre doubles accolades.
        </p>
      )}
      <div className="clause-actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Retour au clausier
        </button>
        <button className="primary" disabled={!valid}>
          Enregistrer le brouillon
        </button>
      </div>
    </form>
  );
}
