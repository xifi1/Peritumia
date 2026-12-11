import { useEffect, useState } from "react";
import { api, uploadForm } from "./api";
import { Modal } from "./components";
import { downloadBlob } from "./download";
import RedactPdf from "./RedactPdf";
import type { Piece } from "./types";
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
  base,
  filing,
  sources,
  readOnly,
  onClose,
  reload,
}: {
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
  const [recipient, setRecipient] = useState("");
  const [kind, setKind] = useState<"client" | "successor">("client");
  const [date, setDate] = useState(localDate);
  const [paper, setPaper] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const paperLines = paper
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const issues = filing
    ? teleIssues(items, sources)
    : items.flatMap((item) =>
        item.redaction &&
        (item.redaction.recipient !== recipient.trim() ||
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
        file.name,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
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
        await reload();
        await download(
          base + "/handovers/" + handover.id + "/archive",
          "Remise-" + date + ".zip",
        );
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const visible = sources.filter((f) => !filing || f.kind === "piece");
  if (editingPdf)
    return (
      <RedactPdf
        base={base}
        file={editingPdf}
        recipient={recipient.trim()}
        kind={kind}
        previous={items.find((item) => item.id === editingPdf.id)?.redaction}
        onClose={() => setEditingPdf(undefined)}
        onAccept={(redaction) => {
          const file = editingPdf;
          const updated = {
            id: file.id,
            number: file.number || 1,
            revision: file.revision,
            label: file.label,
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
        {!filing && (
          <>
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
          </>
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
              Les originaux conservent leurs annotations et métadonnées. Vous
              pouvez vérifier chaque fichier avant de le sélectionner.
            </p>
          )}
          {!visible.length && (
            <p>
              {filing
                ? "Aucune pièce inscrite au dossier."
                : "Aucun fichier numérique dans ce dossier."}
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
                                label: file.label,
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
  base,
  entry,
  onClose,
  onSaved,
}: {
  base: string;
  entry: Handover;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [date, setDate] = useState(localDate);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title="Rattacher un accusé de réception"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="piece-form"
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
            await onSaved();
            onClose();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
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
}: {
  matterId: string;
  readOnly: boolean;
  pieces: Piece[];
}) {
  const base = "/matters/" + matterId + "/delivery";
  const [data, setData] = useState<DeliveryOverview>();
  const [mode, setMode] = useState<"handover" | "filing">();
  const [receipt, setReceipt] = useState<Handover>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A new import or a renamed piece refreshes the available originals.
  const signature = JSON.stringify(
    pieces.map((p) => [p.id, p.label, p.number]),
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
  function prepare(value: typeof mode) {
    void act(async () => {
      await load();
      setMode(value);
    });
  }
  return (
    <section
      id="dossier-remises"
      className="matter-notebook"
      aria-label="Remises et dépôts"
    >
      <div className="section-heading piece-heading">
        <h2>Remises et dépôts</h2>
        <div className="delivery-actions">
          {!readOnly && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => prepare("handover")}
            >
              Préparer la remise
            </button>
          )}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => prepare("filing")}
          >
            Préparer un dépôt Télérecours
          </button>
        </div>
      </div>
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
      {mode && data && (
        <Preparation
          base={base}
          sources={data.sources}
          filing={mode === "filing"}
          readOnly={readOnly}
          onClose={() => setMode(undefined)}
          reload={load}
        />
      )}
      {receipt && (
        <Receipt
          base={base}
          entry={receipt}
          onClose={() => setReceipt(undefined)}
          onSaved={load}
        />
      )}
    </section>
  );
}
