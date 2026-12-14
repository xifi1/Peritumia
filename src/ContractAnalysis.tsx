import { useEffect, useRef, useState } from "react";
import { Table } from "@phosphor-icons/react";
import { Modal } from "./components";
import { api } from "./api";
import { SourceReader } from "./ContractObligations";
import type { Matter } from "./types";
import { feeDate } from "../shared/matter-fees";
import { compareTerms, contractCriteria } from "../shared/contract-analysis";
import {
  isRule,
  ruleLabels,
  type ReviewData,
  type ReviewColumn,
} from "../shared/document-review";
import type {
  ContractInterpretation,
  ContractPage,
  ContractTracking,
  ContractSource,
  ContractSuggestion,
} from "../shared/contract-obligations";
import type { SignedContract } from "../shared/signed-contracts";
import "./document-reviews.css";

type Cell = ReturnType<typeof compareTerms>;
const count = (n: number, label: string) =>
  n + " " + label + (n > 1 ? "s" : "");
type Row = {
  contract: SignedContract;
  tracking: ContractTracking;
  cells: Map<string, Cell>;
};
const base = (c: SignedContract) =>
  "/matters/" + c.matterId + "/signed-contracts/" + c.id + "/tracking";
const same = (a: ContractSource, b?: ContractSource | null) =>
  a.page === b?.page &&
  a.documentId === b.documentId &&
  a.offset === b.offset &&
  a.quote === b.quote;
function resolution(row: Row, column: ReviewColumn) {
  const cell = row.cells.get(column.id)!;
  const history =
    row.tracking.interpretations?.filter((i) => i.criterion === column.id) ??
    [];
  const latest = history[0];
  const chosen =
    latest?.source &&
    latest.documents.join(",") ===
      row.tracking.documents.map((d) => d.id).join(",")
      ? cell.hits.find(
          (h) =>
            same(h.source, latest.source) &&
            h.obligation?.status !== "superseded",
        )
      : undefined;
  const stale = !!latest?.source && !chosen;
  const summary = chosen?.value || chosen?.source.quote || cell.summary;
  const position =
    chosen?.position ??
    (cell.uncertain
      ? undefined
      : cell.hits.find((h) => h.obligation?.status !== "superseded")?.position);
  return {
    cell,
    history,
    latest,
    chosen,
    stale,
    summary,
    position,
    alert:
      stale ||
      cell.incomplete ||
      cell.outside ||
      (!chosen && cell.uncertain && (cell.hits.length > 0 || isRule(column))),
  };
}

export default function ContractAnalysis({
  contracts,
  matters,
  readOnly,
  track,
}: {
  contracts: SignedContract[];
  matters: Matter[];
  readOnly: boolean;
  track: (c: SignedContract, proposal: ContractSuggestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>();
  const [columns, setColumns] = useState<ReviewColumn[]>([]);
  const [theme, setTheme] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [issues, setIssues] = useState(false);
  const [selected, setSelected] = useState<{
    contract: SignedContract;
    column: ReviewColumn;
  }>();
  const [source, setSource] = useState<ContractSource>();
  const [result, setResult] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const matter = (c: SignedContract) =>
    matters.find((m) => m.id === c.matterId);
  const canEdit = (c: SignedContract) => !readOnly && !matter(c)?.closedAt;
  const active =
    selected && rows?.find((r) => base(r.contract) === base(selected.contract));
  const detail =
    active && selected ? resolution(active, selected.column) : undefined;
  const document = active?.tracking.documents.find(
    (d) => d.id === source?.documentId,
  );
  function close() {
    controller.current?.abort();
    setOpen(false);
    setSelected(undefined);
    setSource(undefined);
    setRows(undefined);
    setTheme("");
    setBusy("");
    setError("");
    setResult("");
    setIssues(false);
  }
  async function load() {
    const list = contracts.filter((c) => selection.includes(base(c)));
    if (!list.length || busy) return;
    setError("");
    setRows(undefined);
    setSelected(undefined);
    setIssues(false);
    const request = new AbortController();
    controller.current = request;
    const read = <T,>(url: string) =>
      api<T>(url, undefined, "GET", request.signal);
    const failures: string[] = [];
    try {
      setBusy("Lecture des règles de revue…");
      const policy = await read<ReviewData["policy"]>(
        "/matters/" + list[0].matterId + "/reviews/policy",
      );
      const criteria = contractCriteria(policy.rules);
      const data: Row[] = [];
      for (const [index, c] of list.entries()) {
        if (request.signal.aborted) return;
        setBusy(
          "Analyse du contrat " +
            (index + 1) +
            " sur " +
            list.length +
            " · " +
            c.title,
        );
        try {
          const tracking = await read<ContractTracking>(base(c));
          const docs: Parameters<typeof compareTerms>[1] = [];
          for (const document of tracking.documents) {
            const pages = await read<ContractPage[]>(
              base(c) + "/sources/" + document.id + "/pages",
            );
            docs.push({ document, pages });
          }
          const cells = new Map(
            criteria.map((col) => [
              col.id,
              compareTerms(col, docs, tracking.obligations),
            ]),
          );
          data.push({ contract: c, tracking, cells });
        } catch (e) {
          failures.push(c.title + " · " + (e as Error).message);
        }
      }
      if (!request.signal.aborted) {
        if (data.length) {
          setRows(data);
          setColumns(criteria);
        }
        if (failures.length)
          setError("Analyse incomplète. " + failures.join(" · "));
      }
    } catch (e) {
      if (!request.signal.aborted) setError((e as Error).message);
    } finally {
      if (!request.signal.aborted) setBusy("");
    }
  }
  async function choose(next: ContractSource | null) {
    if (!selected || !active || !detail || busy) return;
    setBusy("Enregistrement du choix…");
    setError("");
    setResult("");
    try {
      const saved = await api<ContractInterpretation>(
        base(active.contract) + "/interpretations",
        {
          criterion: selected.column.id,
          documents: active.tracking.documents.map((d) => d.id),
          expected: detail.latest?.revision ?? 0,
          source: next,
        },
      );
      setRows((old) =>
        old?.map((r) =>
          r === active
            ? {
                ...r,
                tracking: {
                  ...r.tracking,
                  interpretations: [
                    saved,
                    ...(r.tracking.interpretations ?? []),
                  ],
                },
              }
            : r,
        ),
      );
      setResult(
        next
          ? "Passage retenu pour cette analyse."
          : "Passage remis à l’étude.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const displayed = columns.some((c) => c.id === theme)
    ? columns.filter((c) => c.id === theme)
    : columns;
  const visible = rows?.filter(
    (r) => !issues || displayed.some((c) => resolution(r, c).alert),
  );
  const counts = visible?.flatMap((r) =>
    displayed.map((c) => resolution(r, c)),
  );
  return (
    <>
      <button
        className="text-button"
        onClick={() => {
          setSelection(contracts.map(base));
          setOpen(true);
        }}
      >
        <Table size={16} /> Comparer les contrats et avenants
      </button>
      {open && source && active && document ? (
        <SourceReader
          key={document.id}
          base={base(active.contract)}
          document={document}
          readOnly={!canEdit(active.contract)}
          initial={source}
          obligations={active.tracking.obligations}
          close={() => setSource(undefined)}
          choose={(p) => {
            close();
            track(active.contract, p);
          }}
        />
      ) : (
        open && (
          <Modal
            wide
            workspace
            title="Contrats et avenants"
            onClose={() => {
              if (!busy || !selected) close();
            }}
          >
            <div className="review-body">
              {error && (
                <p role="alert" className="review-warning">
                  {error}
                </p>
              )}
              {busy && <p role="status">{busy}</p>}
              {!rows && (
                <>
                  <p>
                    Comparez les actes signés et leurs avenants dans les
                    dossiers accessibles. Chaque thème renvoie aux passages
                    relevés. Les règles du cabinet s’ajoutent aux thèmes usuels.
                  </p>
                  <fieldset disabled={!!busy}>
                    <legend>
                      Contrats à comparer · {selection.length} sur{" "}
                      {contracts.length}
                    </legend>
                    <div className="review-pieces">
                      {contracts.map((c) => (
                        <label key={base(c)} className="review-choice">
                          <input
                            type="checkbox"
                            checked={selection.includes(base(c))}
                            onChange={(e) =>
                              setSelection(
                                e.target.checked
                                  ? [...selection, base(c)]
                                  : selection.filter((id) => id !== base(c)),
                              )
                            }
                          />
                          {c.title} · {matter(c)?.title}
                        </label>
                      ))}
                    </div>
                    <div className="review-toolbar">
                      <button
                        className="text-button"
                        onClick={() =>
                          setSelection(
                            selection.length === contracts.length
                              ? []
                              : contracts.map(base),
                          )
                        }
                      >
                        {selection.length === contracts.length
                          ? "Tout désélectionner"
                          : "Tout sélectionner"}
                      </button>
                      <button
                        className="primary"
                        disabled={!selection.length}
                        onClick={() => void load()}
                      >
                        Analyser les actes
                      </button>
                    </div>
                  </fieldset>
                </>
              )}
              {rows && counts && !selected && (
                <>
                  <div className="review-toolbar">
                    <strong>
                      {count(visible?.length ?? 0, "contrat")} ·{" "}
                      {count(
                        counts.filter((c) => c.cell.differs).length,
                        "divergence",
                      )}{" "}
                      ·{" "}
                      {count(
                        counts.filter((c) => c.cell.outside).length,
                        "écart",
                      )}{" "}
                      aux règles
                    </strong>
                    <button
                      className="secondary"
                      onClick={() => {
                        setRows(undefined);
                        setError("");
                      }}
                    >
                      Changer la sélection
                    </button>
                    <button className="secondary" onClick={() => void load()}>
                      Actualiser
                    </button>
                  </div>
                  <p>
                    Ouvrez une cellule pour vérifier les sources. Un avenant
                    plus récent ne remplace pas automatiquement l’acte initial.
                    Les passages retenus sont à revoir après tout nouvel
                    avenant.
                  </p>
                  <div className="review-toolbar">
                    <label>
                      Thème du tableau
                      <select
                        value={theme}
                        onChange={(e) => setTheme(e.target.value)}
                      >
                        <option value="">Tous les thèmes</option>
                        {columns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="review-choice">
                      <input
                        type="checkbox"
                        checked={issues}
                        onChange={(e) => setIssues(e.target.checked)}
                      />
                      Contrats avec écarts ou vérifications en attente
                    </label>
                  </div>
                  {!visible?.length ? (
                    <p>Aucun contrat ne correspond à ce filtre.</p>
                  ) : (
                    <div
                      className="review-scroll"
                      role="region"
                      aria-label="Comparaison des actes"
                      tabIndex={0}
                    >
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Contrat</th>
                            {displayed.map((c) => (
                              <th key={c.id} scope="col">
                                {c.title}
                                {isRule(c) && (
                                  <small>Souhait · {c.preferred}</small>
                                )}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((row) => (
                            <tr key={base(row.contract)}>
                              <th scope="row">
                                {row.contract.title}
                                <small>{matter(row.contract)?.title}</small>
                                <small>
                                  {count(
                                    row.tracking.documents.length - 1,
                                    "avenant",
                                  )}
                                </small>
                              </th>
                              {displayed.map((column) => {
                                const {
                                  cell,
                                  summary,
                                  chosen,
                                  stale,
                                  alert,
                                  position,
                                } = resolution(row, column);
                                return (
                                  <td key={column.id}>
                                    <button
                                      onClick={() => {
                                        setError("");
                                        setResult("");
                                        setSelected({
                                          contract: row.contract,
                                          column,
                                        });
                                      }}
                                    >
                                      <span>
                                        {summary ||
                                          (cell.differs
                                            ? "Valeurs divergentes"
                                            : cell.hits.length
                                              ? "À interpréter"
                                              : "Non repéré")}
                                      </span>
                                      <small
                                        className={
                                          alert
                                            ? "review-alert"
                                            : chosen
                                              ? "review-verified"
                                              : ""
                                        }
                                      >
                                        {stale
                                          ? "Choix à revoir"
                                          : chosen
                                            ? "Passage retenu"
                                            : cell.incomplete
                                              ? "Lecture partielle"
                                              : count(
                                                  cell.hits.length,
                                                  "passage",
                                                )}
                                        {position && isRule(column)
                                          ? " · " + ruleLabels[position]
                                          : cell.outside
                                            ? " · Hors règle"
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
                  )}
                </>
              )}
              {active && detail && selected && (
                <>
                  <div className="review-toolbar">
                    <h3>
                      {active.contract.title} · {selected.column.title}
                    </h3>
                    <button
                      disabled={!!busy}
                      className="text-button"
                      onClick={() => {
                        setSelected(undefined);
                        setError("");
                      }}
                    >
                      Retour au tableau
                    </button>
                  </div>
                  {isRule(selected.column) && (
                    <p>
                      Souhait · {selected.column.preferred}
                      {selected.column.fallback &&
                        " · Repli · " + selected.column.fallback}
                    </p>
                  )}
                  <span>Termes recherchés · {selected.column.terms}</span>
                  {detail.cell.incomplete && (
                    <p className="review-warning">
                      Lecture partielle. Certaines pages sont sans texte ou la
                      limite de 30 passages par thème et par acte a été
                      atteinte. Vérifiez le PDF.
                    </p>
                  )}
                  {detail.stale && (
                    <p className="review-warning">
                      Le choix précédent doit être réexaminé avec les actes
                      actuels.
                    </p>
                  )}
                  {detail.cell.differs && (
                    <p className="review-warning">
                      Les valeurs divergent. Vérifiez le champ et les dates
                      d’effet avant de retenir un passage. Votre choix est
                      partagé dans l’analyse et ne modifie ni les obligations ni
                      les échéances.
                    </p>
                  )}
                  {result && <p role="status">{result}</p>}
                  {active.tracking.documents.map((doc) => {
                    const hits = detail.cell.hits.filter(
                      (h) => h.source.documentId === doc.id,
                    );
                    return (
                      <section className="contract-section" key={doc.id}>
                        <h3>
                          {doc.date
                            ? "Avenant du " + feeDate(doc.date)
                            : "Contrat initial"}{" "}
                          · {doc.name}
                        </h3>
                        {!hits.length && (
                          <p>Aucun passage repéré sur ce thème.</p>
                        )}
                        {hits.map((h) => (
                          <article
                            key={h.source.page + "-" + h.source.offset}
                            className="review-extract"
                          >
                            <strong>
                              Page {h.source.page}
                              {isRule(selected.column)
                                ? " · " + ruleLabels[h.position]
                                : ""}
                              {detail.chosen === h ? " · Passage retenu" : ""}
                            </strong>
                            <blockquote>{h.source.quote}</blockquote>
                            {h.obligation && (
                              <small>
                                Obligation ·{" "}
                                {h.obligation.status === "superseded"
                                  ? "Remplacée par avenant"
                                  : h.obligation.status === "completed"
                                    ? "Exécutée"
                                    : "À exécuter"}
                              </small>
                            )}
                            <div className="review-toolbar">
                              <button
                                disabled={!!busy}
                                className="text-button"
                                onClick={() => setSource(h.source)}
                              >
                                Voir le passage
                              </button>
                              {canEdit(active.contract) && !h.obligation && (
                                <button
                                  disabled={!!busy}
                                  className="secondary"
                                  onClick={() => {
                                    close();
                                    track(active.contract, {
                                      source: h.source,
                                      title: h.source.quote.slice(0, 240),
                                      kind: "obligation",
                                      dueDate: null,
                                    });
                                  }}
                                >
                                  Préparer une obligation
                                </button>
                              )}
                              {canEdit(active.contract) &&
                                h.obligation?.status !== "superseded" && (
                                  <button
                                    className="secondary"
                                    disabled={!!busy}
                                    onClick={() =>
                                      void choose(
                                        detail.chosen === h ? null : h.source,
                                      )
                                    }
                                  >
                                    {detail.chosen === h
                                      ? "Retirer ce choix"
                                      : "Retenir ce passage"}
                                  </button>
                                )}
                            </div>
                          </article>
                        ))}
                      </section>
                    );
                  })}
                  {!!detail.history.length && (
                    <details>
                      <summary>
                        Historique des choix · {detail.history.length}
                      </summary>
                      {detail.history.map((h) => (
                        <div key={h.revision} className="workshop-entry">
                          <strong>
                            {h.author} ·{" "}
                            {new Date(h.at).toLocaleString("fr-FR")}
                          </strong>
                          {h.source ? (
                            <blockquote>{h.source.quote}</blockquote>
                          ) : (
                            <p>Choix retiré.</p>
                          )}
                        </div>
                      ))}
                    </details>
                  )}
                </>
              )}
            </div>
          </Modal>
        )
      )}
    </>
  );
}
