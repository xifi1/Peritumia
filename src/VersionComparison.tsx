import { useEffect, useMemo, useState } from "react";
import { paragraphChanges } from "../shared/paragraph-diff";
import { negotiationExcerpt } from "../shared/negotiations";
import type { VersionPreview } from "../shared/source-reviews";
import type { DraftVersion } from "./types";
import { api } from "./api";
import { useResumeInput } from "./inputDrafts";
import NegotiationBoard, { type NegotiationOrigin } from "./NegotiationBoard";

export default function VersionComparison({
  matterId,
  internalOnly,
  base,
  selected,
  versions,
  readOnly,
}: {
  matterId: string;
  internalOnly?: boolean;
  base: string;
  selected: VersionPreview;
  versions: DraftVersion[];
  readOnly: boolean;
}) {
  const [reference, setReference] = useState("");
  const [before, setBefore] = useState<VersionPreview>();
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState<NegotiationOrigin>();
  const [changeIndex, setChangeIndex] = useState(0);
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
  useResumeInput(matterId, (key, values) => {
    if (
      readOnly ||
      origin ||
      !key.startsWith("negotiation:" + selected.id + ":")
    )
      return;
    const [, , ref, index] = key.split(":");
    if (ref && !versions.some((v) => v.id === ref)) return;
    const excerpt =
      (values as { content?: { excerpt?: string } } | null)?.content?.excerpt ??
      "";
    setChangeIndex(Number(index));
    setReference(ref);
    setOrigin({ versionId: selected.id, referenceId: ref, excerpt });
  });
  return (
    <section className="version-tools">
      <button
        className="secondary"
        onClick={() =>
          setOrigin({ versionId: selected.id, referenceId: "", excerpt: "" })
        }
      >
        Tableau de négociation
      </button>
      {origin && (
        <NegotiationBoard
          internalOnly={internalOnly}
          matterId={matterId}
          changeIndex={origin.referenceId ? changeIndex : 0}
          draftId={target.draftId}
          versions={versions}
          origin={origin}
          fromDiff={!!origin.referenceId}
          readOnly={readOnly}
          onClose={() => setOrigin(undefined)}
        />
      )}
      {versions.length > 1 && (
        <>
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
                  {!readOnly && (
                    <button
                      className="text-button"
                      onClick={() => {
                        setChangeIndex(i);
                        setOrigin({
                          versionId: selected.id,
                          referenceId: reference,
                          excerpt: negotiationExcerpt(c.removed, c.added),
                        });
                      }}
                    >
                      Négocier ce passage
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
