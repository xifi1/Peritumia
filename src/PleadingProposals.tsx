import { useMemo, useState, type ReactNode } from "react";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import type { Piece } from "./types";
import type { PiecePassage } from "../shared/matter-notes";
import type { PleadingSet } from "../shared/litigation";
import {
  differences,
  pleadingProposals,
  supportingPassages,
} from "../shared/litigation-analysis";

type Props = {
  matterId: string;
  current: PleadingSet;
  previous?: PleadingSet;
  pieces: Piece[];
  sourceLink: (id: string, passage?: PiecePassage) => ReactNode;
  onSave: (command: unknown) => Promise<void>;
};
type Candidate = ReturnType<typeof pleadingProposals>[number];
const keyOf = (s: PiecePassage) => [s.page, s.offset, s.quote].join("-");
export default function PleadingProposals(props: Props) {
  const { current, previous, pieces } = props;
  const [open, setOpen] = useState(false);
  const [skipped, skip] = useState<string[]>([]);
  const [preferred, prefer] = useState("");
  const piece = pieces.find((p) => p.id === current.pieceId);
  const rows = useMemo(
    () => (open && piece ? pleadingProposals(piece, previous) : []),
    [open, piece, previous],
  );
  useResumeInput(props.matterId, (key) => {
    if (!piece || !key.startsWith(`pleading:${current.id}:${piece.id}:`))
      return;
    setOpen(true);
    const row = rows.find(
      ({ source }) =>
        key ===
        `pleading:${current.id}:${source.pieceId}:${source.page}:${source.offset}`,
    );
    if (row) prefer(keyOf(row.source));
  });
  if (!piece) return null;
  const accepted = new Set(
    current.points.flatMap((p) => (p.source ? [keyOf(p.source)] : [])),
  );
  const pending = rows.filter(
    (r) => !accepted.has(keyOf(r.source)) && !skipped.includes(keyOf(r.source)),
  );
  const next =
    pending.find((row) => keyOf(row.source) === preferred) ?? pending[0];
  return (
    <div>
      <button
        className="secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Fermer le préremplissage" : "Préremplir les points adverses"}
      </button>
      {open && (
        <div className="case-review">
          <h3>Demandes et moyens à relire · {pending.length}</h3>
          <p>
            Les passages sont proposés à partir du vocabulaire des conclusions
            et des mots communs avec vos pièces. Vérifiez le sens de chaque
            rapprochement avant validation.
          </p>
          {rows.length === 150 && (
            <p>Seuls les 150 premiers passages sont proposés.</p>
          )}
          {next ? (
            <Review
              key={keyOf(next.source)}
              {...props}
              row={next}
              onSkip={() => skip([...skipped, keyOf(next.source)])}
            />
          ) : (
            <p>
              Aucune autre proposition. Vous pouvez ajouter les points manquants
              manuellement.
            </p>
          )}
          {!!skipped.length && (
            <button className="text-button" onClick={() => skip([])}>
              Revoir les passages écartés ({skipped.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Review({
  matterId,
  current,
  previous,
  pieces,
  sourceLink,
  row,
  onSkip,
  onSave,
}: Props & { row: Candidate; onSkip: () => void }) {
  const { source } = row;
  const carried = current.points.filter((p) => !p.source);
  const [target, setTarget] = useState(
    carried.find((p) => p.id === row.old?.id)?.id ?? "",
  );
  const old = previous?.points.find((p) => p.id === target);
  const copy = carried.find((p) => p.id === target);
  const [id] = useState(() => crypto.randomUUID());
  const options = useMemo(
    () =>
      supportingPassages(
        source,
        pieces.filter(
          (p) =>
            !p.opponentNumber &&
            p.id !== current.pieceId &&
            p.id !== previous?.pieceId,
        ),
      ),
    [source, pieces, current.pieceId, previous?.pieceId],
  );
  const [title, setTitle] = useState(
    copy?.title || row.category + " · " + source.quote.slice(0, 350),
  );
  const [evidence, setEvidence] = useState(
    copy?.evidenceId ? "old" : options.length ? "0" : "",
  );
  const [reply, setReply] = useState(copy?.reply ?? "");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const support =
    evidence === "old"
      ? copy?.evidenceSource
      : evidence
        ? options[Number(evidence)]
        : undefined;
  const evidenceId = evidence === "old" ? copy?.evidenceId : support?.pieceId;
  const draft = useInputDraft(
    `pleading:${current.id}:${source.pieceId}:${source.page}:${source.offset}`,
    matterId,
    { title, target, reply, evidenceId, previousEvidence: evidence === "old" },
    (saved) => {
      setTitle(saved.title);
      setTarget(carried.some((p) => p.id === saved.target) ? saved.target : "");
      setReply(saved.reply);
      const index = options.findIndex((s) => s.pieceId === saved.evidenceId);
      if (
        saved.previousEvidence &&
        carried.some(
          (p) => p.id === saved.target && p.evidenceId === saved.evidenceId,
        )
      )
        setEvidence("old");
      else setEvidence(index < 0 ? "" : String(index));
    },
  );
  const diff = support ? differences(source.quote, support.quote) : [];
  const previousDiff = old?.source
    ? differences(source.quote, old.source.quote)
    : [];
  const name = (id: string) => {
    const p = pieces.find((p) => p.id === id);
    return p?.label || p?.name || "Pièce indisponible";
  };
  async function save() {
    if (busy || !draft.ready) return;
    setBusy(true);
    setError("");
    try {
      await onSave({
        action: "point",
        id: current.id,
        expected: current.revision,
        point: {
          id: target || id,
          title,
          source,
          reply,
          evidenceId: evidenceId || null,
          evidenceSource: support ?? null,
          status: reply.trim() ? "En préparation" : "À traiter",
        },
      });
      await draft.clear();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="case-proposal">
      {draft.status}
      <strong>
        {row.category} ·{" "}
        {old
          ? old.source?.quote === source.quote
            ? "Reprise possible"
            : "Modification possible"
          : previous
            ? "Nouveau point possible"
            : "Point proposé"}
      </strong>
      <blockquote className="note-quote">{source.quote}</blockquote>
      {sourceLink(source.pieceId, source)}
      {!!carried.length && (
        <label>
          Comparer au jeu précédent
          <select
            value={target}
            onChange={(e) => {
              const choice = carried.find((p) => p.id === e.target.value);
              setTarget(e.target.value);
              setTitle(
                choice?.title ||
                  row.category + " · " + source.quote.slice(0, 350),
              );
              setReply(choice?.reply ?? "");
              setEvidence(
                choice?.evidenceId ? "old" : options.length ? "0" : "",
              );
            }}
          >
            <option value="">Créer un nouveau point</option>
            {carried.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {old?.source && (
        <>
          <strong>Formulation précédente</strong>
          <blockquote className="note-quote">{old.source.quote}</blockquote>
          {sourceLink(old.source.pieceId, old.source)}
          {!!previousDiff.length && (
            <strong className="case-warning">{previousDiff.join(" · ")}</strong>
          )}
        </>
      )}
      <label>
        Intitulé proposé
        <input
          maxLength={400}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Pièce d’appui proposée
        <select value={evidence} onChange={(e) => setEvidence(e.target.value)}>
          <option value="">Sans pièce d’appui</option>
          {copy?.evidenceId && (
            <option value="old">
              Appui précédent · {name(copy.evidenceId)}
            </option>
          )}
          {options.map((s, i) => (
            <option value={i} key={s.pieceId}>
              {name(s.pieceId)} · page / bloc {s.page}
            </option>
          ))}
        </select>
      </label>
      {support && (
        <>
          <blockquote className="note-quote">{support.quote}</blockquote>
          {sourceLink(support.pieceId, support)}
          {!!diff.length && (
            <strong className="case-warning">
              À confronter · {diff.join(" · ")}
            </strong>
          )}
        </>
      )}
      <label>
        Projet de réponse
        <textarea
          rows={3}
          maxLength={8000}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
        />
      </label>
      {!reply && support && (
        <button
          className="text-button"
          onClick={() =>
            setReply(
              "Sur ce point, la pièce « " +
                name(support.pieceId) +
                " » (page / bloc " +
                support.page +
                ") indique « " +
                support.quote +
                " ». " +
                (diff.length
                  ? "Les écarts relevés appellent une clarification (" +
                    diff.join(", ").toLowerCase() +
                    "). "
                  : "") +
                "[Préciser la position du cabinet.]",
            )
          }
        >
          Insérer une trame à partir de la pièce
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="matter-work-actions">
        <button
          className="primary"
          disabled={busy || !draft.ready || !title.trim()}
          onClick={() => void save()}
        >
          Valider le point
        </button>
        <button className="text-button" disabled={busy} onClick={onSkip}>
          Écarter ce passage
        </button>
      </div>
    </div>
  );
}
