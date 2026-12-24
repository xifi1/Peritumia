import { useEffect, useLayoutEffect, useState, useMemo, useRef } from "react";
import {
  datedPassages,
  factWarnings,
  plain,
} from "../shared/litigation-analysis";
import { CaseExport } from "./CaseExport";
import { useResumeInput } from "./inputDrafts";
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
  const [people, setPeople] = useState("");
  const [divergent, setDivergent] = useState(false);
  const [scan, setScan] = useState(false);
  const [scope, setScope] = useState("");
  const [limit, setLimit] = useState(8);
  const [unavailable, setUnavailable] = useState(false);
  const notebook = useRef<HTMLElement>(null);
  const person = useRef<HTMLInputElement>(null);
  const restore = useRef("");
  useLayoutEffect(() => {
    if (busy || loading || !restore.current) return;
    const key = restore.current;
    restore.current = "";
    const root = notebook.current;
    if (!root || document.activeElement !== document.body) return;
    const target =
      root.querySelector<HTMLElement>('[role="alert"]') ??
      Array.from(root.querySelectorAll<HTMLElement>("[data-note-return]")).find(
        (el) => el.dataset.noteReturn === key,
      ) ??
      root.querySelector<HTMLElement>('[aria-pressed="true"]');
    target?.focus();
  }, [busy, loading]);
  useResumeInput(matterId, (key) => {
    if (loading || error || readOnly || !key.startsWith("note:")) return;
    const [, kind, id, revision] = key.split(":");
    const original = notes.find(
      (n) => n.kind === kind && n.id === id && String(n.revision) === revision,
    );
    if (kind !== "check" && kind !== "fact") return;
    setTab(kind === "check" ? "checks" : "timeline");
    setUnavailable(!!id && !original);
    if (id && !original) return true;
    if (kind === "check")
      setResolved(original?.kind === "check" && original.resolved);
    onEdit({
      matterId,
      original,
      content: original ?? newMatterNote(kind),
      resumeKey: key,
    });
    return true;
  });
  const proposals = useMemo(
    () =>
      scan
        ? datedPassages(scope ? pieces.filter((p) => p.id === scope) : pieces)
        : [],
    [scan, pieces, scope],
  );
  useEffect(() => {
    let active = true;
    // Closing a dialog restores the opener, then the refreshed list replaces it.
    const opener = document.activeElement;
    if (opener instanceof HTMLElement && notebook.current?.contains(opener))
      restore.current = opener.dataset.noteReturn ?? "";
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
  const missing = facts.filter(
    (n) =>
      (!n.source || !sourcePiece(n.source)) &&
      !n.evidence?.some((e) => e.role !== "Contredit" && sourcePiece(e.source)),
  );
  const visible = facts.filter(
    (n) =>
      plain(n.people ?? "").includes(plain(people)) &&
      (!divergent || factWarnings(n).length),
  );
  const suggestions = proposals.filter(
    ({ source, date }) =>
      !facts.some(
        (n) =>
          (n.date === date &&
            n.source?.pieceId === source.pieceId &&
            n.source.page === source.page &&
            n.source.offset === source.offset) ||
          n.evidence?.some(
            (e) =>
              e.source.pieceId === source.pieceId &&
              e.source.page === source.page &&
              e.source.offset === source.offset,
          ),
      ),
  );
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
    restore.current = "points";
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
        {n.kind === "fact" && n.people && (
          <small>Personnes concernées · {n.people}</small>
        )}
        {n.kind === "fact" && factWarnings(n).length > 0 && (
          <strong className="case-warning">
            À confronter · {factWarnings(n).join(" · ")}
          </strong>
        )}
        {n.source?.kind === "piece" && (
          <blockquote className="note-quote">{n.source.quote}</blockquote>
        )}
        {link(n.source)}
        {n.kind === "fact" &&
          n.evidence?.map((e) => (
            <div
              key={
                e.source.pieceId +
                ":" +
                e.source.page +
                ":" +
                e.source.offset +
                ":" +
                e.source.quote.length
              }
            >
              <strong>{e.role}</strong>
              <blockquote className="note-quote">{e.source.quote}</blockquote>
              {link(e.source)}
            </div>
          ))}
        {n.kind === "fact" && !n.source && (
          <small>Sans pièce justificative</small>
        )}
        {!readOnly && (
          <div className="matter-work-actions">
            <button
              className="text-button"
              data-note-return={n.id}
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
                {n.kind === "fact" && n.source
                  ? "Ajouter une preuve"
                  : "Relier à un passage"}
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
      ref={notebook}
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
          <button
            aria-pressed={timeline}
            onClick={() => {
              setTab("timeline");
              setUnavailable(false);
            }}
          >
            Chronologie
          </button>
          <button
            aria-pressed={!timeline}
            onClick={() => {
              setTab("checks");
              setUnavailable(false);
            }}
          >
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
      {unavailable && (
        <p role="alert">
          La note a changé ou n’est plus disponible. Votre brouillon reste
          consultable dans l’aperçu de l’accueil.
        </p>
      )}
      {error && (
        <div role="alert" tabIndex={-1}>
          {error}{" "}
          <button
            className="text-button"
            data-note-return="reload"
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
          <div className="litigation-controls">
            {!readOnly && !!pieces.length && (
              <button
                className="secondary"
                aria-expanded={scan}
                onClick={() => setScan(!scan)}
              >
                {scan
                  ? "Masquer les événements proposés"
                  : "Repérer les événements"}
              </button>
            )}
            {!!facts.length && (
              <>
                <label>
                  Personne ou organisation
                  <input
                    type="search"
                    ref={person}
                    value={people}
                    onChange={(e) => setPeople(e.target.value)}
                  />
                </label>
                <label>
                  Confrontation
                  <select
                    value={divergent ? "warnings" : "all"}
                    onChange={(e) =>
                      setDivergent(e.target.value === "warnings")
                    }
                  >
                    <option value="all">Tous les faits</option>
                    <option value="warnings">Divergences à examiner</option>
                  </select>
                </label>
                {(people || divergent) && (
                  <button
                    className="text-button"
                    onClick={() => {
                      setPeople("");
                      setDivergent(false);
                      person.current?.focus();
                    }}
                  >
                    Effacer les filtres
                  </button>
                )}
                {!!visible.length && (
                  <CaseExport
                    path={"/matters/" + matterId + "/chronologie.docx"}
                    filename="Chronologie.docx"
                    label="Exporter la chronologie affichée (Word)"
                    body={visible.map(({ id, revision }) => ({ id, revision }))}
                  />
                )}
              </>
            )}
          </div>
          {scan && (
            <div className="case-review">
              <h3>Événements à confirmer</h3>
              <p>
                Les dates sont repérées localement dans les passages. Vérifiez
                le contexte et les personnes avant d’ajouter un fait. Une
                différence de date ou de montant mérite une relecture.
              </p>
              <label className="note-filter">
                Rechercher les dates dans
                <select
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value);
                    setLimit(8);
                  }}
                >
                  <option value="">Toutes les pièces</option>
                  {pieces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label || p.name}
                    </option>
                  ))}
                </select>
              </label>
              {!suggestions.length && <p>Aucun autre événement daté repéré.</p>}
              {suggestions.slice(0, limit).map(({ source, date }, i) => (
                <div className="matter-note" key={i}>
                  <strong>{date.split("-").reverse().join("/")}</strong>
                  <blockquote className="note-quote">{source.quote}</blockquote>
                  {link(source)}
                  <button
                    className="text-button"
                    data-note-return={[
                      "proposal",
                      source.pieceId,
                      source.page,
                      source.offset,
                      date,
                    ].join(":")}
                    onClick={() =>
                      onEdit({
                        matterId,
                        content: {
                          kind: "fact",
                          date,
                          source,
                          text: source.quote,
                          status: "Allégué",
                        },
                      })
                    }
                  >
                    Examiner ce fait
                  </button>
                  {!!facts.length && (
                    <label>
                      Associer ce passage à un fait existant
                      <select
                        data-note-return={[
                          "link",
                          source.pieceId,
                          source.page,
                          source.offset,
                          date,
                        ].join(":")}
                        value=""
                        onChange={(event) => {
                          const original = facts.find(
                            (f) => f.id === event.target.value,
                          );
                          if (original)
                            onEdit({
                              matterId,
                              original,
                              content: { ...original, source },
                            });
                        }}
                      >
                        <option value="">Choisir un fait à confronter</option>
                        {facts.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.date
                              ? f.date.split("-").reverse().join("/")
                              : "Sans date"}{" "}
                            · {f.text.slice(0, 130)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              ))}
              {suggestions.length > limit && (
                <button
                  className="secondary"
                  onClick={() => setLimit(limit + 8)}
                >
                  Afficher la suite ({suggestions.length - limit})
                </button>
              )}
              {proposals.length === 300 && (
                <p>
                  Seules les 300 premières dates sont proposées. Ciblez une
                  pièce pour affiner la recherche.
                </p>
              )}
            </div>
          )}
          {facts.length ? (
            visible.length ? (
              visible.map(item)
            ) : (
              <p>Aucun fait ne correspond aux filtres.</p>
            )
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
              data-note-return="points"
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
