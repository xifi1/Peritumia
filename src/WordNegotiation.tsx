import { useState } from "react";
import { Scales } from "@phosphor-icons/react";
import { Modal } from "./components";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import {
  contractCriteria,
  findTerms,
  proposal,
  type ContractHit,
} from "../shared/contract-analysis";
import {
  isRule,
  ruleLabels,
  type ReviewData,
  type ReviewColumn,
} from "../shared/document-review";
import type {
  ParagraphSnapshot,
  Replacement,
} from "../shared/passage-revision";
import { positionLabels, type Clause } from "../shared/clauses";
import type { VersionPreview } from "../shared/source-reviews";
import type { DraftVersion } from "./types";
import "./document-reviews.css";

type Model = {
  version: DraftVersion;
  policy: ReviewData["policy"];
  clauses: Clause[];
  paragraphs: ParagraphSnapshot[];
  groups: { column: ReviewColumn; hits: ContractHit[]; truncated: boolean }[];
};
type Point = {
  id: string;
  rule: string;
  revision: number;
  version: string;
  index: number;
  paragraph: string;
  offset: number;
  before: string;
  after: string;
  rationale: string;
};
const exact = (s: string) => s.replace(/\s+/gu, " ").trim();
export default function WordNegotiation({
  draftId,
  matterId,
  busy,
  dirty,
  read,
  replace,
}: {
  draftId: string;
  matterId: string;
  busy: boolean;
  dirty: boolean;
  read: () => Promise<ParagraphSnapshot[]>;
  replace: (r: Replacement) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [model, setModel] = useState<Model>();
  const [point, setPoint] = useState<Point>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [logged, setLogged] = useState(false);
  const path = "/office/drafts/" + draftId + "/versions";
  const policyPath = "/matters/" + matterId + "/reviews/policy";
  const key = "word-negotiation:" + draftId;
  const draft = useInputDraft(open ? key : null, matterId, { point }, (saved) =>
    setPoint(saved.point),
  );
  useResumeInput(matterId, (requested) => {
    if (requested !== key || busy || working || open) return;
    void scan();
    return true;
  });
  async function scan() {
    setOpen(true);
    setWorking(true);
    setError("");
    setNotice("");
    setLogged(false);
    setModel(undefined);
    try {
      const [paragraphs, policy, clauses, versions] = await Promise.all([
        read(),
        api<Model["policy"]>(policyPath),
        api<Clause[]>("/clauses"),
        api<DraftVersion[]>(path),
      ]);
      if (!Array.isArray(paragraphs) || !versions.length)
        throw new Error(
          "Enregistrez une version du document puis relancez l’analyse.",
        );
      const pages = paragraphs.map((p) => ({ number: p.index, text: p.text }));
      const groups = contractCriteria(policy.rules).map((column) => ({
        column,
        ...findTerms(column, draftId, pages),
      }));
      setModel({ version: versions[0], paragraphs, policy, clauses, groups });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  function prepare(hit: ContractHit, column: ReviewColumn) {
    if (!model) return;
    const { source: s } = hit;
    const p = model.paragraphs.find((p) => p.index === s.page);
    if (!p) return;
    const desired = isRule(column)
      ? proposal(hit, column.preferred)
      : undefined;
    setError("");
    setNotice("");
    setLogged(false);
    setPoint({
      id: crypto.randomUUID(),
      rule: column.id,
      revision: model.policy.revision,
      version: model.version.id,
      index: p.index,
      paragraph: p.text,
      offset: s.offset,
      before: s.quote,
      after: desired || s.quote,
      rationale: "",
    });
  }
  const group = model?.groups.find((g) => g.column.id === point?.rule);
  const hit = group?.hits.find(
    (h) =>
      h.source.page === point?.index &&
      h.source.offset === point?.offset &&
      h.source.quote === point.before,
  );
  const rule = group && isRule(group.column) ? group.column : undefined;
  const variant =
    rule?.clause &&
    model?.clauses.find(
      (c) =>
        c.id === rule.clause?.id &&
        c.revision === rule.clause.revision &&
        c.status === "published",
    );
  const paragraph = model?.paragraphs.find(
    (p) => p.index === point?.index && p.text === point.paragraph,
  );
  const current = !!(
    model &&
    point &&
    paragraph?.key &&
    hit &&
    point.version === model.version.id &&
    point.revision === model.policy.revision
  );
  const locked = working || busy || !draft.ready;
  async function record(action: "track" | "save" | "decline") {
    if (
      !model ||
      !group ||
      !point ||
      !paragraph ||
      !hit ||
      !current ||
      locked ||
      dirty
    )
      return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const [versions, preview, policy] = await Promise.all([
        api<DraftVersion[]>(path),
        api<VersionPreview>(path + "/" + point.version),
        api<Model["policy"]>(policyPath),
      ]);
      if (
        versions[0]?.id !== point.version ||
        policy.revision !== point.revision ||
        !exact(preview.text).includes(exact(point.before))
      )
        throw new Error(
          "La source enregistrée ou les règles ont changé. Conservez votre proposition puis relancez la lecture de Word.",
        );
      const response = point.after.trim();
      if (!logged) {
        const ruleNote = rule
          ? [
              "Règles v" + point.revision,
              ruleLabels[hit.position],
              "Position souhaitée · " + rule.preferred,
              rule.fallback ? "Repli · " + rule.fallback : "",
            ]
              .filter(Boolean)
              .join(" · ")
          : "";
        await api("/drafts/" + draftId + "/negotiations", {
          id: point.id,
          expected: 0,
          content: {
            clause: group.column.title,
            versionId: point.version,
            referenceId: "",
            excerpt: point.before,
            request: point.before,
            response: action === "decline" ? "" : response,
            mandate: [ruleNote, point.rationale.trim()]
              .filter(Boolean)
              .join("\n"),
            decision: "",
            status: action === "decline" ? "withdrawn" : "open",
          },
        });
        setLogged(true);
      }
      if (action === "track")
        await replace({
          ...paragraph,
          offset: point.offset,
          before: point.before,
          after: response,
          track: true,
        });
      await draft.clear();
      setPoint(undefined);
      setLogged(false);
      if (action === "track") setModel(undefined);
      setNotice(
        action === "track"
          ? "Point enregistré. Révision proposée dans Word. Acceptez-la ou refusez-la dans le document."
          : action === "decline"
            ? "Point écarté et conservé dans le tableau de négociation."
            : "Point enregistré dans le tableau de négociation de cette version.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <button
        className="secondary"
        type="button"
        disabled={busy || working}
        onClick={() => void scan()}
      >
        <Scales size={17} /> Négocier les clauses
      </button>
      {open && (
        <Modal
          wide
          title="Négocier les clauses"
          onClose={() => {
            if (!working) {
              setPoint(undefined);
              setOpen(false);
            }
          }}
        >
          <div className="review-body">
            {draft.status}
            {error && (
              <p role="alert" className="review-warning">
                {error}
              </p>
            )}
            {working && <p role="status">Vérification en cours…</p>}
            {notice && <p role="status">{notice}</p>}
            {dirty && (
              <p className="review-warning">
                Le document a changé. Attendez l’enregistrement de la version
                puis relisez Word avant de décider.
              </p>
            )}
            {!point && model && (
              <>
                <div className="review-toolbar">
                  <strong>
                    Version {model.version.number} ·{" "}
                    {model.policy.rules.length
                      ? "Règles du cabinet v" + model.policy.revision
                      : "Repérage par thème"}
                  </strong>
                  <button
                    type="button"
                    className="secondary"
                    disabled={locked}
                    onClick={() => void scan()}
                  >
                    Relire Word
                  </button>
                </div>
                <p>
                  Les expressions et valeurs sont repérées localement. Vérifiez
                  le contexte et les exceptions. Seule votre décision ajoute un
                  point au tableau de négociation.
                </p>
                {!model.policy.rules.length && (
                  <p>
                    Pour comparer les clauses aux positions souhaitées et aux
                    replis du cabinet, publiez des règles dans la revue des
                    pièces.
                  </p>
                )}
                {!model.groups.some((g) => g.hits.length) && (
                  <p>
                    Aucun passage repéré. Consultez le texte et les termes
                    recherchés.
                  </p>
                )}
                {model.groups
                  .filter((g) => g.hits.length || isRule(g.column))
                  .map(({ column, hits, truncated }) => (
                    <details
                      className="review-extract"
                      key={column.id}
                      open={isRule(column)}
                    >
                      <summary>
                        {column.title} ·{" "}
                        {hits.length
                          ? hits.length +
                            " passage" +
                            (hits.length === 1 ? "" : "s")
                          : "Aucun passage repéré"}
                      </summary>
                      {isRule(column) && (
                        <p>
                          Souhait · {column.preferred}
                          {column.fallback && " · Repli · " + column.fallback}
                        </p>
                      )}
                      {hits.map((h) => (
                        <div
                          key={h.source.page + "-" + h.source.offset}
                          className="workshop-entry"
                        >
                          <strong>
                            § {h.source.page + 1}
                            {isRule(column)
                              ? " · " + ruleLabels[h.position]
                              : ""}
                          </strong>
                          <blockquote>{h.source.quote}</blockquote>
                          <button
                            type="button"
                            className="text-button"
                            disabled={locked}
                            onClick={() => prepare(h, column)}
                          >
                            Préparer une réponse
                          </button>
                        </div>
                      ))}
                      {truncated && (
                        <p>
                          30 premiers passages affichés. Vérifiez la suite du
                          document.
                        </p>
                      )}
                    </details>
                  ))}
              </>
            )}
            {!point && !model && !working && (
              <div>
                <button
                  className="secondary"
                  disabled={locked}
                  onClick={() => void scan()}
                >
                  Relire Word
                </button>
              </div>
            )}
            {point && (
              <>
                <div className="review-extract">
                  <strong>
                    {group?.column.title} · § {point.index + 1}
                  </strong>
                  <blockquote>{point.before}</blockquote>
                  {rule && hit && (
                    <p>
                      {ruleLabels[hit.position]} · Souhait · {rule.preferred}
                      {rule.fallback && " · Repli · " + rule.fallback}
                    </p>
                  )}
                  {hit?.ambiguous && (
                    <p>
                      La valeur est ambiguë. Vérifiez la phrase et rédigez une
                      réponse complète.
                    </p>
                  )}
                </div>
                {model && !current && (
                  <p className="review-warning">
                    Le passage, la version ou les règles ont changé. Vous pouvez
                    copier votre réponse avant de recommencer.
                  </p>
                )}
                {logged && (
                  <p role="status">
                    Point enregistré dans le tableau. La révision Word reste à
                    effectuer.
                  </p>
                )}
                {variant && (
                  <details>
                    <summary>
                      Clausier · {variant.title} · v{variant.revision}
                    </summary>
                    <p>
                      {[
                        variant.contract,
                        variant.party,
                        variant.position && positionLabels[variant.position],
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p>{variant.guidance}</p>
                    <blockquote>{variant.body}</blockquote>
                  </details>
                )}
                <div className="matter-work-actions">
                  {rule &&
                    hit &&
                    [
                      ["Souhait", rule.preferred],
                      ["Repli", rule.fallback],
                    ].map(([label, value]) => {
                      const text = proposal(hit, value);
                      return (
                        text && (
                          <button
                            key={label}
                            type="button"
                            className="secondary"
                            disabled={locked || logged || !current}
                            onClick={() => setPoint({ ...point, after: text })}
                          >
                            {label} · {value}
                          </button>
                        )
                      );
                    })}
                  {variant && variant.body.length <= 4000 && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={locked || logged || !current}
                      onClick={() =>
                        setPoint({
                          ...point,
                          after: variant.body.replace(/\s+/g, " "),
                        })
                      }
                    >
                      Utiliser la variante
                    </button>
                  )}
                </div>
                <label>
                  Réponse proposée · phrase complète
                  <textarea
                    rows={4}
                    maxLength={4000}
                    value={point.after}
                    disabled={locked || logged}
                    onChange={(e) =>
                      setPoint({ ...point, after: e.target.value })
                    }
                  />
                </label>
                <label>
                  Motif et marge de négociation · internes
                  <textarea
                    rows={2}
                    maxLength={2500}
                    value={point.rationale}
                    disabled={locked || logged}
                    onChange={(e) =>
                      setPoint({ ...point, rationale: e.target.value })
                    }
                  />
                </label>
                <small>
                  Le tableau reprend le passage sous « Demande reçue ». Vérifiez
                  cette attribution et la réponse avant tout partage. Pour Word,
                  rédigez une seule phrase sans champ à compléter.
                </small>
                <div className="review-toolbar">
                  <button
                    className="text-button"
                    disabled={locked}
                    onClick={async () => {
                      if (
                        !logged &&
                        !confirm(
                          "Abandonner cette réponse et revenir aux passages ?",
                        )
                      )
                        return;
                      await draft.clear();
                      setPoint(undefined);
                      setLogged(false);
                      setError("");
                    }}
                  >
                    Retour aux passages
                  </button>
                  {!logged && (
                    <>
                      <button
                        className="secondary"
                        disabled={locked || !current || dirty}
                        onClick={() => void record("decline")}
                      >
                        Écarter le point
                      </button>
                      <button
                        className="secondary"
                        disabled={
                          locked ||
                          !current ||
                          dirty ||
                          !point.after.trim() ||
                          /[{}]/.test(point.after)
                        }
                        onClick={() => void record("save")}
                      >
                        Ajouter au tableau
                      </button>
                    </>
                  )}
                  <button
                    className="primary"
                    disabled={
                      locked ||
                      !current ||
                      dirty ||
                      !point.after.trim() ||
                      point.after.trim() === point.before ||
                      /[{}\r\n\t]/.test(point.after)
                    }
                    onClick={() => void record("track")}
                  >
                    {logged
                      ? "Réessayer dans Word"
                      : "Enregistrer et proposer dans Word"}
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
