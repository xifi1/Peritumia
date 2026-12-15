import { useEffect, useState } from "react";
import { api } from "./api";
import { dayInParis } from "../shared/prebilling";
import { useResumeInput } from "./inputDrafts";
import type { Piece, Draft } from "./types";
import CitationAudit from "./CitationAudit";
import type { JudilibreDecision } from "../shared/judilibre";
import PleadingProposals from "./PleadingProposals";
import { CaseExport } from "./CaseExport";
import Judgment from "./Judgment";
import PieceViewer from "./PieceViewer";
import type { PiecePassage } from "../shared/matter-notes";
import { feeDate, formatFee } from "../shared/matter-fees";
import {
  executionStatus,
  pointChange,
  remainingCents,
  type LitigationState,
} from "../shared/litigation";
import {
  ObligationForm,
  PerformanceForm,
  PointForm,
  SetForm,
  type LitigationEditor,
} from "./LitigationForms";
import "./litigation.css";

export default function LitigationTools({
  section,
  onAttach,
  onDraft,
  matterId,
  drafts,
  pieces,
  readOnly,
}: {
  section?: "citations" | "conclusions" | "execution";
  matterId: string;
  drafts: Draft[];
  pieces: Piece[];
  readOnly: boolean;
  onDraft: (text: string, title: string) => Promise<boolean>;
  onAttach?: (decision: JudilibreDecision) => void;
}) {
  const [state, setState] = useState<LitigationState>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [chosenSet, setChosenSet] = useState("");
  const [filter, setFilter] = useState("all");
  const [editor, setEditor] = useState<LitigationEditor>();
  const [viewer, setViewer] = useState<{
    piece: Piece;
    passage?: PiecePassage;
  }>();
  const path = "/matters/" + matterId + "/litigation";
  useEffect(() => {
    const sync = (event: Event) => {
      const { id, set } = (event as CustomEvent).detail;
      if (id === matterId)
        setState(
          (old) =>
            old && {
              ...old,
              sets: old.sets.map((item) => (item.id === set.id ? set : item)),
            },
        );
    };
    window.addEventListener("case-analysis-saved", sync);
    return () => window.removeEventListener("case-analysis-saved", sync);
  }, [matterId]);
  useEffect(() => {
    let active = true;
    setState(undefined);
    setError("");
    setEditor(undefined);
    api<LitigationState>(path)
      .then((data) => {
        if (active) setState(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [path, reload]);
  const actions = {
    matterId,
    onSave: async (command: unknown) => {
      const updated = await api<LitigationState>(path, command);
      setState(updated);
      window.dispatchEvent(
        new CustomEvent("case-litigation-saved", { detail: matterId }),
      );
      if (editor?.kind === "set") {
        setChosenSet("");
        setFilter("all");
      }
    },
    onClose: () => setEditor(undefined),
    onReload: () => {
      setEditor(undefined);
      setReload((r) => r + 1);
    },
  };
  const open = readOnly ? undefined : setEditor;
  const sets = state?.sets ?? [];
  const selected = sets.find((s) => s.id === chosenSet) ?? sets.at(-1);
  const previous = selected ? sets[sets.indexOf(selected) - 1] : undefined;
  const editable = open && selected === sets.at(-1);
  useResumeInput(matterId, (key) => {
    if (!open || editor || !state) return;
    if (section === "conclusions") {
      const last = sets.at(-1);
      if (key === `pleading-set-${last?.id ?? "new"}-${last?.revision ?? 0}`) {
        open({ kind: "set", previous: last });
        return true;
      }
      if (!last) return;
      if (key.startsWith("pleading:" + last.id + ":")) {
        setChosenSet(last.id);
        return;
      }
      const base = `pleading-point-${last.id}-${last.revision}-`;
      const point = last.points.find((p) => key === base + p.id);
      if (point || key === base + "new") {
        setChosenSet(last.id);
        open({ kind: "point", set: last, point });
        return true;
      }
    }
    if (section !== "execution") return;
    if (key === "obligation-new-0") {
      open({ kind: "obligation" });
      return true;
    }
    for (const obligation of state.obligations) {
      const suffix = obligation.id + "-" + obligation.revision;
      if (key === "obligation-" + suffix) {
        open({ kind: "obligation", obligation });
        return true;
      }
      const base = "performance-" + suffix + "-";
      const entry = obligation.performances.find((p) => key === base + p.id);
      if (
        entry ||
        (key === base + "new" &&
          remainingCents(obligation) !== 0 &&
          executionStatus(obligation) !== "Exécutée")
      ) {
        open({ kind: "performance", obligation, entry });
        return true;
      }
    }
  });
  const removed =
    previous?.points.filter(
      (p) => !selected?.points.some((current) => current.id === p.id),
    ) ?? [];
  const shownPoints =
    selected?.points.filter((p) => {
      if (filter === "unanswered") return !p.reply.trim();
      if (filter === "open") return p.status !== "Répondu";
      if (filter === "new") return pointChange(p, previous) === "Nouveau";
      return filter !== "changed" || pointChange(p, previous) !== "Repris";
    }) ?? [];
  function sourceLink(id: string, passage?: PiecePassage) {
    const piece = pieces.find((p) => p.id === id);
    if (!piece) return <small>Pièce indisponible dans ce dossier</small>;
    return (
      <button
        type="button"
        className="text-button"
        onClick={() => setViewer({ piece, passage })}
      >
        {piece.label || piece.name}
        {passage ? " · page / bloc " + passage.page : ""}
      </button>
    );
  }
  const feedback =
    !state &&
    (error ? (
      <p role="alert">
        {error}{" "}
        <button
          type="button"
          className="text-button"
          onClick={actions.onReload}
        >
          Actualiser
        </button>
      </p>
    ) : (
      <p role="status">Chargement…</p>
    ));
  return (
    <>
      <div hidden={section !== "citations"}>
        <CitationAudit
          onAttach={onAttach}
          matterId={matterId}
          drafts={drafts}
          pieces={pieces}
          sourceLink={sourceLink}
        />
      </div>
      <section
        hidden={section !== "conclusions"}
        id="dossier-conclusions"
        className="matter-notebook litigation"
        aria-label="Réponse aux conclusions adverses"
      >
        <div className="section-heading piece-heading">
          <h2>Réponse aux conclusions adverses</h2>
          {state && open && (
            <button
              className="secondary"
              onClick={() => open({ kind: "set", previous: sets.at(-1) })}
            >
              Nouveau jeu de conclusions
            </button>
          )}
        </div>
        {feedback}
        {state && !selected && <p>Aucun jeu de conclusions suivi.</p>}
        {selected && (
          <>
            <div className="litigation-controls">
              <label>
                Jeu de conclusions
                <select
                  value={selected.id}
                  onChange={(e) => {
                    setChosenSet(e.target.value);
                    setFilter("all");
                  }}
                >
                  {sets.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.title} · {feeDate(s.date)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Points affichés
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">Tous les points</option>
                  <option value="unanswered">Points sans réponse</option>
                  <option value="open">Réponses à finaliser</option>
                  {previous && <option value="new">Arguments nouveaux</option>}
                  {previous && (
                    <option value="changed">
                      Nouveaux, modifiés ou à vérifier
                    </option>
                  )}
                </select>
              </label>
            </div>
            <p>Conclusions sources · {sourceLink(selected.pieceId)}</p>
            {editable && (
              <PleadingProposals
                matterId={matterId}
                key={selected.id}
                current={selected}
                previous={previous}
                pieces={pieces}
                sourceLink={sourceLink}
                onSave={actions.onSave}
              />
            )}
            {!!selected.points.length && (
              <CaseExport
                path={"/matters/" + matterId + "/reply.docx"}
                filename="Projet-de-reponse.docx"
                label="Exporter le projet de réponse (Word)"
                body={{ id: selected.id, revision: selected.revision }}
              />
            )}
            <p>
              {selected.points.filter((p) => p.status !== "Répondu").length} à
              finaliser sur {selected.points.length}.
            </p>
            {shownPoints.length > 0 ? (
              <table
                className="litigation-matrix"
                aria-label="Points adverses et réponses du cabinet"
              >
                <thead>
                  <tr>
                    <th scope="col">Point adverse</th>
                    <th scope="col">Réponse du cabinet</th>
                    <th scope="col">Pièce d’appui</th>
                    <th scope="col">État</th>
                  </tr>
                </thead>
                <tbody>
                  {shownPoints.map((p) => (
                    <tr key={p.id}>
                      <th scope="row">
                        <strong>{p.title}</strong>
                        {p.source && (
                          <>
                            <blockquote className="note-quote">
                              {p.source.quote}
                            </blockquote>
                            {sourceLink(p.source.pieceId, p.source)}
                          </>
                        )}
                      </th>
                      <td data-label="Réponse du cabinet">
                        {p.reply || "Aucune réponse rédigée."}
                      </td>
                      <td data-label="Pièce d’appui">
                        {p.evidenceSource && (
                          <blockquote className="note-quote">
                            {p.evidenceSource.quote}
                          </blockquote>
                        )}
                        {p.evidenceId
                          ? sourceLink(
                              p.evidenceId,
                              p.evidenceSource ?? undefined,
                            )
                          : "Aucune"}
                      </td>
                      <td data-label="État">
                        <small>
                          {[p.status, pointChange(p, previous)]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                        {editable && (
                          <button
                            className="text-button"
                            onClick={() =>
                              open?.({ kind: "point", set: selected, point: p })
                            }
                          >
                            Modifier le point
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              selected.points.length > 0 && (
                <p>Aucun point ne correspond au filtre.</p>
              )
            )}
            {removed.length > 0 && (
              <details className="litigation-history">
                <summary>
                  Points retirés depuis le jeu précédent ({removed.length})
                </summary>
                <ul>
                  {removed.map((p) => (
                    <li key={p.id}>{p.title}</li>
                  ))}
                </ul>
              </details>
            )}
            {editable && (
              <button
                className="secondary"
                onClick={() => open?.({ kind: "point", set: selected })}
              >
                Ajouter un point adverse
              </button>
            )}
          </>
        )}
      </section>
      <section
        hidden={section !== "execution"}
        id="dossier-execution"
        className="matter-notebook litigation"
        aria-label="Exécution des décisions"
      >
        <div className="section-heading piece-heading">
          <h2>Exécution des décisions</h2>
          {state && open && (
            <button
              className="secondary"
              onClick={() => open({ kind: "obligation" })}
            >
              Confirmer une obligation
            </button>
          )}
        </div>
        {feedback}
        {section === "execution" && state && (
          <Judgment
            onDraft={onDraft}
            matterId={matterId}
            state={state}
            pieces={pieces}
            readOnly={readOnly}
            onOpen={(piece, passage) => setViewer({ piece, passage })}
            onSave={(updated) => {
              setState(updated);
              window.dispatchEvent(
                new CustomEvent("case-litigation-saved", { detail: matterId }),
              );
            }}
          />
        )}
        {state && state.obligations.length === 0 && (
          <p>Aucune obligation suivie dans ce dossier.</p>
        )}
        {state?.obligations.map((obligation) => {
          const remaining = remainingCents(obligation);
          return (
            <article className="matter-note" key={obligation.id}>
              <small>{executionStatus(obligation)}</small>
              <h3>{obligation.title}</h3>
              <p>
                Débiteur · {obligation.debtor}
                <br />
                Bénéficiaire · {obligation.beneficiary}
              </p>
              <blockquote className="note-quote">
                {obligation.source.quote}
              </blockquote>
              {sourceLink(obligation.source.pieceId, obligation.source)}
              {remaining !== null && obligation.cents !== null && (
                <p>
                  Accordé · {formatFee(obligation.cents)}
                  <br />
                  Versé · {formatFee(obligation.cents - remaining)}
                  <br />
                  <strong>Reste à verser · {formatFee(remaining)}</strong>
                </p>
              )}
              {obligation.performances.length > 0 && (
                <ul className="litigation-entries">
                  {[...obligation.performances]
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((item) => (
                      <li key={item.id}>
                        <span>
                          {feeDate(item.date)} · {item.note}
                          {item.date > dayInParis()
                            ? item.cents !== null || item.completed
                              ? " · Date future à vérifier, opération non comptabilisée"
                              : " · Démarche prévue"
                            : item.cents !== null
                              ? " · " + formatFee(item.cents)
                              : item.completed
                                ? " · Obligation exécutée"
                                : ""}
                        </span>
                        {item.proofId && (
                          <span>Justificatif · {sourceLink(item.proofId)}</span>
                        )}
                        {open && (
                          <button
                            className="text-button"
                            onClick={() =>
                              open({
                                kind: "performance",
                                obligation,
                                entry: item,
                              })
                            }
                          >
                            Corriger l’opération
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
              )}
              {open && (
                <div className="matter-work-actions">
                  <button
                    className="text-button"
                    onClick={() => open({ kind: "obligation", obligation })}
                  >
                    Modifier l’obligation
                  </button>
                  {remaining !== 0 &&
                    executionStatus(obligation) !== "Exécutée" && (
                      <button
                        className="secondary"
                        onClick={() =>
                          open({ kind: "performance", obligation })
                        }
                      >
                        {remaining === null
                          ? "Consigner une démarche"
                          : "Enregistrer un versement"}
                      </button>
                    )}
                </div>
              )}
            </article>
          );
        })}
      </section>
      {!readOnly && editor?.kind === "set" && (
        <SetForm {...editor} pieces={pieces} actions={actions} />
      )}
      {!readOnly && editor?.kind === "point" && (
        <PointForm {...editor} pieces={pieces} actions={actions} />
      )}
      {!readOnly && editor?.kind === "obligation" && (
        <ObligationForm {...editor} pieces={pieces} actions={actions} />
      )}
      {!readOnly && editor?.kind === "performance" && (
        <PerformanceForm {...editor} pieces={pieces} actions={actions} />
      )}
      {viewer && (
        <PieceViewer
          piece={viewer.piece}
          initialPage={viewer.passage?.page}
          highlight={viewer.passage}
          onClose={() => setViewer(undefined)}
        />
      )}
    </>
  );
}
