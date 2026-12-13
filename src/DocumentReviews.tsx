import { useState, useRef, useEffect } from "react";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { downloadBlob } from "./download";
import { Modal } from "./components";
import type { Piece } from "./types";
import { latestPublishedClauses, type Clause } from "../shared/clauses";
import {
  cellStates,
  exampleRule,
  isFinal,
  isRule,
  modes,
  needsApproval,
  ruleLabels,
  ruleMatch,
  type CabinetRule,
  type Finding,
  type ReviewColumn,
  type ReviewData,
  type ReviewRow,
} from "../shared/document-review";
import "./document-reviews.css";

type Props = {
  matterId: string;
  pieces: Piece[];
  readOnly: boolean;
  onPiece: (piece: Piece, page?: number, source?: Finding) => void;
};
type Screen = "table" | "rules" | "setup";
type Selection = { pieceId: string; columnId: string };
type Mutation = (input: object, clear: () => Promise<void>) => Promise<void>;
export default function DocumentReviews({
  matterId,
  pieces,
  readOnly,
  onPiece,
}: Props) {
  const base = "/matters/" + matterId + "/reviews";
  const [data, setData] = useState<ReviewData>();
  const [clauses, setClauses] = useState<Clause[]>([]);
  const [screen, setScreen] = useState<Screen>("table");
  const [cell, setCell] = useState<Selection>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sheet = data?.sheet;
  const columns = sheet ? [...sheet.columns, ...sheet.rules] : [];
  const current = sheet?.rows.find((r) => r.pieceId === cell?.pieceId);
  const selected = columns.find((c) => c.id === cell?.columnId);
  const title =
    screen === "rules"
      ? "Règles du cabinet"
      : screen === "setup"
        ? "Configurer l’analyse"
        : "Tableau d’analyse";
  const outdated = data && data.policy.revision !== data.sheet.applied;
  const extras = pieces.filter(
    (p) => !sheet?.rows.some((r) => r.pieceId === p.id),
  );
  function close() {
    if (!busy) {
      setData(undefined);
      setError("");
      setCell(undefined);
    }
  }
  async function perform(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function load(view: Screen) {
    await perform(async () => {
      const [d, variants] = await Promise.all([
        api<ReviewData>(base),
        api<Clause[]>("/clauses"),
      ]);
      setData(d);
      setClauses(variants.filter((c) => c.status === "published"));
      setCell(undefined);
      setScreen(
        view === "table" && !readOnly && !d.sheet.rows.length ? "setup" : view,
      );
    });
  }
  const opening = useRef(false);
  function resumeReview(key: string) {
    if (busy || readOnly || error || cell) return;
    const view = key.startsWith("review-cell:")
      ? "table"
      : key.startsWith("review-setup:")
        ? "setup"
        : key.startsWith("review-rules:")
          ? "rules"
          : undefined;
    if (!view) return;
    if (!data || !sheet) {
      if (!opening.current) {
        opening.current = true;
        void load(view).finally(() => {
          opening.current = false;
        });
      }
      return;
    }
    if (
      key === "review-setup:" + sheet.revision ||
      (data.admin && key === "review-rules:" + data.policy.revision)
    ) {
      setScreen(view);
      return true;
    }
    if (view !== "table" || outdated) return;
    for (const row of sheet.rows) {
      const column = columns.find(
        (col) =>
          key === `review-cell:${row.pieceId}:${col.id}:${sheet.revision}`,
      );
      if (!column) continue;
      const state = row.results[column.id]?.state;
      if (state !== "open" && !(data.admin && state === "pending")) return;
      setScreen("table");
      setCell({ pieceId: row.pieceId, columnId: column.id });
      return true;
    }
  }
  useResumeInput(matterId, resumeReview);
  useResumeInput(
    "",
    (key) => key.startsWith("review-rules:") && resumeReview(key),
  );
  const mutate: Mutation = async (input, clear) => {
    if (!data) return;
    await perform(async () => {
      const d = await api<ReviewData>(base, {
        expected: data.sheet.revision,
        policy: data.policy.revision,
        ...input,
      });
      await clear();
      setData(d);
      setScreen("table");
      setCell(undefined);
    });
  };
  async function download(format: "xlsx" | "docx") {
    await perform(async () => {
      const res = await fetch("/api" + base + "/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-peritumia-client": "local",
        },
        body: JSON.stringify({ format, expected: sheet?.revision }),
      });
      if (!res.ok)
        throw new Error((await res.json()).error || "Export impossible.");
      downloadBlob(await res.blob(), "Revue-interne." + format);
    });
  }
  const retry = error && (
    <div role="alert" className="review-warning">
      {error}{" "}
      <button
        className="text-button"
        disabled={busy}
        onClick={() => void load(screen)}
      >
        Recharger la revue
      </button>
    </div>
  );
  return (
    <section
      className="matter-notebook"
      aria-label="Revue documentaire"
      id="dossier-revue"
    >
      <div className="section-heading piece-heading">
        <h2>Revue documentaire</h2>
        <div className="delivery-actions">
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void load("table")}
          >
            Tableau d’analyse
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void load("rules")}
          >
            Règles du cabinet
          </button>
        </div>
      </div>
      {!data && retry}
      {data && sheet && (
        <Modal title={title} wide onClose={close}>
          <div
            className="review-body"
            aria-busy={busy}
            key={screen + "-" + data.policy.revision}
          >
            {screen === "setup" && (
              <Setup
                matterId={matterId}
                data={data}
                pieces={pieces}
                mutate={mutate}
                busy={busy}
                back={() => setScreen("table")}
              />
            )}
            {screen === "rules" && (
              <Rules
                data={data}
                clauses={clauses}
                mutate={mutate}
                busy={busy}
                back={() =>
                  setScreen(!readOnly && !sheet.rows.length ? "setup" : "table")
                }
              />
            )}
            {screen === "table" && (
              <>
                <div className="review-toolbar">
                  <p>
                    {sheet.rows.length} pièce{sheet.rows.length > 1 ? "s" : ""}{" "}
                    ·{" "}
                    {sheet.rows.reduce(
                      (total, row) =>
                        total +
                        Object.values(row.results).filter(isFinal).length,
                      0,
                    )}{" "}
                    / {sheet.rows.length * columns.length} réponses validées
                  </p>
                  {!readOnly && (
                    <button
                      className="secondary"
                      onClick={() => setScreen("setup")}
                    >
                      Pièces et colonnes
                    </button>
                  )}
                  <button
                    className="secondary"
                    onClick={() => setScreen("rules")}
                  >
                    Consulter les règles
                  </button>
                </div>
                {outdated && (
                  <p className="review-warning">
                    Le cabinet a actualisé ses règles.{" "}
                    {readOnly
                      ? "Un rédacteur doit réanalyser ce tableau."
                      : "Ouvrez « Pièces et colonnes » pour appliquer les nouvelles règles."}
                  </p>
                )}
                {extras.length > 0 && (
                  <p className="field-help">
                    {extras.length} pièce{extras.length > 1 ? "s" : ""} du
                    dossier hors du tableau.
                  </p>
                )}
                {!sheet.rows.length ? (
                  <p>Ce dossier n’a pas encore de tableau d’analyse.</p>
                ) : (
                  <>
                    <p className="field-help">
                      Résultats proposés à partir du texte extrait. Ouvrez une
                      cellule pour revoir les passages, corriger ou valider la
                      réponse.
                    </p>
                    <Matrix
                      rows={sheet.rows}
                      columns={columns}
                      onOpen={setCell}
                    />
                    {data.canExport ? (
                      <div className="review-toolbar">
                        <span>Exports internes avec sources et décisions</span>
                        <button
                          className="secondary"
                          disabled={busy || outdated}
                          onClick={() => void download("xlsx")}
                        >
                          Exporter en Excel
                        </button>
                        <button
                          className="secondary"
                          disabled={busy || outdated}
                          onClick={() => void download("docx")}
                        >
                          Exporter en Word
                        </button>
                      </div>
                    ) : (
                      <p>
                        Seul le responsable désigné peut exporter les fichiers
                        de ce dossier.
                      </p>
                    )}
                  </>
                )}
              </>
            )}
            {!cell && retry}
            {selected && current && (
              <Modal
                title={selected.title}
                onClose={() => {
                  if (!busy) {
                    setCell(undefined);
                    setError("");
                  }
                }}
              >
                <Cell
                  matterId={matterId}
                  revision={sheet.revision}
                  row={current}
                  column={selected}
                  mutate={mutate}
                  busy={busy}
                  readOnly={readOnly || !!outdated}
                  admin={data.admin}
                  clauses={clauses}
                  onSource={(f) => {
                    const piece = pieces.find((p) => p.id === current.pieceId);
                    if (!piece)
                      return setError(
                        "Cette pièce est indisponible. Actualisez le dossier.",
                      );
                    close();
                    onPiece(piece, f.page, f);
                  }}
                />
                {retry}
              </Modal>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}

function Matrix({
  rows,
  columns,
  onOpen,
}: {
  rows: ReviewRow[];
  columns: ReviewColumn[];
  onOpen: (s: Selection) => void;
}) {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const visible = rows.filter(
    (row) =>
      row.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (filter === "all" ||
        columns.some((c) => {
          const cell = row.results[c.id];
          if (filter === "gap") return needsApproval(c, cell) && !isFinal(cell);
          if (filter === "pending") return cell.state === "pending";
          return !isFinal(cell);
        })),
  );
  const count = Math.ceil(visible.length / 10);
  const current = Math.min(Math.max(0, count - 1), page);
  return (
    <>
      <div className="review-toolbar">
        <input
          type="search"
          aria-label="Rechercher dans le tableau"
          value={search}
          placeholder="Nom de pièce"
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="Filtrer les résultats"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">Toutes les pièces</option>
          <option value="pending">Dérogations demandées</option>
          <option value="gap">Écarts non validés</option>
          <option value="open">Relecture incomplète</option>
        </select>
        {count > 1 && (
          <>
            <button
              className="secondary"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              Précédent
            </button>
            <span>
              {current + 1} / {count}
            </span>
            <button
              className="secondary"
              disabled={current >= count - 1}
              onClick={() => setPage(current + 1)}
            >
              Suivant
            </button>
          </>
        )}
      </div>
      {visible.length ? (
        <div
          className="review-scroll"
          role="region"
          aria-label="Résultats par pièce"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Pièce et couverture</th>
                {columns.map((c) => (
                  <th key={c.id} scope="col">
                    {c.title}
                    {isRule(c) && <small>Règle du cabinet</small>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.slice(current * 10, current * 10 + 10).map((row) => (
                <tr key={row.pieceId}>
                  <th scope="row">
                    {row.number && "N° " + row.number + " · "}
                    {row.name}
                    <small>
                      {row.read}/{row.total} pages ou blocs avec texte
                    </small>
                    {(row.read < row.total || !row.read) && (
                      <small className="review-alert">Lecture incomplète</small>
                    )}
                  </th>
                  {columns.map((column) => {
                    const c = row.results[column.id];
                    return (
                      <td key={column.id}>
                        <button
                          aria-label={[
                            row.name,
                            column.title,
                            c.answer || "Non déterminé",
                            isRule(column) && ruleLabels[ruleMatch(column, c)],
                            cellStates[c.state],
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          onClick={() =>
                            onOpen({
                              pieceId: row.pieceId,
                              columnId: column.id,
                            })
                          }
                        >
                          <span>{c.answer || "Non déterminé"}</span>
                          {isRule(column) && (
                            <small
                              className={
                                needsApproval(column, c) && !isFinal(c)
                                  ? "review-alert"
                                  : ""
                              }
                            >
                              {ruleLabels[ruleMatch(column, c)]}
                            </small>
                          )}
                          <small
                            className={isFinal(c) ? "review-verified" : ""}
                          >
                            {cellStates[c.state]}
                            {c.findings.length
                              ? " · p. " + c.findings[c.selected].page
                              : ""}
                          </small>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Aucune pièce ne correspond à ces filtres.</p>
      )}
    </>
  );
}

function Cell({
  matterId,
  revision,
  row,
  column,
  readOnly,
  busy: saving,
  admin,
  mutate,
  onSource,
  clauses,
}: {
  matterId: string;
  revision: number;
  row: ReviewRow;
  column: ReviewColumn;
  readOnly: boolean;
  busy: boolean;
  admin: boolean;
  mutate: Mutation;
  onSource: (f: Finding) => void;
  clauses: Clause[];
}) {
  const cell = row.results[column.id];
  const [answer, setAnswer] = useState(cell.answer),
    [note, setNote] = useState(""),
    [selected, setSelected] = useState(cell.selected);
  const editable = !readOnly && cell.state === "open";
  const draft = useInputDraft(
    editable || (!readOnly && admin && cell.state === "pending")
      ? `review-cell:${row.pieceId}:${column.id}:${revision}`
      : null,
    matterId,
    { answer, note, selected },
    (saved) => {
      setAnswer(saved.answer);
      setNote(saved.note);
      setSelected(saved.selected);
    },
  );
  const hit = cell.findings[selected];
  const busy = saving || !draft.ready;
  const preview = { ...cell, answer, selected };
  const needs = needsApproval(column, preview);
  const submit = (action: string) =>
    void mutate(
      {
        action,
        answer,
        selected,
        note,
        pieceId: row.pieceId,
        columnId: column.id,
      },
      draft.clear,
    );
  return (
    <div className="review-body">
      <h3>
        {row.name} · {cellStates[cell.state]}
      </h3>
      {draft.status}
      <div className="review-extract">
        <span>
          {row.read}/{row.total} pages ou blocs de texte accessibles ·{" "}
          {column.terms}
        </span>
        {cell.incomplete && (
          <p className="review-warning">
            Le texte de certaines pages est indisponible. Contrôlez l’original.
          </p>
        )}
        {cell.truncated && (
          <p className="review-warning">
            D’autres mentions existent. Vérifiez la pièce complète.
          </p>
        )}
        {hit ? (
          <>
            {cell.findings.length > 1 && (
              <label>
                Passage retenu
                <select
                  disabled={!editable || busy}
                  value={selected}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setSelected(n);
                    setAnswer(cell.findings[n].value);
                  }}
                >
                  {cell.findings.map((item, i) => (
                    <option value={i} key={i}>
                      Extrait {i + 1} · p. {item.page}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <blockquote>{hit.quote}</blockquote>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => onSource(hit)}
            >
              Ouvrir la source · page {hit.page}
            </button>
          </>
        ) : (
          <p>Aucun extrait pertinent trouvé. Vérifiez le document original.</p>
        )}
      </div>
      {isRule(column) && (
        <>
          <p>
            <strong>{ruleLabels[ruleMatch(column, preview)]}</strong> · Attendu
            « {column.preferred} »
            {column.fallback && " · Repli « " + column.fallback + " »"}
          </p>
          <Variant rule={column} clauses={clauses} />
        </>
      )}
      <label>
        Réponse retenue
        <textarea
          rows={3}
          value={answer}
          maxLength={800}
          onChange={(e) => setAnswer(e.target.value)}
          readOnly={!editable || busy}
        />
      </label>
      {[cell.request, cell.decision].map(
        (s, i) =>
          s && (
            <p key={i}>
              {i === 0 ? "Demande de " : "Relecture de "}
              {s.name} · {new Date(s.at).toLocaleString("fr-FR")}
              <br />
              {s.note}
            </p>
          ),
      )}
      {!readOnly && (
        <>
          {(editable || (admin && cell.state === "pending")) && (
            <label>
              {needs
                ? "Motif de la dérogation ou de la décision"
                : "Note de relecture"}
              <textarea
                maxLength={800}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          {editable && needs && (
            <p className="field-help">
              Tout écart, absence de valeur ou correction manuelle d’une règle
              demande une décision motivée de l’administration du cabinet.
            </p>
          )}
          <div className="review-toolbar">
            {editable ? (
              <>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => submit("rerun")}
                >
                  Relancer cette cellule
                </button>
                <button
                  className="secondary"
                  disabled={busy || !answer.trim()}
                  onClick={() => submit("save")}
                >
                  Enregistrer sans valider
                </button>
                {needs ? (
                  <button
                    className="primary"
                    disabled={busy || !answer.trim() || !note.trim()}
                    onClick={() => submit("request")}
                  >
                    Demander une dérogation
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={busy || !answer.trim()}
                    onClick={() => submit("verify")}
                  >
                    Valider la réponse
                  </button>
                )}
              </>
            ) : (
              <>
                {(admin ||
                  cell.state === "verified" ||
                  cell.state === "pending") && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => submit("reopen")}
                  >
                    Rouvrir la cellule
                  </button>
                )}
                {admin && cell.state === "pending" && (
                  <>
                    <button
                      className="secondary"
                      disabled={busy || !note.trim()}
                      onClick={() => submit("refuse")}
                    >
                      Refuser
                    </button>
                    <button
                      className="primary"
                      disabled={busy || !note.trim()}
                      onClick={() => submit("approve")}
                    >
                      Accorder la dérogation
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Variant({ rule, clauses }: { rule: CabinetRule; clauses: Clause[] }) {
  const clause = clauses.find(
    (c) => c.id === rule.clause?.id && c.revision === rule.clause.revision,
  );
  return clause ? (
    <details>
      <summary>
        Variante du clausier · {clause.title} · v{clause.revision}
      </summary>
      <p>{clause.guidance}</p>
      <blockquote>{clause.body}</blockquote>
    </details>
  ) : null;
}

type Settings = {
  data: ReviewData;
  busy: boolean;
  back: () => void;
  mutate: Mutation;
};
function ColumnFields({
  column,
  change,
}: {
  column: ReviewColumn;
  change: (patch: Partial<ReviewColumn>) => void;
}) {
  return (
    <div className="review-fields">
      <label>
        Intitulé
        <input
          required
          maxLength={90}
          value={column.title}
          onChange={(e) => change({ title: e.target.value })}
        />
      </label>
      <label>
        Valeur à extraire
        <select
          value={column.mode}
          onChange={(e) =>
            change({ mode: e.target.value as ReviewColumn["mode"] })
          }
        >
          {Object.entries(modes).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="review-full">
        Termes à chercher, séparés par des virgules
        <input
          required
          maxLength={240}
          value={column.terms}
          onChange={(e) => change({ terms: e.target.value })}
          placeholder="Ex. tarif, prix, honoraires"
        />
      </label>
    </div>
  );
}
function ColumnSettings({
  column,
  index,
  change,
  remove,
}: {
  column: ReviewColumn;
  index: number;
  change: (patch: Partial<ReviewColumn>) => void;
  remove: () => void;
}) {
  const settings = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const element = settings.current;
    const input = element?.querySelector("input");
    if (element && input && !input.value) {
      element.open = true;
      input.focus();
    }
  }, []);
  return (
    <details
      ref={settings}
      className="review-column"
      onInvalidCapture={() => {
        if (settings.current) settings.current.open = true;
      }}
    >
      <summary>
        {column.title || "Nouvelle colonne"} · {modes[column.mode]}
      </summary>
      <ColumnFields column={column} change={change} />
      <button type="button" className="text-button" onClick={remove}>
        Retirer la colonne {index + 1}
      </button>
    </details>
  );
}
function Setup({
  matterId,
  data,
  pieces: documents,
  busy,
  back,
  mutate,
}: Settings & { pieces: Piece[]; matterId: string }) {
  const pieces = [...documents].sort(
    (a, b) => (a.number ?? 0) - (b.number ?? 0),
  );
  const { sheet, policy } = data;
  const [columns, setColumns] = useState(sheet.columns);
  const [pieceIds, setPieceIds] = useState(
    sheet.rows.length
      ? sheet.rows.map((r) => r.pieceId)
      : pieces.slice(0, 80).map((p) => p.id),
  );
  const [confirmReplace, confirm] = useState(false);
  const [retry, setRetry] = useState(false);
  const draft = useInputDraft(
    "review-setup:" + sheet.revision,
    matterId,
    { columns, pieceIds },
    (saved) => {
      setColumns(saved.columns);
      setPieceIds(
        saved.pieceIds.filter((id) => pieces.some((p) => p.id === id)),
      );
      confirm(false);
    },
  );
  const next = [...columns, ...policy.rules];
  const replacing =
    sheet.rows.length > 0 &&
    (sheet.rows.some((r) => !pieceIds.includes(r.pieceId)) ||
      [...sheet.columns, ...sheet.rules].some(
        (c) => !next.some((f) => JSON.stringify(f) === JSON.stringify(c)),
      ));
  function choose(ids: string[]) {
    setPieceIds(ids);
    confirm(false);
  }
  function update(cols: ReviewColumn[]) {
    setColumns(cols);
    confirm(false);
  }
  return (
    <form
      className="review-body"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.ready) return;
        void mutate(
          {
            action: "run",
            columns,
            pieceIds,
            confirmReplace,
            retry,
          },
          draft.clear,
        );
      }}
    >
      {draft.status}
      <div className="review-toolbar">
        <strong>
          Pièces retenues · {pieceIds.length} / {pieces.length}
        </strong>
        <button
          type="button"
          className="text-button"
          onClick={() => choose(pieces.slice(0, 80).map((p) => p.id))}
        >
          {pieces.length > 80 ? "Les 80 premières" : "Tout sélectionner"}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => choose([])}
        >
          Tout retirer
        </button>
      </div>
      {pieces.length ? (
        <div className="review-pieces">
          {pieces.map((piece) => (
            <label key={piece.id} className="review-choice">
              <input
                type="checkbox"
                checked={pieceIds.includes(piece.id)}
                disabled={!pieceIds.includes(piece.id) && pieceIds.length >= 80}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...pieceIds, piece.id]
                      : pieceIds.filter((id) => id !== piece.id),
                  )
                }
              />
              {piece.number && "N° " + piece.number + " · "}
              {piece.label || piece.name}
            </label>
          ))}
        </div>
      ) : (
        <p>Importez une pièce dans ce dossier pour commencer.</p>
      )}
      <p className="field-help">
        Jusqu’à 80 pièces. La recherche locale conserve au plus trois extraits
        par cellule. Vérifiez le texte original, surtout en cas de numérisation.
      </p>
      <div className="review-toolbar">
        <strong>Colonnes du dossier · {columns.length} / 12</strong>
        <button
          className="secondary"
          type="button"
          disabled={columns.length >= 12}
          onClick={() =>
            update([
              ...columns,
              {
                id: crypto.randomUUID(),
                title: "",
                terms: "",
                mode: "excerpt",
              },
            ])
          }
        >
          Ajouter une colonne
        </button>
      </div>
      <div>
        {columns.map((column, i) => (
          <ColumnSettings
            key={column.id}
            column={column}
            index={i}
            change={(patch) =>
              update(
                columns.map((c) =>
                  c.id === column.id ? { ...c, ...patch } : c,
                ),
              )
            }
            remove={() => update(columns.filter((c) => c.id !== column.id))}
          />
        ))}
      </div>
      {policy.rules.length > 0 && (
        <p>
          Règles du cabinet appliquées en plus des colonnes du dossier ·{" "}
          {policy.rules.map((r) => r.title).join(" · ")}
        </p>
      )}
      {sheet.rows.length > 0 && (
        <>
          <label className="review-choice">
            <input
              type="checkbox"
              checked={retry}
              onChange={(e) => setRetry(e.target.checked)}
            />
            Relancer aussi les cellules à relire sans correction manuelle
          </label>
          {replacing && (
            <label className="review-choice review-warning">
              <input
                type="checkbox"
                required
                checked={confirmReplace}
                onChange={(e) => confirm(e.target.checked)}
              />
              Je confirme la perte des réponses et validations des pièces
              retirées et des colonnes ou règles modifiées ou supprimées.
            </label>
          )}
        </>
      )}
      <div className="review-toolbar">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={back}
        >
          Retour au tableau
        </button>
        <button
          className="primary"
          disabled={
            busy ||
            !draft.ready ||
            !pieceIds.length ||
            !next.length ||
            (replacing && !confirmReplace)
          }
        >
          {busy
            ? "Analyse en cours…"
            : sheet.rows.length
              ? "Actualiser l’analyse"
              : "Lancer l’analyse"}
        </button>
      </div>
    </form>
  );
}

function Rules({
  data,
  clauses,
  busy,
  back,
  mutate,
}: Settings & { clauses: Clause[] }) {
  const { admin, policy } = data;
  const [rules, setRules] = useState(policy.rules);
  const draft = useInputDraft(
    admin ? "review-rules:" + policy.revision : null,
    "",
    { rules },
    (saved) => setRules(saved.rules),
  );
  const latest = latestPublishedClauses(clauses);
  const editable = admin && !busy && draft.ready;
  return (
    <form
      className="review-body"
      onSubmit={(e) => {
        e.preventDefault();
        if (editable) void mutate({ action: "rules", rules }, draft.clear);
      }}
    >
      {draft.status}
      <p>
        Ces règles s’appliquent aux tableaux de tous les dossiers du cabinet.
        Évitez les informations propres à un client. Seule l’administration du
        cabinet peut les modifier ou accorder une dérogation.
      </p>
      <p className="field-help">
        La valeur extraite doit correspondre à la position souhaitée ou au repli
        admis, indépendamment de la casse et des accents. Toute autre valeur
        devra être motivée.
      </p>
      <div className="review-toolbar">
        <strong>
          Version {policy.revision} · {rules.length} / 8 règles
        </strong>
        {admin && (
          <button
            type="button"
            className="secondary"
            disabled={!editable || rules.length >= 8}
            onClick={() =>
              setRules([...rules, { ...exampleRule, id: crypto.randomUUID() }])
            }
          >
            Ajouter une règle
          </button>
        )}
      </div>
      {!rules.length && <p>Le cabinet n’a défini aucune règle.</p>}
      {rules.map((rule, i) => {
        const change = (patch: Partial<CabinetRule>) =>
          setRules(
            rules.map((r) => (r.id === rule.id ? { ...r, ...patch } : r)),
          );
        const key = (c: { id: string; revision: number }) =>
          c.id + "/" + c.revision;
        return (
          <fieldset key={rule.id} disabled={!editable}>
            <legend>Règle {i + 1}</legend>
            <ColumnFields column={rule} change={change} />
            <div className="review-fields">
              <label>
                Position souhaitée
                <input
                  required
                  maxLength={320}
                  value={rule.preferred}
                  onChange={(e) => change({ preferred: e.target.value })}
                />
              </label>
              <label>
                Repli admis (facultatif)
                <input
                  maxLength={320}
                  value={rule.fallback}
                  onChange={(e) => change({ fallback: e.target.value })}
                />
              </label>
              <label className="review-full">
                Variante du clausier
                <select
                  value={rule.clause ? key(rule.clause) : ""}
                  onChange={(e) => {
                    const c = clauses.find((c) => key(c) === e.target.value);
                    change({
                      clause: c ? { id: c.id, revision: c.revision } : null,
                    });
                  }}
                >
                  <option value="">Aucune variante</option>
                  {clauses
                    .filter(
                      (c) =>
                        c === latest.get(c.id) ||
                        (rule.clause && key(c) === key(rule.clause)),
                    )
                    .map((c) => (
                      <option key={key(c)} value={key(c)}>
                        {c.title} · v{c.revision}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <Variant rule={rule} clauses={clauses} />
            {admin && (
              <button
                className="text-button"
                type="button"
                onClick={() => setRules(rules.filter((r) => r.id !== rule.id))}
              >
                Retirer la règle {i + 1}
              </button>
            )}
          </fieldset>
        );
      })}
      <div className="review-toolbar">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={back}
        >
          Retour à l’analyse
        </button>
        {admin && (
          <button
            className="primary"
            disabled={
              busy || JSON.stringify(policy.rules) === JSON.stringify(rules)
            }
          >
            Publier les règles du cabinet
          </button>
        )}
      </div>
    </form>
  );
}
