import type { ComponentProps } from "react";
import { EnvelopeSimple, Plus } from "@phosphor-icons/react";
import { MatterList } from "./MatterList";
import type { State } from "./types";
import type { IntakeSummary } from "../shared/intake";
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

type Props = Omit<
  ComponentProps<typeof MatterList>,
  "matters" | "pieces" | "onMatter"
> & {
  state: State;
  team: boolean;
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
    ...listProps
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
      {view === "list" && (
        <MatterList
          {...listProps}
          matters={state.matters}
          pieces={state.pieces}
          readOnly={readOnly}
          onMatter={onMatter}
        />
      )}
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
