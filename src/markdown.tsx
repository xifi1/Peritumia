import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
// Office can also import HTML, so use the same inert representation in exports.
export function markdownImageText({ alt }: { alt?: string }) {
  return alt || "Image";
}
export function markdownHtml(text: string) {
  return renderToStaticMarkup(
    <ReactMarkdown components={{ img: markdownImageText }}>
      {text}
    </ReactMarkdown>,
  );
}
