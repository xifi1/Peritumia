import { useEffect, useMemo, useState } from "react";
import { paragraphChanges } from "../shared/paragraph-diff";
import type { VersionPreview } from "../shared/source-reviews";
import type { DraftVersion } from "./types";
import { api } from "./api";

export default function VersionComparison({
  base,
  selected,
  versions,
}: {
  base: string;
  selected: VersionPreview;
  versions: DraftVersion[];
}) {
  const [reference, setReference] = useState("");
  const [before, setBefore] = useState<VersionPreview>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    setBefore(undefined);
    if (reference)
      api<VersionPreview>(base + "/" + reference)
        .then((v) => {
          if (active) setBefore(v);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [base, reference]);
  const diff = useMemo(
    () =>
      before?.id === reference
        ? paragraphChanges(before.text, selected.text)
        : undefined,
    [before, reference, selected.text],
  );
  const target = versions.find((v) => v.id === selected.id)!;
  return (
    <section className="version-tools">
      <h3>Comparer les paragraphes</h3>
      <label>
        Version de référence
        <select
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        >
          <option value="">Choisir une version</option>
          {versions
            .filter((v) => v.id !== selected.id)
            .map((v) => (
              <option key={v.id} value={v.id}>
                Version {v.number}
              </option>
            ))}
        </select>
      </label>
      {reference && (
        <p>
          Comparaison de la version{" "}
          {versions.find((v) => v.id === reference)?.number} à la version{" "}
          {target.number}.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {reference && !error && !diff && (
        <p role="status">Lecture de la version…</p>
      )}
      {diff && (
        <div aria-live="polite">
          {!diff.changes.length && (
            <p>Le texte des paragraphes est identique.</p>
          )}
          {diff.grouped && (
            <p>
              Document volumineux. Les différences sont regroupées entre les
              paragraphes communs retrouvés dans le même ordre.
            </p>
          )}
          {diff.changes.map((c, i) => (
            <div className="version-change" key={i}>
              <strong>
                {c.added.length && c.removed.length
                  ? "Passage modifié"
                  : c.added.length
                    ? "Ajout"
                    : "Retrait"}
              </strong>
              {!!c.removed.length && (
                <div>
                  <small>Avant</small>
                  <pre>
                    <del>{c.removed.join("\n")}</del>
                  </pre>
                </div>
              )}
              {!!c.added.length && (
                <div>
                  <small>Après</small>
                  <pre>
                    <ins>{c.added.join("\n")}</ins>
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
