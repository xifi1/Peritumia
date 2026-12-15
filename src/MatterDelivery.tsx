import {
  useDraftNavigation,
  useInputDraft,
  useResumeInput,
} from "./inputDrafts";
import { useEffect, useRef, useState } from "react";
import { ClipboardText } from "@phosphor-icons/react";
import { api, uploadForm } from "./api";
import { Modal } from "./components";
import { downloadBlob } from "./download";
import RedactPdf from "./RedactPdf";
import type { Draft, Piece } from "./types";
import TransmissionReview from "./TransmissionReview";
import {
  teleIssues,
  teleName,
  type DeliveryOverview,
  type DeliverySelection,
  type DeliverySource,
  type Handover,
} from "../shared/matter-delivery";
import "./matter-delivery.css";

const headers = { "x-peritumia-client": "local" };
const localDate = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
const frenchDate = (date: string) => date.split("-").reverse().join("/");
async function download(path: string, name: string, data?: unknown) {
  const r = await fetch(
    "/api" + path,
    data
      ? {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify(data),
        }
      : { headers },
  );
  if (!r.ok)
    throw new Error((await r.json()).error || "Téléchargement impossible.");
  downloadBlob(await r.blob(), name);
}

function Preparation({
  matterId,
  base,
  filing,
  sources,
  readOnly,
  onClose,
  reload,
}: {
  matterId: string;
  base: string;
  filing: boolean;
  sources: DeliverySource[];
  readOnly: boolean;
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [items, setItems] = useState<DeliverySelection[]>([]);
  const [editingPdf, setEditingPdf] = useState<DeliverySource>();
  const [review, setReview] = useState(false);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const [recipient, setRecipient] = useState("");
  const [kind, setKind] = useState<"client" | "successor">("client");
  const [date, setDate] = useState(localDate);
  const [paper, setPaper] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [redactionsToReview, setRedactionsToReview] = useState<string[]>([]);
  const autosave = useInputDraft(
    filing ? "delivery-filing" : "delivery-handover",
    matterId,
    { items, recipient, kind, date, paper },
    (saved) => {
      setItems(saved.items);
      setRecipient(saved.recipient);
      setKind(saved.kind);
      setDate(saved.date);
      setPaper(saved.paper);
      setRedactionsToReview(
        saved.items.filter((item) => item.redaction).map((item) => item.id),
      );
    },
  );
  const { request } = useDraftNavigation();
  const [recipientKey, setRecipientKey] = useState<{
    value: string;
    hash: string;
  }>();
  useEffect(() => {
    if (!request?.key.startsWith("redaction:") || !recipient.trim()) return;
    let active = true;
    void crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(recipient.trim()))
      .then((hash) => {
        if (active)
          setRecipientKey({
            value: recipient.trim(),
            hash: btoa(String.fromCharCode(...new Uint8Array(hash))),
          });
      });
    return () => {
      active = false;
    };
  }, [request, recipient]);
  useResumeInput(matterId, (key) => {
    if (
      !key.startsWith("redaction:") ||
      !autosave.ready ||
      filing ||
      readOnly ||
      recipientKey?.value !== recipient.trim()
    )
      return;
    const file = sources.find(
      (file) =>
        file.kind === "piece" &&
        /\.pdf$/i.test(file.name) &&
        key ===
          ["redaction", file.id, file.revision, kind, recipientKey.hash].join(
            ":",
          ),
    );
    if (file && recipient.trim()) {
      setEditingPdf(file);
      return true;
    }
  });
  const paperLines = paper
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const issues = filing
    ? teleIssues(items, sources)
    : items.flatMap((item) =>
        item.redaction &&
        (redactionsToReview.includes(item.id) ||
          item.redaction.recipient !== recipient.trim() ||
          item.redaction.kind !== kind)
          ? [
              "Pièce n° " +
                item.number +
                " · relisez la copie expurgée pour ce destinataire.",
            ]
          : [],
      );
  function change(item: DeliverySelection, patch: Partial<DeliverySelection>) {
    setItems((old) =>
      old.map((i) => (i.id === item.id ? { ...i, ...patch } : i)),
    );
  }
  async function attach(file: DeliverySource, original: File) {
    setBusy(true);
    setError("");
    try {
      await uploadForm(
        "/api" + base + "/pieces/" + file.id + "/original",
        original,
        {},
      );
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reviewFile(file: DeliverySource) {
    setBusy(true);
    setError("");
    try {
      await download(
        base +
          "/files/" +
          file.id +
          "?revision=" +
          encodeURIComponent(file.revision),
        file.exportName || file.name,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !autosave.ready || issues.length > 0) return;
    setBusy(true);
    setError("");
    try {
      if (filing)
        await download(base + "/telerecours", "Depot-Telerecours.zip", {
          items,
        });
      else {
        const handover = await api<Handover>(base + "/handovers", {
          id,
          date,
          kind,
          recipient,
          items,
          paper: paperLines,
        });
        await autosave.clear();
        await reload();
        await download(
          base + "/handovers/" + handover.id + "/archive",
          "Remise-" + date + ".zip",
        );
      }
      if (filing) await autosave.clear();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const visible = sources.filter((f) => !filing || f.kind === "piece");
  if (review)
    return (
      <TransmissionReview
        matterId={matterId}
        sources={sources}
        selection={{
          target: filing ? "court" : kind,
          recipientSet: filing ? undefined : !!recipient.trim(),
          items: items.map(({ id, revision, label, number, redaction }) => ({
            id,
            revision,
            redacted: !!redaction,
            filing: filing ? { number, label } : undefined,
          })),
        }}
        onClose={() => {
          setReview(false);
          requestAnimationFrame(() => reviewButton.current?.focus());
        }}
      />
    );
  if (editingPdf)
    return (
      <RedactPdf
        matterId={matterId}
        base={base}
        file={editingPdf}
        recipient={recipient.trim()}
        kind={kind}
        previous={items.find((item) => item.id === editingPdf.id)?.redaction}
        onClose={() => setEditingPdf(undefined)}
        onAccept={(redaction) => {
          setRedactionsToReview((ids) =>
            ids.filter((id) => id !== editingPdf.id),
          );
          const file = editingPdf;
          const updated = {
            id: file.id,
            number: file.number || 1,
            revision: file.revision,
            label: file.exportLabel || file.label,
            redaction,
          };
          setItems((old) =>
            old.some((item) => item.id === file.id)
              ? old.map((item) => (item.id === file.id ? updated : item))
              : [...old, updated],
          );
          setEditingPdf(undefined);
        }}
      />
    );
  return (
    <Modal
      workspace
      title={
        filing
          ? "Préparer un dépôt Télérecours"
          : "Préparer la remise du dossier"
      }
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="piece-form delivery-form"
        onSubmit={(e) => void submit(e)}
      >
        {autosave.status}
        {request?.key.startsWith("redaction:") && (
          <p>
            Pour reprendre la copie expurgée, vérifiez la version du PDF, le nom
            exact du destinataire et sa qualité.
          </p>
        )}
        {!filing && (
          <div className="delivery-recipient">
            <label>
              Qualité du destinataire
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
              >
                <option value="client">Client</option>
                <option value="successor">Confrère successeur</option>
              </select>
            </label>
            <label>
              Nom du destinataire
              <input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                maxLength={240}
                required
              />
            </label>
            <label>
              Date de remise
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
          </div>
        )}
        {filing && (
          <p>
            Vérifiez les numéros et intitulés des copies. Après téléchargement,
            décompressez le lot et déposez les fichiers sur Télérecours.
          </p>
        )}
        <fieldset disabled={busy} className="delivery-files">
          <legend>{filing ? "Pièces à déposer" : "Fichiers à remettre"}</legend>
          {visible.length > 0 && (
            <p>
              Les pièces internes sont exclues. Vérifiez chaque fichier et ses
              métadonnées avant de le sélectionner. Les DOCX avec commentaires,
              modifications suivies ou texte masqué nécessitent une copie
              nettoyée.
            </p>
          )}
          {!visible.length && (
            <p>
              {filing
                ? "Aucune pièce ouverte à la communication. Vérifiez la fiche de la pièce."
                : "Aucun fichier communicable dans ce dossier."}
            </p>
          )}
          {visible.map((file) => {
            const selected = items.find((i) => i.id === file.id);
            const missing = file.state === "missing" || file.state === "legacy";
            return (
              <div key={file.id} className="delivery-file">
                <label className="delivery-check">
                  <input
                    type="checkbox"
                    checked={!!selected}
                    disabled={!filing && missing}
                    onChange={(e) =>
                      setItems((old) =>
                        e.target.checked
                          ? [
                              ...old,
                              {
                                id: file.id,
                                revision: file.revision,
                                label: file.exportLabel || file.label,
                                number: file.number || 1,
                              },
                            ]
                          : old.filter((i) => i.id !== file.id),
                      )
                    }
                  />
                  <span>
                    {file.opponentNumber
                      ? "Pièce adverse n° " +
                        file.opponentNumber +
                        " (dossier n° " +
                        file.number +
                        ") · "
                      : file.kind === "piece"
                        ? "Pièce n° " + file.number + " · "
                        : "Document Word · "}
                    {file.label}
                    {!filing && file.exportName && !selected?.redaction && (
                      <small>Nom de sortie · {file.exportName}</small>
                    )}
                  </span>
                </label>
                {file.state === "barreau" && (
                  <small>Original conservé avec le message classé.</small>
                )}
                {!missing && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void reviewFile(file)}
                    aria-label={"Vérifier le fichier " + file.label}
                  >
                    Télécharger pour vérification
                  </button>
                )}
                {!filing &&
                  !missing &&
                  file.kind === "piece" &&
                  /\.pdf$/i.test(file.name) && (
                    <div className="delivery-actions">
                      <button
                        type="button"
                        className="text-button"
                        disabled={!recipient.trim()}
                        onClick={() => setEditingPdf(file)}
                      >
                        {selected?.redaction
                          ? "Revoir les zones masquées"
                          : "Préparer une copie expurgée"}
                      </button>
                      {!recipient.trim() && (
                        <small>
                          Indiquez le destinataire pour préparer une copie
                          expurgée.
                        </small>
                      )}
                      {selected?.redaction ? (
                        <>
                          <strong>
                            Copie expurgée sélectionnée pour{" "}
                            {selected.redaction.recipient}.
                          </strong>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() =>
                              change(selected, { redaction: undefined })
                            }
                          >
                            Remettre l’original à la place
                          </button>
                        </>
                      ) : (
                        selected && <small>Original sélectionné.</small>
                      )}
                    </div>
                  )}
                {file.state === "legacy" && (
                  <small>
                    Ancienne pièce sans empreinte. Réimportez son original pour
                    pouvoir le vérifier.
                  </small>
                )}
                {file.state === "missing" &&
                  (readOnly ? (
                    <small>
                      Original à rattacher par un rédacteur du dossier.
                    </small>
                  ) : (
                    <label>
                      Rattacher l’original de {file.label}
                      <input
                        type="file"
                        onChange={(e) => {
                          const input = e.currentTarget,
                            value = input.files?.[0];
                          input.value = "";
                          if (value) void attach(file, value);
                        }}
                      />
                    </label>
                  ))}
                {filing && selected && (
                  <div className="delivery-naming">
                    <label>
                      Numéro de dépôt
                      <input
                        type="number"
                        min={1}
                        max={999999}
                        required
                        value={selected.number || ""}
                        onChange={(e) =>
                          change(selected, { number: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      Intitulé pour le dépôt
                      <input
                        maxLength={512}
                        required
                        value={selected.label}
                        onChange={(e) =>
                          change(selected, { label: e.target.value })
                        }
                      />
                    </label>
                    <small>
                      {
                        teleName(selected.number, selected.label, file.name)
                          .name
                      }
                    </small>
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
        {!filing && (
          <label>
            Originaux papier remis (un par ligne)
            <textarea
              value={paper}
              onChange={(e) => setPaper(e.target.value)}
              rows={3}
              maxLength={40000}
            />
          </label>
        )}
        {issues.length > 0 && (
          <ul aria-label="Points à corriger">
            {issues.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy || !autosave.ready}
            ref={reviewButton}
            onClick={() => setReview(true)}
          >
            <ClipboardText size={17} aria-hidden="true" />
            Contrôler la sélection
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Fermer
          </button>
          <button
            className="primary"
            disabled={
              busy ||
              issues.length > 0 ||
              (!items.length && (filing || !paperLines.length))
            }
          >
            {busy
              ? "Préparation…"
              : filing
                ? "Télécharger le lot Télérecours"
                : "Enregistrer la remise et télécharger"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Receipt({
  matterId,
  base,
  entry,
  onClose,
  onSaved,
}: {
  matterId: string;
  base: string;
  entry: Handover;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [date, setDate] = useState(localDate);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const autosave = useInputDraft(
    "delivery-receipt-" + entry.id,
    matterId,
    { date },
    (saved) => {
      setDate(saved.date);
    },
  );
  return (
    <Modal
      workspace
      title="Rattacher un accusé de réception"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="piece-form delivery-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file || busy) return;
          setBusy(true);
          setError("");
          try {
            await uploadForm(
              "/api" + base + "/handovers/" + entry.id + "/receipt",
              file,
              { date },
            );
            await autosave.clear();
            await onSaved();
            onClose();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {autosave.status}
        <p>
          Remise du {frenchDate(entry.date)} à {entry.recipient}
        </p>
        <label>
          Date de réception
          <input
            type="date"
            required
            min={entry.date}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Fichier de l’accusé
          <input
            type="file"
            required
            onChange={(e) => setFile(e.target.files?.[0])}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button className="primary" disabled={busy || !file}>
            Enregistrer l’accusé
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function MatterDelivery({
  matterId,
  readOnly,
  pieces,
  drafts,
  onDraft,
  onPiece,
}: {
  matterId: string;
  readOnly: boolean;
  pieces: Piece[];
  drafts?: Draft[];
  onDraft?: (draft: Draft) => void;
  onPiece?: (piece: Piece) => void;
}) {
  const base = "/matters/" + matterId + "/delivery";
  const [data, setData] = useState<DeliveryOverview>();
  const [mode, setMode] = useState<"handover" | "filing" | "preflight">();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [receipt, setReceipt] = useState<Handover>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigation = useDraftNavigation();
  useResumeInput(matterId, (key) => {
    if (!data || mode || receipt) return;
    if (key === "delivery-preflight") setMode("preflight");
    else if (key === "delivery-filing") setMode("filing");
    else if (!readOnly && key === "delivery-handover") setMode("handover");
    else if (!readOnly && key.startsWith("delivery-receipt-")) {
      const entry = data.history.find(
        (h) => !h.receipt && key === "delivery-receipt-" + h.id,
      );
      if (!entry) return;
      setReceipt(entry);
    } else if (!readOnly && key.startsWith("redaction:")) {
      setMode("handover");
      return; // Preparation matches the recipient before opening the PDF.
    } else return;
    return true;
  });
  // A new import or a renamed piece refreshes the available originals.
  const signature = JSON.stringify(
    pieces.map((p) => [p.id, p.label, p.number, p.communicationLabel]),
  );
  useEffect(() => {
    let active = true;
    api<DeliveryOverview>(base)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, signature]);
  async function load() {
    setData(await api<DeliveryOverview>(base));
  }
  async function act(work: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function prepare(value: typeof mode, button: HTMLButtonElement) {
    trigger.current = button;
    void act(async () => {
      await load();
      setMode(value);
    });
  }
  function closePreparation() {
    setMode(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <section
      id="dossier-remises"
      className="matter-notebook"
      aria-label="Remises et dépôts"
    >
      <div className="section-heading piece-heading">
        <h2>Remises et dépôts</h2>
        <div className="delivery-actions delivery-start">
          <button
            className="primary"
            disabled={busy}
            onClick={(event) => prepare("preflight", event.currentTarget)}
          >
            <ClipboardText size={17} aria-hidden="true" />
            Revue avant transmission
          </button>
          {!readOnly && (
            <button
              className="secondary"
              disabled={busy}
              onClick={(event) => prepare("handover", event.currentTarget)}
            >
              Préparer la remise
            </button>
          )}
          <button
            className="secondary"
            disabled={busy}
            onClick={(event) => prepare("filing", event.currentTarget)}
          >
            Préparer un dépôt Télérecours
          </button>
        </div>
      </div>
      {data && !data.history.length && (
        <p className="delivery-intro">
          Contrôlez les pièces et les versions Word avant une remise au client,
          à un confrère ou un dépôt en juridiction. Les remises enregistrées et
          leurs accusés de réception apparaîtront ici.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {data?.history.map((entry) => (
        <details key={entry.id} className="delivery-history">
          <summary>
            {frenchDate(entry.date)} · {entry.recipient} ·{" "}
            {entry.kind === "successor" ? "Confrère successeur" : "Client"}
          </summary>
          {entry.files.length > 0 && (
            <>
              <strong>Fichiers remis</strong>
              <ul>
                {entry.files.map((name, i) => (
                  <li key={i}>{name}</li>
                ))}
              </ul>
            </>
          )}
          {entry.paper.length > 0 && (
            <>
              <strong>Originaux papier remis</strong>
              <ul>
                {entry.paper.map((name, i) => (
                  <li key={i}>{name}</li>
                ))}
              </ul>
            </>
          )}
          <div className="delivery-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                void act(() =>
                  download(
                    base + "/handovers/" + entry.id + "/archive",
                    "Remise-" + entry.date + ".zip",
                  ),
                )
              }
            >
              Télécharger la remise
            </button>
            {entry.receipt ? (
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  void act(() =>
                    download(
                      base + "/handovers/" + entry.id + "/receipt",
                      entry.receipt!.name,
                    ),
                  )
                }
              >
                Accusé du {frenchDate(entry.receipt.date)}
              </button>
            ) : (
              !readOnly && (
                <button className="secondary" onClick={() => setReceipt(entry)}>
                  Rattacher un accusé
                </button>
              )
            )}
          </div>
        </details>
      ))}
      {mode === "preflight" && data && (
        <TransmissionReview
          matterId={matterId}
          sources={data.sources}
          reload={load}
          onClose={closePreparation}
          openFile={(id) => {
            const draft = drafts?.find((d) => d.id === id);
            if (draft && onDraft)
              return () => {
                setMode(undefined);
                onDraft(draft);
              };
            const piece = pieces.find((p) => p.id === id);
            if (piece && onPiece)
              return () => {
                setMode(undefined);
                onPiece(piece);
              };
          }}
        />
      )}
      {mode && mode !== "preflight" && data && (
        <Preparation
          matterId={matterId}
          base={base}
          sources={data.sources}
          filing={mode === "filing"}
          readOnly={readOnly}
          onClose={() => {
            if (navigation.request?.key.startsWith("redaction:"))
              navigation.select();
            closePreparation();
          }}
          reload={load}
        />
      )}
      {receipt && (
        <Receipt
          matterId={matterId}
          base={base}
          entry={receipt}
          onClose={() => setReceipt(undefined)}
          onSaved={load}
        />
      )}
    </section>
  );
}
