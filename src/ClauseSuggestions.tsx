import { useId } from "react";
import { CaretDown, ListMagnifyingGlass } from "@phosphor-icons/react";
import {
  latestPublishedClauses,
  negotiationPositions,
  positionLabels,
  type Clause,
  type NegotiationPosition,
} from "../shared/clauses";
import {
  publicationKey,
  suggestClauses,
  type ClauseGuide,
  type ClauseSelection,
} from "../shared/clause-guide";
import type { AssemblySlot } from "../shared/contract-assembly";
import type { WorkflowTemplate } from "../shared/workflows";

export type SuggestionChoices = {
  party: string;
  position: NegotiationPosition | "";
  slot: string;
  setId: string;
};
export const initialChoices: SuggestionChoices = {
  party: "",
  position: "",
  slot: "",
  setId: "",
};

export default function ClauseSuggestions({
  template,
  guide,
  slots,
  catalogue,
  choices,
  onChange,
  selected,
  onApply,
}: {
  template: WorkflowTemplate;
  guide: ClauseGuide;
  slots: AssemblySlot[];
  catalogue: Clause[];
  choices: SuggestionChoices;
  onChange: (choice: SuggestionChoices) => void;
  selected: ClauseSelection[];
  onApply: (selection: ClauseSelection[]) => void;
}) {
  const partiesId = useId();
  const slot = slots.find((s) => s.id === choices.slot) ?? slots[0];
  const latest = latestPublishedClauses(catalogue);
  const parties = [...new Set([...latest.values()].map((c) => c.party))].sort(
    (a, b) => a.localeCompare(b, "fr"),
  );
  const proposals = suggestClauses(
    template,
    slot,
    choices.party,
    choices.position,
    catalogue,
    guide,
  );
  const set = guide.sets.find((s) => s.id === choices.setId);
  const label = (id: string) => slots.find((s) => s.id === id)?.label ?? id;
  const caption = (item: ClauseSelection) =>
    `${catalogue.find((c) => c.id === item.id && c.revision === item.revision)?.title ?? "Publication indisponible"} · v${item.revision}`;
  // Show every displaced choice before the member applies the named selection.
  const kept = selected.filter(
    (item) =>
      !set?.selections.some((s) => s.slot === item.slot || s.id === item.id),
  );
  const displaced = selected.filter(
    (item) =>
      !kept.includes(item) &&
      !set?.selections.some(
        (s) =>
          s.slot === item.slot && publicationKey(s) === publicationKey(item),
      ),
  );
  return (
    <>
      <details className="clause-suggestions">
        <summary>
          <ListMagnifyingGlass size={20} aria-hidden="true" />
          Suggestions de clauses
          <CaretDown size={16} aria-hidden="true" />
        </summary>
        <div className="clause-suggestion-filters">
          <label>
            Partie représentée
            <input
              aria-label="Partie représentée pour les suggestions"
              maxLength={120}
              list={partiesId}
              value={choices.party}
              placeholder="Ex. Client"
              onChange={(e) => onChange({ ...choices, party: e.target.value })}
            />
          </label>
          <datalist id={partiesId}>
            {parties.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <label>
            Position recherchée
            <select
              value={choices.position}
              onChange={(e) =>
                onChange({
                  ...choices,
                  position: e.target.value as SuggestionChoices["position"],
                })
              }
            >
              <option value="">Toutes les positions</option>
              {negotiationPositions.map((p) => (
                <option key={p} value={p}>
                  {positionLabels[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Rubrique du contrat
            <select
              aria-label="Rubrique pour les suggestions"
              value={slot.id}
              onChange={(e) => onChange({ ...choices, slot: e.target.value })}
            >
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="clause-result-count" role="status">
          {proposals.length
            ? proposals.length +
              (proposals.length === 1
                ? " variante suggérée"
                : " variantes suggérées")
            : "Aucune variante publiée ne correspond à ces critères."}
        </p>
        {proposals.map(({ clause, reasons }) => {
          const inUse = selected.find((s) => s.id === clause.id);
          const current = selected.find((s) => s.slot === slot.id);
          return (
            <article className="clause-proposal" key={clause.id}>
              <header>
                <h4 tabIndex={-1}>{clause.title}</h4>
                <small>v{clause.revision}</small>
              </header>
              <p className="clause-position">
                {clause.party} ·{" "}
                {clause.position
                  ? positionLabels[clause.position]
                  : "Position non renseignée"}
              </p>
              <p className="clause-reasons">
                Critères retenus · {reasons.join(" · ")}
              </p>
              <details>
                <summary>Lire la formulation</summary>
                <p className="clause-text">{clause.body}</p>
                <p>{clause.guidance}</p>
              </details>
              <button
                type="button"
                className="secondary"
                disabled={
                  !!inUse &&
                  (inUse.slot !== slot.id || inUse.revision === clause.revision)
                }
                onClick={(event) => {
                  const heading = event.currentTarget
                    .closest("article")
                    ?.querySelector("h4");
                  onApply([
                    ...selected.filter((s) => s.slot !== slot.id),
                    { slot: slot.id, id: clause.id, revision: clause.revision },
                  ]);
                  heading?.focus();
                }}
              >
                {inUse && inUse.slot !== slot.id
                  ? `Déjà dans « ${label(inUse.slot)} »`
                  : current &&
                      publicationKey(clause) === publicationKey(current)
                    ? "Variante sélectionnée"
                    : current
                      ? `Remplacer « ${caption(current)} » dans « ${slot.label} »`
                      : `Choisir pour « ${slot.label} »`}
              </button>
            </article>
          );
        })}
      </details>
      {!!guide.sets.length && (
        <fieldset className="clause-saved-sets">
          <legend>Ensembles du cabinet</legend>
          <label>
            Ensemble à reprendre
            <select
              value={set?.id ?? ""}
              onChange={(e) => onChange({ ...choices, setId: e.target.value })}
            >
              <option value="">Choisir un ensemble</option>
              {guide.sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {set && (
            <>
              <ul>
                {set.selections.map((s) => (
                  <li key={s.slot}>
                    {label(s.slot)} · {caption(s)}
                  </li>
                ))}
              </ul>
              {!!displaced.length && (
                <p>
                  Choix remplacés dans cet assemblage ·{" "}
                  {displaced
                    .map((s) => label(s.slot) + " (" + caption(s) + ")")
                    .join(", ")}
                  .
                </p>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => onApply([...kept, ...set.selections])}
              >
                Appliquer l’ensemble
              </button>
            </>
          )}
        </fieldset>
      )}
    </>
  );
}
