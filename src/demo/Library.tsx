import { normalize } from "../normalizeSearch";
import { useState } from "react";
import {
  ArrowLeft,
  CaretRight,
  Files,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { workflowTemplates } from "../../shared/workflows";

// Only the built-in definitions. Opening a model never starts a workflow.
export default function Library({ id }: { id: string }) {
  const [query, filter] = useState("");
  const [category, choose] = useState("Tous");
  const terms = normalize(query).split(" ");
  const selected = workflowTemplates.find((t) => t.id === id);
  const matches = workflowTemplates.filter(
    (t) =>
      (category === "Tous" || t.category === category) &&
      terms.every((term) =>
        normalize([t.title, t.category, t.description].join(" ")).includes(
          term,
        ),
      ),
  );
  if (selected)
    return (
      <div className="visit-template">
        <a className="visit-link" href="#modeles">
          <ArrowLeft size={16} />
          Modèles juridiques
        </a>
        <h1>{selected.title}</h1>
        <p>{selected.description}</p>
        <h2>Informations à réunir</h2>
        <ul>
          {selected.fields.map((field) => (
            <li key={field.id}>{field.label}</li>
          ))}
        </ul>
        <h2>Plan du modèle</h2>
        {selected.sections.map((entry, i) => (
          <details key={i}>
            <summary>
              {i + 1}. {entry.title}
            </summary>
            <p>{entry.instruction}</p>
          </details>
        ))}
      </div>
    );
  return (
    <>
      <div className="visit-heading">
        <h1>Modèles juridiques</h1>
        <label className="visit-field">
          <MagnifyingGlass size={18} />
          <input
            autoComplete="off"
            spellCheck={false}
            type="search"
            aria-label="Rechercher un modèle"
            placeholder="Rechercher un modèle…"
            value={query}
            onChange={(event) => filter(event.target.value)}
          />
        </label>
      </div>
      <div
        className="visit-categories"
        role="group"
        aria-label="Catégorie de modèles"
      >
        {["Tous", "Contentieux", "Contrats", "Conseil"].map((name) => (
          <button
            key={name}
            aria-pressed={category === name}
            onClick={() => choose(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="visit-list">
        {matches.map((t) => (
          <a key={t.id} className="brief-row" href={"#modeles/" + t.id}>
            <Files size={20} />
            <span>
              {t.title}
              <small>
                {t.category} · {t.description}
              </small>
            </span>
            <CaretRight size={15} />
          </a>
        ))}
        {!matches.length && (
          <p role="status">
            Aucun modèle trouvé.{" "}
            <button
              className="visit-link"
              onClick={() => {
                filter("");
                choose("Tous");
              }}
            >
              Réinitialiser les filtres
            </button>
          </p>
        )}
      </div>
    </>
  );
}
