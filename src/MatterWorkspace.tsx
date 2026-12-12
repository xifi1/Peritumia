import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  CaretRight,
  Check,
  ClockCounterClockwise,
  Paperclip,
  FolderOpen,
  ArrowUpRight,
  FileText,
  Files,
  GearSix,
  ListBullets,
  LockSimple,
  MagnifyingGlass,
  Plus,
  Users,
} from "@phosphor-icons/react";
import { Modal } from "./components";
import { api } from "./api";
import type { Draft, Matter, Piece, Conversation } from "./types";
import type { FollowupData } from "../shared/client-followup";
import { today, useDeadlines } from "./Deadlines";
import "./matter-workspace.css";

const sections = {
  overview: "Vue d’ensemble",
  pieces: "Pièces",
  travaux: "Travaux",
  analyse: "Analyse",
  echeances: "Échéances",
  client: "Suivi client",
  suivi: "Chronologie et passation",
  entreprises: "Entreprises",
  audience: "Dossier de plaidoirie",
  "contrats-signes": "Contrats signés",
  remises: "Remise et Télérecours",
  revue: "Revue documentaire",
  citations: "Références juridiques",
  conclusions: "Conclusions adverses",
  execution: "Exécution des décisions",
  options: "Premier rendez-vous",
  honoraires: "Honoraires",
  aide: "Aide juridictionnelle",
  gestion: "Gestion du dossier",
};
export type MatterSection = keyof typeof sections;
type LitigationSection = "citations" | "conclusions" | "execution";
type Panel = Exclude<MatterSection, LitigationSection> | "litige";
export const isLitigationSection = (s: MatterSection): s is LitigationSection =>
  s === "citations" || s === "conclusions" || s === "execution";
const direct: MatterSection[] = [
  "overview",
  "pieces",
  "travaux",
  "analyse",
  "echeances",
  "client",
];
const compact: MatterSection[] = ["overview", "pieces", "analyse"];
const groups: [string, MatterSection[]][] = [
  [
    "Dossier",
    ["overview", "pieces", "travaux", "suivi", "echeances", "gestion"],
  ],
  [
    "Étude et contentieux",
    [
      "analyse",
      "revue",
      "citations",
      "conclusions",
      "audience",
      "remises",
      "execution",
    ],
  ],
  [
    "Client et activité",
    [
      "client",
      "options",
      "entreprises",
      "contrats-signes",
      "honoraires",
      "aide",
    ],
  ],
];
const synonyms: Partial<Record<MatterSection, string>> = {
  pieces: "bordereau pièces jointes courriels messages e-barreau mail",
  travaux: "documents word recherches conversations modèles",
  analyse:
    "stratégie graphe faits contradictions avocat adverse synthèse contre-arguments",
  gestion:
    "parties coordonnées conflits confidentialité accès procédures clôture fermer rouvrir suppression supprimer",
  echeances: "agenda calendrier délais rappels",
  client: "espace client portail justificatifs demandes dépôt relance",
  citations: "judilibre jurisprudence veille alertes citations comparatif",
  audience: "audience plaidoirie retour",
  suivi: "timeline faits vérifications notes",
  honoraires: "provision temps diligences",
  remises: "masquage occultation PDF",
};
const normalize = (value: string) =>
  value
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim();

function Directory({
  current,
  choose,
  close,
}: {
  current: MatterSection;
  choose: (s: MatterSection) => void;
  close: () => void;
}) {
  const [query, filter] = useState("");
  const matches = groups
    .map(([label, ids]) => ({
      label,
      ids: ids.filter((id) =>
        normalize(sections[id] + " " + (synonyms[id] ?? "")).includes(
          normalize(query),
        ),
      ),
    }))
    .filter((g) => g.ids.length);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer:fine)").matches) field.current?.focus();
  }, []);
  return (
    <Modal title="Rubriques du dossier" wide onClose={close}>
      <div className="matter-index">
        <label className="search-input">
          <MagnifyingGlass size={18} />
          <input
            ref={field}
            type="search"
            aria-label="Filtrer les rubriques"
            placeholder="Rechercher une rubrique…"
            value={query}
            onChange={(e) => filter(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                matches.length === 1 &&
                matches[0].ids.length === 1
              )
                choose(matches[0].ids[0]);
            }}
          />
        </label>
        <div className="matter-index-groups">
          {matches.map(({ label, ids }) => (
            <div key={label}>
              <h3>{label}</h3>
              {ids.map((id) => (
                <button
                  key={id}
                  data-section={id}
                  aria-current={current === id ? "page" : undefined}
                  onClick={() => choose(id)}
                >
                  {sections[id]}
                  {current === id && <Check size={16} />}
                </button>
              ))}
            </div>
          ))}
        </div>
        {!matches.length && (
          <p role="status">
            Aucune rubrique trouvée.{" "}
            <button
              className="text-button"
              onClick={() => {
                filter("");
                field.current?.focus();
              }}
            >
              Effacer la recherche
            </button>
          </p>
        )}
      </div>
    </Modal>
  );
}

type SummaryProps = {
  matter: Matter;
  pieces: Piece[];
  drafts: Draft[];
  conversations: Conversation[];
  readOnly: boolean;
  onDraft: (d: Draft) => void;
  onConversation: (c: Conversation) => void;
  onPiece: (p: Piece) => void;
  onCreate: () => void;
  onImport: () => void;
  uploading: boolean;
  onSelect: (section: MatterSection, rowId?: string) => void;
};
const format = (date: string) =>
  new Date(date).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function Overview({
  matter,
  pieces,
  drafts,
  conversations,
  readOnly,
  onDraft,
  onConversation,
  onPiece,
  onCreate,
  onImport,
  uploading,
  onSelect,
}: SummaryProps) {
  const path = "/matters/" + matter.id;
  const { rows, loading, error, reload } = useDeadlines(path + "/deadlines");
  const dates = rows
    .filter((d) => !d.completed)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const [follow, setFollow] = useState<FollowupData>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    api<FollowupData>(path + "/client", undefined, "GET", request.signal)
      .then((data) => {
        if (!request.signal.aborted) setFollow(data);
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [path]);
  const pending = follow?.requests.filter((r) => !r.received) ?? [];
  const works = [
    ...drafts.map((d) => ({ ...d, kind: "Document", open: () => onDraft(d) })),
    ...(readOnly
      ? []
      : conversations.map((c) => ({
          ...c,
          kind: "Échange",
          open: () => onConversation(c),
        }))),
  ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const recent = [...pieces].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  function heading(section: MatterSection, title: string, count?: number) {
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
        {loading ? (
          <p>Chargement des échéances…</p>
        ) : error ? (
          <p role="alert">
            {error}{" "}
            <button className="text-button" onClick={reload}>
              Réessayer
            </button>
          </p>
        ) : !dates.length ? (
          <p>Aucune échéance en cours.</p>
        ) : (
          dates.slice(0, 3).map((d) => {
            const date = new Date(d.dueDate + "T12:00:00"),
              late = d.dueDate < today();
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
                    {d.dueDate === today()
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
        )}
      </section>
      <section className="brief-followup" aria-label="Suivi du client">
        {heading("client", "Pièces attendues", pending.length || undefined)}
        {failed ? (
          <p role="alert">
            Suivi client indisponible.{" "}
            <button className="text-button" onClick={() => onSelect("client")}>
              Ouvrir le suivi
            </button>
          </p>
        ) : !follow ? (
          <p>Chargement du suivi…</p>
        ) : pending.length ? (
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
        )}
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
        {!readOnly && (
          <button
            className="text-button brief-add"
            disabled={uploading}
            onClick={onImport}
          >
            <Plus size={16} />
            {uploading ? "Import en cours…" : "Importer des pièces"}
          </button>
        )}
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
        {!readOnly && (
          <button className="text-button brief-add" onClick={onCreate}>
            <Plus size={16} />
            Nouveau document
          </button>
        )}
      </section>
    </div>
  );
}

type Props = SummaryProps & {
  section: MatterSection;
  onBack: () => void;
  onStart: (preparation: { text: string; pieces: string[] }) => void;
  preparingDisabled: boolean;
  panels: Record<Exclude<Panel, "overview">, ReactNode>;
};
function MatterRequest({
  pieces,
  onStart,
  preparingDisabled,
}: Pick<Props, "pieces" | "onStart" | "preparingDisabled">) {
  const [text, setText] = useState("");
  const [selection, setSelection] = useState<string[]>();
  const [editing, edit] = useState<string[]>();
  const opener = useRef<HTMLButtonElement>(null);
  const selected = pieces.filter((p) => !selection || selection.includes(p.id));
  function close() {
    edit(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  }
  return (
    <>
      <form
        id="matter-request"
        className="composer matter-request"
        onSubmit={(event) => {
          event.preventDefault();
          if (!preparingDisabled)
            onStart({ text, pieces: selected.map((p) => p.id) });
        }}
      >
        <textarea
          aria-label="Préparer une demande sur ce dossier"
          placeholder="Que souhaitez-vous vérifier ?"
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="composer-bottom">
          {pieces.length > 0 && (
            <button
              type="button"
              className="request-sources"
              ref={opener}
              aria-haspopup="dialog"
              title="Choisir les pièces de la demande"
              onClick={() => edit(selected.map((p) => p.id))}
            >
              <Paperclip size={17} />
              {selected.length} pièce{selected.length > 1 ? "s" : ""}
              {selected.length !== pieces.length && " sur " + pieces.length}
            </button>
          )}
          <button className="primary" disabled={preparingDisabled}>
            Ouvrir l’assistant
            <ArrowUpRight size={16} />
          </button>
        </div>
      </form>
      {editing && (
        <Modal title="Pièces de la demande" onClose={close}>
          <form
            className="request-choice"
            onSubmit={(event) => {
              event.preventDefault();
              setSelection(editing);
              close();
            }}
          >
            <div className="request-choice-head">
              <button
                className="text-button"
                type="button"
                onClick={() => edit(pieces.map((p) => p.id))}
              >
                Tout sélectionner
              </button>
              <button
                className="text-button"
                type="button"
                onClick={() => edit([])}
              >
                Tout retirer
              </button>
            </div>
            <div className="request-checks">
              {pieces.map((p) => (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    checked={editing.includes(p.id)}
                    onChange={(event) =>
                      edit(
                        event.target.checked
                          ? [...editing, p.id]
                          : editing.filter((id) => id !== p.id),
                      )
                    }
                  />
                  {p.number ? "N° " + p.number + " · " : ""}
                  {p.label || p.name}
                </label>
              ))}
            </div>
            <div className="button-row">
              <button type="button" className="secondary" onClick={close}>
                Annuler
              </button>
              <button className="primary">Appliquer la sélection</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export default function MatterWorkspace(props: Props) {
  const { matter, section, onSelect, onBack, panels, readOnly } = props;
  const [showIndex, show] = useState(false);
  const tabs =
    direct.includes(section) && !compact.includes(section)
      ? ["overview", "pieces", section]
      : compact;
  const active: Panel = isLitigationSection(section) ? "litige" : section;
  // Mount on first use, then keep local form state. Access logging runs on entry.
  const [visited, remember] = useState<Set<Panel>>(
    () => new Set(["gestion", active]),
  );
  useEffect(() => {
    if (!visited.has(active)) remember(new Set([...visited, active]));
  }, [active, visited]);
  const target = useRef<HTMLDivElement>(null),
    listButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    (first.current ? title.current : target.current)?.focus({
      preventScroll: true,
    });
    first.current = false;
  }, [section]);
  function choose(id: MatterSection) {
    show(false);
    if (id === section) {
      requestAnimationFrame(() =>
        target.current?.focus({ preventScroll: true }),
      );
      window.scrollTo({ top: 0, behavior: "instant" });
    } else onSelect(id);
  }
  const access =
    matter.visibility === "private"
      ? "Privé"
      : matter.restricted
        ? "Accès restreint"
        : "Partagé avec le cabinet";
  return (
    <div
      className="standard-content matter-journey matter-space"
      data-overview={section === "overview"}
    >
      <div className="matter-trail">
        <button className="text-button" onClick={onBack}>
          <ArrowLeft size={16} />
          Tous les dossiers
        </button>
        <span>{matter.reference}</span>
        {matter.closedAt && <strong>Dossier clos</strong>}
        <button
          className="brief-settings"
          aria-label="Gestion du dossier"
          aria-description={access}
          title="Coordonnées, accès, procédures et clôture"
          onClick={() => choose("gestion")}
        >
          {matter.visibility === "private" || matter.restricted ? (
            <LockSimple size={15} />
          ) : (
            <Users size={15} />
          )}
          <span>{access}</span>
          <GearSix size={17} />
        </button>
      </div>
      <div className="matter-title">
        <span className="matter-symbol" aria-hidden="true">
          <FolderOpen size={22} />
        </span>
        <div>
          <h1 ref={title} tabIndex={-1}>
            {matter.title}
          </h1>
          <p>
            {[
              matter.client,
              matter.area,
              matter.court,
              matter.docket && "RG " + matter.docket,
            ]
              .filter(Boolean)
              .map((text, i) => (
                <span key={i}>{text}</span>
              ))}
          </p>
        </div>
        {!readOnly && section !== "overview" && (
          <button
            className="primary"
            disabled={props.preparingDisabled}
            type="submit"
            form="matter-request"
          >
            <Plus size={17} />
            Travailler sur ce dossier
          </button>
        )}
      </div>
      <nav aria-label="Dans ce dossier" className="matter-tabs">
        {direct.map((id) => (
          <button
            key={id}
            data-section={id}
            data-compact={tabs.includes(id)}
            aria-current={section === id ? "page" : undefined}
            onClick={() => choose(id)}
          >
            {id === "overview" ? (
              <>
                <span className="full-label">{sections[id]}</span>
                <span className="compact-label">Aperçu</span>
              </>
            ) : (
              sections[id]
            )}
            {id === "pieces" && !!props.pieces.length && (
              <small>{props.pieces.length}</small>
            )}
          </button>
        ))}
        <button
          ref={listButton}
          className="brief-index"
          aria-haspopup="dialog"
          aria-expanded={showIndex}
          onClick={() => show(true)}
          aria-label="Toutes les rubriques du dossier"
          aria-current={!direct.includes(section) ? "page" : undefined}
        >
          <ListBullets size={18} />
          <span className="full-label">
            {direct.includes(section) ? "Rubriques" : sections[section]}
          </span>
          <span className="compact-label">Rubriques</span>
        </button>
        {showIndex && (
          <Directory
            current={section}
            choose={choose}
            close={() => {
              show(false);
              requestAnimationFrame(() => listButton.current?.focus());
            }}
          />
        )}
      </nav>
      <div
        className="matter-body"
        ref={target}
        tabIndex={-1}
        role="group"
        aria-label={sections[section]}
        data-current-section={section}
      >
        {!readOnly && (
          <div hidden={section !== "overview"}>
            <MatterRequest
              pieces={props.pieces}
              onStart={props.onStart}
              preparingDisabled={props.preparingDisabled}
            />
          </div>
        )}
        {section === "overview" && <Overview {...props} />}
        {Object.entries(panels).map(
          ([key, content]) =>
            (active === key || visited.has(key as Panel)) && (
              <div key={key} className="matter-panel" hidden={active !== key}>
                {content}
              </div>
            ),
        )}
      </div>
    </div>
  );
}
