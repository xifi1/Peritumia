import { useMemo, useRef, useState } from "react";
import { Modal } from "./components";
import { checkAct, type ActFinding } from "../shared/act-consistency";
import { checkQuality, type AnnexText } from "../shared/act-quality";
import { api } from "./api";
import "./contract-review.css";

const kinds = {
  article: "Article cité sans titre correspondant",
  annex: "Annexe citée introuvable",
  field: "Champ à compléter",
  range: "Plage de numéros à vérifier",
  quality: "Point à relire avant signature",
};
export default function ActConsistency({
  text,
  marks,
  matterId,
  onClose,
  onLocate,
}: {
  text: string;
  matterId?: string;
  marks?: { comments?: number; revisions?: number };
  onClose: () => void;
  onLocate?: (occurrence: ActFinding) => Promise<boolean>;
}) {
  const [files, setFiles] = useState<string[]>([]);
  const [annexes, setAnnexes] = useState<AnnexText[]>([]);
  const [options, setOptions] = useState<{ id: string; name: string }[]>();
  const [ids, setIds] = useState<string[]>([]);
  const findings = useMemo(
    () => [
      ...checkAct(text, [...files, ...annexes.map((a) => a.name)]),
      ...checkQuality(text, annexes),
    ],
    [text, files, annexes],
  );
  const markAlerts = Number(!!marks?.comments) + Number(!!marks?.revisions);
  const count = findings.length + markAlerts;
  const [selected, setSelected] = useState<ActFinding>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const passage = useRef<HTMLDivElement>(null);
  async function loadAnnexes() {
    setBusy(true);
    setError("");
    setSelected(undefined);
    const base = "/matters/" + matterId + "/reviews/annexes";
    try {
      if (options) setAnnexes(await api<AnnexText[]>(base, { pieceIds: ids }));
      else setOptions(await api(base));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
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
          Avant signature, vérifiez les renvois, les champs de modèle, les
          définitions et les écarts de dates, de montants, de délais ou de noms
          de parties. La détection repose sur des formulations courantes et
          reste à confirmer dans l’original.
        </p>
        <p className="field-help">
          Commentaires · {marks?.comments ?? "non vérifiés"} · Marques de
          révision · {marks?.revisions ?? "non vérifiées"}
          {(marks?.comments === undefined || marks?.revisions === undefined) &&
            " · Contrôlez la version enregistrée depuis l’historique pour examiner le fichier Word."}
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
        {matterId && (
          <details
            onToggle={(e) => {
              if (e.currentTarget.open && !options && !busy) void loadAnnexes();
            }}
          >
            <summary>Comparer l’acte aux pièces du dossier</summary>
            <p className="field-help">
              Sélectionnez jusqu’à cinq annexes pour comparer leurs mentions
              chiffrées et noms de parties avec l’acte.
            </p>
            {options?.length === 0 && <p>Aucune pièce dans ce dossier.</p>}
            {options?.map((o) => (
              <label key={o.id} className="act-annex">
                <input
                  type="checkbox"
                  checked={ids.includes(o.id)}
                  disabled={busy || (!ids.includes(o.id) && ids.length >= 5)}
                  onChange={(e) => {
                    setIds(
                      e.target.checked
                        ? [...ids, o.id]
                        : ids.filter((id) => id !== o.id),
                    );
                    setAnnexes([]);
                    setSelected(undefined);
                  }}
                />
                {o.name}
              </label>
            ))}
            {options?.length !== 0 && (
              <button
                className="secondary"
                disabled={busy || (!!options && !ids.length)}
                onClick={() => void loadAnnexes()}
              >
                {busy
                  ? "Lecture…"
                  : options
                    ? "Comparer les annexes"
                    : "Charger les pièces"}
              </button>
            )}
            {annexes.map((a, i) => (
              <p key={i}>
                {a.name} · {a.pages.filter((p) => p.text.trim()).length}/
                {a.pages.length} pages ou blocs avec texte
              </p>
            ))}
          </details>
        )}
        <p role="status">
          {count
            ? `${count} point${count > 1 ? "s" : ""} à vérifier.`
            : "Aucune anomalie identifiée par ces contrôles."}
        </p>
        <ul className="act-findings">
          {!!marks?.comments && (
            <li>
              <strong>Commentaires présents</strong>Vérifiez les commentaires et
              les réponses dans Word avant diffusion.
            </li>
          )}
          {!!marks?.revisions && (
            <li>
              <strong>Modifications suivies présentes</strong>Examinez les
              marques de révision dans Word avant diffusion.
            </li>
          )}
          {findings.map((f, i) => (
            <li
              key={f.kind + "-" + f.paragraphIndex + "-" + f.offset + "-" + i}
            >
              <strong>
                {f.missingTargets?.length
                  ? "Numéros introuvables dans le renvoi : " +
                    f.missingTargets.join(", ")
                  : f.reason || kinds[f.kind]}
              </strong>
              <span>
                Paragraphe {f.paragraphIndex + 1} · {f.reference}
              </span>
              {f.related && <span>{f.related}</span>}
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
