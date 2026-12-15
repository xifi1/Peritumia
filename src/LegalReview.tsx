import { useState } from "react";
import type { Piece, Matter } from "./types";
import { api } from "./api";
import type { PiecePassage } from "../shared/matter-notes";
import { located } from "../shared/case-analysis";
import {
  resolutions,
  passageUnit,
  type Communication,
  type Report,
  type Resolution,
} from "../shared/legal-review";
import { useLegalReview, type LegalContext } from "./useLegalReview";
import type { MatterSection } from "./MatterWorkspace";
import JudgmentMemory from "./JudgmentMemory";
import { PassageField, PieceField } from "./LitigationForms";
import "./legal-review.css";

export const reviewTabs = [
  "Impact d’une pièce",
  "Contrôle contradictoire",
  "Jurisprudence du cabinet",
] as const;
type Props = {
  tab: (typeof reviewTabs)[number];
  matter: Matter;
  pieces: Piece[];
  readOnly: boolean;
  onOpen: (p: Piece, page?: number, source?: PiecePassage) => void;
  onSection: (section: MatterSection) => void;
  onDraft: (
    text: string,
    title: string,
    internalOnly?: boolean,
  ) => Promise<boolean>;
};
type Finding = Report["findings"][number];
const date = (value: string) => new Date(value).toLocaleString("fr-FR");
function FindingReview({
  finding,
  pieces,
  save,
  busy,
}: {
  finding: Finding;
  pieces: Piece[];
  busy: boolean;
  save: (
    status: Resolution["status"],
    note: string,
    reserve: boolean,
    communication?: Communication,
  ) => void;
}) {
  const [status, setStatus] = useState<Resolution["status"]>(
    finding.review?.status ?? resolutions[0],
  );
  const [note, setNote] = useState(finding.review?.note ?? "");
  const [reserve, addReserve] = useState(false);
  const proofs = finding.review?.communication;
  const [recipient, to] = useState(proofs?.recipient ?? "");
  const [sent, when] = useState(proofs?.sent ?? "");
  const [documents, select] = useState({
    register: {
      id: proofs?.register.pieceId ?? "",
      source: proofs?.register ?? null,
    },
    proof: { id: proofs?.proof.pieceId ?? "", source: proofs?.proof ?? null },
  });
  const verifying = finding.kind === "Communication" && status === "Vérifié";
  const { register, proof } = documents;
  return (
    <details>
      <summary>
        {finding.review ? "Modifier la relecture" : "Consigner ma relecture"}
      </summary>
      <form
        className="ca-stack"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            status,
            note,
            reserve,
            verifying && register.source && proof.source
              ? {
                  recipient,
                  sent,
                  register: register.source,
                  proof: proof.source,
                }
              : undefined,
          );
        }}
      >
        <div className="ca-row">
          <label>
            Suite retenue
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
            >
              {resolutions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Justification ou correction
            <textarea
              required
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </label>
        </div>
        {verifying && (
          <>
            <div className="ca-row">
              <label>
                Destinataires vérifiés
                <input
                  required
                  maxLength={400}
                  value={recipient}
                  onChange={(e) => to(e.target.value)}
                />
              </label>
              <label>
                Date de communication
                <input
                  required
                  type="date"
                  value={sent}
                  onChange={(e) => when(e.target.value)}
                />
              </label>
            </div>
            <div className="ca-columns">
              {(["register", "proof"] as const).map((key) => (
                <div key={key}>
                  <PieceField
                    pieces={pieces.filter((p) => p.id !== finding.citedId)}
                    label={
                      key === "register"
                        ? "Bordereau avec le numéro de la pièce"
                        : "Justificatif de transmission"
                    }
                    required
                    value={documents[key].id}
                    change={(id) =>
                      select({ ...documents, [key]: { id, source: null } })
                    }
                  />
                  <PassageField
                    piece={pieces.find((p) => p.id === documents[key].id)}
                    source={documents[key].source}
                    onChange={(source) =>
                      select({
                        ...documents,
                        [key]: { id: source.pieceId, source },
                      })
                    }
                  />
                </div>
              ))}
            </div>
            <small>
              Comparez les références et la version transmise. Un projet de
              bordereau ou un fichier ZIP seul ne prouve pas la communication.
            </small>
          </>
        )}
        {!finding.review?.reserve && (
          <label className="ca-choice">
            <input
              type="checkbox"
              checked={reserve}
              onChange={(e) => addReserve(e.target.checked)}
            />
            Créer aussi une réserve dans la chronologie, reliée{" "}
            {finding.version
              ? "à cette version Word"
              : "au passage de la pièce"}
          </label>
        )}
        <div>
          <button
            className="secondary"
            disabled={
              busy ||
              !note.trim() ||
              (verifying && (!register.source || !proof.source))
            }
          >
            Enregistrer la relecture
          </button>
        </div>
      </form>
    </details>
  );
}
function ReportPanel({
  context,
  tab,
  pieces,
  onOpen,
  onSection,
  onDraft,
  readOnly,
}: Props & { context: LegalContext }) {
  const impact = tab === "Impact d’une pièce";
  const docs = context.state!.drafts;
  const [selection, choose] = useState("");
  const [report, setReport] = useState<Report>();
  const [filter, setFilter] = useState("");
  const [pending, setPending] = useState(false);
  const recent = [...pieces].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const selected = selection || (impact ? recent[0]?.id : docs[0]?.id);
  const target = impact
    ? { kind: "impact", pieceId: selected }
    : { kind: "challenge", versionId: selected };
  const { run, busy, error, notice, path } = context;
  const pendingItem = (f: Finding) =>
    !f.review ||
    f.review.status === "À examiner" ||
    f.review.status === "À corriger";
  const findings =
    report?.findings.filter(
      (f) => (!filter || f.kind === filter) && (!pending || pendingItem(f)),
    ) ?? [];
  function source(s: PiecePassage) {
    const piece = located(pieces, s);
    return (
      <div className="ca-source">
        <q>{s.quote}</q>
        {piece ? (
          <button
            className="text-button"
            onClick={() => onOpen(piece, s.page, s)}
          >
            {piece.opponentNumber
              ? "Pièce adverse n° " + piece.opponentNumber + " · "
              : piece.number
                ? "Pièce n° " + piece.number + " · "
                : ""}
            {piece.label || piece.name} · {passageUnit(piece, s.page)}
          </button>
        ) : (
          <small>Source indisponible ou modifiée</small>
        )}
      </div>
    );
  }
  async function generate() {
    if (!report) return;
    const refreshed = await api<Report>(path + "/report", target);
    if (JSON.stringify(refreshed) !== JSON.stringify(report)) {
      setReport(refreshed);
      throw new Error(
        "Le dossier a changé. Relisez le rapport actualisé avant de créer la note.",
      );
    }
    const escape = (s: string) =>
      s.replace(/[\n\r]+/g, " ").replace(/[\\`*_[\]<>#!|~]/g, "\\$&");
    const rows = findings
      .filter((f) => f.review)
      .map((f) =>
        [
          "## " + escape(f.kind + " · " + f.title),
          ...(f.comparedText
            ? ["Élément du dossier · " + escape(f.comparedText)]
            : []),
          escape(f.target),
          ...[f.source, f.related].flatMap((s) => {
            if (!s) return [];
            const p = located(pieces, s);
            if (!p)
              throw new Error(
                "Une source n’est plus disponible. Relancez le contrôle.",
              );
            return [
              escape(
                (p.label || p.name) +
                  " · " +
                  passageUnit(p, s.page) +
                  " · " +
                  s.quote,
              ),
            ];
          }),
          escape(
            f.review!.communication
              ? "Communication vérifiée par le relecteur le " +
                  f.review!.at.slice(0, 10)
              : f.reasons.join(" · "),
          ),
          escape(f.review!.status + " · " + f.review!.note),
        ].join("\n\n"),
      );
    const heading = report.version
      ? report.version.title + " · version " + report.version.number
      : recent.find((p) => p.id === selected)?.name;
    const text = [
      "# Note interne de relecture",
      escape(heading ?? ""),
      ...rows,
    ].join("\n\n");
    if (text.length > 250000)
      throw new Error(
        "Filtrez les relectures pour réduire la taille du projet.",
      );
    await onDraft(text, "Note interne · " + tab, true);
  }
  return (
    <div className="ca-stack">
      <div>
        <h3>{tab}</h3>
        <p>
          {impact
            ? "Confrontez une pièce reçue aux faits, aux réponses aux conclusions et aux dernières versions Word. Les pièces récentes apparaissent en premier."
            : "Choisissez un projet d’écritures enregistré. Recherchez les moyens sans réponse, les faits contestés, les chiffres sans appui et les renvois incertains."}
        </p>
        <small>
          Comparaison locale de mots, dates, montants et renvois. Des
          rapprochements peuvent être erronés ou manquer. Aucune modification du
          projet ni des validations existantes. L’absence de signal ne valide
          aucun fait.
        </small>
        {!impact && (
          <p>
            Cette relecture interne ne prouve ni la communication des pièces ni
            le respect du temps utile. Contrôlez séparément chaque échange.
          </p>
        )}
      </div>
      {selected ? (
        <div className="ca-row">
          <label>
            {impact ? "Pièce reçue" : "Projet d’écritures"}
            <select
              value={selected}
              disabled={busy}
              onChange={(e) => {
                choose(e.target.value);
                setReport(undefined);
                context.reset();
              }}
            >
              {impact
                ? recent.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label || p.name}
                      {p.createdAt ? " · " + date(p.createdAt) : ""}
                    </option>
                  ))
                : docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} · version {d.number}
                    </option>
                  ))}
            </select>
          </label>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setReport(undefined);
                setFilter("");
                setPending(false);
                setReport(await api<Report>(path + "/report", target));
              })
            }
          >
            {busy
              ? "Comparaison…"
              : impact
                ? "Analyser l’impact"
                : "Contrôler le projet"}
          </button>
        </div>
      ) : (
        <p>
          {impact
            ? "Importez une pièce pour démarrer."
            : "Enregistrez un projet Word dans ce dossier pour le contrôler."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {report && (
        <>
          <div>
            <p className="legal-caption">
              {report.findings.filter(pendingItem).length} à examiner sur{" "}
              {report.findings.length}
            </p>
            <small>
              {report.counts.facts} fait(s) · {report.counts.arguments}{" "}
              argument(s) · {report.counts.documents} projet(s) ·{" "}
              {report.counts.passages} extrait(s) de pièces examinés
            </small>
            {report.limited && (
              <p role="alert">
                Analyse partielle. Une limite de documents, de texte ou de
                résultats a été atteinte. Vérifiez le reste manuellement.
              </p>
            )}
            <details>
              <summary>Périmètre du contrôle</summary>
              <small>
                Seules les dernières versions enregistrées sont prises en
                compte. Les versions antérieures et les modifications non
                enregistrées restent hors analyse.
              </small>
              <ul className="ca-scroll">
                {report.scope.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </details>
            {!report.findings.length && (
              <p>
                Aucun point repéré. La relecture des originaux reste nécessaire.
              </p>
            )}
          </div>
          {!!report.findings.length && (
            <div className="ca-row">
              <label>
                Nature du point
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">Tous les points</option>
                  {[...new Set(report.findings.map((f) => f.kind))].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label className="ca-choice">
                <input
                  type="checkbox"
                  checked={pending}
                  onChange={(e) => setPending(e.target.checked)}
                />
                À examiner uniquement
              </label>
              {!readOnly && findings.some((f) => f.review) && (
                <div className="ca-stack">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void run(generate)}
                  >
                    Créer la note interne Word des relectures affichées
                  </button>
                  <small>
                    Contient des extraits et des justifications confidentiels.
                    Toute remise exige une copie revue pour son destinataire.
                  </small>
                </div>
              )}
            </div>
          )}
          {findings.map((f) => (
            <article className="ca-item" key={f.key}>
              <small>
                {f.kind}
                {f.version && " · Word v" + f.version.number} ·{" "}
                {f.review?.status ?? "À examiner"}
              </small>
              <h3>{f.title}</h3>
              <div className="ca-columns">
                <div>
                  {f.comparedText && (
                    <p className="legal-note">
                      <strong>Élément du dossier</strong> · {f.comparedText}
                    </p>
                  )}
                  {f.target && (
                    <p className="legal-note">
                      {f.comparedText && <strong>Projet · </strong>}
                      {f.target}
                    </p>
                  )}
                  {f.related && source(f.related)}
                  <ul className="legal-reasons">
                    {f.reasons
                      .filter(
                        (r) =>
                          !f.review?.communication ||
                          !r.startsWith("Communication à documenter"),
                      )
                      .map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                  </ul>
                </div>
                {f.source && source(f.source)}
              </div>
              {f.alternative && (
                <div>
                  <small>
                    Rapprochement distinct avec une pièce non citée dans ce
                    paragraphe
                  </small>
                  {source(f.alternative)}
                </div>
              )}
              {f.review?.communication && (
                <div>
                  <strong>
                    Communication documentée · {f.review.communication.sent} ·{" "}
                    {f.review.communication.recipient}
                  </strong>
                  <div className="ca-columns">
                    {source(f.review.communication.register)}
                    {source(f.review.communication.proof)}
                  </div>
                </div>
              )}
              <p className="legal-instruction">{f.instruction}</p>
              {f.review && (
                <div className="ca-source">
                  <small>
                    {date(f.review.at)} · {f.review.status}
                  </small>
                  <div className="legal-note">{f.review.note}</div>
                  {f.review.reserve && (
                    <button
                      className="text-button"
                      onClick={() => onSection("suivi")}
                    >
                      Retrouver la réserve dans la chronologie
                    </button>
                  )}
                </div>
              )}
              {!readOnly && (
                <FindingReview
                  key={f.review?.revision ?? 0}
                  finding={f}
                  pieces={pieces}
                  busy={busy}
                  save={(status, note, reserve, communication) =>
                    void run(async () => {
                      setReport(
                        await api<Report>(path, {
                          action: "review",
                          target,
                          key: f.key,
                          revision: f.review?.revision ?? 0,
                          status,
                          note,
                          reserve,
                          communication,
                        }),
                      );
                    }, "Relecture enregistrée.")
                  }
                />
              )}
              <button
                className="text-button"
                onClick={() =>
                  onSection(
                    f.kind === "Fait"
                      ? "suivi"
                      : f.kind === "Argument"
                        ? "conclusions"
                        : f.kind === "Renvoi" || f.kind === "Communication"
                          ? "pieces"
                          : "travaux",
                  )
                }
              >
                {f.kind === "Fait"
                  ? "Voir la chronologie"
                  : f.kind === "Argument"
                    ? "Voir les conclusions adverses"
                    : f.kind === "Renvoi" || f.kind === "Communication"
                      ? "Voir les pièces"
                      : "Voir les travaux du dossier"}
              </button>
            </article>
          ))}
        </>
      )}
    </div>
  );
}
export default function LegalReview(props: Props) {
  const context = useLegalReview(props.matter.id);
  const [refresh, refreshed] = useState(0);
  return (
    <div className="legal-report legal-panel">
      {!context.state ? (
        <>
          {context.error ? (
            <p role="alert">{context.error}</p>
          ) : (
            <p>Chargement…</p>
          )}
        </>
      ) : props.tab === "Jurisprudence du cabinet" ? (
        <JudgmentMemory key={refresh} {...props} context={context} />
      ) : (
        <ReportPanel key={refresh} context={context} {...props} />
      )}
      <button
        className="text-button"
        disabled={context.busy}
        onClick={() =>
          void context.run(async () => {
            await context.reload();
            refreshed((r) => r + 1);
          })
        }
      >
        Actualiser les sources
      </button>
    </div>
  );
}
