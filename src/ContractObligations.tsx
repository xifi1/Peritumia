import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, FileText, Plus } from "@phosphor-icons/react";
import { Modal } from "./components";
import { api } from "./api";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { downloadBlob } from "./download";
import { feeDate } from "../shared/matter-fees";
import { contractToday, type SignedContract } from "../shared/signed-contracts";
import {
  contractSuggestions,
  obligationKinds,
  type ContractDocument,
  type ContractObligation,
  type ContractPage,
  type ContractSource,
  type ContractSuggestion,
  type ContractTracking,
} from "../shared/contract-obligations";
import "./contract-obligations.css";

export const obligationsChanged = "peritumia-contract-obligations-changed";
export type ContractTarget = {
  contractId: string;
  obligationId?: string;
  onDone?: () => void;
};
const statusLabels = {
  active: "À exécuter",
  completed: "Exécutée",
  superseded: "Remplacée par avenant",
};
type Editing = { proposal: ContractSuggestion; original?: ContractObligation };
const baseFor = (c: SignedContract) =>
  "/matters/" + c.matterId + "/signed-contracts/" + c.id + "/tracking";
const sourceKey = (cid: string, s: ContractSource) =>
  [
    "contract-obligation",
    cid,
    s.documentId,
    s.page,
    s.offset,
    s.quote.length,
  ].join(":");
async function download(path: string, name: string) {
  const res = await fetch("/api" + path, {
    headers: { "x-peritumia-client": "local" },
  });
  if (!res.ok)
    throw new Error((await res.json()).error || "Téléchargement impossible.");
  downloadBlob(await res.blob(), name);
}

export default function ContractObligations({
  contract: c,
  readOnly,
  targetId,
  proposal,
  close,
}: {
  contract: SignedContract;
  readOnly: boolean;
  targetId?: string;
  proposal?: ContractSuggestion;
  close: () => void;
}) {
  const [data, setData] = useState<ContractTracking>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [inspecting, inspect] = useState<{
    id: string;
    source?: ContractSource;
  }>();
  const [editing, edit] = useState<Editing | undefined>(() =>
    proposal && !readOnly ? { proposal } : undefined,
  );
  const [proof, setProof] = useState<ContractObligation>();
  const [amending, amend] = useState(false);
  const [focus, setFocus] = useState(targetId);
  const base = baseFor(c);
  useEffect(() => {
    const request = new AbortController();
    api<ContractTracking>(base, undefined, undefined, request.signal)
      .then((result) => {
        if (!request.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(e.message);
      });
    return () => request.abort();
  }, [base, reload]);
  const refresh = () => {
    edit(undefined);
    setProof(undefined);
    amend(false);
    setReload((n) => n + 1);
    window.dispatchEvent(new Event(obligationsChanged));
  };
  useResumeInput(c.matterId, (key, values) => {
    if (!data || readOnly) return;
    if (key === "contract-amendment:" + c.id) {
      if (!amending) amend(true);
      return amending;
    }
    if (key.startsWith("contract-performance:" + c.id + ":")) {
      const o = data.obligations.find(
        (o) =>
          key === "contract-performance:" + c.id + ":" + o.id &&
          o.status === "active",
      );
      if (o && !proof) setProof(o);
      return Boolean(o && proof?.id === o.id);
    }
    const saved = values as {
      source?: ContractSource;
      title?: string;
      kind?: ContractObligation["kind"];
    } | null;
    const source = saved?.source;
    if (
      source &&
      key === sourceKey(c.id, source) &&
      data.documents.some((d) => d.id === source.documentId)
    ) {
      if (editing) return sourceKey(c.id, editing.proposal.source) === key;
      const original = data.obligations.find(
        (o) => sourceKey(c.id, o.source) === key,
      );
      if (original && original.status !== "active") return;
      edit({
        proposal: {
          source,
          title: saved?.title ?? source.quote.slice(0, 240),
          kind: saved?.kind ?? "obligation",
          dueDate: original?.dueDate ?? null,
        },
        original,
      });
    }
  });
  const focusRow = useRef<HTMLElement | null>(null);
  const trackingBody = useRef<HTMLDivElement>(null);
  const returnControl = useRef<string | null>(null);
  useEffect(() => {
    if (
      !data ||
      inspecting ||
      editing ||
      proof ||
      amending ||
      !returnControl.current
    )
      return;
    const previous = Array.from(
      trackingBody.current?.querySelectorAll<HTMLButtonElement>(
        "[data-return-control]",
      ) ?? [],
    ).find((button) => button.dataset.returnControl === returnControl.current);
    if (previous) {
      previous.focus();
      returnControl.current = null;
    }
  }, [data, inspecting, editing, proof, amending]);
  useEffect(() => {
    if (data && focus) focusRow.current?.focus();
  }, [data, focus]);
  if (data && editing)
    return (
      <ObligationEditor
        contract={c}
        data={data}
        editor={editing}
        close={() => edit(undefined)}
        saved={(id) => {
          setFocus(id);
          refresh();
        }}
      />
    );
  if (data && (amending || proof))
    return (
      <ContractEventForm
        contract={c}
        obligation={proof}
        close={() => {
          setProof(undefined);
          amend(false);
        }}
        saved={refresh}
      />
    );
  if (data && inspecting) {
    const doc = data.documents.find((d) => d.id === inspecting.id);
    if (doc)
      return (
        <SourceReader
          key={doc.id}
          base={base}
          document={doc}
          readOnly={readOnly}
          initial={inspecting.source}
          obligations={data.obligations}
          close={() => inspect(undefined)}
          choose={(proposal) => {
            inspect(undefined);
            edit({ proposal });
          }}
        />
      );
  }
  return (
    <Modal workspace wide title="Exécution du contrat" onClose={close}>
      <div className="piece-form contract-tracking" ref={trackingBody}>
        <p className="contract-context">
          <FileText aria-hidden size={19} />
          {c.title}
        </p>
        {error && (
          <p role="alert">
            {error}{" "}
            <button
              className="text-button"
              onClick={() => setReload((n) => n + 1)}
            >
              Réessayer
            </button>
          </p>
        )}
        {!data && !error && <p role="status">Chargement du suivi…</p>}
        {data && (
          <>
            <section
              className="contract-section"
              aria-label="Acte signé et avenants"
            >
              <div className="contract-section-heading">
                <h3>Acte signé et avenants</h3>
                {!readOnly && (
                  <button
                    className="secondary"
                    data-return-control="amend"
                    onClick={() => {
                      returnControl.current = "amend";
                      amend(true);
                    }}
                  >
                    <Plus size={15} aria-hidden /> Ajouter un avenant
                  </button>
                )}
              </div>
              {data.documents.map((doc) => (
                <div className="contract-document" key={doc.id}>
                  <span>
                    <strong>{doc.name}</strong>
                    <small>
                      {doc.date
                        ? "Avenant signé le " + feeDate(doc.date)
                        : "Contrat signé"}{" "}
                      · {doc.pages} page{doc.pages > 1 ? "s" : ""}
                    </small>
                  </span>
                  <button
                    className="text-button"
                    data-return-control={"doc-" + doc.id}
                    onClick={() => {
                      returnControl.current = "doc-" + doc.id;
                      inspect({ id: doc.id });
                    }}
                  >
                    Examiner les passages <ArrowUpRight aria-hidden size={15} />
                  </button>
                </div>
              ))}
            </section>
            <section
              className="contract-section"
              aria-label="Obligations et livrables"
            >
              <h3>Obligations et livrables</h3>
              {!data.obligations.length && (
                <p>
                  Examinez les passages d’un acte pour valider la première
                  obligation.
                </p>
              )}
              {data.obligations.map((o) => {
                const doc = data.documents.find(
                  (d) => d.id === o.source.documentId,
                );
                const previous = data.obligations.find(
                  (v) => v.id === o.supersedes,
                );
                const next = data.obligations.find(
                  (v) => v.supersedes === o.id,
                );
                const events = data.performances.filter(
                  (v) => v.obligationId === o.id,
                );
                return (
                  <article
                    className="contract-obligation"
                    key={o.id}
                    tabIndex={-1}
                    ref={o.id === focus ? focusRow : undefined}
                  >
                    <header className="contract-obligation-heading">
                      <div>
                        <small>{obligationKinds[o.kind]}</small>
                        <h4>{o.title}</h4>
                      </div>
                      <span className="contract-status">
                        {statusLabels[o.status]}
                      </span>
                    </header>
                    <dl className="contract-terms">
                      <div>
                        <dt>Responsable</dt>
                        <dd>{o.assigneeName}</dd>
                      </div>
                      {o.dueDate && (
                        <div>
                          <dt>Échéance</dt>
                          <dd>
                            <time dateTime={o.dueDate}>
                              {feeDate(o.dueDate)}
                            </time>
                          </dd>
                        </div>
                      )}
                      {o.status === "active" && o.remindOn && (
                        <div>
                          <dt>Rappel à partir du</dt>
                          <dd>
                            <time dateTime={o.remindOn}>
                              {feeDate(o.remindOn)}
                            </time>
                          </dd>
                        </div>
                      )}
                    </dl>
                    {previous && <p>Remplace « {previous.title} ».</p>}
                    {next && <p>Remplacée par « {next.title} ».</p>}
                    <div className="contract-citation">
                      <blockquote>{o.source.quote}</blockquote>
                      <button
                        className="text-button"
                        data-return-control={"source-" + o.id}
                        aria-label={`Ouvrir le passage · ${doc?.name} · page ${o.source.page}`}
                        onClick={() => {
                          returnControl.current = "source-" + o.id;
                          inspect({
                            id: o.source.documentId,
                            source: o.source,
                          });
                        }}
                      >
                        <span>
                          Ouvrir le passage · {doc?.name} · page {o.source.page}
                        </span>
                        <ArrowUpRight aria-hidden size={14} />
                      </button>
                    </div>
                    <div className="contract-actions">
                      {!readOnly && o.status === "active" && (
                        <>
                          <button
                            className="text-button"
                            data-return-control={"edit-" + o.id}
                            onClick={() => {
                              returnControl.current = "edit-" + o.id;
                              edit({ original: o, proposal: o });
                            }}
                          >
                            Modifier le suivi de l’obligation
                          </button>
                          <button
                            className="secondary"
                            data-return-control={"proof-" + o.id}
                            onClick={() => {
                              returnControl.current = "proof-" + o.id;
                              setProof(o);
                            }}
                          >
                            Consigner l’exécution
                          </button>
                        </>
                      )}
                    </div>
                    {events.map((e) => (
                      <div className="contract-event" key={e.id}>
                        <small>
                          {feeDate(e.date)} · {e.author}
                          {e.completed && " · Exécution confirmée"}
                        </small>
                        <p>{e.note}</p>
                        {e.proofName && (
                          <button
                            className="text-button"
                            onClick={() =>
                              void download(
                                base + "/proofs/" + e.id,
                                e.proofName!,
                              ).catch((e) => setError(e.message))
                            }
                          >
                            {e.proofName}
                          </button>
                        )}
                      </div>
                    ))}
                  </article>
                );
              })}
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}

export function SourceReader({
  base,
  document: doc,
  readOnly,
  initial,
  obligations,
  close,
  choose,
}: {
  base: string;
  document: ContractDocument;
  readOnly: boolean;
  initial?: ContractSource;
  obligations: ContractObligation[];
  close: () => void;
  choose: (s: ContractSuggestion) => void;
}) {
  const [pages, setPages] = useState<ContractPage[]>();
  const [number, setNumber] = useState(initial?.page ?? 1);
  const [selection, select] = useState<ContractSource>();
  const [manual, setManual] = useState(false);
  const previewId = useId();
  const manualId = useId();
  const manualField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (manual) manualField.current?.focus();
  }, [manual]);
  const [visual, showVisual] = useState(false);
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const path = base + "/sources/" + doc.id;
  useEffect(() => {
    const ctl = new AbortController();
    setError("");
    api<ContractPage[]>(path + "/pages", undefined, undefined, ctl.signal)
      .then((value) => {
        if (!ctl.signal.aborted) setPages(value);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e.message);
      });
    return () => ctl.abort();
  }, [path, retry]);
  useEffect(() => {
    setImage("");
    if (!visual) return;
    const ctl = new AbortController();
    api<{ image: string }>(
      path + "/preview/" + number,
      undefined,
      undefined,
      ctl.signal,
    )
      .then((v) => {
        if (!ctl.signal.aborted) setImage(v.image);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e.message);
      });
    return () => ctl.abort();
  }, [path, number, visual, retry]);
  const page = pages?.find((p) => p.number === number);
  const suggestions = page ? contractSuggestions(doc.id, page) : [];
  const selected =
    selection ?? (initial?.page === number ? initial : undefined);
  return (
    <Modal workspace wide title="Passages contractuels" onClose={close}>
      <div className="piece-form contract-tracking contract-source">
        <p className="contract-context">
          <FileText aria-hidden size={19} />
          {doc.name}
        </p>
        {error && (
          <p role="alert">
            {error}{" "}
            <button
              className="text-button"
              onClick={() => setRetry((n) => n + 1)}
            >
              Réessayer
            </button>
          </p>
        )}
        {!pages && !error && (
          <p role="status">Extraction locale du texte et des dates…</p>
        )}
        {pages && (
          <>
            <div className="contract-source-tools">
              <label>
                Page de l’acte
                <select
                  value={number}
                  onChange={(e) => {
                    setNumber(Number(e.target.value));
                    select(undefined);
                    setManual(false);
                  }}
                >
                  {pages.map((p) => (
                    <option key={p.number} value={p.number}>
                      Page {p.number}
                      {p.ocr ? " · OCR" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="text-button"
                aria-expanded={visual}
                aria-controls={previewId}
                onClick={() => showVisual(!visual)}
              >
                {visual ? "Masquer la page PDF" : "Voir la page PDF"}
              </button>
              <button
                className="text-button"
                onClick={() =>
                  void download(path + "/file", doc.name).catch((e) =>
                    setError(e.message),
                  )
                }
              >
                Télécharger l’acte original
              </button>
            </div>
            <div id={previewId} hidden={!visual}>
              {visual &&
                (image ? (
                  <img
                    className="contract-page-image"
                    src={"data:image/png;base64," + image}
                    alt={"Page " + number + " de " + doc.name}
                  />
                ) : (
                  !error && <p role="status">Préparation de la page…</p>
                ))}
            </div>
            {page && (
              <>
                <section className="contract-section">
                  <h3>Texte de la page {page.number}</h3>
                  <pre
                    className="contract-page-text"
                    tabIndex={0}
                    role="region"
                    aria-label={"Texte de la page " + page.number}
                  >
                    {selected &&
                    page.text.slice(
                      selected.offset,
                      selected.offset + selected.quote.length,
                    ) === selected.quote ? (
                      <>
                        {page.text.slice(0, selected.offset)}
                        <mark>{selected.quote}</mark>
                        {page.text.slice(
                          selected.offset + selected.quote.length,
                        )}
                      </>
                    ) : (
                      page.text || "Aucun texte extrait de cette page."
                    )}
                  </pre>
                </section>
                {!readOnly && (
                  <>
                    <section className="contract-section">
                      <h3>Propositions à vérifier</h3>
                      {!suggestions.length && (
                        <p>
                          Aucune proposition détectée sur cette page. Vous
                          pouvez sélectionner un passage dans le texte.
                        </p>
                      )}
                      {suggestions.map((p) => {
                        const exists = obligations.some(
                          (o) =>
                            o.source.documentId === doc.id &&
                            o.source.page === number &&
                            o.source.offset === p.source.offset &&
                            o.source.quote === p.source.quote,
                        );
                        return (
                          <div
                            key={p.source.offset}
                            className="contract-proposal"
                          >
                            <small>
                              {obligationKinds[p.kind]}
                              {p.dueDate &&
                                " · Date relevée " + feeDate(p.dueDate)}
                            </small>
                            <blockquote>{p.source.quote}</blockquote>
                            {exists ? (
                              <small>Obligation déjà suivie</small>
                            ) : (
                              <button
                                className="secondary"
                                onClick={() => choose(p)}
                              >
                                Préparer le suivi de ce passage
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </section>
                    <button
                      className="text-button"
                      aria-expanded={manual}
                      aria-controls={manual ? manualId : undefined}
                      onClick={() => {
                        setManual(!manual);
                        select(undefined);
                      }}
                    >
                      Sélectionner un autre passage
                    </button>
                    {manual && (
                      <div id={manualId} className="contract-manual">
                        <label>
                          Texte à sélectionner
                          <textarea
                            ref={manualField}
                            readOnly
                            rows={7}
                            value={page.text}
                            onSelect={(e) => {
                              const {
                                selectionStart: start,
                                selectionEnd: end,
                              } = e.currentTarget;
                              const raw = page.text.slice(start, end);
                              const quote = raw.trim();
                              select(
                                quote && quote.length <= 4000
                                  ? {
                                      documentId: doc.id,
                                      page: number,
                                      offset: start + raw.indexOf(quote),
                                      quote,
                                    }
                                  : undefined,
                              );
                            }}
                          />
                        </label>
                        <small>
                          Sélectionnez jusqu’à 4 000 caractères dans la page.
                        </small>
                        <button
                          className="secondary"
                          disabled={!selection}
                          onClick={() =>
                            selection &&
                            choose({
                              source: selection,
                              kind: "obligation",
                              title: selection.quote.slice(0, 240),
                              dueDate: null,
                            })
                          }
                        >
                          Préparer l’obligation sélectionnée
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
        <button className="text-button contract-back" onClick={close}>
          <ArrowLeft aria-hidden size={16} /> Retour au suivi du contrat
        </button>
      </div>
    </Modal>
  );
}

function ObligationEditor({
  contract: c,
  data,
  editor: { proposal: p, original },
  saved,
  close,
}: {
  contract: SignedContract;
  data: ContractTracking;
  editor: Editing;
  saved: (id: string) => void;
  close: () => void;
}) {
  const [id, setId] = useState<string>(
    () => original?.id ?? crypto.randomUUID(),
  );
  const [title, setTitle] = useState(p.title);
  const [kind, setKind] = useState(p.kind);
  const [assigneeId, assign] = useState(
    original?.assigneeId ?? data.currentUserId,
  );
  const [dueDate, setDate] = useState(p.dueDate ?? "");
  const [days, setDays] = useState(String(original?.reminderDays ?? ""));
  const [replaces, replace] = useState("");
  const [expected, setExpected] = useState(original?.revision ?? 0);
  const [confirmed, confirm] = useState(false);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const draft = useInputDraft(
    sourceKey(c.id, p.source),
    c.matterId,
    {
      id,
      source: p.source,
      title,
      kind,
      assigneeId,
      dueDate,
      days,
      replaces,
      expected,
    },
    (v) => {
      setId(v.id);
      setTitle(v.title);
      setKind(v.kind);
      assign(v.assigneeId);
      setDate(v.dueDate);
      setDays(v.days);
      replace(v.replaces);
      setExpected(v.expected);
      confirm(false);
    },
  );
  const before = data.documents.find((d) => d.id === p.source.documentId)?.date;
  const eligible = data.obligations.filter(
    (o) =>
      !original &&
      before &&
      o.status === "active" &&
      o.source.documentId !== p.source.documentId &&
      (data.documents.find((d) => d.id === o.source.documentId)?.date ?? "") <=
        before,
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !confirmed || !draft.ready) return;
    lock(true);
    fail("");
    try {
      if (!(await draft.flush()))
        throw new Error(
          "Enregistrez le brouillon avant de valider l’obligation.",
        );
      const prior = eligible.find((o) => o.id === replaces);
      const result = await api<ContractObligation>(baseFor(c) + "/validate", {
        id,
        expected,
        confirmed,
        source: p.source,
        title,
        kind,
        assigneeId,
        dueDate: dueDate || null,
        reminderDays: dueDate && days !== "" ? Number(days) : null,
        replaces: prior ? { id: prior.id, revision: prior.revision } : null,
      });
      await draft.clear();
      saved(result.id);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <Modal
      workspace
      wide
      title="Valider une obligation contractuelle"
      onClose={() => !busy && close()}
    >
      <form className="piece-form contract-form" onSubmit={submit}>
        {draft.status}
        <fieldset
          className="workflow-fields"
          disabled={busy || !draft.ready}
          onChange={(e) => {
            if (e.target.getAttribute("name") !== "confirm") confirm(false);
          }}
        >
          <div className="contract-citation">
            <p className="contract-context">
              <FileText aria-hidden size={16} />
              {data.documents.find((d) => d.id === p.source.documentId)?.name ??
                c.title}{" "}
              · page {p.source.page}
            </p>
            <blockquote>{p.source.quote}</blockquote>
          </div>
          <label>
            Intitulé de l’obligation
            <input
              required
              maxLength={240}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="contract-columns">
            <label>
              Nature
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
              >
                {Object.entries(obligationKinds).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Responsable
              <select
                required
                value={assigneeId}
                onChange={(e) => assign(e.target.value)}
              >
                <option value="">Choisir un membre</option>
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="contract-columns">
            <label>
              Date d’échéance
              <input
                type="date"
                min="1000-01-01"
                max="9999-12-31"
                required={kind === "deadline"}
                value={dueDate}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Rappel dans l’application
              <select
                disabled={!dueDate}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              >
                <option value="">Sans rappel</option>
                {[0, 1, 2, 7, 14, 30].map((n) => (
                  <option key={n} value={n}>
                    {n === 0
                      ? "Le jour même"
                      : n + (n === 1 ? " jour avant" : " jours avant")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {eligible.length > 0 && (
            <label>
              Obligation modifiée par cet avenant
              <select
                value={replaces}
                onChange={(e) => replace(e.target.value)}
              >
                <option value="">Obligation supplémentaire</option>
                {eligible.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="delivery-check">
            <input
              type="checkbox"
              name="confirm"
              required
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />
            J’ai vérifié le passage, le responsable, la date et le rappel.
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={!confirmed}>
            Valider l’obligation
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}

function ContractEventForm({
  contract: c,
  obligation: o,
  close,
  saved,
}: {
  contract: SignedContract;
  obligation?: ContractObligation;
  close: () => void;
  saved: () => void;
}) {
  const [id, setId] = useState<string>(() => crypto.randomUUID());
  const [date, setDate] = useState(contractToday);
  const [note, setNote] = useState("");
  const [completed, complete] = useState(false);
  const [file, setFile] = useState<File>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const key = o
    ? "contract-performance:" + c.id + ":" + o.id
    : "contract-amendment:" + c.id;
  const draft = useInputDraft(key, c.matterId, { id, date, note }, (v) => {
    setId(v.id);
    setDate(v.date);
    setNote(v.note);
    complete(false);
  });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !draft.ready) return;
    lock(true);
    fail("");
    try {
      if (!(await draft.flush()))
        throw new Error("Enregistrez la saisie avant de poursuivre.");
      const path =
        baseFor(c) + (o ? "/" + o.id + "/performance" : "/amendments");
      const form = new FormData();
      form.append(
        "meta",
        JSON.stringify(
          o
            ? { id, date, note, completed, expected: o.revision }
            : { id, date },
        ),
      );
      if (file) form.append("file", file);
      const response = await fetch("/api" + path, {
        method: "POST",
        headers: { "x-peritumia-client": "local" },
        body: form,
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).error || "Enregistrement impossible.",
        );
      await draft.clear();
      saved();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <Modal
      workspace
      title={o ? "Consigner l’exécution" : "Ajouter un avenant signé"}
      onClose={() => !busy && close()}
    >
      <form className="piece-form contract-form" onSubmit={submit}>
        {draft.status}
        <fieldset className="workflow-fields" disabled={busy || !draft.ready}>
          <p className="contract-context">
            <FileText size={17} aria-hidden />
            {o?.title ?? c.title}
          </p>
          <label>
            {o ? "Date d’exécution" : "Date de signature de l’avenant"}
            <input
              type="date"
              required
              max={contractToday()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {o && (
            <label>
              Diligence ou livrable réalisé
              <textarea
                required
                maxLength={4000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          <label>
            {o ? "Justificatif PDF (facultatif)" : "Avenant signé (PDF)"}
            <input
              type="file"
              accept=".pdf,application/pdf"
              required={!o}
              onChange={(e) => setFile(e.target.files?.[0])}
            />
          </label>
          {o && (
            <label className="delivery-check">
              <input
                type="checkbox"
                checked={completed}
                onChange={(e) => complete(e.target.checked)}
              />
              Confirmer l’exécution complète et arrêter le rappel.
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary">
            {o ? "Enregistrer l’exécution" : "Enregistrer l’avenant"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
