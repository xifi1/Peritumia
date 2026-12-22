import { DomUtils, parseDocument } from "htmlparser2";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const words = (text: string) =>
  text.split(/\s+/u).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;

export function documentWordCount(markdown: string): number {
  try {
    // Same GFM and inert image labels as the Word transfer. Never follow a
    // URL or include a link destination in the count.
    const html = renderToStaticMarkup(
      createElement(ReactMarkdown, {
        children: markdown,
        remarkPlugins: [remarkGfm],
        components: { img: ({ alt }) => alt || "Image" },
      }),
    );
    const dom = parseDocument(html.replace(/<\/t[dh]>/gu, " $&"));
    // htmlToWord adds a literal number for each top-level ordered item.
    let numbered = 0;
    for (const el of dom.children)
      if (el.type === "tag" && el.name === "ol")
        for (const item of el.children)
          if (item.type === "tag" && item.name === "li") numbered++;
    return numbered + words(DomUtils.textContent(dom));
  } catch {
    // A render failure should not discard a draft or log private content.
    return words(markdown);
  }
}
