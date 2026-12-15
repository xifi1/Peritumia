import { useInputDraft } from "./inputDrafts";
import { dayInParis as today } from "../shared/prebilling";
import { useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Piece } from "./types";
import { Modal } from "./components";
import PieceViewer from "./PieceViewer";
import type { PiecePassage } from "../shared/matter-notes";
import { feeInCents } from "../shared/matter-fees";
import {
  replyStatuses,
  type Obligation,
  type Performance,
  type PleadingPoint,
  type PleadingSet,
  type ReplyStatus,
} from "../shared/litigation";

export type LitigationEditor =
  | { kind: "set"; previous?: PleadingSet }
  | { kind: "point"; set: PleadingSet; point?: PleadingPoint }
  | { kind: "obligation"; obligation?: Obligation }
  | { kind: "performance"; obligation: Obligation; entry?: Performance };
export type FormActions = {
  matterId: string;
  onSave: (command: unknown) => Promise<void>;
  onClose: () => void;
  onReload: () => void;
};

function Form({
  title,
  submit,
  children,
  actions,
  autosave,
  remove,
}: {
  title: string;
  submit: () => unknown;
  children: ReactNode;
  autosave: { status: ReactNode; clear: () => Promise<void>; ready: boolean };
  actions: FormActions;
  remove?: { label: string; command: () => unknown };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  async function save(build: () => unknown) {
    if (busy || conflict || !autosave.ready) return;
    setBusy(true);
    setError("");
    try {
      await actions.onSave(build());
      await autosave.clear();
      actions.onClose();
    } catch (e) {
      setError((e as Error).message);
      setConflict((e as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save(submit);
  }
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) actions.onClose();
      }}
    >
      <form className="modal-form litigation-form" onSubmit={onSubmit}>
        {autosave.status}
        {children}
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          {remove && (
            <button
              type="button"
              className="danger-text"
              disabled={busy || conflict}
              onClick={() => {
                if (window.confirm(remove.label + " ?"))
                  void save(remove.command);
              }}
            >
              {remove.label}
            </button>
          )}
          {conflict ? (
            <button
              type="button"
              className="secondary"
              onClick={actions.onReload}
            >
              Recharger le suivi
            </button>
          ) : (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={actions.onClose}
            >
              Annuler
            </button>
          )}
          <button className="primary" disabled={busy || conflict}>
            Enregistrer
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function PieceField({
  label,
  value,
  pieces,
  required = false,
  change,
}: {
  label: string;
  value: string;
  pieces: Piece[];
  required?: boolean;
  change: (id: string) => void;
}) {
  return (
    <label>
      {label}
      <select
        required={required}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">
          {required ? "Choisir une pièce" : "Aucune pièce jointe"}
        </option>
        {value && !pieces.some((p) => p.id === value) && (
          <option value={value}>Pièce indisponible</option>
        )}
        {pieces.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label || p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function PassageField({
  piece,
  source,
  onChange,
}: {
  piece?: Piece;
  source: PiecePassage | null;
  onChange: (value: PiecePassage) => void;
}) {
  const [selecting, setSelecting] = useState(false);
  return (
    <div>
      {source && (
        <blockquote className="note-quote">
          {source.quote}
          <footer>Page / bloc {source.page}</footer>
        </blockquote>
      )}
      <button
        className="secondary"
        type="button"
        disabled={!piece}
        onClick={() => setSelecting(true)}
      >
        {source ? "Changer le passage" : "Sélectionner un passage"}
      </button>
      {selecting &&
        piece &&
        createPortal(
          <PieceViewer
            piece={piece}
            attaching
            initialPage={source?.page}
            highlight={source ?? undefined}
            onClose={() => setSelecting(false)}
            onNote={(_, next) => {
              onChange(next);
              setSelecting(false);
            }}
          />,
          document.body,
        )}
    </div>
  );
}
type FormProps = { pieces: Piece[]; actions: FormActions };
export function SetForm({
  previous,
  pieces,
  actions,
}: FormProps & { previous?: PleadingSet }) {
  const [id] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(today);
  const [pieceId, setPiece] = useState("");
  const autosave = useInputDraft(
    `pleading-set-${previous?.id ?? "new"}-${previous?.revision ?? 0}`,
    actions.matterId,
    { title, date, pieceId },
    (saved) => {
      setTitle(saved.title);
      setDate(saved.date);
      setPiece(saved.pieceId);
    },
  );
  return (
    <Form
      autosave={autosave}
      title="Nouveau jeu de conclusions"
      actions={actions}
      submit={() => ({
        action: "start",
        id,
        title,
        date,
        pieceId,
        previousId: previous?.id ?? null,
        expected: previous?.revision ?? 0,
      })}
    >
      <label>
        Intitulé du jeu
        <input
          required
          maxLength={400}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Conclusions adverses n° 1"
        />
      </label>
      <label>
        Date du jeu
        <input
          required
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <PieceField
        required
        label="Pièce contenant les conclusions"
        pieces={pieces}
        value={pieceId}
        change={setPiece}
      />
      {previous && (
        <p className="field-help">
          Les points et les projets de réponse du jeu « {previous.title} »
          seront repris. Vérifiez chaque point sur le nouveau texte. Le jeu
          précédent restera consultable.
        </p>
      )}
      {!pieces.length && (
        <p className="field-help">
          Importez les conclusions dans les pièces du dossier pour créer ce jeu.
        </p>
      )}
    </Form>
  );
}
export function PointForm({
  set,
  point,
  pieces,
  actions,
}: FormProps & { set: PleadingSet; point?: PleadingPoint }) {
  const [id] = useState(() => point?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(point?.title ?? "");
  const [source, setSource] = useState(point?.source ?? null);
  const [reply, setReply] = useState(point?.reply ?? "");
  const [evidenceId, setEvidence] = useState(point?.evidenceId ?? "");
  const [status, setStatus] = useState<ReplyStatus>(
    point?.status ?? "À traiter",
  );
  const autosave = useInputDraft(
    `pleading-point-${set.id}-${set.revision}-${point?.id ?? "new"}`,
    actions.matterId,
    { title, source, reply, evidenceId, status },
    (saved) => {
      setTitle(saved.title);
      setSource(saved.source);
      setReply(saved.reply);
      setEvidence(saved.evidenceId);
      setStatus(saved.status);
    },
  );
  return (
    <Form
      autosave={autosave}
      title={point ? "Modifier le point adverse" : "Ajouter un point adverse"}
      actions={actions}
      submit={() => {
        if (!source)
          throw new Error(
            "Sélectionnez le passage des conclusions qui contient ce point.",
          );
        return {
          action: "point",
          id: set.id,
          expected: set.revision,
          point: {
            id,
            title,
            source,
            reply,
            status,
            evidenceId: evidenceId || null,
            evidenceSource:
              evidenceId === point?.evidenceId ? point.evidenceSource : null,
          },
        };
      }}
      remove={
        point && {
          label: "Retirer ce point du jeu",
          command: () => ({
            action: "removePoint",
            id: set.id,
            expected: set.revision,
            pointId: id,
          }),
        }
      }
    >
      <label>
        Prétention ou moyen adverse
        <input
          required
          value={title}
          maxLength={400}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <PassageField
        piece={pieces.find((p) => p.id === set.pieceId)}
        source={source}
        onChange={setSource}
      />
      <label>
        Réponse du cabinet
        <textarea
          value={reply}
          maxLength={8000}
          required={status === "Répondu"}
          onChange={(e) => setReply(e.target.value)}
        />
      </label>
      <PieceField
        label="Pièce d’appui"
        pieces={pieces}
        value={evidenceId}
        change={setEvidence}
      />
      <label>
        État de la réponse
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ReplyStatus)}
        >
          {replyStatuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </Form>
  );
}
function amountInput(cents: number | null | undefined) {
  return cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}
function positiveCents(value: string) {
  const cents = feeInCents(value);
  if (!cents || cents <= 0)
    throw new Error("Indiquez un montant strictement positif.");
  return cents;
}
export function ObligationForm({
  obligation,
  pieces,
  actions,
}: FormProps & { obligation?: Obligation }) {
  const [id] = useState(() => obligation?.id ?? crypto.randomUUID());
  const [pieceId, setPiece] = useState(obligation?.source.pieceId ?? "");
  const [source, setSource] = useState<PiecePassage | null>(
    obligation?.source ?? null,
  );
  const [title, setTitle] = useState(obligation?.title ?? "");
  const [debtor, setDebtor] = useState(obligation?.debtor ?? "");
  const [beneficiary, setBeneficiary] = useState(obligation?.beneficiary ?? "");
  const [money, setMoney] = useState(obligation?.cents !== null);
  const [amount, setAmount] = useState(amountInput(obligation?.cents));
  const autosave = useInputDraft(
    `obligation-${obligation?.id ?? "new"}-${obligation?.revision ?? 0}`,
    actions.matterId,
    { pieceId, source, title, debtor, beneficiary, money, amount },
    (saved) => {
      setPiece(saved.pieceId);
      setSource(saved.source);
      setTitle(saved.title);
      setDebtor(saved.debtor);
      setBeneficiary(saved.beneficiary);
      setMoney(saved.money);
      setAmount(saved.amount);
    },
  );
  return (
    <Form
      autosave={autosave}
      title={obligation ? "Modifier l’obligation" : "Confirmer une obligation"}
      actions={actions}
      submit={() => {
        if (!source)
          throw new Error(
            "Sélectionnez le passage du dispositif qui établit cette obligation.",
          );
        return {
          action: "obligation",
          id,
          expected: obligation?.revision ?? 0,
          title,
          debtor,
          beneficiary,
          source,
          cents: money ? positiveCents(amount) : null,
        };
      }}
    >
      <PieceField
        label="Décision du dossier"
        required
        pieces={pieces}
        value={pieceId}
        change={(id) => {
          setPiece(id);
          setSource(null);
        }}
      />
      {!pieces.length && (
        <p className="field-help">
          Importez la décision dans les pièces du dossier pour en sélectionner
          le dispositif.
        </p>
      )}
      <PassageField
        piece={pieces.find((p) => p.id === pieceId)}
        source={source}
        onChange={setSource}
      />
      <label>
        Obligation prononcée
        <input
          required
          maxLength={400}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Débiteur
        <input
          required
          maxLength={400}
          value={debtor}
          onChange={(e) => setDebtor(e.target.value)}
        />
      </label>
      <label>
        Bénéficiaire
        <input
          required
          maxLength={400}
          value={beneficiary}
          onChange={(e) => setBeneficiary(e.target.value)}
        />
      </label>
      <label>
        Nature de l’obligation
        <select
          disabled={!!obligation?.performances.length}
          value={money ? "money" : "act"}
          onChange={(e) => setMoney(e.target.value === "money")}
        >
          <option value="money">Somme à verser</option>
          <option value="act">Obligation de faire</option>
        </select>
      </label>
      {money && (
        <label>
          Montant accordé en euros
          <input
            required
            inputMode="decimal"
            maxLength={12}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
      )}
    </Form>
  );
}
export function PerformanceForm({
  obligation,
  entry,
  pieces,
  actions,
}: FormProps & { obligation: Obligation; entry?: Performance }) {
  const [id] = useState(() => entry?.id ?? crypto.randomUUID());
  const [date, setDate] = useState(entry?.date ?? today());
  const [note, setNote] = useState(entry?.note ?? "");
  const [proofId, setProof] = useState(entry?.proofId ?? "");
  const [completed, setCompleted] = useState(entry?.completed ?? false);
  const [amount, setAmount] = useState(amountInput(entry?.cents));
  const money = obligation.cents !== null;
  const autosave = useInputDraft(
    `performance-${obligation.id}-${obligation.revision}-${entry?.id ?? "new"}`,
    actions.matterId,
    { date, note, proofId, completed, amount },
    (saved) => {
      setDate(saved.date);
      setNote(saved.note);
      setProof(saved.proofId);
      setCompleted(saved.completed);
      setAmount(saved.amount);
    },
  );
  return (
    <Form
      autosave={autosave}
      title={money ? "Versement" : "Démarche d’exécution"}
      actions={actions}
      submit={() => ({
        action: "performance",
        id: obligation.id,
        expected: obligation.revision,
        performance: {
          id,
          date,
          note,
          proofId: proofId || null,
          completed,
          cents: money ? positiveCents(amount) : null,
        },
      })}
      remove={
        entry && {
          label: "Retirer cette opération",
          command: () => ({
            action: "removePerformance",
            id: obligation.id,
            expected: obligation.revision,
            performanceId: id,
          }),
        }
      }
    >
      <p>{obligation.title}</p>
      <p className="field-help">
        Vérifiez la preuve du paiement ou de l’exécution. Ce suivi interne ne
        déclenche aucun mouvement de fonds.
      </p>
      <label>
        Date de l’opération
        <input
          type="date"
          max={money || completed ? today() : undefined}
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <label>
        Libellé de l’opération
        <input
          required
          maxLength={400}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {money ? (
        <label>
          Montant du versement en euros
          <input
            inputMode="decimal"
            required
            maxLength={12}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
      ) : (
        <label>
          Résultat de la démarche
          <select
            value={completed ? "done" : "pending"}
            onChange={(e) => setCompleted(e.target.value === "done")}
          >
            <option value="pending">Démarche en cours</option>
            <option value="done">Obligation exécutée</option>
          </select>
        </label>
      )}
      <PieceField
        label="Justificatif de l’opération"
        value={proofId}
        change={setProof}
        pieces={pieces}
      />
    </Form>
  );
}
