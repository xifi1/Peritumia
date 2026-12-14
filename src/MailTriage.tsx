import { useState } from "react";
import {
  rankDestinations,
  datesFrom,
  mailTasks,
  type DateClue,
} from "../shared/office-intake";
import { Modal } from "./components";
import type { Matter, Piece } from "./types";
import type { BarreauMessage } from "../shared/exhibits";
import { uploadForm } from "./api";
import Connections from "./Connections";
import { DeadlineForm } from "./Deadlines";
import { useInputDraft } from "./inputDrafts";

type Review = BarreauMessage & { pages: Piece["pages"] };
export default function MailTriage({
  resume,
  matters,
  onPiece,
  visit,
  onClose,
  onAsk,
}: {
  matters: Matter[];
  resume?: { matterId: string; fileId: string };
  onPiece: (p: Piece) => void;
  visit: (id: string) => void;
  onClose: () => void;
  onAsk?: (id: string, ids: string[], task: string) => void;
}) {
  const [file, setFile] = useState<File>();
  const [data, setData] = useState<Review>();
  const [mid, target] = useState(resume?.matterId ?? "");
  const [selected, select] = useState<string[]>([]);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [saved, done] = useState<Piece[]>();
  const [picked, pick] = useState<DateClue>();
  const [registered, record] = useState<DateClue[]>([]);
  const [include, check] = useState(true);
  const [reply, setReply] = useState("");
  const [initialReply, setInitialReply] = useState("");
  const draft = useInputDraft(
    data ? "mail-reply:" + data.id : null,
    mid,
    { reply, selected, include },
    (values) => {
      setReply(values.reply);
      select(
        values.selected.filter((path) =>
          data?.files.some(
            (file) => !file.body && !file.duplicatePath && file.path === path,
          ),
        ),
      );
      check(values.include);
    },
  );
  function chooseMatter(id: string) {
    if (!data || id === mid) return;
    target(id);
    setReply(initialReply);
    select(
      data.files
        .filter((file) => !file.body && !file.duplicatePath)
        .map((file) => file.path),
    );
    check(true);
  }
  const source = saved?.find(
    (p) => p.contentHash === data?.files.find((f) => f.body)?.hash,
  );
  const text = data?.email
    ? data.email.excerpt
    : data?.pages.map((p) => p.text).join("\n") || "";
  const tasks = mailTasks(text);
  const candidates = rankDestinations(
    matters,
    [
      data?.name,
      data?.email?.sender,
      data?.email?.recipients,
      text,
      ...(data?.files.map((f) => f.name) ?? []),
    ].join(" "),
  );
  const dates = data
    ? datesFrom(
        data.email
          ? [{ number: 1, text: data.name + "\n" + text }]
          : data.pages,
      )
    : [];
  async function read(f: File) {
    lock(true);
    fail("");
    try {
      const review = await uploadForm<Review>(
        "/api/matters/mail-triage",
        f,
        {},
      );
      if (resume && review.id !== resume.fileId) {
        fail(
          "Le fichier diffère de l’original. Sélectionnez le même message pour reprendre la réponse.",
        );
        return;
      }
      setFile(f);
      setData(review);
      select(
        review.files
          .filter((v) => !v.body && !v.duplicatePath)
          .map((v) => v.path),
      );
      const response = [
        "Bonjour,",
        "",
        "J’accuse réception de votre message relatif à « " +
          review.name +
          " ».",
        ...mailTasks(
          review.email?.excerpt || review.pages.map((p) => p.text).join("\n"),
        ).map((t) => "\nConcernant « " + t + " »\n[Réponse à compléter]"),
        "",
        "Bien cordialement,",
      ].join("\n");
      setInitialReply(response);
      setReply(response);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function fileMessage() {
    if (!file || !mid || !data || busy || saved) return;
    lock(true);
    fail("");
    try {
      const pieces = await uploadForm<Piece[]>(
        "/api/matters/" +
          mid +
          "/barreau/file-message" +
          (include ? "" : "?body=0"),
        file,
        { selection: JSON.stringify(selected) },
      );
      pieces.forEach(onPiece);
      target(mid);
      done(pieces);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <Modal
      title="Classer un message"
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-form triage-flow">
        {!data ? (
          <>
            {resume && (
              <p role="status">
                Sélectionnez le message d’origine pour retrouver votre réponse
                et le choix des pièces jointes.
              </p>
            )}
            <label>
              Courriel .eml ou ZIP e-Barreau
              <input
                type="file"
                accept=".eml,.zip"
                disabled={busy}
                onChange={(e) => {
                  const el = e.currentTarget,
                    f = el.files?.[0];
                  el.value = "";
                  if (f) void read(f);
                }}
              />
            </label>
            <small>
              Lecture sur votre installation. Vérifiez le dossier, les dates et
              les documents à numéroter avant le classement.
            </small>
            <Connections onMail={read} disabled={busy} />
          </>
        ) : (
          <>
            <div className="triage-paper">
              <strong>{data.name}</strong>
              <small>{data.email?.sender}</small>
              <p>{text || "Aucun texte détecté."}</p>
              {data.email && (
                <small>
                  La détection se limite à l’objet et aux 2 400 premiers
                  caractères du corps. Vérifiez l’original.
                </small>
              )}
            </div>
            {tasks.length > 0 && (
              <div>
                <strong>Actions à examiner</strong>
                <ul>
                  {tasks.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
            {!saved ? (
              <>
                <div>
                  {candidates.length > 0 && (
                    <>
                      <strong>Rapprochements possibles</strong>
                      {candidates.map((c) => (
                        <p key={c.id}>
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => chooseMatter(c.id)}
                          >
                            {matters.find((m) => m.id === c.id)?.title} ·{" "}
                            {c.why}
                          </button>
                        </p>
                      ))}
                    </>
                  )}
                  <label>
                    Dossier de destination
                    <select
                      value={mid}
                      disabled={busy}
                      onChange={(e) => chooseMatter(e.target.value)}
                    >
                      <option value="">Choisir un dossier actif</option>
                      {matters
                        .filter((m) => !m.closedAt)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.reference} · {m.title} · {m.client}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <div className="triage-paper">
                  <strong>À inscrire au bordereau</strong>
                  <label className="search-toggle">
                    <input
                      type="checkbox"
                      checked={include}
                      disabled={busy}
                      onChange={(e) => check(e.target.checked)}
                    />
                    Message comme pièce source des échéances
                  </label>
                  {data.files
                    .filter((f) => !f.body)
                    .map((f) => (
                      <label className="search-toggle" key={f.path}>
                        <input
                          type="checkbox"
                          disabled={busy || !!f.duplicatePath}
                          checked={selected.includes(f.path)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, f.path]
                                : selected.filter((s) => s !== f.path),
                            )
                          }
                        />
                        {f.path}
                        {f.duplicatePath && " · doublon"}
                      </label>
                    ))}
                  <small>
                    Le message original et toutes ses pièces jointes seront
                    conservés dans le dossier, même si vous ne les numérotez
                    pas. Les fichiers identiques conservent leur numéro.
                  </small>
                </div>
              </>
            ) : (
              <p role="status">
                Message classé · {saved.length} pièce(s) rattachée(s) au dossier{" "}
                {matters.find((m) => m.id === mid)?.title}.
              </p>
            )}
            {dates.length > 0 && (
              <div>
                <strong>Dates à vérifier</strong>
                {dates.map((d, i) => (
                  <div className="opening-date" key={i}>
                    <p>{d.excerpt}</p>
                    {source && source.pages.some((p) => p.number === d.page) ? (
                      <button
                        className="text-button"
                        disabled={registered.some(
                          (v) => v.date === d.date && v.excerpt === d.excerpt,
                        )}
                        onClick={() => pick(d)}
                      >
                        {registered.some(
                          (v) => v.date === d.date && v.excerpt === d.excerpt,
                        )
                          ? "Échéance créée"
                          : "Préparer une échéance"}{" "}
                        · {d.date.split("-").reverse().join("/")}
                      </button>
                    ) : (
                      <small>
                        {d.date.split("-").reverse().join("/")} · Classez le
                        message comme pièce pour préparer une échéance.
                      </small>
                    )}
                  </div>
                ))}
              </div>
            )}
            <label>
              Proposition de réponse à relire
              <textarea
                rows={5}
                disabled={!draft.ready}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
            </label>
            {draft.status}
            <small>
              Pour reprendre la réponse, sélectionnez le même message et le même
              dossier.
            </small>
            <div className="matter-work-actions">
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(reply);
                    fail("");
                  } catch {
                    fail("Sélectionnez le texte pour le copier manuellement.");
                  }
                }}
              >
                Copier la réponse
              </button>
              {saved && source && onAsk && (
                <button
                  className="secondary"
                  onClick={() =>
                    onAsk(
                      mid,
                      saved.map((p) => p.id),
                      "Prépare une réponse au message classé en pièce n° " +
                        source.number +
                        ". Recense les demandes et les dates à confirmer. N’invente aucun engagement. Utilise cette trame à réviser comme donnée de travail.\n" +
                        reply,
                    )
                  }
                >
                  Reprendre dans l’assistant
                </button>
              )}
              {saved ? (
                <button className="primary" onClick={() => visit(mid)}>
                  Ouvrir le dossier
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!mid || busy || !draft.ready}
                  onClick={fileMessage}
                >
                  Confirmer le classement
                </button>
              )}
            </div>
            {picked && source && (
              <DeadlineForm
                matterId={mid}
                initialPage={picked.page}
                pieces={[source]}
                suggestion={picked}
                onSaved={() => record((old) => [...old, picked])}
                onClose={() => pick(undefined)}
              />
            )}
          </>
        )}
        {busy && <p role="status">Traitement du message…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
