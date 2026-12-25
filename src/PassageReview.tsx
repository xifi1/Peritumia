import { useEffect, useRef, useState } from "react";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import { PencilLine } from "@phosphor-icons/react";
import { Markdown, Modal, useFocusReturn } from "./components";
import type { Alias } from "../shared/chat-review";
import { documentText } from "./DocumentText";
import { markdownHtml } from "./markdown";
import {
  parseSuggestions,
  type ParagraphSnapshot,
  type Passage,
  type Replacement,
} from "../shared/passage-revision";
import "./workshop.css";

type Proposal = Passage & { after: string; verdict?: "accepted" | "refused" };

function binding(
  rows: ParagraphSnapshot[],
  item: Pick<ParagraphSnapshot, "index" | "text">,
) {
  const row = rows.find((p) => p.index === item.index && p.text === item.text);
  return { key: row?.key ?? "", tracked: row?.tracked };
}

export function WritingNotices({ notices }: { notices?: string }) {
  return notices ? (
    <div role="note" aria-label="Points à vérifier avant insertion">
      <Markdown text={notices} />
    </div>
  ) : null;
}

export default function PassageReview({
  draftId,
  matterId,
  answer,
  busy,
  selection,
  read,
  ask,
  replace,
  save,
  notices,
  aliases,
  canSave,
}: {
  draftId?: string;
  matterId: string;
  answer: string;
  busy: boolean;
  selection?: Passage;
  read: () => Promise<ParagraphSnapshot[]>;
  ask: (question: string, text: string) => void;
  replace: (replacement: Replacement) => Promise<void>;
  save: () => void;
  canSave: boolean;
  notices?: string;
  aliases?: Alias[];
}) {
  const [paragraphs, setParagraphs] = useState<ParagraphSnapshot[]>([]);
  const [chosen, setChosen] = useState<Passage[]>([]);
  const [source, setSource] = useState<Passage[]>();
  const [filter, setFilter] = useState("");
  const [instruction, setInstruction] = useState("");
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Proposal[]>();
  const [invalidReply, setInvalidReply] = useState(false);
  const [restore, setRestore] = useState(false);
  const [reviewNotices, setReviewNotices] = useState<string>();
  const [track, setTrack] = useState(true);
  const [working, setWorking] = useState(false);
  const opener = useFocusReturn(working || open);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(50);
  const [checkSnapshot, setCheckSnapshot] = useState(false);
  const reader = useRef(read);
  reader.current = read;
  const pending = review?.filter((p) => !p.verdict);
  const draft = useInputDraft(
    open && draftId && pending?.length !== 0 ? "passages:" + draftId : null,
    matterId,
    {
      instruction,
      selection: review
        ? []
        : chosen.map(({ index, text }) => ({ index, text })),
      pending: pending?.map(({ index, text, before, offset, after }) => ({
        index,
        text,
        before,
        offset,
        after,
      })),
    },
    (saved) => {
      setInstruction(saved.instruction);
      setChosen(
        saved.selection.map((p) => ({
          ...p,
          ...binding(paragraphs, p),
          offset: 0,
          before: p.text,
        })),
      );
      // Rebind only exact matches. A changed source stays visible for copying,
      // but cannot be sent to Word for replacement.
      if (!review || saved.pending)
        setReview(
          saved.pending?.map((p) => ({ ...p, ...binding(paragraphs, p) })),
        );
    },
  );
  useResumeInput(matterId, (key) => {
    if (!draftId || key !== "passages:" + draftId) return;
    setCheckSnapshot(true);
    setError("");
    setOpen(true);
    return true;
  });
  useEffect(() => {
    if (!checkSnapshot || !open || busy || !draft.ready) return;
    let active = true;
    reader
      .current()
      .then((rows) => {
        if (!active) return;
        if (!Array.isArray(rows))
          throw new Error("Impossible de lire les paragraphes.");
        const current = rows.filter((p) => p.text.trim());
        const bind = <T extends Passage>(p: T) => ({
          ...p,
          ...binding(current, p),
        });
        setParagraphs(current);
        setChosen((old) => old.map(bind));
        setReview((old) => old?.map(bind));
        setError("");
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setCheckSnapshot(false);
      });
    return () => {
      active = false;
    };
  }, [checkSnapshot, open, busy, draft.ready]);
  const unbound = chosen.filter((p) => !p.key);

  async function choose(button: HTMLButtonElement) {
    opener.current = button;
    setWorking(true);
    setError("");
    setReview(undefined);
    setReviewNotices(undefined);
    setChosen([]);
    setFilter("");
    setLimit(50);
    try {
      const snapshot = await read();
      if (!Array.isArray(snapshot))
        throw new Error("Impossible de lire les paragraphes.");
      setParagraphs(snapshot.filter((p) => p.text.trim()));
      setOpen(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  function prepare(from: Passage[], suggested?: Map<number, string>) {
    setError("");
    setInvalidReply(false);
    setReview(
      from.map((p) => ({ ...p, after: suggested?.get(p.index) ?? p.before })),
    );
    setOpen(true);
  }
  const content = JSON.stringify(
    chosen.map((p) => ({ id: p.index + 1, text: p.before })),
  );
  function request() {
    setRestore(false);
    setSource(chosen);
    ask(
      instruction.trim() +
        '\nRéécris chaque passage indépendamment. Réponds uniquement par un tableau JSON de la forme [{"id":1,"text":"texte révisé"}], avec les mêmes identifiants numériques que les passages transmis, sans saut de ligne dans le texte, sans changer les pseudonymes ni ajouter de commentaire.',
      content,
    );
    setOpen(false);
  }
  function change(item: Proposal, updates: Partial<Proposal>) {
    if (updates.verdict && pending?.length === 1) void draft.clear();
    setReview((items) =>
      items?.map((p) => (p.index === item.index ? { ...p, ...updates } : p)),
    );
  }
  async function accept(item: Proposal) {
    if (working) return;
    setWorking(true);
    setError("");
    try {
      // No action on a rejection, a stale paragraph, or a malformed response.
      await replace({ ...item, track });
      change(item, { verdict: "accepted" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const candidates = paragraphs.filter((p) =>
    p.text
      .toLocaleLowerCase("fr")
      .includes(filter.trim().toLocaleLowerCase("fr")),
  );
  const count = review?.filter((p) => p.verdict === "accepted").length ?? 0;
  function close() {
    if (working) return;
    setError("");
    setOpen(false);
    setCheckSnapshot(false);
    if (review) setSource(undefined);
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={busy || working}
        onClick={(event) => void choose(event.currentTarget)}
      >
        <PencilLine size={17} /> Réviser des passages
      </button>
      {!open && !busy && answer && (selection || source) && (
        <>
          {source && <WritingNotices notices={notices} />}
          <button
            type="button"
            className="primary"
            onClick={() => {
              setReviewNotices(notices);
              if (selection)
                return prepare(
                  [selection],
                  new Map([
                    [
                      selection.index,
                      documentText(markdownHtml(answer))
                        .replace(/\s*\n\s*/g, " ")
                        .trim(),
                    ],
                  ]),
                );
              if (!source) return;
              const suggestions = parseSuggestions(
                answer,
                source,
                restore ? aliases : undefined,
              );
              prepare(source, suggestions);
              if (!suggestions) setInvalidReply(true);
            }}
          >
            Comparer avant et après
          </button>
          {!!aliases?.length && (
            <button
              className="text-button"
              type="button"
              onClick={() => setRestore(!restore)}
            >
              {restore
                ? "Conserver les pseudonymes"
                : "Rétablir les noms avant de comparer"}
            </button>
          )}
        </>
      )}
      {!open && error && <p role="alert">{error}</p>}
      {open && (
        <Modal
          wide
          title={review ? "Vérifier les modifications" : "Réviser des passages"}
          onClose={close}
        >
          <div className="modal-form workshop">
            {draft.status}
            {checkSnapshot && (
              <p role="status">
                Les passages enregistrés sont consultables pendant la connexion
                au document Word.
              </p>
            )}
            {!checkSnapshot &&
              (unbound.length > 0 ||
                review?.some((p) => !p.key || p.tracked) ||
                error) && (
                <button
                  className="secondary"
                  disabled={busy || working}
                  onClick={() => setCheckSnapshot(true)}
                >
                  Vérifier les passages dans Word
                </button>
              )}
            {!review ? (
              <>
                <p>
                  Cochez jusqu’à 20 paragraphes. La proposition reste à valider
                  passage par passage.
                </p>
                <label>
                  Rechercher un passage
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setLimit(50);
                    }}
                  />
                </label>
                <div className="workshop-list">
                  {unbound.map((p) => (
                    <div key={"saved-" + p.index}>
                      <strong>
                        § {p.index + 1} · Passage enregistré à vérifier
                      </strong>
                      <p className="workshop-text">{p.before}</p>
                      <button
                        className="text-button"
                        onClick={() =>
                          setChosen((old) =>
                            old.filter((item) => item.index !== p.index),
                          )
                        }
                      >
                        Retirer ce passage de la sélection
                      </button>
                    </div>
                  ))}
                  {!candidates.length && <p>Aucun passage trouvé.</p>}
                  {candidates.slice(0, limit).map((p) => {
                    const checked = chosen.some((c) => c.index === p.index);
                    const invalid =
                      /[\r\n\t]/.test(p.text) || p.text.length > 8000;
                    return (
                      <label key={p.index} className="workshop-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={
                            invalid || (!checked && chosen.length >= 20)
                          }
                          onChange={() =>
                            setChosen(
                              checked
                                ? chosen.filter((c) => c.index !== p.index)
                                : [
                                    ...chosen,
                                    { ...p, offset: 0, before: p.text },
                                  ],
                            )
                          }
                        />
                        <span>
                          <strong>§ {p.index + 1}</strong> · {p.text}{" "}
                          {p.tracked && (
                            <small>
                              Modifications en attente. Seul le texte proposé,
                              sans les suppressions, sera envoyé.
                            </small>
                          )}
                          {invalid && (
                            <small>
                              Passage trop long ou complexe. Choisissez un
                              extrait dans Word.
                            </small>
                          )}
                        </span>
                      </label>
                    );
                  })}
                  {candidates.length > limit && (
                    <button
                      className="text-button"
                      onClick={() => setLimit(limit + 50)}
                    >
                      Afficher la suite
                    </button>
                  )}
                </div>
                <label>
                  Consigne pour les passages choisis ({chosen.length})
                  <textarea
                    value={instruction}
                    maxLength={2000}
                    placeholder="Préciser les obligations réciproques sans modifier les délais."
                    onChange={(e) => setInstruction(e.target.value)}
                  />
                </label>
                {content.length > 50000 && (
                  <p role="alert">Réduisez la sélection à 50 000 caractères.</p>
                )}
                <div className="modal-footer">
                  <button
                    className="secondary"
                    disabled={
                      !chosen.length || !draft.ready || !!unbound.length
                    }
                    onClick={() => prepare(chosen)}
                  >
                    Réviser manuellement
                  </button>
                  <button
                    className="primary"
                    disabled={
                      !chosen.length ||
                      !!unbound.length ||
                      !draft.ready ||
                      !instruction.trim() ||
                      content.length > 50000 ||
                      busy
                    }
                    onClick={request}
                  >
                    Demander une proposition
                  </button>
                </div>
              </>
            ) : (
              <>
                <WritingNotices notices={reviewNotices} />
                {invalidReply && (
                  <>
                    <p role="alert">
                      La réponse ne correspond pas exactement aux passages
                      demandés. Les originaux sont conservés. Vous pouvez les
                      corriger manuellement.
                    </p>
                    <details>
                      <summary>Lire la réponse reçue</summary>
                      <p className="workshop-text">{answer}</p>
                    </details>
                  </>
                )}
                <label className="workshop-check">
                  <input
                    type="checkbox"
                    checked={track}
                    disabled={working}
                    onChange={(e) => setTrack(e.target.checked)}
                  />
                  Activer le suivi des modifications Word pour ces remplacements
                </label>
                <p className="field-help">
                  Le suivi déjà actif dans Word reste en vigueur. L’acceptation
                  remplace le texte dans l’éditeur. Vérifiez la mise en forme
                  avant d’enregistrer une version.
                </p>
                {review.map((item) => (
                  <section className="workshop-entry" key={item.index}>
                    <strong>§ {item.index + 1} · Avant</strong>
                    <p className="workshop-text">{item.before}</p>
                    {item.tracked && (
                      <p role="status">
                        Acceptez ou refusez les modifications dans Word, puis
                        vérifiez à nouveau ce passage avant de le remplacer.
                      </p>
                    )}
                    {!item.key && (
                      <p role="alert">
                        Le texte source reste à vérifier dans Word. Vous pouvez
                        copier votre proposition en attendant.
                      </p>
                    )}
                    <label>
                      Après · § {item.index + 1}
                      <textarea
                        disabled={!!item.verdict || working}
                        maxLength={8000}
                        value={item.after}
                        onChange={(e) =>
                          change(item, { after: e.target.value })
                        }
                      />
                    </label>
                    {item.verdict ? (
                      <p role="status">
                        {item.verdict === "accepted"
                          ? "Remplacement transmis à Word."
                          : "Proposition refusée."}
                      </p>
                    ) : (
                      <div className="matter-work-actions">
                        <button
                          className="secondary"
                          disabled={working}
                          onClick={() => change(item, { verdict: "refused" })}
                        >
                          Refuser
                        </button>
                        <button
                          className="primary"
                          disabled={
                            working ||
                            !draft.ready ||
                            !item.key ||
                            !!item.tracked ||
                            busy ||
                            !item.after.trim() ||
                            item.before === item.after ||
                            /[\t\r\n]/.test(item.after)
                          }
                          onClick={() => accept(item)}
                        >
                          Accepter
                        </button>
                        {/[\t\r\n]/.test(item.after) && (
                          <span>Conservez une seule ligne de texte.</span>
                        )}
                      </div>
                    )}
                  </section>
                ))}
                <div className="modal-footer">
                  <button
                    className="secondary"
                    onClick={close}
                    disabled={working}
                  >
                    Retour au document
                  </button>
                  <button
                    className="primary"
                    disabled={!count || working || busy || !canSave}
                    onClick={() => {
                      close();
                      save();
                    }}
                  >
                    Enregistrer la version
                  </button>
                </div>
              </>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
