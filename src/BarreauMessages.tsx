import { useEffect, useRef, useState } from "react";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { api, uploadForm } from "./api";
import { Modal } from "./components";
import type {
  BarreauMessage,
  EmailDetails,
  MessageFile,
} from "../shared/exhibits";
import type { Piece } from "./types";

import { downloadBlob } from "./download";
import "./barreau-messages.css";

function EmailPreview({ email }: { email: EmailDetails }) {
  const date = email.date && new Date(email.date);
  return (
    <div className="email-preview">
      {email.sender && (
        <p>
          <strong>De</strong> {email.sender}
        </p>
      )}
      {email.recipients && (
        <p>
          <strong>À / Cc</strong> {email.recipients}
        </p>
      )}
      {date && (
        <p>
          <strong>Date</strong>{" "}
          {Number.isNaN(date.getTime())
            ? email.date
            : date.toLocaleString("fr-FR")}
        </p>
      )}
      {email.excerpt && <p className="barreau-excerpt">{email.excerpt}</p>}
    </div>
  );
}

export default function BarreauMessages({
  matterId,
  readOnly,
  onPiece,
  pieceCount,
  focusHash,
  onSourceHashes,
}: {
  matterId: string;
  readOnly: boolean;
  onPiece: (p: Piece) => void;
  pieceCount: number;
  focusHash: { hash: string } | undefined;
  onSourceHashes: (hashes: Set<string>) => void;
}) {
  const path = "/matters/" + matterId + "/barreau";
  const [messages, setMessages] = useState<BarreauMessage[]>([]);
  const [removing, setRemoving] = useState<BarreauMessage>();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<BarreauMessage>();
  const [original, requireFile] = useState("");
  const hint = useRef<HTMLParagraphElement>(null);
  useResumeInput(matterId, (key) => {
    if (!key.startsWith("barreau-files:") || readOnly) return;
    requireFile(key.slice("barreau-files:".length));
    requestAnimationFrame(() => hint.current?.focus());
    return true;
  });
  const [excerpt, setExcerpt] = useState<{ path: string; text: string }>();
  const [reading, setReading] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const draft = useInputDraft(
    preview && !readOnly ? "barreau-files:" + preview.id : null,
    matterId,
    { selected },
    (saved) =>
      setSelected(
        saved.selected.filter((path) =>
          preview?.files.some(
            (file) => file.path === path && !file.pieceId && !file.body,
          ),
        ),
      ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    api<BarreauMessage[]>(path)
      .then((value) => {
        if (active) setMessages(value);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [path, pieceCount]);
  useEffect(() => {
    onSourceHashes(
      new Set(
        messages.flatMap((m) =>
          m.files.filter((f) => !f.body).map((f) => f.hash),
        ),
      ),
    );
  }, [messages, onSourceHashes]);
  useEffect(() => {
    if (!focusHash) return;
    const matches = messages.filter((m) =>
      m.files.some((f) => f.hash === focusHash.hash),
    );
    for (const m of matches) {
      const detail = document.getElementById(
        "message-" + m.id,
      ) as HTMLDetailsElement | null;
      if (detail) detail.open = true;
    }
    const first =
      matches[0] && document.getElementById("message-" + matches[0].id);
    first?.scrollIntoView({ block: "center" });
    first?.querySelector("summary")?.focus();
  }, [focusHash, messages]);
  async function inspect(file: File) {
    setError("");
    setBusy(true);
    try {
      const result = await uploadForm<BarreauMessage>(
        "/api" + path + "/preview",
        file,
        {},
      );
      if (original && result.id !== original) {
        setError("Ce fichier diffère du message associé au brouillon.");
        return;
      }
      requireFile("");
      setExcerpt(undefined);
      setPreview(result);
      setFile(file);
      setSelected(
        result.files
          .filter(
            (f) =>
              !f.body && !f.pieceId && !f.possibleDuplicate && !f.duplicatePath,
          )
          .map((f) => f.path),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function readAttachment(attachment: MessageFile) {
    if (!file) return;
    setError("");
    setReading(true);
    setExcerpt(undefined);
    try {
      const result = await uploadForm<{ text: string }>(
        "/api" + path + "/preview-file",
        file,
        { path: attachment.path },
      );
      setExcerpt({ path: attachment.path, text: result.text });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  async function save() {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const pieces = await uploadForm<Piece[]>(
        "/api" + path + "/import",
        file,
        { selection: JSON.stringify(selected) },
      );
      pieces.forEach(onPiece);
      void draft.clear();
      setPreview(undefined);
      setFile(undefined);
      setMessages(await api<BarreauMessage[]>(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!removing) return;
    setError("");
    setBusy(true);
    try {
      await api(path + "/" + removing.id, undefined, "DELETE");
      setMessages((items) => items.filter((m) => m.id !== removing.id));
      setRemoving(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download(id: string, f: MessageFile) {
    setError("");
    try {
      const r = await fetch(
        "/api" +
          path +
          "/" +
          id +
          "/original?path=" +
          encodeURIComponent(f.path),
        { headers: { "x-peritumia-client": "local" } },
      );
      if (!r.ok) throw new Error((await r.json()).error);
      downloadBlob(await r.blob(), f.name);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section
      className="barreau-messages"
      aria-label="Courriels et messages e-Barreau"
      onDragOver={(event) => {
        if (!readOnly && event.dataTransfer.types.includes("Files"))
          event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (readOnly || busy || preview) return;
        const files = event.dataTransfer.files;
        if (files.length !== 1 || !/\.(eml|zip)$/i.test(files[0].name)) {
          setError("Déposez un seul courriel .eml ou un ZIP e-Barreau.");
          return;
        }
        void inspect(files[0]);
      }}
    >
      {original && (
        <p role="status" ref={hint} tabIndex={-1}>
          Sélectionnez le courriel ou le ZIP d’origine pour retrouver votre
          sélection de pièces jointes.{" "}
          <button
            className="text-button"
            onClick={() => {
              requireFile("");
              setError("");
            }}
          >
            Annuler la reprise
          </button>
        </p>
      )}
      <div className="section-heading">
        <h3>Courriels et messages e-Barreau</h3>
        {!readOnly && (
          <div className="email-import-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => emailInput.current?.click()}
            >
              Importer un courriel .eml
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Importer un ZIP e-Barreau
            </button>
          </div>
        )}
      </div>
      {busy && !preview && <p role="status">Lecture du message…</p>}
      <input
        type="file"
        ref={emailInput}
        hidden
        accept=".eml,message/rfc822"
        aria-label="Fichier courriel .eml"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void inspect(picked);
        }}
      />
      <input
        type="file"
        ref={input}
        hidden
        accept=".zip"
        aria-label="Archive ZIP e-Barreau"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void inspect(f);
        }}
      />
      {error && !preview && !removing && <p role="alert">{error}</p>}
      {messages.map((m) => (
        <details id={"message-" + m.id} className="barreau-message" key={m.id}>
          <summary>
            {m.name} · {m.files.length - 1} pièce(s) jointe(s)
          </summary>
          {m.email && <EmailPreview email={m.email} />}
          <ul>
            {m.files.map((f) => (
              <li key={f.path}>
                <button
                  className="text-button"
                  onClick={() => void download(m.id, f)}
                >
                  {f.name}
                </button>
                <small>
                  {f.body
                    ? "Message d’origine"
                    : f.pieceId
                      ? "Pièce du dossier n° " + f.number
                      : "Original conservé"}
                </small>
              </li>
            ))}
          </ul>
          {!readOnly && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setError("");
                setRemoving(m);
              }}
            >
              Retirer ce message
            </button>
          )}
        </details>
      ))}
      {removing && (
        <Modal
          workspace
          title="Retirer le message du dossier"
          onClose={() => {
            if (!busy) setRemoving(undefined);
          }}
        >
          <div className="piece-form barreau-form">
            <p>
              Retirer <strong>{removing.name}</strong> du dossier ? Les pièces
              du bordereau gardent leur numéro et leur texte extrait. Les
              fichiers originaux exclusivement liés à cet échange seront
              supprimés. Les originaux également présents dans un autre message
              resteront accessibles.
            </p>
            {error && <p role="alert">{error}</p>}
            <div className="modal-footer">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => setRemoving(undefined)}
              >
                Annuler
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void remove()}
              >
                Confirmer le retrait
              </button>
            </div>
          </div>
        </Modal>
      )}
      {preview && (
        <Modal
          workspace
          wide
          title={
            preview.email
              ? "Classer un courriel"
              : "Classer un message e-Barreau"
          }
          onClose={() => {
            if (!busy && !reading) {
              setPreview(undefined);
              setError("");
            }
          }}
        >
          <div className="piece-form barreau-form">
            <p>
              <strong>{preview.name}</strong>
            </p>
            {preview.email && <EmailPreview email={preview.email} />}
            {draft.status}
            <p>
              Le message et tous ses fichiers originaux seront conservés dans le
              dossier. Sélectionnez les pièces jointes à ajouter au bordereau.
            </p>
            <ul className="barreau-files">
              {preview.files.map((f) => (
                <li key={f.path}>
                  {f.body ? (
                    <strong>{f.name} · Message d’origine</strong>
                  ) : (
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(f.path)}
                        disabled={busy || !draft.ready || !!f.pieceId}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, f.path]
                              : selected.filter((p) => p !== f.path),
                          )
                        }
                      />
                      <span>
                        {preview.email ? f.name : f.path}
                        {f.pieceId && (
                          <small>Déjà dans le dossier · N° {f.number}</small>
                        )}
                        {f.duplicatePath && (
                          <small>
                            Contenu identique à {f.duplicatePath} dans ce
                            message.
                          </small>
                        )}
                        {f.possibleDuplicate && (
                          <small>
                            Même nom et même taille qu’un ancien import.
                            Vérifiez le fichier avant de le sélectionner.
                          </small>
                        )}
                      </span>
                    </label>
                  )}
                  {/\.(pdf|docx|txt|md)$/i.test(f.name) && (
                    <button
                      className="text-button"
                      disabled={busy || reading}
                      aria-label={"Lire l’aperçu de " + f.name}
                      onClick={() => void readAttachment(f)}
                    >
                      Lire l’aperçu
                    </button>
                  )}
                  {excerpt?.path === f.path && (
                    <div role="status">
                      <small>Aperçu du texte</small>
                      <p className="barreau-excerpt">
                        {excerpt.text ||
                          "Aucun texte disponible dans l’aperçu de ce fichier."}
                      </p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {error && <p role="alert">{error}</p>}
            <div className="modal-footer">
              <button
                className="primary"
                disabled={busy || reading || !draft.ready}
                onClick={() => void save()}
              >
                {busy ? "Import en cours…" : "Classer le message"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
