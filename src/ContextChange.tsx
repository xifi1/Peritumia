import { useState } from "react";
import { Modal } from "./components";
import type { Matter } from "./types";
import "./context-change.css";

export function matterLabel(matter?: Matter) {
  return matter
    ? [matter.reference, matter.title].filter(Boolean).join(" · ")
    : "Travail sans dossier";
}
export function pieceOrigin(matters: Matter[], id: string) {
  if (!id) return "Sans dossier";
  const origin = matters.find((m) => m.id === id);
  return origin ? matterLabel(origin) : "Dossier indisponible";
}

type Change = {
  title: string;
  detail: string;
  action: string;
  apply: () => void;
};

// Keep the original form mounted and unchanged until the user confirms.
export function useContextChange() {
  const [change, setChange] = useState<Change>();
  const cancel = () => setChange(undefined);
  return {
    ask: (next: Change) => setChange(next),
    dialog: change && (
      <Modal title={change.title} onClose={cancel}>
        <div className="modal-form context-change">
          <p>{change.detail}</p>
          <div className="modal-footer">
            <button type="button" className="secondary" onClick={cancel}>
              Annuler
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                cancel();
                change.apply();
              }}
            >
              {change.action}
            </button>
          </div>
        </div>
      </Modal>
    ),
  };
}
