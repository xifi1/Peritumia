import { useState, type ReactNode } from "react";
import { Modal } from "./components";

// Let showModal() focus Cancel synchronously. A later animation frame could
// otherwise move focus back after the user has already tabbed to Confirm.
function focusOnOpen(button: HTMLButtonElement | null) {
  if (button) button.autofocus = true;
}

export default function RemovalButton({
  children,
  title,
  detail,
  disabled,
  onConfirm,
  action = "Confirmer le retrait",
  className = "danger-text",
}: {
  children: ReactNode;
  title: string;
  detail: string;
  disabled: boolean;
  onConfirm: () => void;
  action?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          <p>{detail}</p>
          <div className="modal-footer">
            <button
              type="button"
              className="secondary"
              ref={focusOnOpen}
              onClick={() => setOpen(false)}
            >
              Annuler
            </button>
            <button
              type="button"
              className="danger"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {action}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
