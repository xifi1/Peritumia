import { useEffect, useRef, useState } from "react";
import {
  ArrowClockwise,
  CaretDown,
  CaretUp,
  Eye,
  NotePencil,
  Copy,
  WarningCircle,
} from "@phosphor-icons/react";
import { draftIndexChanged, useDraftStore, type DraftRow } from "./inputDrafts";
import { destination } from "./draftDestinations";
import { Modal } from "./components";
import type { State } from "./types";
import { DeskSearch, normalizeSearch } from "./DeskSearch";
import "./matter-directory.css";
import "./resume-work.css";

type OpenDraft = DraftRow & { values: object | null };
const format = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const isOld = (row: DraftRow) =>
  row.updatedAt === null || row.updatedAt <= Date.now() - 14 * 86400000;
const fieldLabels: Record<string, string> = {
  text: "Texte",
  title: "Intitulé",
  prompt: "Demande",
  label: "Libellé",
  subject: "Objet",
  court: "Juridiction",
  name: "Nom",
  client: "Client",
  area: "Domaine",
  reference: "Référence",
  date: "Date",
  day: "Jour",
  reminderDays: "Rappel avant l’échéance",
  notes: "Notes",
  attendees: "Présents",
  actions: "Actions",
  dates: "Dates",
  content: "Contenu",
  answers: "Réponses",
  comment: "Commentaire",
  description: "Description",
  body: "Texte",
  quote: "Extrait",
  excerpt: "Passage",
  request: "Demande",
  response: "Réponse",
  note: "Note",
  instruction: "Instruction",
  dueDate: "Échéance",
  version: "Version",
  page: "Page",
  clause: "Clause",
  email: "Courriel",
  parties: "Parties",
  role: "Rôle",
  message: "Message",
  query: "Recherche",
  details: "Précisions",
};
function status(row: DraftRow) {
  if (row.issue === "conflict") return "En conflit";
  if (row.issue === "failed") return "Enregistrement en échec";
  if (row.updatedAt === null) return "Date inconnue";
  return isOld(row) ? "Ancien" : "";
}
export function DraftPreview({
  draft,
  onClose,
  unavailable = false,
  title,
  context,
  onResume,
  busy,
  error,
}: {
  draft: OpenDraft;
  onClose: () => void;
  unavailable?: boolean;
  title?: string;
  context?: string;
  onResume?: () => void;
  busy?: boolean;
  error?: string;
}) {
  const [copied, setCopied] = useState("");
  const entries: { label: string; value: string; display: string }[] = [];
  function renderFields(obj: object, prefix = "", depth = 0) {
    if (depth > 10) return;
    for (const [k, v] of Object.entries(obj)) {
      if (
        v === null ||
        v === "" ||
        v === undefined ||
        (k === "selection" &&
          Array.isArray(v) &&
          (draft.key.startsWith("assistant:") ||
            draft.key === "matter-request")) ||
        /(^id$|Ids?$|token|password|secret|base64|digest|apiKey|[Rr]evision|^offset$|^hash$|^[0-9a-f]{8}-[0-9a-f]{4}-)/.test(
          k,
        )
      )
        continue;
      const label =
        prefix +
        (/^[0-9]+$/.test(k)
          ? Number(k) + 1
          : Object.hasOwn(fieldLabels, k)
            ? fieldLabels[k]
            : "");
      if (typeof v === "object")
        renderFields(
          v,
          label && label !== prefix ? label + " · " : prefix,
          depth + 1,
        );
      else if (typeof v === "string" || (typeof v === "number" && label)) {
        const value = String(v);
        let display = value;
        if (k === "reminderDays" && /^\d+$/.test(value)) {
          display =
            Number(v) === 0
              ? "Le jour même"
              : value + (Number(v) === 1 ? " jour" : " jours");
        }
        if (
          ["date", "dueDate", "day"].includes(k) &&
          /^\d{4}-\d{2}-\d{2}$/.test(value)
        ) {
          const day = new Date(value + "T12:00:00");
          if (!Number.isNaN(day.getTime()))
            display = day.toLocaleDateString("fr-FR", { dateStyle: "long" });
        }
        entries.push({ label: label.replace(/ · $/, ""), value, display });
      }
    }
  }
  if (draft.values) renderFields(draft.values);
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        entries
          .map(({ label, value }) => [label, value].filter(Boolean).join("\n"))
          .join("\n\n"),
      );
      setCopied("Texte copié.");
    } catch {
      setCopied("Sélectionnez le texte pour le copier.");
    }
  }
  return (
    <Modal
      workspace
      title={title ?? destination(draft.key).label}
      onClose={onClose}
    >
      <div className="modal-form draft-preview">
        {context && (
          <p>
            {context}
            {draft.updatedAt && " · " + format.format(draft.updatedAt)}
          </p>
        )}
        {unavailable && (
          <p>
            Cette saisie dépend d’une source ou d’une version à rouvrir. Vous
            pouvez récupérer le texte du brouillon ici.
          </p>
        )}
        {entries.length ? (
          <dl tabIndex={0} aria-label="Contenu du brouillon">
            {entries.map(({ label, display }, i) => (
              <div key={i}>
                <dt>{label || "Contenu"}</dt>
                <dd>{display}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            Ce brouillon contient uniquement des sélections ou des réglages.
          </p>
        )}
        <span role="status">{copied}</span>
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          {entries.length > 0 && (
            <button className="secondary" onClick={copy}>
              <Copy size={16} aria-hidden /> Copier le texte
            </button>
          )}
          {onResume ? (
            <button className="primary" onClick={onResume} disabled={busy}>
              Reprendre
            </button>
          ) : (
            <button className="primary" onClick={onClose}>
              Fermer
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
export default function ResumeWork({
  state,
  onResume,
}: {
  state: State;
  onResume: (draft: OpenDraft) => Promise<void>;
}) {
  const store = useDraftStore();
  const [rows, setRows] = useState<DraftRow[]>();
  const [filter, setFilter] = useState("all");
  const [expanded, expand] = useState(false);
  const [query, search] = useState("");
  const [error, setError] = useState("");
  const [refresh, update] = useState(0);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<OpenDraft>();
  const previewTrigger = useRef<HTMLButtonElement | null>(null);
  function closePreview() {
    setPreview(undefined);
    requestAnimationFrame(() =>
      previewTrigger.current?.focus({ preventScroll: true }),
    );
  }
  useEffect(() => {
    if (!store) return;
    let active: AbortController | undefined;
    let timer: number;
    function read() {
      window.clearTimeout(timer);
      active?.abort();
      const controller = new AbortController();
      active = controller;
      void store!
        .index(controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setRows(result);
          setError("");
        })
        .catch((e: Error) => {
          if (!controller.signal.aborted) {
            setRows(undefined);
            setError(e.message);
          }
        });
    }
    function changed() {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 500);
    }
    read();
    window.addEventListener(draftIndexChanged, changed);
    window.addEventListener("focus", read);
    window.addEventListener("online", read);
    return () => {
      active?.abort();
      window.clearTimeout(timer);
      window.removeEventListener(draftIndexChanged, changed);
      window.removeEventListener("focus", read);
      window.removeEventListener("online", read);
    };
  }, [store, refresh]);
  if (!store || (!rows && !error)) return null;
  async function open(row: DraftRow, resume: boolean) {
    setBusy(true);
    setError("");
    try {
      const draft = { ...row, values: await store!.inspect(row) };
      if (resume) {
        await onResume(draft);
        setPreview(undefined);
      } else setPreview(draft);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const titles = new Map(state.matters.map((m) => [m.id, m.title]));
  const all = (rows ?? []).map((row) => ({
    row,
    label: destination(row.key, state.teamTemplates).label,
    title: row.matterId
      ? (titles.get(row.matterId) ?? "Dossier indisponible")
      : "Hors dossier",
  }));
  const words = normalizeSearch(query).split(" ");
  const shown = expanded
    ? all.filter(({ row, label, title }) => {
        if (filter === "old" && !isOld(row)) return false;
        if (filter === "issue" && !row.issue) return false;
        const index = normalizeSearch(label + " " + title);
        return words.every((word) => index.includes(word));
      })
    : all.slice(0, 3);
  const toggleLabel = expanded
    ? "Réduire"
    : "Tous les brouillons (" + all.length + ")";
  return (
    <section className="resume-work" aria-label="Reprendre mon travail">
      <div className="section-heading resume-head">
        <h2>Reprendre mon travail</h2>
        <button
          className="icon-button resume-reload"
          aria-label="Actualiser les brouillons"
          title="Actualiser les brouillons"
          onClick={() => update((v) => v + 1)}
        >
          <ArrowClockwise size={16} aria-hidden />
        </button>
        {(all.length > 0 || expanded) && (
          <button
            className="text-button"
            aria-expanded={expanded}
            aria-label={toggleLabel}
            onClick={() => expand(!expanded)}
          >
            {expanded ? (
              "Réduire"
            ) : (
              <span>
                Tous<span className="resume-detail"> les brouillons</span> (
                {all.length})
              </span>
            )}
            {expanded ? (
              <CaretUp size={14} aria-hidden />
            ) : (
              <CaretDown size={14} aria-hidden />
            )}
          </button>
        )}
      </div>
      {error && !preview && <p role="alert">{error}</p>}
      {expanded && (
        <div className="directory-tools resume-filters">
          <DeskSearch
            label="Rechercher un brouillon"
            placeholder="Dossier ou type de saisie"
            value={query}
            onChange={search}
          />
          <select
            aria-label="État des brouillons"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">Tous les états</option>
            <option value="old">14 jours ou plus, ou sans date</option>
            <option value="issue">Conflit ou échec</option>
          </select>
        </div>
      )}
      {!shown.length && !error && (
        <p role="status">
          {all.length
            ? "Aucun résultat pour ces critères."
            : "Aucun brouillon à reprendre."}
        </p>
      )}
      {shown.map(({ row, label, title }) => (
        <div key={row.matterId + "-" + row.key} className="resume-row">
          <button
            className="resume-open"
            disabled={busy}
            onClick={() => void open(row, true)}
          >
            <NotePencil size={18} aria-hidden />
            <span className="workspace-sr">Reprendre · </span>
            <strong>{label}</strong>
            <span className="workspace-sr"> · </span>
            <span>{title}</span>
            <span className="resume-date">
              {status(row) && (
                <em>
                  {row.issue && <WarningCircle size={16} aria-hidden />}
                  {status(row)}
                </em>
              )}
              {row.updatedAt && (
                <time dateTime={new Date(row.updatedAt).toISOString()}>
                  {format.format(row.updatedAt)}
                </time>
              )}
            </span>
          </button>
          <button
            className="resume-preview"
            disabled={busy}
            onClick={(event) => {
              previewTrigger.current = event.currentTarget;
              void open(row, false);
            }}
            aria-label={"Aperçu · " + label + " · " + title}
            title="Aperçu du brouillon"
          >
            <Eye size={18} aria-hidden />
            <span className="resume-detail">Aperçu</span>
          </button>
        </div>
      ))}
      {preview && (
        <DraftPreview
          draft={preview}
          title={destination(preview.key, state.teamTemplates).label}
          context={
            preview.matterId ? titles.get(preview.matterId) : "Hors dossier"
          }
          onClose={closePreview}
          busy={busy}
          error={error}
          onResume={() => void open(preview, true)}
        />
      )}
    </section>
  );
}
