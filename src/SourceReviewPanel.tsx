import { useState, useEffect } from "react";
import type { SourceReview, VersionPreview } from "../shared/source-reviews";
import { api } from "./api";
import { focusRow } from "./components";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { legiReference, type LegiArticle } from "../shared/legi";

export default function SourceReviewPanel({
  matterId,
  preview,
  base,
  readOnly,
  onReserve,
}: {
  matterId: string;
  preview: VersionPreview;
  base: string;
  readOnly: boolean;
  onReserve?: (text: string) => void;
}) {
  const [reviews, setReviews] = useState(preview.reviews);
  const [editing, setEditing] = useState(false);
  const [source, setSource] = useState(preview.citedArticles[0] ?? "other");
  const [reference, setReference] = useState(""),
    [url, setUrl] = useState("");
  const [applicableDate, setApplicableDate] = useState(""),
    [officialCheckDate, setOfficialCheckDate] = useState("");
  const [conclusion, setConclusion] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [article, setArticle] = useState<LegiArticle>();
  const [destination, setDestination] = useState("");
  function start() {
    setDestination("");
    setSource(preview.citedArticles[0] ?? "other");
    setReference("");
    setUrl("");
    setApplicableDate("");
    setOfficialCheckDate("");
    setConclusion("");
    setEditing(true);
  }
  useResumeInput(matterId, (key) => {
    if (!readOnly && key === "source-review:" + preview.id) {
      start();
      return true;
    }
  });
  const draft = useInputDraft(
    editing ? "source-review:" + preview.id : null,
    matterId,
    { source, reference, url, applicableDate, officialCheckDate, conclusion },
    (saved) => {
      setSource(saved.source);
      setReference(saved.reference);
      setUrl(saved.url);
      setApplicableDate(saved.applicableDate);
      setOfficialCheckDate(saved.officialCheckDate);
      setConclusion(saved.conclusion);
    },
    { requireLoaded: true },
  );
  const locked = busy || !draft.ready;
  useEffect(() => {
    let active = true;
    setError("");
    setArticle(undefined);
    if (editing && source !== "other")
      api<LegiArticle>("/legi/articles/" + source)
        .then((a) => {
          if (active) setArticle(a);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [source, editing]);
  return (
    <section className="version-tools">
      <h3>Relecture des sources</h3>
      {!reviews.length && <p>Aucune relecture consignée sur cette version.</p>}
      {reviews.map((review) => (
        <article
          key={review.id}
          className="source-review"
          tabIndex={-1}
          ref={destination === review.id ? focusRow : undefined}
        >
          <strong>{review.reference}</strong>
          <p>
            Date retenue pour le dossier · {review.applicableDate}
            <br />
            Contrôle de la source officielle ·{" "}
            {review.officialCheckDate || "Non renseigné"}
          </p>
          <p>{review.conclusion}</p>
          <small>
            {review.reviewer} ·{" "}
            {new Date(review.reviewedAt).toLocaleString("fr-FR")}
          </small>
          {onReserve && (
            <button
              className="text-button"
              onClick={() => onReserve(review.conclusion)}
            >
              Transmettre cette réserve au dossier
            </button>
          )}
          {review.article && (
            <details>
              <summary>Relire la version de l’article conservée</summary>
              <p>
                {review.article.id} · Export LEGI du {review.article.exportDate}
              </p>
              <pre>{review.article.content}</pre>
              {review.article.nota && <p>{review.article.nota}</p>}
            </details>
          )}
          <a href={review.url} target="_blank" rel="noreferrer">
            Ouvrir la source citée
          </a>
        </article>
      ))}
      {onReserve && (
        <button className="secondary" onClick={() => onReserve("")}>
          Ajouter une réserve sur cette version
        </button>
      )}
      {!readOnly && !editing && (
        <button
          ref={destination === "return" ? focusRow : undefined}
          className="secondary"
          onClick={start}
        >
          Consigner une relecture
        </button>
      )}
      {editing && (
        <form
          className="piece-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (locked) return;
            setBusy(true);
            setError("");
            try {
              if (!(await draft.flush()))
                throw new Error(
                  "Vérifiez votre brouillon avant de consigner la relecture.",
                );
              const review = await api<SourceReview>(
                base + "/" + preview.id + "/reviews",
                {
                  id: requestId,
                  source:
                    source === "other"
                      ? { kind: "other", reference, url }
                      : { kind: "legi", id: source },
                  applicableDate,
                  officialCheckDate,
                  conclusion,
                },
              );
              await draft.clearSubmitted?.();
              setReviews((prev) => [
                review,
                ...prev.filter((r) => r.id !== review.id),
              ]);
              setEditing(false);
              setDestination(review.id);
              setRequestId(crypto.randomUUID());
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {draft.status && <div inert={busy}>{draft.status}</div>}
          <label>
            Référence relue
            <select
              ref={draft.ready ? focusRow : undefined}
              disabled={locked}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              {preview.citedArticles.map((id) => (
                <option key={id}>{id}</option>
              ))}
              <option value="other">Saisir une autre référence</option>
            </select>
          </label>
          {source === "other" ? (
            <>
              <label>
                Référence précise
                <input
                  disabled={locked}
                  required
                  maxLength={500}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
              <label>
                Lien vers la source
                <input
                  disabled={locked}
                  type="url"
                  required
                  pattern="https://.+"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
            </>
          ) : article?.id === source ? (
            <details open>
              <summary>{legiReference(article)}</summary>
              <pre>{article.content}</pre>
              {article.nota && <p>{article.nota}</p>}
              <a target="_blank" rel="noreferrer" href={article.url}>
                Consulter cette version sur Légifrance
              </a>
            </details>
          ) : (
            !error && <p>Lecture de la référence dans le corpus local…</p>
          )}
          <label>
            Date retenue pour le dossier
            <input
              disabled={locked}
              required
              type="date"
              value={applicableDate}
              onChange={(e) => setApplicableDate(e.target.value)}
            />
          </label>
          <label>
            Date du contrôle sur la source officielle (facultative)
            <input
              disabled={locked}
              type="date"
              value={officialCheckDate}
              onChange={(e) => setOfficialCheckDate(e.target.value)}
            />
          </label>
          <label>
            Conclusion de la relecture
            <textarea
              disabled={locked}
              required
              maxLength={4000}
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" ref={focusRow} tabIndex={-1}>
              {error}
            </p>
          )}
          <div className="matter-work-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setDestination("return");
                setEditing(false);
              }}
            >
              Annuler
            </button>
            <button
              className="primary"
              disabled={
                locked || (source !== "other" && article?.id !== source)
              }
            >
              Enregistrer la relecture
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
