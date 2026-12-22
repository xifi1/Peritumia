import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Parent, Root, RootContent } from "mdast";
import { splitPieceCitations } from "../shared/citations";
import type { PieceReference } from "./types";

// Office can also import HTML, so use the same inert representation in exports.
export function markdownImageText({ alt }: { alt?: string }) {
  return alt || "Image";
}

export type CitationTarget = {
  id?: string;
  page: number;
  endPage?: number;
  reason?: string;
};
type CitationRenderer = (text: string, target: CitationTarget) => RootContent;

function inlineLabel(node: RootContent): string | undefined {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type !== "strong" && node.type !== "emphasis") return;
  const fragments = node.children.map(inlineLabel);
  if (!fragments.includes(undefined)) return fragments.join("");
}

// A name can span several Markdown nodes. Join only the inside of a complete
// citation, preserving ordinary formatting, links and whole examples in code.
function joinCitationNames(children: RootContent[]) {
  const result: RootContent[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const previous = result.at(-1);
    if (previous?.type === "text" && child.type !== "text") {
      const open = previous.value.lastIndexOf("[");
      if (open > previous.value.lastIndexOf("]")) {
        let candidate = previous.value.slice(open);
        for (let j = i; j < children.length; j++) {
          const fragment = inlineLabel(children[j]);
          if (fragment === undefined) break;
          const boundary = fragment.search(/[[\]\n]/);
          if (boundary < 0) {
            candidate += fragment;
            continue;
          }
          if (
            children[j].type === "text" &&
            fragment[boundary] === "]" &&
            splitPieceCitations(
              candidate + fragment.slice(0, boundary + 1),
              [],
            ).some((part) => part.citation)
          ) {
            previous.value =
              previous.value.slice(0, open) + candidate + fragment;
            i = j;
          }
          break;
        }
        if (children[i] !== child) continue;
      }
    }
    result.push(child);
  }
  return result;
}

export function citationPlugin(
  references: PieceReference[],
  availablePieceIds: string[],
  render: CitationRenderer,
) {
  const available = new Set(availablePieceIds);
  function visit(parent: Parent) {
    parent.children = joinCitationNames(parent.children).flatMap<RootContent>(
      (child) => {
        if (child.type !== "text") {
          if (
            "children" in child &&
            child.type !== "link" &&
            child.type !== "linkReference"
          )
            visit(child);
          return [child];
        }
        return splitPieceCitations(child.value, references).map<RootContent>(
          ({ text, citation }) => {
            if (!citation) return { type: "text", value: text };
            const { reference, page, endPage, reason } = citation;
            return render(text, {
              id: reference?.id,
              page,
              endPage,
              reason:
                reason ||
                (!reference || !available.has(reference.id)
                  ? "Cette pièce a été supprimée ou n’est plus disponible dans cette session."
                  : undefined),
            });
          },
        );
      },
    );
  }
  return () => (tree: Root) => visit(tree);
}

export function markdownForWord(
  text: string,
  references: PieceReference[],
  availablePieceIds: string[],
) {
  const unavailable = new Set<string>();
  const plugin = citationPlugin(
    references,
    availablePieceIds,
    (label, target) => {
      if (target.reason) unavailable.add(label);
      return {
        type: "text",
        value: label + (target.reason ? " (référence indisponible)" : ""),
      };
    },
  );
  return { html: wordHtml(text, plugin), unavailable: [...unavailable] };
}

function wordHtml(text: string, plugin?: ReturnType<typeof citationPlugin>) {
  return renderToStaticMarkup(
    <ReactMarkdown
      remarkPlugins={plugin ? [remarkGfm, plugin] : [remarkGfm]}
      components={{ img: markdownImageText }}
    >
      {text}
    </ReactMarkdown>,
  );
}

// References typed into a template are part of the author's text. Only
// assistant responses have a source list against which to check citations.
export function workflowForWord(outline: string) {
  return { html: wordHtml(outline) };
}

export function markdownHtml(text: string) {
  return markdownForWord(text, [], []).html;
}
