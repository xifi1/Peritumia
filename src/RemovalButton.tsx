import { useState, type ReactNode } from "react";
import { focusRow, Modal } from "./components";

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
              ref={focusRow}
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
