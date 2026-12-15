import { useState, useEffect } from "react";
import type {
  Lesson,
  LessonFields,
  ReviewState,
  ConfirmedLine,
  ReusePolicy,
} from "../shared/legal-review";
import { confirmedLine } from "../shared/legal-review";
import type { Piece, Matter } from "./types";
import PieceViewer from "./PieceViewer";
import type { PiecePassage } from "../shared/matter-notes";
import { located } from "../shared/case-analysis";
import { feeDate } from "../shared/matter-fees";
import type { MatterSection } from "./MatterWorkspace";
import { api } from "./api";
import type { LegalContext } from "./useLegalReview";

const empty: LessonFields = {
  court: "",
  date: "",
  theme: "",
  argument: "",
  reasoning: "",
  lesson: "",
};
type Results = { entries: Lesson[]; more: boolean };
type Props = {
  context: LegalContext;
  pieces: Piece[];
  onSection: (s: MatterSection) => void;
  matter: Matter;
  readOnly: boolean;
};
function Card({ value }: { value: LessonFields }) {
  return (
    <>
      <small>
        {value.court} · {feeDate(value.date)}
      </small>
      <h3>{value.theme}</h3>
      <p className="legal-note">
        <strong>Argument invoqué</strong> · {value.argument}
      </p>
      <p className="legal-note">
        <strong>Motifs retenus</strong> · {value.reasoning}
      </p>
      <p className="legal-note">
        <strong>Enseignement et limites</strong> · {value.lesson}
      </p>
    </>
  );
}
function Policy({ value }: { value?: ReusePolicy }) {
  if (!value) return null;
  return (
    <details>
      <summary>Décision de réutilisation</summary>
      <p>Finalité · {value.purpose}</p>
      <p>Compatibilité avec la collecte initiale · {value.compatibility}</p>
      <p>Base juridique · {value.basis}</p>
      <p>Données sensibles ou pénales · {value.sensitiveBasis}</p>
      <p>
        Destinataires · membres habilités à consulter et exporter ce dossier
      </p>
      <p>Fin de réutilisation · {feeDate(value.expiresOn)}</p>
    </details>
  );
}
function Publish({
  ctx,
  row,
  after,
}: {
  ctx: LegalContext;
  row: ConfirmedLine;
  after: () => Promise<void>;
}) {
  const [values, set] = useState(empty);
  const [mask, masking] = useState("");
  const [preview, show] = useState<LessonFields>();
  const [policy, setPolicy] = useState<ReusePolicy>({
    purpose: "",
    compatibility: "",
    basis: "",
    sensitiveBasis: "",
    expiresOn: "",
  });
  const [reviewedPrivacy, reviewPrivacy] = useState(false);
  const [checked, check] = useState(false);
  const discrepancy = ctx.state!.discrepancies[row.id];
  const policyValid = Object.values(policy).every((s) => s.trim());
  const input = {
    id: row.id,
    revision: row.revision,
    fields: values,
    mask: mask
      .split("\n")
      .map((v) => v.trim())
      .filter(Boolean),
  };
  const bind = (key: keyof LessonFields) => ({
    required: true,
    value: values[key],
    onChange: (event: { target: { value: string } }) => {
      set({ ...values, [key]: event.target.value });
      show(undefined);
      reviewPrivacy(false);
      check(false);
    },
  });
  return (
    <form
      className="ca-stack"
      onSubmit={(e) => {
        e.preventDefault();
        void ctx.run(async () => {
          show(
            await api<LessonFields>(ctx.path, { action: "preview", ...input }),
          );
        });
      }}
    >
      <div className="ca-columns">
        <div className="ca-source">
          <small>Demande · {row.side}</small>
          <q>{row.request.quote}</q>
        </div>
        <div className="ca-source">
          <small>Décision · {row.outcome}</small>
          <q>{row.ruling.quote}</q>
        </div>
      </div>
      <div className="ca-row">
        <label>
          Juridiction
          <input {...bind("court")} maxLength={400} />
        </label>
        <label>
          Date de la décision
          <input {...bind("date")} type="date" />
        </label>
      </div>
      <label>
        Thème du litige
        <input {...bind("theme")} maxLength={400} />
      </label>
      <label>
        Argument invoqué
        <textarea rows={2} {...bind("argument")} maxLength={3000} />
      </label>
      <label>
        Motifs retenus
        <textarea rows={2} {...bind("reasoning")} maxLength={3000} />
      </label>
      <label>
        Enseignement et limites
        <textarea rows={3} {...bind("lesson")} maxLength={3000} />
      </label>
      <label>
        Autres noms ou références à masquer · un par ligne
        <textarea
          rows={2}
          value={mask}
          onChange={(e) => {
            masking(e.target.value);
            show(undefined);
            reviewPrivacy(false);
            check(false);
          }}
        />
      </label>
      <small>
        Le masquage du client et de la référence reste partiel. Privilégiez une
        synthèse abstraite. Vérifiez les variantes des noms, les tiers et les
        recoupements possibles entre faits rares, date et juridiction.
      </small>
      <div>
        <button disabled={ctx.busy} className="secondary">
          Prévisualiser la fiche
        </button>
      </div>
      {preview && (
        <div className="legal-preview">
          <small>
            Aperçu · {row.side} · {row.outcome}
          </small>
          <Card value={preview} />
          <p>
            Cette fiche sera consultable dans la mémoire interne par les membres
            habilités à consulter et exporter le dossier source.
          </p>
          <div className="ca-stack">
            <strong>
              Décision de réutilisation · conservée dans le dossier source
            </strong>
            <small>
              Documentez la finalité, le fondement et la durée sans citer de
              personnes ni recopier les faits. L’accès à un dossier n’autorise
              pas à lui seul cette réutilisation.
            </small>
            {(
              [
                ["purpose", "Finalité de la réutilisation"],
                ["compatibility", "Compatibilité avec la collecte initiale"],
                ["basis", "Base juridique retenue"],
                [
                  "sensitiveBasis",
                  "Données sensibles ou pénales · fondement spécifique ou absence",
                ],
                ["expiresOn", "Fin de réutilisation de la fiche"],
              ] as const
            ).map(([field, label]) => (
              <label key={field}>
                {label}
                <input
                  type={field === "expiresOn" ? "date" : "text"}
                  maxLength={400}
                  value={policy[field]}
                  onChange={(e) => {
                    setPolicy({ ...policy, [field]: e.target.value });
                    reviewPrivacy(false);
                  }}
                />
              </label>
            ))}
            <label className="ca-choice">
              <input
                type="checkbox"
                checked={reviewedPrivacy}
                onChange={(e) => reviewPrivacy(e.target.checked)}
              />
              J’ai vérifié le risque de réidentification, les tiers, les
              destinataires et la justification de cette réutilisation.
            </label>
            {discrepancy && (
              <>
                <p role="alert">
                  Le suivi d’exécution diffère du jugement. Vérifiez le
                  dispositif original, les parties et les montants avant de
                  publier.
                </p>
                <label className="ca-choice">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => check(e.target.checked)}
                  />
                  J’ai revérifié la décision originale et confirmé la fiche
                  malgré cet écart.
                </label>
              </>
            )}
          </div>
          <button
            type="button"
            className="primary"
            disabled={
              ctx.busy ||
              !policyValid ||
              !reviewedPrivacy ||
              (!!discrepancy && !checked)
            }
            onClick={() =>
              void ctx.run(async () => {
                ctx.setState(
                  await api<ReviewState>(ctx.path, {
                    action: "publish",
                    ...input,
                    preview,
                    confirmed: true,
                    reviewedPrivacy,
                    policy,
                    checkedDiscrepancy: checked ? discrepancy : undefined,
                  }),
                );
                await after();
              }, "Fiche validée et publiée dans la mémoire du cabinet.")
            }
          >
            Valider et publier cette fiche
          </button>
        </div>
      )}
    </form>
  );
}
export default function JudgmentMemory({
  context: ctx,
  readOnly,
  pieces,
  onSection,
  matter,
}: Props) {
  const [query, search] = useState("");
  const [evidence, setEvidence] = useState<{
    piece: Piece;
    passage: PiecePassage;
  }>();
  const [results, setResults] = useState<Results>();
  const [error, setError] = useState("");
  const [choice, choose] = useState("");
  const [changed, setChanged] = useState<string[]>([]);
  const state = ctx.state!;
  const candidates = state.lines
    .filter(confirmedLine)
    .filter(
      (l) =>
        !state.published[l.id] &&
        located(pieces, l.request) &&
        located(pieces, l.ruling),
    );
  const selected = candidates.find((l) => l.id === choice);
  const path = ctx.path + "/lessons";
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api<Results>(path, { query: "" }, "POST", signal)
      .then((data) => {
        if (!signal.aborted) setResults(data);
      })
      .catch((e) => {
        if (!signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path]);
  async function load(q: string) {
    setError("");
    setResults(undefined);
    setChanged([]);
    setResults(await api<Results>(path, { query: q }));
  }
  function withdraw(id: string, published: string) {
    if (
      window.confirm(
        "Retirer cette fiche de la mémoire du cabinet ? Le rapprochement du jugement sera conservé.",
      )
    )
      void ctx.run(async () => {
        ctx.setState(
          await api<ReviewState>(ctx.path, {
            action: "withdraw",
            id,
            published,
          }),
        );
        await load(query);
      }, "Fiche retirée de la mémoire du cabinet.");
  }
  return (
    <div className="ca-stack">
      {evidence && (
        <PieceViewer
          piece={evidence.piece}
          initialPage={evidence.passage.page}
          highlight={evidence.passage}
          onClose={() => setEvidence(undefined)}
        />
      )}
      {state.canPublish &&
        !readOnly &&
        state.lines
          .filter(
            (l) =>
              state.published[l.id] &&
              (!confirmedLine(l) ||
                state.suspended.includes(l.id) ||
                !located(pieces, l.request) ||
                !located(pieces, l.ruling)),
          )
          .map((l) => (
            <div className="ca-row" key={l.id}>
              <span>
                {l.title} · Fiche suspendue. Vérifiez les sources, la validation
                et la durée de réutilisation.
              </span>
              <Policy value={state.policies[l.id]} />
              <button
                className="text-button"
                disabled={ctx.busy}
                onClick={() => withdraw(l.id, state.published[l.id])}
              >
                Retirer la fiche suspendue
              </button>
            </div>
          ))}
      <div>
        <h3>Jurisprudence du cabinet</h3>
        <p>
          Retrouvez les arguments, résultats et enseignements validés à partir
          des jugements obtenus. Seules les fiches des dossiers autorisés
          apparaissent. Ces fiches confidentielles peuvent permettre
          d’identifier une personne. Revérifiez les sources avant toute
          réutilisation.
        </p>
        <button className="text-button" onClick={() => onSection("execution")}>
          Analyser un jugement dans le suivi d’exécution
        </button>
      </div>
      {state.canPublish && !readOnly && (
        <details>
          <summary>Préparer une fiche à partir de ce dossier</summary>
          {!candidates.length ? (
            <small>
              Confirmez une demande dans « Analyser un jugement » et vérifiez
              que les deux pièces sont disponibles. Chaque résultat donne lieu à
              une seule fiche.
            </small>
          ) : (
            <div className="ca-stack">
              <label>
                Résultat confirmé
                <select
                  value={choice}
                  disabled={ctx.busy}
                  onChange={(e) => {
                    choose(e.target.value);
                    ctx.reset();
                  }}
                >
                  <option value="">Choisir une demande jugée</option>
                  {candidates.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title} · {l.outcome}
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <Publish
                  key={
                    selected.id +
                    ":" +
                    selected.revision +
                    ":" +
                    state.discrepancies[selected.id]
                  }
                  ctx={ctx}
                  row={selected}
                  after={async () => {
                    choose("");
                    search("");
                    await load("");
                  }}
                />
              )}
            </div>
          )}
        </details>
      )}
      {ctx.error && <p role="alert">{ctx.error}</p>}
      {ctx.notice && <p role="status">{ctx.notice}</p>}
      <form
        className="ca-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ctx.run(() => load(query));
        }}
      >
        <label>
          Rechercher dans les fiches
          <input
            type="search"
            maxLength={150}
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Thème, argument, juridiction, résultat…"
          />
        </label>
        <button className="secondary" disabled={ctx.busy}>
          Rechercher
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {results && !results.entries.length && (
        <p>Aucune fiche validée pour cette recherche.</p>
      )}
      {results?.entries.map((item) => {
        const { matterId, lineId, published } = item;
        return (
          <article className="ca-item" key={item.matterId + ":" + item.lineId}>
            <small>
              {item.side} · {item.outcome} · Validée le{" "}
              {new Date(item.published).toLocaleDateString("fr-FR")} · Fin de
              réutilisation le {feeDate(item.expiresOn)}
            </small>
            {(item.discrepancy || changed.includes(lineId)) && (
              <p role="alert">
                Écart entre le jugement et son suivi d’exécution. Relisez le
                dispositif et vérifiez les parties et montants avant toute
                réutilisation.
              </p>
            )}
            <Card value={item} />
            {matterId === matter.id && (
              <Policy value={state.policies[lineId]} />
            )}
            <div className="ca-row">
              <button
                className="text-button"
                disabled={ctx.busy}
                onClick={() =>
                  void ctx.run(async () => {
                    const source = await api<{
                      piece: Piece;
                      passage: PiecePassage;
                      discrepancy: boolean;
                    }>(ctx.path + "/lesson-source", {
                      matterId,
                      lineId,
                      published,
                    }).catch((error: unknown) => {
                      // A withdrawn lesson or a revoked source must disappear from the current view.
                      setResults(undefined);
                      throw error;
                    });
                    if (source.discrepancy)
                      setChanged((prev) => [...prev, lineId]);
                    setEvidence(source);
                  })
                }
              >
                Relire le dispositif original
                {matterId !== matter.id ? " dans le dossier source" : ""}
              </button>
              {matterId === matter.id && !readOnly && state.canPublish && (
                <button
                  className="text-button"
                  disabled={ctx.busy}
                  onClick={() => withdraw(lineId, published)}
                >
                  Retirer cette fiche
                </button>
              )}
            </div>
          </article>
        );
      })}
      {results?.more && (
        <small>
          Seules les 50 premières fiches sont affichées. Affinez votre
          recherche.
        </small>
      )}
    </div>
  );
}
