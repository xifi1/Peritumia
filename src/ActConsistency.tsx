import { useMemo, useRef, useState } from "react";
import { Modal } from "./components";
import { checkAct, type ActFinding } from "../shared/act-consistency";
import "./contract-review.css";

const kinds = {
  article: "Article cité sans titre correspondant",
  annex: "Annexe citée introuvable",
  field: "Champ à compléter",
  range: "Plage de numéros à vérifier",
};
export default function ActConsistency({
  text,
  onClose,
  onLocate,
}: {
  text: string;
  onClose: () => void;
  onLocate?: (occurrence: ActFinding) => Promise<boolean>;
}) {
  const [files, setFiles] = useState<string[]>([]);
  const findings = useMemo(() => checkAct(text, files), [text, files]);
  const [selected, setSelected] = useState<ActFinding>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const passage = useRef<HTMLDivElement>(null);
  function showPassage(f: ActFinding) {
    setSelected(f);
    requestAnimationFrame(() => {
      passage.current?.focus();
      passage.current?.scrollIntoView({ block: "nearest" });
    });
  }
  async function locate(f: ActFinding) {
    setError("");
    if (!onLocate) return showPassage(f);
    setBusy(true);
    try {
      if (await onLocate(f)) return onClose();
      setError(
        "Le passage a changé dans l’éditeur. Relancez le contrôle pour actualiser sa position.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
    showPassage(f);
  }
  return (
    <Modal title="Contrôler la cohérence de l’acte" wide onClose={onClose}>
      <div className="act-consistency">
        <p>
          Le contrôle recherche les renvois à des articles et annexes numérotés
          et les champs de modèle dans le texte disponible.
        </p>
        <details>
          <summary>Vérifier des annexes jointes séparément</summary>
          <label>
            Sélectionner les annexes prévues pour cet envoi
            <input
              type="file"
              multiple
              onChange={(e) => {
                setSelected(undefined);
                setError("");
                setFiles(Array.from(e.target.files || [], (f) => f.name));
              }}
            />
          </label>
          <p className="field-help">
            Seuls les noms des fichiers sont lus. Utilisez un nom comme « Annexe
            2 - Tarifs.pdf » pour identifier son numéro.
          </p>
          {files.length > 0 && <p>{files.join(" · ")}</p>}
        </details>
        <p role="status">
          {findings.length
            ? `${findings.length} point${findings.length > 1 ? "s" : ""} à vérifier.`
            : "Aucune anomalie identifiée par ces contrôles."}
        </p>
        <ul className="act-findings">
          {findings.map((f) => (
            <li key={f.kind + "-" + f.paragraphIndex + "-" + f.offset}>
              <strong>
                {f.missingTargets?.length
                  ? "Numéros introuvables dans le renvoi : " +
                    f.missingTargets.join(", ")
                  : kinds[f.kind]}
              </strong>
              <span>
                Paragraphe {f.paragraphIndex + 1} · {f.reference}
              </span>
              <button
                className="text-button"
                disabled={busy}
                onClick={() => void locate(f)}
              >
                {onLocate
                  ? "Atteindre ce passage dans le document"
                  : "Voir le passage"}
              </button>
            </li>
          ))}
        </ul>
        {error && <p role="alert">{error}</p>}
        {selected && (
          <div
            tabIndex={-1}
            ref={passage}
            className="act-passage"
            aria-label="Passage dans le texte contrôlé"
          >
            <strong>Paragraphe {selected.paragraphIndex + 1}</strong>
            <p>
              {selected.paragraph.slice(0, selected.offset)}
              <mark>{selected.reference}</mark>
              {selected.paragraph.slice(
                selected.offset + selected.reference.length,
              )}
            </p>
          </div>
        )}
        <div className="modal-footer">
          <button className="secondary" onClick={onClose}>
            Fermer le contrôle
          </button>
        </div>
      </div>
    </Modal>
  );
}
