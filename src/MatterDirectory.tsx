import { useMemo, type ComponentProps, type RefObject } from "react";
import {
  EnvelopeSimple,
  FolderSimple,
  MagnifyingGlass,
  Plus,
  X,
} from "@phosphor-icons/react";
import type { State } from "./types";
import type { IntakeSummary } from "../shared/intake";
import { Empty } from "./components";
import { IntakePanel } from "./Intake";
import { DeadlinePanel } from "./Deadlines";
import SignedContracts from "./SignedContracts";
import { LegalAid } from "./LegalAid";
import "./matter-directory.css";

const views = [
  ["list", "Dossiers"],
  ["echeances", "Échéancier"],
  ["contrats-signes", "Contrats signés"],
  ["aide", "Aide juridictionnelle"],
] as const;
export type DirectoryView = (typeof views)[number][0];

type Props = {
  state: State;
  readOnly: boolean;
  team: boolean;
  showClosed: boolean;
  setShowClosed: (closed: boolean) => void;
  filter: string;
  setFilter: (filter: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  onNew: () => void;
  onTriage: () => void;
  onContact: (file: IntakeSummary) => void;
  onPiece: ComponentProps<typeof DeadlinePanel>["onPiece"];
  onVersion: ComponentProps<typeof DeadlinePanel>["onVersion"];
  onMatter: (
    id: string,
    section?: Exclude<DirectoryView, "list">,
    rowId?: string,
  ) => void;
  view: DirectoryView;
  onView: (view: DirectoryView) => void;
};

export default function MatterDirectory(props: Props) {
  const {
    state,
    readOnly,
    team,
    onNew,
    onTriage,
    onContact,
    onPiece,
    onVersion,
    onMatter,
    view,
    onView,
  } = props;
  return (
    <div className="matter-directory">
      <div className="directory-heading">
        <h1>Mes dossiers</h1>
        {!readOnly && (
          <>
            <IntakePanel team={team} onCreate={onContact} />
            <button className="secondary" onClick={onTriage}>
              <EnvelopeSimple size={17} aria-hidden />
              Classer un message
            </button>
            <button className="primary" onClick={onNew}>
              <Plus size={17} aria-hidden />
              Nouveau dossier
            </button>
          </>
        )}
      </div>
      <nav className="directory-views" aria-label="Vues des dossiers">
        {views.map(([key, label]) => (
          <button
            key={key}
            aria-current={key === view ? "page" : undefined}
            onClick={() => onView(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {view === "list" && <MatterList {...props} />}
      {view === "echeances" && (
        <DeadlinePanel
          pieces={state.pieces}
          readOnly={readOnly}
          onPiece={onPiece}
          onVersion={onVersion}
          onMatter={(id, row) => onMatter(id, "echeances", row)}
        />
      )}
      {view === "contrats-signes" && (
        <SignedContracts
          matters={state.matters}
          readOnly={readOnly}
          onMatter={(id) => onMatter(id, "contrats-signes")}
        />
      )}
      {view === "aide" && (
        <LegalAid
          matters={state.matters}
          readOnly={readOnly}
          onMatter={(id) => onMatter(id, "aide")}
        />
      )}
    </div>
  );
}

const date = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
function normalize(text: string) {
  return text
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/œ/g, "oe")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function MatterList({
  state,
  readOnly,
  showClosed,
  setShowClosed,
  filter,
  setFilter,
  searchRef,
  onMatter,
}: Props) {
  const entries = useMemo(
    () =>
      state.matters.map((matter) => ({
        matter,
        index: normalize(
          [
            matter.reference,
            matter.title,
            matter.client,
            matter.area,
            matter.court,
            matter.docket && "RG " + matter.docket,
          ].join(" "),
        ),
      })),
    [state.matters],
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const piece of state.pieces)
      result.set(piece.matterId, (result.get(piece.matterId) ?? 0) + 1);
    return result;
  }, [state.pieces]);
  const query = normalize(filter);
  const words = query.split(" ");
  const matches = entries.filter(
    ({ matter, index }) =>
      !!matter.closedAt === showClosed &&
      words.every((word) => index.includes(word)),
  );
  const clear = () => {
    setFilter("");
    searchRef.current?.focus();
  };
  return (
    <>
      <div className="directory-tools">
        <div className="segmented" role="group" aria-label="État des dossiers">
          {[false, true].map((closed) => (
            <button
              key={String(closed)}
              className={closed === showClosed ? "selected" : ""}
              aria-pressed={closed === showClosed}
              onClick={() => setShowClosed(closed)}
            >
              {closed ? "Clos" : "Actifs"}
            </button>
          ))}
        </div>
        <div className="search-input">
          <MagnifyingGlass size={18} aria-hidden />
          <input
            ref={searchRef}
            aria-label="Rechercher un dossier"
            placeholder="Client, référence, RG, tribunal…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && filter) {
                e.stopPropagation();
                clear();
              }
            }}
          />
          {filter && (
            <button aria-label="Effacer la recherche" onClick={clear}>
              <X size={16} aria-hidden />
            </button>
          )}
        </div>
        <span aria-live="polite">
          {matches.length} dossier{matches.length > 1 ? "s" : ""}
        </span>
      </div>
      {matches.length > 0 ? (
        <table
          className="directory-list"
          aria-label={showClosed ? "Dossiers clos" : "Dossiers actifs"}
        >
          <thead>
            <tr>
              <th scope="col">Dossier</th>
              <th scope="col">Référence</th>
              <th scope="col">Matière</th>
              <th scope="col">Pièces</th>
              <th scope="col">{showClosed ? "Clos le" : "Modifié le"}</th>
            </tr>
          </thead>
          <tbody>
            {matches.map(({ matter: m }) => {
              const n = counts.get(m.id) ?? 0;
              const stamp = m.closedAt || m.updatedAt;
              const id = `directory-${m.id}`;
              return (
                <tr className="directory-row" key={m.id}>
                  <td>
                    <button
                      className="directory-name"
                      data-matter-id={m.id}
                      aria-labelledby={`${id}-ref ${id}-name ${id}-area ${id}-count ${id}-date`}
                      onClick={() => onMatter(m.id)}
                    >
                      <FolderSimple size={19} aria-hidden />
                      <span id={`${id}-name`}>
                        <strong>{m.title}</strong>
                        <span>
                          {[m.client, m.court].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  </td>
                  <td className="directory-reference" id={`${id}-ref`}>
                    {m.reference}
                    {m.docket && <span>RG {m.docket}</span>}
                  </td>
                  <td className="directory-area" id={`${id}-area`}>
                    {m.area}
                  </td>
                  <td className="directory-count" id={`${id}-count`}>
                    {n}
                    <span> pièce{n > 1 ? "s" : ""}</span>
                  </td>
                  <td className="directory-date" id={`${id}-date`}>
                    <time dateTime={stamp}>
                      {m.closedAt && <span>Clos le </span>}
                      {date.format(new Date(stamp))}
                    </time>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : query ? (
        <Empty
          title="Aucun dossier trouvé"
          description="Vérifiez la recherche ou changez de filtre entre les dossiers actifs et clos."
        />
      ) : showClosed ? (
        <Empty
          title="Aucun dossier clos"
          description="Les dossiers clôturés apparaîtront ici."
        />
      ) : entries.length ? (
        <Empty
          title="Aucun dossier actif"
          description="Retrouvez les dossiers clôturés dans « Clos »."
        />
      ) : readOnly ? (
        <Empty
          title="Aucun dossier partagé"
          description="Les dossiers partagés par le cabinet apparaîtront ici."
        />
      ) : (
        <Empty
          title="Aucun dossier pour le moment"
          description="Choisissez « Nouveau dossier » pour réunir les pièces, les échéances et les travaux d’une affaire."
        />
      )}
    </>
  );
}
