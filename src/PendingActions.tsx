import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowUpRight,
  CalendarBlank,
  FileText,
  Paperclip,
} from "@phosphor-icons/react";
import type { PendingAction } from "../shared/pending-actions";
import { api } from "./api";
import { Modal } from "./components";
import { DepositMailbox } from "./ClientDeposits";
import { deadlinesChanged, DeadlinePanel, today } from "./Deadlines";
import type { Piece } from "./types";
import "./pending-actions.css";

type Props = {
  pieces: Piece[];
  revision: number;
  onAccepted: () => void;
  onPiece: (piece: Piece, page?: number) => void;
  onProcedure: (mid: string) => void;
  onContract: (mid: string, contractId: string, obligationId: string) => void;
  onVersion: (draftId: string, versionId: string) => void;
};

const icons = {
  contract: CalendarBlank,
  procedure: FileText,
  approval: FileText,
  deposit: Paperclip,
  deadline: CalendarBlank,
};
const labels = {
  contract: "Obligation contractuelle",
  procedure: "Poursuivre la procédure",
  approval: "Viser le document",
  deposit: "Examiner la pièce",
  deadline: "Traiter l’échéance",
};
const shortDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });

function actionKey(row: PendingAction) {
  return (
    row.kind + row.matterId + (row.kind === "approval" ? row.versionId : row.id)
  );
}

function actionDate(action: PendingAction, day: string) {
  if (action.kind === "procedure") return "À traiter";
  if (action.kind === "deadline" || action.kind === "contract") {
    const date = shortDate.format(new Date(action.dueDate + "T12:00:00"));
    if (action.dueDate === day) return "Aujourd’hui";
    return action.dueDate < day ? "En retard · " + date : "Pour le " + date;
  }
  if (action.kind === "approval")
    return "Demandé le " + shortDate.format(new Date(action.requestedAt));
  return (
    action.receivedAt &&
    "Reçue le " + shortDate.format(new Date(action.receivedAt))
  );
}

function priority(action: PendingAction, day: string) {
  if (action.kind === "approval" && action.uncovered) return 0;
  if (action.kind !== "deadline" && action.kind !== "contract") return 1;
  return action.dueDate <= day ? 0 : 2;
}

export default function PendingActions({
  pieces,
  revision,
  onAccepted,
  onPiece,
  onVersion,
  onProcedure,
  onContract,
}: Props) {
  const [rows, setRows] = useState<PendingAction[]>();
  const [selected, setSelected] =
    useState<
      Exclude<PendingAction, { kind: "approval" | "procedure" | "contract" }>
    >();
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const section = useRef<HTMLElement>(null);
  const completedIndex = useRef<number | null>(null);
  const reload = () => setRefresh((n) => n + 1);
  useEffect(() => {
    let controller: AbortController;
    async function load() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const actions = await api<PendingAction[]>(
          "/pending-actions",
          undefined,
          undefined,
          request.signal,
        );
        if (request.signal.aborted) return;
        const day = today();
        actions.sort((a, b) => priority(a, day) - priority(b, day));
        setRows(actions);
        setError("");
      } catch (e) {
        if (!request.signal.aborted) {
          setRows(undefined);
          setError((e as Error).message);
        }
      }
    }
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60_000);
    window.addEventListener("focus", load);
    window.addEventListener(deadlinesChanged, load);
    window.addEventListener("peritumia-contract-obligations-changed", load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener(deadlinesChanged, load);
      window.removeEventListener(
        "peritumia-contract-obligations-changed",
        load,
      );
    };
  }, [revision, refresh]);

  function close() {
    setSelected((current) => (current === selected ? undefined : current));
    reload();
  }
  const day = today();
  const visible = expanded ? rows : rows?.slice(0, 5);
  function complete() {
    if (selected) {
      const key = actionKey(selected);
      completedIndex.current = Math.max(
        0,
        visible?.findIndex((row) => actionKey(row) === key) ?? 0,
      );
    }
    close();
  }
  useLayoutEffect(() => {
    // Only a completed action needs a replacement for its disappearing opener.
    // The user may already have moved on while the refreshed list was loading.
    const index = completedIndex.current;
    completedIndex.current = null;
    if (
      index === null ||
      document.activeElement !== document.body ||
      !section.current
    )
      return;
    const buttons =
      section.current.querySelectorAll<HTMLButtonElement>(".pending-row");
    const target =
      buttons[Math.min(index, buttons.length - 1)] ??
      section.current.querySelector<HTMLButtonElement>(
        ".pending-heading button",
      );
    target?.focus();
  }, [rows]);
  return (
    <section ref={section} className="pending-actions" aria-label="À traiter">
      <div className="pending-heading">
        <h2>À traiter</h2>
        {rows && !rows.length && <span role="status">Tout est à jour.</span>}
        {!rows && !error && <span role="status">Chargement…</span>}
        <button className="text-button" onClick={reload}>
          <ArrowClockwise size={16} /> Actualiser
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {visible?.map((row) => {
        const Icon = icons[row.kind];
        const label =
          row.kind === "approval" && row.uncovered
            ? "Visa sans relais · Vérifier Mes absences"
            : labels[row.kind];
        const date = actionDate(row, day);
        return (
          <button
            key={actionKey(row)}
            className="pending-row"
            title={label}
            aria-label={[
              label,
              row.title,
              row.matterTitle,
              row.delegatedFor && "Pour " + row.delegatedFor,
              row.kind === "approval" ? "Version " + row.versionNumber : "",
              date,
            ]
              .filter(Boolean)
              .join(" · ")}
            onClick={() =>
              row.kind === "approval"
                ? onVersion(row.draftId, row.versionId)
                : row.kind === "contract"
                  ? onContract(row.matterId, row.contractId, row.id)
                  : row.kind === "procedure"
                    ? onProcedure(row.matterId)
                    : setSelected(row)
            }
          >
            <Icon size={20} />
            <strong>
              {row.kind !== "deadline" && label + " · "}
              {row.title}
            </strong>
            <span className="pending-subject">
              {row.matterTitle}
              {row.delegatedFor && " · Pour " + row.delegatedFor}
              {row.kind === "approval" && " · Version " + row.versionNumber}
            </span>
            <span
              className={
                (row.kind === "deadline" || row.kind === "contract") &&
                row.dueDate < day
                  ? "late"
                  : ""
              }
            >
              {date}
            </span>
            <ArrowUpRight size={17} />
          </button>
        );
      })}
      {rows && rows.length > 5 && (
        <button
          className="text-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? "Réduire la liste"
            : "Voir les " + rows.length + " actions"}
        </button>
      )}
      {selected && (
        <Modal workspace title={labels[selected.kind]} onClose={close}>
          <div className="pending-detail">
            <h3>{selected.matterTitle}</h3>
            {selected.kind === "deposit" ? (
              <DepositMailbox
                matterId={selected.matterId}
                readOnly={false}
                target={{
                  id: selected.id,
                  receipt: selected.receipt,
                  onDone: complete,
                }}
                onAccepted={onAccepted}
                refreshKey={0}
              />
            ) : (
              <DeadlinePanel
                matter={{ id: selected.matterId }}
                target={{ id: selected.id, onDone: complete }}
                pieces={pieces}
                readOnly={false}
                onPiece={onPiece}
                onVersion={onVersion}
              />
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
