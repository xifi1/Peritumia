import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useId,
  type ReactNode,
  type ComponentPropsWithoutRef,
} from "react";
import { X, ArrowUpRight, SpinnerGap, FileText } from "@phosphor-icons/react";
import ReactMarkdown, { type ExtraProps } from "react-markdown";
import {
  citationPlugin,
  markdownImageText,
  type CitationTarget,
} from "./markdown";
import remarkGfm from "remark-gfm";
import type { PieceReference } from "./types";
import type { Source } from "./types";
// A destination can arrive after the section heading or an asynchronous list.
export function focusRow(row: HTMLElement | null) {
  if (!row) return;
  const frame = requestAnimationFrame(() => {
    if (!row.getClientRects().length) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  });
  return () => cancelAnimationFrame(frame);
}

// A read can disable a control before the browser can restore its focus.
// Wait for the read and any dialog to finish, respecting voluntary focus moves.
export function useFocusReturn(pendingOrOpen: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (pendingOrOpen || !opener.current) return;
    const control = opener.current;
    opener.current = null;
    if (document.activeElement === document.body) control.focus();
  }, [pendingOrOpen]);
  return opener;
}

export function Modal({
  title,
  children,
  onClose,
  closeDisabled = false,
  wide = false,
  workspace = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
  wide?: boolean;
  workspace?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useRef(false);
  const resumeFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // An effect can restart on the same DOM tree after a child has taken focus.
    if (resumeFocus.current && dialog.contains(resumeFocus.current))
      resumeFocus.current.focus();
    // Close before React detaches the node so the browser restores the opener.
    return () => {
      const focused = document.activeElement;
      resumeFocus.current =
        focused instanceof HTMLElement && dialog.contains(focused)
          ? focused
          : null;
      dialog.close();
    };
  }, []);
  function outside(x: number, y: number) {
    const box = ref.current!.getBoundingClientRect();
    return x < box.left || x > box.right || y < box.top || y > box.bottom;
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`modal${wide ? " wide" : ""}${workspace ? " workspace-modal" : ""}`}
      onCancel={(event) => {
        // React also delivers cancel events from nested dialogs and file inputs.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        if (!closeDisabled) onClose();
      }}
      onPointerDown={(e) => {
        backdrop.current =
          e.target === e.currentTarget && outside(e.clientX, e.clientY);
      }}
      onClick={(e) => {
        if (
          !closeDisabled &&
          backdrop.current &&
          e.target === e.currentTarget &&
          outside(e.clientX, e.clientY)
        )
          onClose();
        backdrop.current = false;
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Fermer"
          disabled={closeDisabled}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
type OpenCitation = (id: string, page: number) => void;
const CitationContext = createContext<{
  targets: CitationTarget[];
  onCitation?: OpenCitation;
}>({ targets: [] });

// A stable link component keeps the original button mounted while its piece
// viewer is open, so the browser can restore keyboard focus on close.
function MarkdownLink({
  node,
  ...props
}: ComponentPropsWithoutRef<"a"> & ExtraProps) {
  const { targets, onCitation } = useContext(CitationContext);
  const index = node?.properties.dataPieceIndex;
  const target = typeof index === "number" && targets[index];
  if (target)
    return (
      <button
        type="button"
        className={`piece-citation ${target.reason ? "unavailable" : ""}`}
        aria-disabled={!!target.reason}
        title={
          target.reason ||
          (target.endPage && target.endPage !== target.page
            ? `Ouvrir la pièce au début de la plage ${target.page} à ${target.endPage}`
            : `Ouvrir la pièce à la page / bloc ${target.page}`)
        }
        onClick={() => {
          if (!target.reason && target.id) onCitation?.(target.id, target.page);
        }}
      >
        {props.children}
        {target.reason && (
          <span className="citation-unavailable-label">
            {" "}
            · référence indisponible
          </span>
        )}
      </button>
    );
  return <a {...props} target="_blank" rel="noopener noreferrer" />;
}
export function Markdown({
  text,
  pieceReferences = [],
  availablePieceIds = [],
  onCitation,
}: {
  text: string;
  pieceReferences?: PieceReference[];
  availablePieceIds?: string[];
  onCitation?: OpenCitation;
}) {
  const targets: CitationTarget[] = [];
  const citations = citationPlugin(
    pieceReferences,
    availablePieceIds,
    (text, target) => ({
      type: "link",
      url: "#",
      data: { hProperties: { dataPieceIndex: targets.push(target) - 1 } },
      children: [{ type: "text", value: text }],
    }),
  );
  return (
    <div className="markdown">
      <CitationContext.Provider value={{ targets, onCitation }}>
        <ReactMarkdown
          remarkPlugins={onCitation ? [remarkGfm, citations] : [remarkGfm]}
          components={{
            img: markdownImageText,
            a: MarkdownLink,
          }}
        >
          {text}
        </ReactMarkdown>
      </CitationContext.Provider>
    </div>
  );
}
export function Sources({ sources }: { sources: Source[] }) {
  return (
    sources.length > 0 && (
      <div className="source-links">
        {sources.map((s, i) => (
          <a href={s.url} target="_blank" rel="noopener noreferrer" key={s.url}>
            <span>{i + 1}</span>
            {s.title}
            <ArrowUpRight size={13} />
          </a>
        ))}
      </div>
    )
  );
}
export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <FileText size={32} weight="thin" />
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function Busy({ text }: { text: string }) {
  return (
    <div className="busy" role="status">
      <SpinnerGap className="spin" size={18} />
      {text}
    </div>
  );
}
