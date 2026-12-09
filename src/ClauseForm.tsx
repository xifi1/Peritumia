import { useState } from "react";
import { clauseExamples } from "../shared/clause-examples";
import {
  validClauseFields,
  type Clause,
  type ClauseText,
} from "../shared/clauses";

const empty: ClauseText = {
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
  onSave,
  onCancel,
}: {
  source?: Clause;
  selection?: string;
  onSave: (content: ClauseText) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<ClauseText>(
    source ?? { ...empty, body: selection ?? "" },
  );
  const [example, setExample] = useState("");
  const valid = validClauseFields(form.body);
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
              setExample(e.target.value);
              setForm(
                clauseExamples.find((c) => c.title === e.target.value) ?? empty,
              );
            }}
          >
            <option value="">Clause vierge</option>
            <optgroup label="Exemples à adapter">
              {clauseExamples.map((c) => (
                <option key={c.title}>{c.title}</option>
              ))}
            </optgroup>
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
