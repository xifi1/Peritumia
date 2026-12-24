import { useInputDraft, useResumeInput } from "./inputDrafts";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { api } from "./api";
import { focusRow, Modal, useFocusReturn } from "./components";
import { TimePanel } from "./TimeTracking";
import Prebilling from "./Prebilling";
import {
  blankReceipt,
  ReceiptFields,
  ReceiptDetail,
  trialNotice,
} from "./ReceiptFields";
import { dayInParis } from "../shared/prebilling";
import { downloadBlob } from "./download";
import type { Matter } from "./types";
import {
  feeDate,
  feeInCents,
  feeKinds,
  feeLabels,
  formatFee,
  orderedFees,
  totalProvisions,
  type FeeEntry,
  type FeeContent,
  type FeeKind,
  type FeeStatement,
} from "../shared/matter-fees";

type FeeForm = { revision: number } & (
  | { kind: "mission"; scope: string; convention: string; terms: string }
  | {
      kind: "entry";
      existing: boolean;
      entry: FeeEntry;
      amount: string;
      correction?: { reason: string; accounting: string };
    }
);

export default function MatterFees({
  matter,
  readOnly,
}: {
  matter: Matter;
  readOnly: boolean;
}) {
  const [statement, setStatement] = useState<FeeStatement>();
  const [form, setForm] = useState<FeeForm>();
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [reload, setReload] = useState(0);
  const [locked, setLocked] = useState(new Set<string>());
  const heading = useRef<HTMLHeadingElement>(null);
  const missionButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const exportButton = useFocusReturn(exporting);
  const destination = useRef<string>(undefined);
  useLayoutEffect(() => {
    const target = destination.current;
    if (!target || busy || form || !statement) return;
    destination.current = undefined;
    const control =
      target === "mission"
        ? missionButton.current
        : target === "entry"
          ? addButton.current
          : target === "heading"
            ? heading.current
            : document.getElementById("fee-edit-" + target);
    (control ?? addButton.current ?? heading.current)?.focus();
  }, [busy, form, statement]);
  function refresh() {
    destination.current = "heading";
    setStatement(undefined);
    setReload((n) => n + 1);
  }
  const base = "/matters/" + matter.id + "/fees";
  useEffect(() => {
    function reloadFees(event: Event) {
      if ((event as CustomEvent).detail === matter.id) setReload((n) => n + 1);
    }
    window.addEventListener("peritumia-reload-fees", reloadFees);
    return () =>
      window.removeEventListener("peritumia-reload-fees", reloadFees);
  }, [matter.id]);
  useEffect(() => {
    let active = true;
    setError("");
    setConflict(false);
    setStatement(undefined);
    api<FeeStatement>(base)
      .then((data) => {
        if (active) {
          setStatement(data);
          setLocked(new Set(data.lockedEntryIds));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, reload]);

  const feeKey =
    form?.kind === "entry" && form.existing ? form.entry.id : form?.kind;
  const autosave = useInputDraft(
    feeKey && !readOnly ? "fees-" + feeKey : null,
    matter.id,
    { form },
    (saved) => setForm(saved.form),
    { requireLoaded: true },
  );
  const outdated = Boolean(
    form && statement && form.revision !== statement.revision,
  );
  const frozen = form?.kind === "entry" && locked.has(form.entry.id);
  const restricted =
    form?.kind === "entry" &&
    (form.entry.kind === "advance" ||
      statement?.entries.some(
        (row) => row.id === form.entry.id && row.kind === "advance",
      )) &&
    (!statement?.trialReceipts || Boolean(matter.closedAt));
  const reviewOnly = conflict || outdated || frozen || restricted;
  async function open(kind: "mission" | "entry", entry?: FeeEntry) {
    if (busy || readOnly) return;
    setError("");
    setBusy(true);
    try {
      const current = await api<FeeStatement>(base);
      setStatement(current);
      setLocked(new Set(current.lockedEntryIds));
      if (kind === "mission") {
        setForm({
          kind,
          revision: current.revision,
          scope: current.scope,
          terms: current.terms,
          convention: current.convention,
        });
      } else if (entry) {
        const existing = !!statement?.entries.some(
          (row) => row.id === entry.id,
        );
        const updated = current.entries.find((row) => row.id === entry.id);
        const row = updated ?? entry;
        // A colleague can remove the line after this panel was loaded. Keep its
        // personal draft available for consultation without recreating the line.
        if (existing && !updated) setConflict(true);
        setForm({
          kind,
          existing,
          entry: row,
          revision: current.revision,
          amount:
            row.cents === null
              ? ""
              : (row.cents / 100).toFixed(2).replace(".", ","),
        });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function addEntry() {
    void open("entry", {
      id: crypto.randomUUID(),
      kind: "service",
      date: dayInParis(),
      label: "",
      cents: null,
      approval: "",
    });
  }
  useResumeInput(matter.id, (key, values) => {
    if (
      !key.startsWith("fees-") ||
      !statement ||
      busy ||
      readOnly ||
      form ||
      error
    )
      return;
    if (key === "fees-mission") void open("mission");
    else if (key === "fees-entry") addEntry();
    else {
      const row = statement.entries.find((r) => key === "fees-" + r.id);
      if (row) void open("entry", row);
      else {
        const saved = (values as { form?: FeeForm } | null)?.form;
        if (
          saved?.kind === "entry" &&
          saved.existing &&
          key === "fees-" + saved.entry.id
        ) {
          setConflict(true);
          setForm(saved);
        }
      }
    }
  });
  function changeEntry(changes: Partial<FeeEntry>) {
    if (form?.kind === "entry")
      setForm({ ...form, entry: { ...form.entry, ...changes } });
  }
  function close() {
    if (busy) return;
    setForm(undefined);
    setError("");
    if (reviewOnly) refresh();
    else destination.current = feeKey;
  }
  async function save(e: FormEvent, removeEntry = false) {
    e.preventDefault();
    if (
      !form ||
      !statement ||
      busy ||
      reviewOnly ||
      readOnly ||
      !autosave.ready
    )
      return;
    setError("");
    setBusy(true);
    try {
      const {
        revision,
        scope,
        convention,
        terms,
        entries: currentEntries,
      } = statement;
      const old = { scope, convention, terms, entries: currentEntries };
      const originalAdvance =
        form.kind === "entry" &&
        old.entries.some(
          (row) => row.id === form.entry.id && row.kind === "advance",
        );
      if (
        originalAdvance &&
        form.kind === "entry" &&
        (!form.correction?.reason.trim() || !form.correction.accounting.trim())
      )
        throw new Error(
          "Indiquez le motif de correction et sa référence comptable.",
        );
      let content: FeeContent;
      if (form.kind === "mission") {
        content = {
          ...old,
          scope: form.scope,
          terms: form.terms,
          convention: form.convention,
        };
      } else if (removeEntry) {
        content = {
          ...old,
          entries: old.entries.filter((item) => item.id !== form.entry.id),
        };
      } else {
        const cents = feeInCents(form.amount);
        if (form.entry.kind === "advance" && (cents === null || cents <= 0))
          throw new Error("Indiquez le montant de la provision reçue.");
        const entry = {
          ...form.entry,
          receipt:
            form.entry.kind === "advance" ? form.entry.receipt : undefined,
          cents,
          approval: form.entry.kind === "agreed" ? form.entry.approval : "",
        };
        const entries = old.entries.filter((item) => item.id !== entry.id);
        content = { ...old, entries: [...entries, entry] };
      }
      if (!(await autosave.flush()))
        throw new Error("Vérifiez le brouillon avant d’enregistrer le relevé.");
      const draftRevision = autosave.revision();
      const inputDraft =
        autosave.identity && draftRevision !== undefined
          ? {
              ...autosave.identity,
              revision: draftRevision,
              lineId: form.kind === "entry" ? form.entry.id : undefined,
            }
          : undefined;
      const next = await api<FeeStatement>(base, {
        expected: revision,
        content,
        correction: form.kind === "entry" ? form.correction : undefined,
        inputDraft,
      });
      autosave.consumed(inputDraft?.revision);
      setStatement(next);
      setLocked(new Set(next.lockedEntryIds));
      destination.current =
        form.kind === "mission"
          ? "mission"
          : removeEntry
            ? "entry"
            : form.entry.id;
      setForm(undefined);
    } catch (e) {
      setError((e as Error).message);
      setConflict((e as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }
  const meaningful =
    statement &&
    (statement.scope ||
      statement.terms ||
      statement.convention ||
      statement.entries.length > 0);
  return (
    <section
      id="dossier-honoraires"
      className="matter-notebook matter-fees"
      aria-label="Honoraires du dossier"
    >
      <div className="section-heading piece-heading">
        <h2 ref={heading} tabIndex={-1}>
          Honoraires du dossier
        </h2>
        {meaningful && statement?.mayExport && (
          <button
            type="button"
            className="secondary"
            disabled={exporting}
            onClick={async (event) => {
              exportButton.current = event.currentTarget;
              setExporting(true);
              setError("");
              try {
                const response = await fetch("/api" + base + ".docx", {
                  headers: { "x-peritumia-client": "local" },
                });
                if (!response.ok)
                  throw new Error(
                    (await response.json()).error || "Export impossible.",
                  );
                downloadBlob(
                  await response.blob(),
                  "releve-honoraires-" + matter.reference + ".docx",
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setExporting(false);
              }
            }}
          >
            Exporter le relevé Word
          </button>
        )}
      </div>
      {error && !form && (
        <p role="alert" ref={focusRow} tabIndex={-1}>
          {error}{" "}
          <button type="button" className="text-button" onClick={refresh}>
            Actualiser
          </button>
        </p>
      )}
      {!statement && !error && <p role="status">Chargement du relevé…</p>}
      {statement && (
        <>
          {!readOnly && <TimePanel matter={matter} statement={statement} />}
          <p>{trialNotice(statement.trialReceipts)}</p>
          <p>
            Le relevé d’activité ne calcule pas le solde. Remettez séparément le
            compte détaillé établi par le cabinet avant tout règlement
            définitif.
          </p>
          {statement.corrections?.length ? (
            <details>
              <summary>
                Corrections de provisions ({statement.corrections.length})
              </summary>
              {statement.corrections.map((c, i) => (
                <p key={i}>
                  {new Date(c.at).toLocaleString("fr-FR")} · {c.previous.label}{" "}
                  · {formatFee(c.previous.cents ?? 0)} avant correction ·{" "}
                  {c.reason} · Réf. comptable {c.accounting}
                  <ReceiptDetail receipt={c.previous.receipt} />
                </p>
              ))}
            </details>
          ) : null}
          {!meaningful && <p>Aucune mission ni diligence renseignée.</p>}
          {statement.scope && (
            <p>
              <strong>Mission convenue</strong>
              <br />
              {statement.scope}
            </p>
          )}
          {statement.convention && <p>Convention · {statement.convention}</p>}
          {statement.terms && (
            <p>
              <strong>Conditions d’honoraires</strong>
              <br />
              {statement.terms}
            </p>
          )}
          {!readOnly && (
            <div className="matter-work-actions">
              <button
                ref={missionButton}
                className="secondary"
                disabled={busy}
                onClick={() => void open("mission")}
              >
                Renseigner la mission
              </button>
              <button
                ref={addButton}
                className="secondary"
                disabled={busy}
                onClick={addEntry}
              >
                Ajouter une ligne au relevé
              </button>
            </div>
          )}
          <Prebilling
            matterId={matter.id}
            statement={statement}
            readOnly={readOnly || Boolean(matter.closedAt)}
            setLocked={setLocked}
            refresh={refresh}
          />
          {orderedFees(statement.entries).map((item) => (
            <article className="matter-note" key={item.id}>
              <small>
                {feeDate(item.date)} · {feeLabels[item.kind]}
                {locked.has(item.id) && " · Préfacturation validée"}
              </small>
              <h3>{item.label}</h3>
              {item.cents !== null && <span>{formatFee(item.cents)} TTC</span>}
              {item.approval && <p>Accord du client · {item.approval}</p>}
              <ReceiptDetail receipt={item.receipt} />
              {!readOnly &&
                !locked.has(item.id) &&
                (item.kind !== "advance" ||
                  (statement.trialReceipts && !matter.closedAt)) && (
                  <button
                    id={"fee-edit-" + item.id}
                    className="text-button"
                    aria-label={"Modifier " + item.label}
                    disabled={busy}
                    onClick={() => void open("entry", item)}
                  >
                    Modifier
                  </button>
                )}
            </article>
          ))}
          {statement.entries.some((e) => e.kind === "advance") && (
            <p>
              <strong>Total des provisions reçues</strong> ·{" "}
              {formatFee(totalProvisions(statement.entries))} TTC
            </p>
          )}
        </>
      )}
      {form && (
        <Modal
          title={
            form.kind === "mission"
              ? "Mission et conditions d’honoraires"
              : "Ligne du relevé d’honoraires"
          }
          onClose={close}
          closeDisabled={busy}
        >
          <form className="modal-form fee-form" onSubmit={save} inert={busy}>
            {autosave.status}
            {reviewOnly && (
              <p role="alert" ref={focusRow} tabIndex={-1}>
                {frozen
                  ? "Cette ligne figure sur une préfacturation validée."
                  : restricted
                    ? "La saisie de provisions est indisponible pour ce dossier."
                    : "Le relevé a changé depuis le début de la saisie."}{" "}
                Votre brouillon est affiché en lecture seule. Vous pouvez en
                copier les passages à reprendre avant de l’effacer.
              </p>
            )}
            <fieldset
              disabled={busy || !autosave.ready || readOnly || reviewOnly}
              className="workflow-fields"
            >
              {form.kind === "mission" ? (
                <>
                  <label>
                    Mission convenue
                    <textarea
                      readOnly={reviewOnly}
                      maxLength={4000}
                      value={form.scope}
                      onChange={(e) =>
                        setForm({ ...form, scope: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Référence de la convention
                    <input
                      readOnly={reviewOnly}
                      maxLength={400}
                      value={form.convention}
                      onChange={(e) =>
                        setForm({ ...form, convention: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Conditions d’honoraires
                    <textarea
                      readOnly={reviewOnly}
                      maxLength={2000}
                      value={form.terms}
                      onChange={(e) =>
                        setForm({ ...form, terms: e.target.value })
                      }
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Nature de la ligne
                    <select
                      disabled={reviewOnly}
                      value={form.entry.kind}
                      onChange={(e) =>
                        changeEntry({
                          kind: e.target.value as FeeKind,
                          receipt:
                            e.target.value === "advance"
                              ? blankReceipt(matter.client)
                              : undefined,
                        })
                      }
                    >
                      {feeKinds
                        .filter(
                          (k) =>
                            k !== "advance" ||
                            (statement?.trialReceipts && !matter.closedAt) ||
                            form.entry.kind === k,
                        )
                        .map((k) => (
                          <option value={k} key={k}>
                            {feeLabels[k]}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Date de la ligne
                    <input
                      readOnly={reviewOnly}
                      type="date"
                      required
                      max={
                        form.entry.kind === "advance" ? dayInParis() : undefined
                      }
                      value={form.entry.date}
                      onChange={(e) => changeEntry({ date: e.target.value })}
                    />
                  </label>
                  <label>
                    Libellé pour le client
                    <textarea
                      readOnly={reviewOnly}
                      required
                      maxLength={1000}
                      value={form.entry.label}
                      onChange={(e) => changeEntry({ label: e.target.value })}
                    />
                  </label>
                  <label>
                    Montant TTC en euros{" "}
                    {form.entry.kind !== "advance" && "(facultatif)"}
                    <input
                      readOnly={reviewOnly}
                      inputMode="decimal"
                      maxLength={12}
                      required={form.entry.kind === "advance"}
                      value={form.amount}
                      onChange={(e) =>
                        setForm({ ...form, amount: e.target.value })
                      }
                    />
                  </label>
                  {form.entry.kind === "advance" &&
                    (statement?.trialReceipts || form.entry.receipt) && (
                      <ReceiptFields
                        client={matter.client}
                        receipt={
                          form.entry.receipt ?? blankReceipt(matter.client)
                        }
                        change={(receipt) => changeEntry({ receipt })}
                      />
                    )}
                  {statement?.entries.some(
                    (row) => row.id === form.entry.id && row.kind === "advance",
                  ) && (
                    <>
                      <label>
                        Motif de correction
                        <input
                          required
                          maxLength={200}
                          value={form.correction?.reason ?? ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              correction: {
                                reason: e.target.value,
                                accounting: form.correction?.accounting ?? "",
                              },
                            })
                          }
                        />
                      </label>
                      <label>
                        Référence comptable de correction
                        <input
                          required
                          maxLength={200}
                          value={form.correction?.accounting ?? ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              correction: {
                                reason: form.correction?.reason ?? "",
                                accounting: e.target.value,
                              },
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                  {form.entry.kind === "agreed" && (
                    <label>
                      Référence de l’accord du client
                      <input
                        readOnly={reviewOnly}
                        required
                        maxLength={400}
                        placeholder="Courriel du 12 mars, avenant signé…"
                        value={form.entry.approval}
                        onChange={(e) =>
                          changeEntry({ approval: e.target.value })
                        }
                      />
                    </label>
                  )}
                </>
              )}
            </fieldset>
            {error && !reviewOnly && (
              <p role="alert" ref={focusRow} tabIndex={-1}>
                {error}
              </p>
            )}
            <div className="modal-footer">
              {form.kind === "entry" &&
                statement?.entries.some(
                  (item) => item.id === form.entry.id,
                ) && (
                  <button
                    type="button"
                    className="danger-text"
                    disabled={busy || reviewOnly || !autosave.ready || readOnly}
                    onClick={(e) => {
                      if (
                        window.confirm(
                          "Retirer cette ligne du relevé d’honoraires ?",
                        )
                      )
                        void save(e, true);
                    }}
                  >
                    Retirer la ligne
                  </button>
                )}
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={close}
              >
                {reviewOnly ? "Recharger le relevé" : "Annuler"}
              </button>
              <button
                className="primary"
                disabled={
                  busy ||
                  reviewOnly ||
                  !autosave.ready ||
                  readOnly ||
                  !statement
                }
              >
                Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
