import { useMemo, type RefObject } from "react";
import {
  FileText,
  FolderSimple,
  MagnifyingGlass,
  X,
} from "@phosphor-icons/react";
import type { Matter, Piece } from "./types";

type Props = {
  matters: readonly Pick<
    Matter,
    | "id"
    | "title"
    | "reference"
    | "client"
    | "area"
    | "court"
    | "docket"
    | "updatedAt"
    | "closedAt"
  >[];
  pieces: readonly Pick<Piece, "matterId">[];
  readOnly: boolean;
  showClosed: boolean;
  setShowClosed: (closed: boolean) => void;
  filter: string;
  setFilter: (filter: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  onMatter: (id: string) => void;
};

function Empty({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty">
      <FileText size={32} weight="thin" />
      <h3>{title}</h3>
      <p>{description}</p>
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

export function MatterList({
  matters,
  pieces,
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
      matters.map((matter) => ({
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
    [matters],
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const piece of pieces)
      result.set(piece.matterId, (result.get(piece.matterId) ?? 0) + 1);
    return result;
  }, [pieces]);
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
                      {date.format(
                        new Date(
                          stamp.length === 10 ? stamp + "T12:00:00" : stamp,
                        ),
                      )}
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
