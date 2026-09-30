import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
export function markdownHtml(text: string) {
  return renderToStaticMarkup(<ReactMarkdown>{text}</ReactMarkdown>);
}
