import {
  checkKinds,
  checks,
  type FileCheck,
  type CheckKind,
} from "../shared/assistant-checks";
import "./assistant-checks.css";

export default function FileCheckSelect({
  value,
  disabled,
  onChange,
}: {
  value?: FileCheck;
  disabled: boolean;
  onChange: (c?: FileCheck) => void;
}) {
  return (
    <div className="file-check">
      <label>
        Contrôle sur pièces
        <select
          value={value?.kind ?? ""}
          disabled={disabled}
          onChange={(e) =>
            onChange(
              e.target.value
                ? { kind: e.target.value as CheckKind }
                : undefined,
            )
          }
        >
          <option value="">Réponse habituelle</option>
          {checkKinds.map((k) => (
            <option key={k} value={k}>
              {checks[k].title}
            </option>
          ))}
        </select>
      </label>
      {value?.kind === "contract" && (
        <>
          <label>
            Premier mois
            <input
              type="month"
              min="1900-01"
              max="2199-12"
              value={value.start ?? ""}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, start: e.target.value })}
            />
          </label>
          <label>
            Dernier mois
            <input
              type="month"
              min={value.start || "1900-01"}
              max="2199-12"
              value={value.end ?? ""}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, end: e.target.value })}
            />
          </label>
        </>
      )}
      {value && (
        <p role="status">
          {checks[value.kind].help}{" "}
          {value.kind === "judgment"
            ? "Les extraits sont comparés au texte transmis."
            : "L’IA extrait les données et Peritumia effectue le calcul."}{" "}
          Ce contrôle s’applique au prochain envoi, sans recherche
          complémentaire.
        </p>
      )}
    </div>
  );
}
