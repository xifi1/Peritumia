import type { ReactNode } from "react";
import {
  ArrowRight,
  CaretRight,
  ClockCounterClockwise,
  Files,
  FileText,
} from "@phosphor-icons/react";
import type { Deadline } from "../shared/deadlines";
import type { RequestedPiece } from "../shared/client-followup";
import type { Piece } from "./types";

type BriefSection = "echeances" | "client" | "pieces" | "travaux";
type BriefPiece = Pick<Piece, "id" | "name" | "label" | "number" | "createdAt">;
type Props<P extends BriefPiece> = {
  today: string;
  dates: readonly Pick<Deadline, "id" | "title" | "dueDate" | "assigneeName">[];
  pending: readonly Pick<RequestedPiece, "id" | "label" | "provider">[];
  pieces: readonly P[];
  works: readonly {
    id: string;
    title: string;
    kind: string;
    updatedAt: string;
    open: () => void;
  }[];
  onSelect: (section: BriefSection, rowId?: string) => void;
  onPiece: (piece: P) => void;
  dateStatus?: ReactNode;
  followupStatus?: ReactNode;
  pieceAction?: ReactNode;
  workAction?: ReactNode;
};

const format = (date: string) =>
  new Date(date.length === 10 ? date + "T12:00:00" : date).toLocaleDateString(
    "fr-FR",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  );

export function MatterBrief<P extends BriefPiece>({
  today,
  dates: upcoming,
  pending,
  pieces,
  works: workItems,
  onSelect,
  onPiece,
  dateStatus,
  followupStatus,
  pieceAction,
  workAction,
}: Props<P>) {
  const dates = [...upcoming].sort((a, b) =>
    a.dueDate.localeCompare(b.dueDate),
  );
  const works = [...workItems].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const recent = [...pieces].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  function heading(section: BriefSection, title: string, count?: number) {
    return (
      <h2>
        <button onClick={() => onSelect(section)}>
          {title}
          {count !== undefined && <span>{count}</span>}
          <ArrowRight size={18} />
        </button>
      </h2>
    );
  }
  return (
    <div className="matter-brief">
      <section className="brief-calendar" aria-label="Échéances à venir">
        {heading("echeances", "Échéances à traiter", dates.length || undefined)}
        {dateStatus ??
          (!dates.length ? (
            <p>Aucune échéance en cours.</p>
          ) : (
            dates.slice(0, 3).map((d) => {
              const date = new Date(d.dueDate + "T12:00:00"),
                late = d.dueDate < today;
              return (
                <button
                  className="brief-row brief-date"
                  key={d.id}
                  onClick={() => onSelect("echeances", d.id)}
                >
                  <time dateTime={d.dueDate} className={late ? "overdue" : ""}>
                    <strong>{date.getDate()}</strong>
                    {date.toLocaleDateString("fr-FR", { month: "short" })}
                  </time>
                  <span>
                    {d.title}
                    <small>
                      {late && <b>En retard · </b>}
                      {d.dueDate === today
                        ? "Aujourd’hui"
                        : date.toLocaleDateString("fr-FR", {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}{" "}
                      · {d.assigneeName}
                    </small>
                  </span>
                  <CaretRight size={15} />
                </button>
              );
            })
          ))}
      </section>
      <section className="brief-followup" aria-label="Suivi du client">
        {heading("client", "Pièces attendues", pending.length || undefined)}
        {followupStatus ??
          (pending.length ? (
            pending.slice(0, 3).map((r) => (
              <button
                className="brief-row brief-request"
                key={r.id}
                onClick={() => onSelect("client", r.id)}
              >
                <ClockCounterClockwise size={18} />
                <span>
                  {r.label}
                  <small>{r.provider}</small>
                </span>
                <CaretRight size={15} />
              </button>
            ))
          ) : (
            <p>Aucun justificatif en attente.</p>
          ))}
      </section>
      <section className="brief-files" aria-label="Pièces récentes">
        {heading("pieces", "Pièces récentes", pieces.length)}
        {!recent.length && <p>Les pièces importées apparaîtront ici.</p>}
        {recent.slice(0, 3).map((p) => (
          <button className="brief-row" key={p.id} onClick={() => onPiece(p)}>
            <Files size={20} />
            <span>
              {p.label || p.name}
              <small>
                {p.number ? "Pièce n° " + p.number + " · " : ""}
                {format(p.createdAt)}
              </small>
            </span>
            <CaretRight size={15} />
          </button>
        ))}
        {pieceAction}
      </section>
      <section className="brief-works" aria-label="Travaux récents">
        {heading("travaux", "Travaux récents", works.length)}
        {works.slice(0, 3).map((w) => (
          <button className="brief-row" key={w.id} onClick={w.open}>
            <FileText size={20} />
            <span>
              {w.title}
              <small>
                {w.kind} · {format(w.updatedAt)}
              </small>
            </span>
            <CaretRight size={15} />
          </button>
        ))}
        {!works.length && <p>Aucun travail enregistré dans ce dossier.</p>}
        {workAction}
      </section>
    </div>
  );
}
