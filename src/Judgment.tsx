import { useMemo, useState } from "react";
import { type LitigationState } from "../shared/litigation";
import type { PiecePassage } from "../shared/matter-notes";
import {
  amountHint,
  periodic,
  deniesAward,
  partialAward,
  pendingOutcome,
  natures,
  confirmedLine,
  canTrack,
  passageUnit,
  type Nature,
  enforceable,
  executionMatches,
  outcomes,
  rulingCandidates,
  type DecisionLine,
  type Outcome,
  type ReviewState,
} from "../shared/legal-review";
import { located } from "../shared/case-analysis";
import { formatFee, feeInCents } from "../shared/matter-fees";
import type { Piece } from "./types";
import { api } from "./api";
import { useLegalReview, type LegalContext } from "./useLegalReview";
import { PassageField, PieceField } from "./LitigationForms";
import "./case-analysis.css";
import "./legal-review.css";

type Props = {
  matterId: string;
  state: LitigationState;
  pieces: Piece[];
  readOnly: boolean;
  onDraft: (text: string, title: string) => Promise<boolean>;
  onOpen: (piece: Piece, passage: PiecePassage) => void;
  onSave: (litigation: LitigationState) => void;
};
const inputAmount = (n?: number | null) =>
  n ? (n / 100).toFixed(2).replace(".", ",") : "";
const showAmount = (n: number | null) => (n ? formatFee(n) : "Non chiffrée");

function Form({
  context,
  pieces,
  state,
  row,
  done,
}: Pick<Props, "pieces" | "state"> & {
  context: LegalContext;
  row?: DecisionLine;
  done: () => void;
}) {
  const [id] = useState(() => row?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(row?.title ?? "");
  const [side, setSide] = useState<DecisionLine["side"]>(row?.side ?? "Client");
  const [requestId, setRequestId] = useState(row?.request.pieceId ?? "");
  const [request, setRequest] = useState<PiecePassage | null>(
    row?.request ?? null,
  );
  const [decision, setDecision] = useState(
    row?.judgmentId ?? row?.ruling?.pieceId ?? "",
  );
  const [ruling, setRuling] = useState<PiecePassage | null>(
    row?.ruling ?? null,
  );
  const [outcome, setOutcome] = useState<Outcome>(
    row?.verified || row?.outcome === "Non retrouvée"
      ? row.outcome
      : "À vérifier",
  );
  const [nature, setNature] = useState<Nature>(row?.nature ?? "À déterminer");
  const [verified, setVerified] = useState(false);
  const [asked, setAsked] = useState(inputAmount(row?.asked));
  const [awarded, setAwarded] = useState(inputAmount(row?.awarded));
  const [note, setNote] = useState(row?.note ?? "");
  const judgment = pieces.find((p) => p.id === decision);
  const candidates = useMemo(
    () => (judgment ? rulingCandidates(judgment, request?.quote ?? title) : []),
    [judgment, request, title],
  );
  const points =
    state.sets
      .at(-1)
      ?.points.filter((p) => p.source && located(pieces, p.source)) ?? [];
  const accepted = enforceable({ outcome });
  const pending = pendingOutcome(outcome);
  const monetary = nature === "Somme unique";
  function resetRuling() {
    setRuling(null);
    setAwarded("");
    setOutcome("À vérifier");
    setNature("À déterminer");
    setVerified(false);
  }
  function chooseRequest(s: PiecePassage) {
    resetRuling();
    setRequestId(s.pieceId);
    setRequest(s);
    setAsked(amountHint(s.quote));
  }
  function chooseRuling(s: PiecePassage) {
    setVerified(false);
    setOutcome("À vérifier");
    setRuling(s);
    const hint = amountHint(s.quote);
    setAwarded(hint);
    setNature(
      periodic(s.quote) || periodic(request?.quote ?? "")
        ? "Somme périodique"
        : hint || asked
          ? "Somme unique"
          : "À déterminer",
    );
  }
  return (
    <form
      className="ca-stack legal-form"
      onSubmit={(event) => {
        event.preventDefault();
        void context.run(async () => {
          if (!request || (!ruling && !pending))
            throw new Error(
              "Reliez les deux passages ou conservez la demande en attente.",
            );
          context.setState(
            await api<ReviewState>(context.path, {
              action: "line",
              line: {
                id,
                revision: row?.revision ?? 0,
                side,
                title,
                request,
                judgmentId: decision,
                ruling: outcome === "Non retrouvée" ? null : ruling,
                nature,
                verified: !pending && verified,
                outcome,
                asked: feeInCents(asked),
                awarded: accepted && monetary ? feeInCents(awarded) : null,
                note,
              },
            }),
          );
          done();
        }, "Demande rapprochée du dispositif.");
      }}
    >
      <div>
        <h3>
          {row
            ? "Corriger le rapprochement"
            : "Rapprocher une demande du dispositif"}
        </h3>
        <small>
          Les passages et montants repérés sont des suggestions. Relisez les
          deux sources et confirmez vous-même le résultat.
        </small>
      </div>
      {!!points.length && (
        <label>
          Reprendre un point des dernières conclusions adverses
          <select
            value=""
            onChange={(e) => {
              const point = points.find((p) => p.id === e.target.value);
              if (!point?.source) return;
              setTitle(point.title);
              setSide("Adversaire");
              chooseRequest(point.source);
            }}
          >
            <option value="">Choisir un point…</option>
            {points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="ca-row">
        <label>
          Demande
          <input
            required
            maxLength={400}
            value={title}
            onChange={(e) => {
              if (ruling || !pending) resetRuling();
              setTitle(e.target.value);
            }}
          />
        </label>
        <label>
          Partie à l’origine de la demande
          <select
            value={side}
            onChange={(e) => {
              resetRuling();
              setRequestId("");
              setRequest(null);
              setAsked("");
              setSide(e.target.value as typeof side);
            }}
          >
            <option>Client</option>
            <option>Adversaire</option>
          </select>
        </label>
      </div>
      <div className="ca-columns">
        <section>
          <PieceField
            pieces={pieces}
            label="Écritures contenant la demande"
            required
            value={requestId}
            change={(v) => {
              resetRuling();
              setRequestId(v);
              setRequest(null);
              setAsked("");
            }}
          />
          <PassageField
            piece={pieces.find((p) => p.id === requestId)}
            source={request}
            onChange={chooseRequest}
          />
          <label>
            Montant demandé en euros
            <input
              inputMode="decimal"
              value={asked}
              required={monetary && !pending}
              placeholder="Si chiffré"
              onChange={(e) => {
                setAsked(e.target.value);
                setVerified(false);
              }}
            />
          </label>
        </section>
        <section>
          <PieceField
            pieces={pieces}
            label="Jugement à examiner"
            required
            value={decision}
            change={(v) => {
              setDecision(v);
              resetRuling();
            }}
          />
          <PassageField
            piece={judgment}
            source={ruling}
            onChange={chooseRuling}
          />
          {judgment &&
            !ruling &&
            (candidates.length ? (
              <div
                className="ca-scroll"
                aria-label="Passages possibles du dispositif"
              >
                <small>
                  Dispositif possible · au plus douze suggestions parmi les 3
                  000 premiers extraits. Vérifiez aussi les lignes et pages
                  suivantes.
                </small>
                {candidates.map(({ source }) => (
                  <button
                    type="button"
                    className="text-button legal-candidate"
                    key={source.page + ":" + source.offset}
                    onClick={() => chooseRuling(source)}
                  >
                    {passageUnit(judgment, source.page)} · {source.quote}
                  </button>
                ))}
              </div>
            ) : (
              <small>
                Aucun dispositif repéré. Sélectionnez le passage dans la pièce.
              </small>
            ))}
          <label>
            Sort de la demande
            <select
              value={outcome}
              onChange={(e) => {
                const next = e.target.value as Outcome;
                if (next === "Non retrouvée") resetRuling();
                setOutcome(next);
                setVerified(false);
              }}
            >
              {outcomes.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          {outcome === "Non retrouvée" ? (
            <small>
              Aucun chef correspondant repéré. Vérifiez une éventuelle omission
              de statuer. Cette demande reste en attente.
            </small>
          ) : (
            <label>
              Nature de la demande
              <select
                value={nature}
                onChange={(e) => {
                  setNature(e.target.value as Nature);
                  setVerified(false);
                }}
              >
                {natures.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {accepted && monetary && (
            <label>
              Montant accordé en euros
              <input
                inputMode="decimal"
                required
                value={awarded}
                placeholder="Si chiffré"
                onChange={(e) => {
                  setAwarded(e.target.value);
                  setVerified(false);
                }}
              />
            </label>
          )}
          {nature === "Somme périodique" && (
            <p role="alert">
              Conservez « À vérifier ». Les échéances périodiques demandent un
              calcul séparé.
            </p>
          )}
          {ruling && partialAward(ruling.quote) ? (
            <small>
              Rejet du surplus repéré. Vérifiez si la demande est partiellement
              accueillie.
            </small>
          ) : (
            ruling &&
            deniesAward(ruling.quote) && (
              <small>
                Rejet ou négation possible. Isolez le chef correspondant à la
                demande.
              </small>
            )
          )}
        </section>
      </div>
      {pending ? (
        <small>
          Cette ligne reste hors du courrier, de la mémoire et du suivi
          d’exécution.
        </small>
      ) : (
        <label className="legal-choice">
          <input
            type="checkbox"
            required
            checked={verified}
            onChange={(e) => setVerified(e.target.checked)}
          />
          J’ai vérifié la prétention et le dispositif dans les originaux, le
          sens de la décision, les parties, les montants et leur unité.
        </label>
      )}
      <label>
        Motifs et points à vérifier · usage interne
        <textarea
          rows={3}
          value={note}
          maxLength={2000}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="ca-row">
        <button className="primary" disabled={context.busy}>
          Enregistrer le rapprochement
        </button>
        <button
          type="button"
          className="secondary"
          disabled={context.busy}
          onClick={done}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}

function Execute({
  context,
  row,
  onSave,
}: Pick<Props, "onSave"> & { context: LegalContext; row: DecisionLine }) {
  const [debtor, setDebtor] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [checked, setChecked] = useState(false);
  return (
    <details>
      <summary>Suivre en exécution</summary>
      <form
        className="ca-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void context.run(async () => {
            const result = await api<{
              state: ReviewState;
              litigation: LitigationState;
            }>(context.path, {
              action: "execute",
              id: row.id,
              revision: row.revision,
              debtor,
              beneficiary,
              checked,
            });
            context.setState(result.state);
            onSave(result.litigation);
          }, "Obligation reliée au suivi d’exécution.");
        }}
      >
        <p>
          {row.awarded
            ? "Somme à verser · " + formatFee(row.awarded)
            : "Obligation de faire"}{" "}
          · {row.title}
        </p>
        <div className="ca-row">
          <label>
            Débiteur de la décision
            <input
              required
              maxLength={400}
              value={debtor}
              onChange={(e) => {
                setDebtor(e.target.value);
                setChecked(false);
              }}
            />
          </label>
          <label>
            Bénéficiaire de la décision
            <input
              required
              maxLength={400}
              value={beneficiary}
              onChange={(e) => {
                setBeneficiary(e.target.value);
                setChecked(false);
              }}
            />
          </label>
        </div>
        <small>
          Cette confirmation fige le rapprochement. Toute correction de
          l’obligation se fera dans le suivi ci-dessous.
        </small>
        <label className="legal-choice">
          <input
            required
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          J’ai contrôlé les parties et l’obligation. Ce suivi est interne. Avant
          tout acte, vérifier séparément la force exécutoire, la notification et
          les délais de recours.
        </label>
        <div>
          <button className="secondary" disabled={context.busy}>
            Confirmer le suivi d’exécution
          </button>
        </div>
      </form>
    </details>
  );
}
function Letter({
  lines,
  context,
  onDraft,
}: {
  lines: DecisionLine[];
  context: LegalContext;
  onDraft: Props["onDraft"];
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [preview, setPreview] = useState("");
  const request = () =>
    api<{ text: string }>(context.path, {
      action: "letter",
      lines: lines
        .filter((line) => chosen.includes(line.id))
        .map(({ id, revision }) => ({ id, revision })),
    });
  return (
    <details>
      <summary>Préparer le courrier au client</summary>
      <small>
        Choisissez les demandes confirmées à expliquer. Les extraits et les
        notes internes sont exclus du courrier. Vérifiez que chaque intitulé
        peut être communiqué au client, notamment s’il reprend un point interne.
      </small>
      {lines.map((row) => (
        <label key={row.id} className="legal-choice">
          <input
            type="checkbox"
            disabled={context.busy}
            checked={chosen.includes(row.id)}
            onChange={(e) => {
              setChosen(
                e.target.checked
                  ? [...chosen, row.id]
                  : chosen.filter((id) => id !== row.id),
              );
              setPreview("");
            }}
          />
          {row.title} · {row.side} · {row.outcome}
        </label>
      ))}
      <button
        className="secondary"
        disabled={!chosen.length || context.busy}
        onClick={() =>
          void context.run(async () => {
            setPreview((await request()).text);
          })
        }
      >
        Prévisualiser le courrier
      </button>
      {preview && (
        <div className="ca-source">
          <p className="legal-letter">{preview}</p>
          <small>
            Complétez la date de la décision, les suites, les délais vérifiés et
            les coordonnées dans Word. Aucun envoi automatique.
          </small>
          <div>
            <button
              className="primary"
              disabled={context.busy}
              onClick={() =>
                void context.run(async () => {
                  const { text } = await request();
                  if (text !== preview)
                    throw new Error(
                      "Le courrier a changé. Relisez le nouvel aperçu.",
                    );
                  await onDraft(text, "Courrier client · Résultat du jugement");
                })
              }
            >
              Créer le courrier Word
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
export default function Judgment({
  matterId,
  pieces,
  state,
  onOpen,
  onDraft,
  readOnly,
  onSave,
}: Props) {
  const context = useLegalReview(matterId);
  const [edit, setEdit] = useState<DecisionLine | "new">();
  const lines = context.state?.lines ?? [];
  const [filter, setFilter] = useState("");
  const judgmentId = (l: DecisionLine) => l.judgmentId ?? l.ruling?.pieceId;
  const judgmentIds = [...new Set(lines.map(judgmentId))];
  const shown = lines.filter((l) => !filter || judgmentId(l) === filter);
  const obligations = new Map(state.obligations.map((o) => [o.id, o]));
  const consistent = (l: DecisionLine) =>
    !l.obligationId || executionMatches(l, obligations.get(l.obligationId));
  const confirmed = shown.filter(
    (l) =>
      confirmedLine(l) &&
      consistent(l) &&
      located(pieces, l.request) &&
      located(pieces, l.ruling),
  );
  function cite(s: PiecePassage) {
    const p = located(pieces, s);
    return (
      <div className="ca-source">
        <q>{s.quote}</q>
        {p ? (
          <button className="text-button" onClick={() => onOpen(p, s)}>
            {p.label || p.name} · {passageUnit(p, s.page)}
          </button>
        ) : (
          <small>Source modifiée ou indisponible</small>
        )}
      </div>
    );
  }
  return (
    <details className="case-analysis legal-panel">
      <summary>
        Analyser un jugement · {lines.length} demande
        {lines.length > 1 ? "s" : ""}
      </summary>
      <div className="ca-stack">
        <p>
          Pour chaque partie, rapprochez la demande du passage exact du
          dispositif. Après relecture, créez le suivi d’exécution sans ressaisir
          le montant.
        </p>
        <div className="ca-row">
          {!readOnly && !edit && (
            <button
              className="secondary"
              disabled={context.busy || !pieces.length}
              onClick={() => {
                context.reset();
                setEdit("new");
              }}
            >
              Ajouter une demande
            </button>
          )}
          {!edit && (
            <button
              className="text-button"
              disabled={context.busy}
              onClick={() =>
                void context.run(async () => {
                  const [litigation] = await Promise.all([
                    api<LitigationState>(
                      "/matters/" + matterId + "/litigation",
                    ),
                    context.reload(),
                  ]);
                  onSave(litigation);
                })
              }
            >
              Actualiser les rapprochements
            </button>
          )}
          {judgmentIds.length > 1 && (
            <label>
              Filtrer les jugements
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">Tous les jugements</option>
                {judgmentIds.map((id, i) => (
                  <option key={id} value={id}>
                    {pieces.find((p) => p.id === id)?.name ??
                      "Jugement indisponible " + (i + 1)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!pieces.length && (
          <small>
            Importez les écritures et le jugement dans les pièces du dossier.
          </small>
        )}
        {!readOnly && edit && (
          <Form
            context={context}
            pieces={pieces}
            state={state}
            row={edit === "new" ? undefined : edit}
            done={() => {
              setEdit(undefined);
              setFilter("");
            }}
          />
        )}
        {!edit &&
          !readOnly &&
          confirmed.length > 0 &&
          (judgmentIds.length > 1 && !filter ? (
            <small>
              Choisissez un jugement pour préparer le courrier au client.
            </small>
          ) : (
            <Letter
              key={JSON.stringify(confirmed.map((l) => [l.id, l.revision]))}
              lines={confirmed}
              context={context}
              onDraft={onDraft}
            />
          ))}
        {context.error && <p role="alert">{context.error}</p>}
        {context.notice && <p role="status">{context.notice}</p>}
        {!edit && shown.length > 0 && (
          <div>
            <small>
              {shown.length} rapprochement(s) ·{" "}
              {shown.filter((l) => !confirmedLine(l)).length} à vérifier. Les
              résultats confirmés sont disponibles dans Analyse → Jurisprudence
              du cabinet.
            </small>
            {shown.map((row) => {
              const linked = row.obligationId
                ? obligations.get(row.obligationId)
                : undefined;
              const published = context.state?.published[row.id];
              const available =
                row.ruling &&
                located(pieces, row.request) &&
                located(pieces, row.ruling);
              return (
                <article className="ca-item" key={row.id}>
                  <div className="ca-row">
                    <h3>{row.title}</h3>
                    <span>
                      {row.side} · {row.outcome} ·{" "}
                      {row.nature ?? "À requalifier"}
                    </span>
                  </div>
                  <div className="ca-columns">
                    <div>
                      <strong>Demande · {showAmount(row.asked)}</strong>
                      {cite(row.request)}
                    </div>
                    <div>
                      <strong>
                        Dispositif
                        {row.awarded ? " · " + showAmount(row.awarded) : ""}
                      </strong>
                      {row.ruling ? (
                        cite(row.ruling)
                      ) : (
                        <p>
                          Aucun dispositif associé. Vérification en attente.
                        </p>
                      )}
                    </div>
                  </div>
                  {row.asked && row.awarded && (
                    <p>Écart · {formatFee(row.asked - row.awarded)}</p>
                  )}
                  {row.note && <p>{row.note}</p>}
                  {published && (
                    <small>
                      Fiche publiée dans la jurisprudence du cabinet.
                    </small>
                  )}
                  {row.obligationId ? (
                    <>
                      {linked && (
                        <small>
                          Suivi en exécution · {linked.title} ·{" "}
                          {showAmount(linked.cents)}
                        </small>
                      )}
                      {!consistent(row) && (
                        <p role="alert">
                          Demande exclue du courrier au client.{" "}
                          {linked
                            ? "Vérifiez le montant, le passage, les parties et l’intitulé par rapport au jugement. Si nécessaire, choisissez « Modifier l’obligation » dans le suivi ci-dessous."
                            : "Obligation introuvable. Actualisez les rapprochements et vérifiez le suivi d’exécution."}
                        </p>
                      )}
                    </>
                  ) : (
                    !readOnly && (
                      <>
                        {!published && (
                          <button
                            className="text-button"
                            disabled={context.busy}
                            onClick={() => {
                              context.reset();
                              setEdit(row);
                            }}
                          >
                            Corriger le rapprochement
                          </button>
                        )}
                        {available && canTrack(row) && (
                          <Execute
                            context={context}
                            row={row}
                            onSave={onSave}
                          />
                        )}
                      </>
                    )
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </details>
  );
}
