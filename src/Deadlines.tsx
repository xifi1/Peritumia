import { useInputDraft, useResumeInput } from "./inputDrafts";
import { Bell } from "@phosphor-icons/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Connections from "./Connections";
import type { CalendarPreview } from "../shared/connections";
import { CalendarSubscription, exportDates } from "./CalendarSubscription";
import { api } from "./api";
import { focusRow, Modal } from "./components";
import type { Matter, Piece } from "./types";
import type {
  Deadline,
  DeadlineInput,
  DeadlineMembers,
} from "../shared/deadlines";
import "./deadlines.css";

export const deadlinesChanged = "peritumia-deadlines-changed";
export function today() {
  const d = new Date();
  return [
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
const formatDate = (date: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));

type DeadlineRow = Deadline & { sourcePiece?: Piece };

export function useDeadlines(path: string, reminders = false) {
  const [rows, setRows] = useState<DeadlineRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    let latest = 0;
    async function reload() {
      const current = ++latest;
      try {
        const data = await api<DeadlineRow[]>(
          path + (reminders ? "?today=" + today() : ""),
        );
        if (active && current === latest) {
          setRows(data);
          setError("");
        }
      } catch (e) {
        if (active && current === latest) {
          setRows([]);
          setError((e as Error).message);
        }
      } finally {
        if (active && current === latest) setLoading(false);
      }
    }
    function onReturn() {
      if (document.visibilityState === "visible") void reload();
    }
    void reload();
    const timer = reminders ? window.setInterval(onReturn, 60_000) : undefined;
    window.addEventListener(deadlinesChanged, reload);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener(deadlinesChanged, reload);
    };
  }, [path, reminders, refresh]);
  return { rows, loading, error, reload: () => setRefresh((n) => n + 1) };
}

async function save(
  matterId: string,
  id: string,
  expected: number,
  content: DeadlineInput,
  inputDraft?: {
    userId: string;
    workspaceId: string;
    key: string;
    revision: number;
  },
  outlookCalendar?: string,
) {
  const saved = await api<Deadline>("/matters/" + matterId + "/deadlines", {
    id,
    expected,
    content,
    outlookCalendar,
    inputDraft,
  });
  window.dispatchEvent(new Event(deadlinesChanged));
  return saved;
}

export function useDeadlineAssignment(matterId: string, original?: Deadline) {
  const [error, setError] = useState("");
  const [members, setMembers] = useState<DeadlineMembers["members"]>([]);
  const [responsible, setResponsible] = useState(original?.assigneeId ?? "");
  const [days, setDays] = useState(
    original ? String(original.reminderDays ?? "") : "1",
  );
  useEffect(() => {
    let active = true;
    api<DeadlineMembers>("/matters/" + matterId + "/deadlines/members")
      .then((data) => {
        if (!active) return;
        setMembers(data.members);
        setResponsible((value) => value || data.currentUserId);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [matterId]);
  return {
    error,
    loaded: members.length > 0 || Boolean(error),
    restore: (id: string, reminder: number | null) => {
      setResponsible(id);
      setDays(String(reminder ?? ""));
    },
    ready: members.some((m) => m.id === responsible),
    assigneeId: responsible,
    reminderDays: days === "" ? null : Number(days),
    fields: (
      <>
        <label>
          Responsable
          <select
            required
            value={responsible}
            onChange={(e) => setResponsible(e.target.value)}
          >
            <option value="">Choisir un responsable</option>
            {members.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Rappel dans l’application
          <select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="">Sans rappel</option>
            {[
              0,
              1,
              2,
              7,
              14,
              30,
              ...(![0, 1, 2, 7, 14, 30].includes(Number(days)) && days !== ""
                ? [Number(days)]
                : []),
            ].map((n) => (
              <option value={n} key={n}>
                {n === 0
                  ? "Le jour même"
                  : n === 1
                    ? "La veille"
                    : n + " jours avant"}
              </option>
            ))}
          </select>
        </label>
        <p className="field-help">
          Le rappel compte les jours calendaires. Vérifiez séparément le point
          de départ, la notification, le terme et les éventuelles prorogations
          selon la procédure applicable.
        </p>
      </>
    ),
  };
}

export function DeadlineForm({
  resumeKey,
  matterId,
  pieces,
  initialPage,
  suggestion,
  outlook,
  onSaved,
  onConflict,
  original,
  onClose,
}: {
  matterId: string;
  pieces: Piece[];
  initialPage?: number;
  resumeKey?: string;
  outlook?: CalendarPreview;
  suggestion?: { date: string; label: string; excerpt: string };
  onSaved?: (saved: Deadline) => void;
  onConflict?: () => void;
  original?: Deadline;
  onClose: () => void;
}) {
  const [id, setId] = useState(
    () => original?.id || outlook?.id || String(crypto.randomUUID()),
  );
  const [outlookCalendar, setOutlookCalendar] = useState(
    original ? undefined : outlook?.calendar,
  );
  const [baseRevision, setBaseRevision] = useState(original?.revision ?? 0);
  const stale = Boolean(original && baseRevision !== original.revision);
  const titleField = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(
    original?.title ?? outlook?.label ?? suggestion?.label ?? "",
  );
  const [date, setDate] = useState(
    outlook?.date ?? original?.dueDate ?? suggestion?.date ?? "",
  );
  const invalidDate = Boolean(
    original?.hearingDate && date && date <= original.hearingDate,
  );
  const [pieceId, setPieceId] = useState(
    original ? original.pieceId : pieces.length === 1 ? pieces[0].id : "",
  );
  const [page, setPage] = useState<number | null>(
    original ? original.page : (initialPage ?? null),
  );
  const assignment = useDeadlineAssignment(matterId, original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = original
    ? original.id
    : initialPage || suggestion
      ? [
          pieces[0]?.id ?? "date",
          initialPage ?? "",
          suggestion?.date ?? "",
        ].join("-")
      : "new";
  const draftKey = resumeKey ?? "deadline-" + target;
  const autosave = useInputDraft(
    assignment.loaded ? draftKey : null,
    matterId,
    {
      id,
      outlookCalendar,
      baseRevision,
      title,
      date,
      pieceId,
      page,
      assigneeId: assignment.assigneeId,
      reminderDays: assignment.reminderDays,
    },
    (saved) => {
      if (!original && saved.id) {
        setId(saved.id);
        setOutlookCalendar(saved.outlookCalendar);
      }
      setBaseRevision(saved.baseRevision ?? original?.revision ?? 0);
      setTitle(saved.title);
      setDate(saved.date);
      setPieceId(saved.pieceId);
      setPage(saved.page);
      assignment.restore(saved.assigneeId, saved.reminderDays);
    },
  );
  const piece = pieces.find((p) => p.id === pieceId);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || stale || invalidDate || !autosave.ready) return;
    setError("");
    setBusy(true);
    try {
      if (!(await autosave.flush()))
        throw new Error(
          "Enregistrez le brouillon avant de confirmer l’échéance.",
        );
      const revision = autosave.revision();
      if (autosave.identity && revision === undefined)
        throw new Error("La version du brouillon est indisponible. Réessayez.");
      const saved = await save(
        matterId,
        id,
        baseRevision,
        {
          title,
          dueDate: date,
          assigneeId: assignment.assigneeId,
          pieceId,
          page,
          reminderDays: assignment.reminderDays,
          completed: original?.completed ?? false,
        },
        autosave.identity && revision !== undefined
          ? { ...autosave.identity, key: draftKey, revision }
          : undefined,
        outlookCalendar,
      );
      autosave.consumed(revision);
      onSaved?.(saved);
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
      if (original && (cause as { status?: number }).status === 409)
        onConflict?.();
    } finally {
      setBusy(false);
    }
  }
  const heading = original ? "Modifier l’échéance" : "Nouvelle échéance";
  if (!assignment.loaded || !autosave.ready)
    return (
      <Modal title={heading} onClose={onClose}>
        <p className="note-form" role="status">
          Ouverture de l’échéance…
        </p>
      </Modal>
    );
  return (
    <Modal title={heading} onClose={onClose} closeDisabled={busy}>
      <form className="note-form deadline-form" onSubmit={submit} inert={busy}>
        {autosave.status}
        {stale && original && (
          <div className="field-help">
            <p>
              L’échéance a changé depuis votre saisie. Valeurs actuelles du
              dossier · {original.title}, {formatDate(original.dueDate)},{" "}
              {original.completed ? "traitée" : "à traiter"},{" "}
              {original.assigneeName}, {original.sourceLabel}
              {original.page ? " · page " + original.page : ""},{" "}
              {original.reminderDays === null
                ? "sans rappel"
                : "rappel à " + original.reminderDays + " jour(s)"}
              .
            </p>
            <button
              type="button"
              className="secondary"
              ref={focusRow}
              onClick={() => {
                setError("");
                setBaseRevision(original.revision);
                titleField.current?.focus();
              }}
            >
              Reprendre ma saisie sur cette version
            </button>
          </div>
        )}
        {outlook && (
          <p>
            Outlook propose le {formatDate(outlook.date)} · {outlook.label}.{" "}
            {original &&
              "Date actuelle du dossier · " +
                formatDate(original.dueDate) +
                ". "}
            Vérifiez la date sur la source avant de confirmer.
          </p>
        )}
        {suggestion && (
          <p>
            Vérifiez la date proposée dans cet extrait. « {suggestion.excerpt} »
          </p>
        )}
        <label>
          Intitulé de l’échéance
          <input
            ref={titleField}
            autoFocus
            required
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {original?.pieceId === null ? (
          <p>{original.sourceLabel}</p>
        ) : (
          <label>
            Pièce source
            <select
              required
              value={pieceId ?? ""}
              onChange={(e) => {
                setPieceId(e.target.value);
                setPage(null);
              }}
            >
              <option value="">Choisir une pièce du dossier</option>
              {!piece && original && pieceId === original.pieceId && (
                <option value={pieceId ?? ""}>
                  {original.sourceLabel} · indisponible
                </option>
              )}
              {pieces.map((p) => (
                <option key={p.id} value={p.id}>
                  N° {p.number} · {p.label || p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {piece && (
          <label>
            Page ou bloc source
            <select
              value={page ?? ""}
              onChange={(e) =>
                setPage(e.target.value ? Number(e.target.value) : null)
              }
            >
              <option value="">Pièce entière</option>
              {piece.pages.map((p) => (
                <option key={p.number} value={p.number}>
                  {p.number}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {original?.pieceId === null
            ? "Date de renvoi vérifiée"
            : "Date vérifiée sur la pièce"}
          <input
            required
            type="date"
            min={original?.hearingDate ?? "1000-01-01"}
            max="9999-12-31"
            aria-invalid={invalidDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {invalidDate && (
          <p role="alert">
            La date de renvoi doit être postérieure à l’audience.
          </p>
        )}
        {assignment.fields}
        {assignment.error && <p role="alert">{assignment.error}</p>}
        {error && !stale && (
          <p role="alert" tabIndex={-1} ref={focusRow}>
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="secondary" onClick={onClose}>
            Annuler
          </button>
          <button
            type="submit"
            className="primary"
            disabled={
              busy ||
              stale ||
              invalidDate ||
              !assignment.ready ||
              !autosave.ready
            }
          >
            Confirmer l’échéance
          </button>
        </div>
      </form>
    </Modal>
  );
}

type PanelProps = {
  matter?: Pick<Matter, "id">;
  target?: { id: string; onDone: () => void };
  focusId?: string;
  pieces: Piece[];
  readOnly: boolean;
  onPiece: (p: Piece, page?: number) => void;
  onVersion: (draftId: string, versionId: string) => void;
  onMatter?: (id: string, rowId: string) => void;
};
export function DeadlinePanel({
  matter,
  target,
  focusId,
  pieces,
  readOnly,
  onPiece,
  onVersion,
  onMatter,
}: PanelProps) {
  const path = matter ? "/matters/" + matter.id + "/deadlines" : "/deadlines";
  const { rows, loading, error, reload } = useDeadlines(
    target ? path + "?assigned=" + target.id : path,
  );
  const [outlook, setOutlook] = useState<CalendarPreview>();
  const [edit, setEdit] = useState<Deadline | "new">();
  const [resumeKey, setResumeKey] = useState<string>();
  useResumeInput(matter?.id ?? "", (key) => {
    if (!matter || readOnly || loading || !key.startsWith("deadline-")) return;
    const row = rows.find((d) => key === "deadline-" + d.id);
    if (
      !row &&
      key !== "deadline-new" &&
      !key.startsWith("deadline-outlook-") &&
      !pieces.some(
        (p) =>
          p.matterId === matter.id && key.startsWith("deadline-" + p.id + "-"),
      )
    )
      return;
    setResumeKey(key);
    setEdit(row ?? "new");
    return true;
  });
  const [done, setDone] = useState(false);
  const [arrivalId, setArrivalId] = useState(focusId);
  useEffect(() => {
    setArrivalId(focusId);
    if (focusId) setDone(false);
  }, [focusId]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const panel = useRef<HTMLElement>(null);
  const filter = useRef<HTMLSelectElement>(null);
  const create = useRef<HTMLButtonElement>(null);
  const destination = useRef<{
    id: string;
    revision: number;
    toFilter: boolean;
  } | null>(null);
  // The refreshed list can arrive after the dialog closes. Wait for the
  // actual saved revision and don't displace a user who has moved on.
  useLayoutEffect(() => {
    const goal = destination.current;
    if (!goal || busy || edit) return;
    if (error) {
      destination.current = null;
      return;
    }
    if (!rows.some((r) => r.id === goal.id && r.revision >= goal.revision))
      return;
    destination.current = null;
    if (
      document.activeElement !== document.body &&
      document.activeElement !== create.current
    )
      return;
    const element = goal.toFilter
      ? filter.current
      : panel.current?.querySelector<HTMLElement>(
          `[data-deadline-id="${CSS.escape(goal.id)}"]`,
        );
    element?.focus();
  }, [busy, edit, rows, error, done]);
  const date = today();
  const selected = target && rows[0];
  const inMatter = matter
    ? pieces.filter(
        (p) => p.matterId === matter.id && p.id !== selected?.pieceId,
      )
    : pieces;
  if (selected?.sourcePiece) inMatter.push(selected.sourcePiece);
  const visible = rows.filter((r) => r.completed === done);
  async function toggle({ sourcePiece, ...row }: DeadlineRow) {
    setBusy(true);
    setFailure("");
    try {
      const saved = await save(row.matterId, row.id, row.revision, {
        ...row,
        completed: !row.completed,
      });
      if (target) target.onDone();
      else {
        destination.current = {
          id: saved.id,
          revision: saved.revision,
          toFilter: saved.completed,
        };
        setDone(false);
      }
    } catch (e) {
      setFailure((e as Error).message);
      reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      ref={panel}
      id="dossier-echeances"
      className="matter-notebook"
      aria-label={matter ? "Échéances du dossier" : "Échéancier de l’espace"}
    >
      {!target && (
        <div className="section-heading piece-heading">
          <h2>{matter ? "Échéances du dossier" : "Échéancier de l’espace"}</h2>
          {matter && !readOnly && inMatter.length > 0 && (
            <button
              ref={create}
              className="secondary"
              onClick={() => setEdit("new")}
            >
              Ajouter une échéance
            </button>
          )}
        </div>
      )}
      {!target && !matter && !readOnly && <CalendarSubscription />}
      {!target && matter && !readOnly && (
        <Connections
          key={matter.id}
          mid={matter.id}
          rows={rows}
          disabled={loading || busy}
          hasPieces={inMatter.length > 0}
          onChoose={(event, row) => {
            setOutlook(event);
            setResumeKey(
              row ? "deadline-" + row.id : "deadline-outlook-" + event.id,
            );
            setEdit(row ?? "new");
          }}
        />
      )}
      {!target && matter && (done || rows.some((r) => r.completed)) && (
        <label className="note-filter">
          Afficher les échéances
          <select
            ref={filter}
            value={done ? "done" : "open"}
            onChange={(e) => {
              // A filter change must not replay the original reminder link
              // when the same deadline reappears in another list.
              setArrivalId(undefined);
              setDone(e.target.value === "done");
            }}
          >
            <option value="open">À traiter</option>
            <option value="done">Traitées</option>
          </select>
        </label>
      )}
      {(error || failure) && (
        <p role="alert">
          {error || failure}{" "}
          <button
            className="text-button"
            onClick={() => {
              setFailure("");
              reload();
            }}
          >
            Actualiser
          </button>
        </p>
      )}
      {loading ? (
        <p role="status">Chargement des échéances…</p>
      ) : (
        !error &&
        !visible.length && (
          <p>
            {target
              ? "Cette échéance ne figure plus dans vos actions à traiter."
              : done
                ? "Aucune échéance traitée."
                : matter && !inMatter.length && !readOnly
                  ? "Ajoutez une pièce au dossier pour y rattacher une échéance."
                  : "Aucune échéance à traiter."}
          </p>
        )
      )}
      {visible.map((r) => {
        const report = r.hearingSource;
        const source = inMatter.find(
          (p) => p.id === r.pieceId && p.matterId === r.matterId,
        );
        return (
          <article
            className="matter-note"
            key={r.matterId + r.id}
            tabIndex={-1}
            data-deadline-id={r.id}
            ref={arrivalId === r.id ? focusRow : undefined}
          >
            <small>
              {r.completed
                ? "Traitée"
                : r.dueDate < date
                  ? "En retard"
                  : r.dueDate === date
                    ? "Aujourd’hui"
                    : "À venir"}{" "}
              · <time dateTime={r.dueDate}>{formatDate(r.dueDate)}</time> ·{" "}
              {r.assigneeName}
            </small>
            <h3>{r.title}</h3>
            {!r.completed && r.calendarCode && (
              <small>Repère agenda · {r.calendarCode}</small>
            )}
            {!matter && onMatter && (
              <button
                className="text-button"
                onClick={() => onMatter(r.matterId, r.id)}
              >
                {r.matterTitle}
              </button>
            )}
            {report ? (
              <button
                className="text-button"
                onClick={() => onVersion(report.draftId, report.versionId)}
              >
                Ouvrir la source · {r.sourceLabel}
              </button>
            ) : source ? (
              <button
                className="text-button"
                onClick={() => onPiece(source, r.page ?? undefined)}
              >
                Ouvrir la source · {source.label || source.name}
                {r.page !== null && " · page / bloc " + r.page}
              </button>
            ) : (
              <small>
                {r.sourceLabel} ·{" "}
                {r.pieceId === null
                  ? "version Word indisponible"
                  : "pièce source indisponible"}
              </small>
            )}
            {!r.completed && r.remindOn && (
              <small>
                Rappel pour {r.assigneeName} le {formatDate(r.remindOn)}
              </small>
            )}
            {!r.completed && (
              <button
                className="text-button"
                onClick={() =>
                  void exportDates(r.id, r.matterId).catch((e) =>
                    setFailure(e.message),
                  )
                }
              >
                Exporter la date (.ics)
              </button>
            )}
            {matter && !readOnly && (
              <div className="matter-work-actions">
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => setEdit(r)}
                >
                  Modifier l’échéance
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void toggle(r)}
                >
                  {r.completed
                    ? "Rouvrir l’échéance"
                    : "Marquer l’échéance comme traitée"}
                </button>
              </div>
            )}
          </article>
        );
      })}
      {edit && matter && (
        <DeadlineForm
          matterId={matter.id}
          pieces={inMatter}
          original={
            edit === "new"
              ? undefined
              : (rows.find((r) => r.id === edit.id) ?? edit)
          }
          onConflict={reload}
          onSaved={(saved) => {
            if (target) return;
            if (edit === "new" || saved.completed !== done) {
              destination.current = {
                id: saved.id,
                revision: saved.revision,
                toFilter: false,
              };
              setDone(saved.completed);
            }
          }}
          resumeKey={resumeKey}
          outlook={outlook}
          onClose={() => {
            setOutlook(undefined);
            setResumeKey(undefined);
            setEdit(undefined);
          }}
        />
      )}
    </section>
  );
}

export function DeadlineReminders({
  onMatter,
  compact = false,
}: {
  onMatter: (id: string, rowId: string) => void;
  compact?: boolean;
}) {
  const { rows, error, reload } = useDeadlines("/deadlines/reminders", true);
  if (!rows.length && !error) return null;
  const title = error
    ? "Rappels indisponibles"
    : "Mes rappels d’échéances (" + rows.length + ")";
  const items = error ? (
    <button className="text-button" onClick={reload}>
      Réessayer
    </button>
  ) : (
    rows.map((r) => (
      <button
        className="text-button"
        key={r.matterId + r.id}
        onClick={(event) => {
          const panel = event.currentTarget.closest("details");
          if (panel) panel.open = false;
          event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
          onMatter(r.matterId, r.id);
        }}
      >
        {r.title} · {formatDate(r.dueDate)} · {r.matterTitle}
      </button>
    ))
  );
  return (
    <aside
      className={compact ? "desk-reminders" : "deadline-reminders"}
      aria-label="Rappels d’échéances"
    >
      {compact ? (
        <>
          <button
            popoverTarget="desk-alerts"
            className="desk-bell"
            aria-label={title}
            title={title}
          >
            <Bell size={18} />
            {error ? "!" : rows.length}
          </button>
          <div popover="auto" id="desk-alerts">
            <h2>{title}</h2>
            {items}
          </div>
        </>
      ) : error ? (
        <>
          {title}. {items}
        </>
      ) : (
        <details>
          <summary>{title}</summary>
          {items}
        </details>
      )}
    </aside>
  );
}
