import { useLayoutEffect, useRef, useId, type ReactNode } from "react";
import { X, ArrowUpRight, SpinnerGap, FileText } from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import { markdownImageText } from "./markdown";
import remarkGfm from "remark-gfm";
import { splitPieceCitations } from "../shared/citations";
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
        event.preventDefault();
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
export function Markdown({
  text,
  pieceReferences = [],
  availablePieceIds = [],
  onCitation,
}: {
  text: string;
  pieceReferences?: PieceReference[];
  availablePieceIds?: string[];
  onCitation?: (id: string, page: number) => void;
}) {
  const targets: { id?: string; page: number; reason?: string }[] = [];
  function citationPlugin() {
    return (tree: any) => {
      function visit(node: any) {
        if (
          !node.children ||
          ["link", "linkReference", "code", "inlineCode", "html"].includes(
            node.type,
          )
        )
          return;
        node.children = node.children.flatMap((child: any) => {
          if (child.type !== "text") {
            visit(child);
            return [child];
          }
          return splitPieceCitations(child.value, pieceReferences).map(
            (part) => {
              if (!part.citation) return { type: "text", value: part.text };
              const { reference, page, reason } = part.citation;
              const index =
                targets.push({
                  id: reference?.id,
                  page,
                  reason:
                    reason ||
                    (!availablePieceIds.includes(reference?.id || "")
                      ? "Cette pièce a été supprimée ou n’est plus disponible dans cette session."
                      : undefined),
                }) - 1;
              return {
                type: "link",
                url: `#peritumia-citation-${index}`,
                children: [{ type: "text", value: part.text }],
              };
            },
          );
        });
      }
      visit(tree);
    };
  }
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={onCitation ? [remarkGfm, citationPlugin] : [remarkGfm]}
        components={{
          img: markdownImageText,
          a: ({ node, ...props }) => {
            const match = props.href?.match(/^#peritumia-citation-(\d+)$/);
            const target = match && targets[Number(match[1])];
            if (target)
              return (
                <button
                  type="button"
                  className={`piece-citation ${target.reason ? "unavailable" : ""}`}
                  aria-disabled={!!target.reason}
                  title={
                    target.reason ||
                    `Ouvrir la pièce à la page / bloc ${target.page}`
                  }
                  onClick={() => {
                    if (!target.reason && target.id)
                      onCitation?.(target.id, target.page);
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
          },
        }}
      >
        {text}
      </ReactMarkdown>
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
