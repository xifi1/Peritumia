import { useState } from "react";
import { PencilLine } from "@phosphor-icons/react";
import { Modal } from "./components";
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

export default function PassageReview({
  answer,
  busy,
  selection,
  read,
  ask,
  replace,
  save,
  restore,
  canSave,
}: {
  answer: string;
  busy: boolean;
  selection?: Passage;
  read: () => Promise<ParagraphSnapshot[]>;
  ask: (question: string, text: string) => void;
  replace: (replacement: Replacement) => Promise<void>;
  save: () => void;
  canSave: boolean;
  restore?: () => void;
}) {
  const [paragraphs, setParagraphs] = useState<ParagraphSnapshot[]>([]);
  const [chosen, setChosen] = useState<Passage[]>([]);
  const [source, setSource] = useState<Passage[]>();
  const [filter, setFilter] = useState("");
  const [instruction, setInstruction] = useState("");
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Proposal[]>();
  const [invalidReply, setInvalidReply] = useState(false);
  const [track, setTrack] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(50);

  async function choose() {
    setWorking(true);
    setError("");
    setReview(undefined);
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
    setSource(chosen);
    ask(
      instruction.trim() +
        '\nRéécris chaque passage indépendamment. Réponds uniquement par un tableau JSON de la forme [{"id":1,"text":"texte révisé"}], avec les mêmes identifiants numériques que les passages transmis, sans saut de ligne dans le texte, sans changer les pseudonymes ni ajouter de commentaire.',
      content,
    );
    setOpen(false);
  }
  function change(item: Proposal, updates: Partial<Proposal>) {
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
    if (review) setSource(undefined);
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={busy || working}
        onClick={choose}
      >
        <PencilLine size={17} /> Réviser des passages
      </button>
      {!open && !busy && answer && (selection || source) && (
        <>
          <button
            type="button"
            className="primary"
            onClick={() => {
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
              const suggestions = parseSuggestions(answer, source);
              prepare(source, suggestions);
              if (!suggestions) setInvalidReply(true);
            }}
          >
            Comparer avant et après
          </button>
          {restore && (
            <button className="text-button" type="button" onClick={restore}>
              Rétablir les noms avant de comparer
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
                    disabled={!chosen.length}
                    onClick={() => prepare(chosen)}
                  >
                    Réviser manuellement
                  </button>
                  <button
                    className="primary"
                    disabled={
                      !chosen.length ||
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
