import { useEffect, useState } from "react";
import { api } from "./api";
import type { Piece, Draft } from "./types";
import {
  newMatterNote,
  type MatterNote,
  type NoteSource,
  type PiecePassage,
} from "../shared/matter-notes";
import type { NoteEditor } from "./MatterNoteForm";
type Props = {
  matterId: string;
  pieces: Piece[];
  drafts: Draft[];
  readOnly: boolean;
  refreshKey: number;
  onEdit: (editor: NoteEditor) => void;
  onPiece: (
    p: Piece,
    page?: number,
    source?: PiecePassage,
    attach?: MatterNote,
  ) => void;
  onVersion: (d: Draft, versionId: string) => void;
};
export default function MatterNotebook({
  matterId,
  pieces,
  drafts,
  readOnly,
  refreshKey,
  onEdit,
  onPiece,
  onVersion,
}: Props) {
  const [tab, setTab] = useState<"timeline" | "checks">("timeline");
  const [notes, setNotes] = useState<MatterNote[]>([]),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const [resolved, setResolved] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api<MatterNote[]>("/matters/" + matterId + "/notes")
      .then((v) => {
        if (active) setNotes(v);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matterId, refreshKey, reload]);
  const facts = notes
    .filter((n) => n.kind === "fact")
    .sort((a, b) => (a.date || "9999~").localeCompare(b.date || "9999~"));
  const checks = notes.filter(
    (n) => n.kind === "check" && n.resolved === resolved,
  );
  function sourcePiece(s: PiecePassage) {
    return pieces.find(
      (p) =>
        p.id === s.pieceId &&
        p.pages.some(
          (page) =>
            page.number === s.page &&
            page.text.slice(s.offset, s.offset + s.quote.length) === s.quote,
        ),
    );
  }
  const missing = facts.filter((n) => !n.source || !sourcePiece(n.source));
  function link(s: NoteSource | null) {
    if (!s) return null;
    if (s.kind === "version") {
      const d = drafts.find((v) => v.id === s.draftId);
      return d ? (
        <button
          className="text-button"
          onClick={() => onVersion(d, s.versionId)}
        >
          Ouvrir la version de {d.title}
        </button>
      ) : (
        <small>Document indisponible dans ce dossier</small>
      );
    }
    const p = sourcePiece(s);
    return p ? (
      <button className="text-button" onClick={() => onPiece(p, s.page, s)}>
        Pièce n° {p.number} · {p.label || p.name} · page / bloc {s.page}
      </button>
    ) : (
      <small>Passage source indisponible</small>
    );
  }
  async function toggle(n: MatterNote) {
    if (n.kind !== "check" || busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await api<MatterNote>("/matters/" + matterId + "/notes", {
        id: n.id,
        expected: n.revision,
        content: { ...n, resolved: !n.resolved },
      });
      setNotes((prev) => prev.map((v) => (v.id === n.id ? saved : v)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function item(n: MatterNote) {
    return (
      <article
        className={`matter-note ${n.kind === "fact" ? "timeline-fact" : "handover-point"}`}
        key={n.id}
      >
        <small>
          {n.kind === "fact"
            ? [
                n.date
                  ? new Intl.DateTimeFormat("fr-FR", {
                      dateStyle: "long",
                      timeZone: "UTC",
                    }).format(new Date(n.date))
                  : "Date à préciser",
                n.status,
              ].join(" · ")
            : n.category}
        </small>
        <h3>{n.text}</h3>
        {n.source?.kind === "piece" && (
          <blockquote className="note-quote">{n.source.quote}</blockquote>
        )}
        {link(n.source)}
        {n.kind === "fact" && !n.source && (
          <small>Sans pièce justificative</small>
        )}
        {!readOnly && (
          <div className="matter-work-actions">
            <button
              className="text-button"
              disabled={busy}
              onClick={() => onEdit({ matterId, original: n, content: n })}
            >
              Modifier
            </button>
            {n.kind === "check" && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void toggle(n)}
              >
                {n.resolved ? "Rouvrir le point" : "Marquer comme traité"}
              </button>
            )}
            {!!pieces.length && n.source?.kind !== "version" && (
              <label>
                Relier à un passage
                <select
                  value=""
                  onChange={(e) => {
                    const p = pieces.find((v) => v.id === e.target.value);
                    if (p) onPiece(p, undefined, undefined, n);
                  }}
                >
                  <option value="">Choisir une pièce</option>
                  {pieces.map((p) => (
                    <option key={p.id} value={p.id}>
                      N° {p.number} · {p.label || p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </article>
    );
  }
  const timeline = tab === "timeline";
  return (
    <section
      id="dossier-suivi"
      className="matter-notebook"
      tabIndex={-1}
      aria-label="Suivi du dossier"
    >
      <div className="section-heading piece-heading">
        <h2>{timeline ? "Chronologie du dossier" : "Points de passation"}</h2>
        <div
          className="workflow-tabs"
          role="group"
          aria-label="Suivi du dossier"
        >
          <button aria-pressed={timeline} onClick={() => setTab("timeline")}>
            Chronologie
          </button>
          <button aria-pressed={!timeline} onClick={() => setTab("checks")}>
            À vérifier
          </button>
        </div>
        {!readOnly && (
          <button
            className="secondary"
            onClick={() =>
              onEdit({
                matterId,
                content: newMatterNote(timeline ? "fact" : "check"),
              })
            }
          >
            {timeline ? "Ajouter un fait" : "Ajouter un point"}
          </button>
        )}
      </div>
      {error && (
        <div role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setReload((r) => r + 1)}
          >
            Actualiser
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Chargement du suivi…</p>
      ) : error ? null : timeline ? (
        <>
          {facts.length ? (
            facts.map(item)
          ) : (
            <p>
              Sélectionnez un passage dans une pièce pour y rattacher un fait.
            </p>
          )}
        </>
      ) : (
        <>
          <label className="note-filter">
            Afficher les points
            <select
              value={resolved ? "closed" : "open"}
              onChange={(e) => setResolved(e.target.value === "closed")}
            >
              <option value="open">À traiter</option>
              <option value="closed">Traités</option>
            </select>
          </label>
          {checks.length ? (
            checks.map(item)
          ) : (
            <p>{resolved ? "Aucun point traité." : "Aucun point ouvert."}</p>
          )}
          {!resolved && missing.length > 0 && (
            <>
              <h3>Faits sans justificatif disponible</h3>
              {missing.map(item)}
            </>
          )}
        </>
      )}
    </section>
  );
}
