import { parseDocument } from "htmlparser2";
import type { LegiArticle } from "../shared/legi";

type Node = {
  type: string;
  name?: string;
  data?: string;
  attribs?: Record<string, string>;
  children?: Node[];
};
function all(node: Node, name: string): Node[] {
  return (node.children || []).flatMap((child) => [
    ...(child.name === name ? [child] : []),
    ...all(child, name),
  ]);
}
function one(node: Node, name: string): Node {
  function find(parent: Node): Node | undefined {
    for (const child of parent.children || []) {
      if (child.name === name) return child;
      const match = find(child);
      if (match) return match;
    }
  }
  return find(node) || { type: "tag" };
}
function content(node: Node): string {
  if (node.type === "text") return node.data || "";
  if (["script", "style"].includes(node.name || "")) return "";
  const text = (node.children || []).map(content).join("");
  return (
    text +
    (["p", "br", "div", "li", "tr"].includes(node.name || "")
      ? "\n"
      : node.name === "td"
        ? "\t"
        : "")
  );
}
function value(node: Node, name: string) {
  return content(one(node, name)).trim();
}
export function parseLegiXml(xml: string): LegiArticle | undefined {
  // htmlparser2 never expands external entities or fetches a DTD.
  const doc = parseDocument(xml, {
    xmlMode: true,
    decodeEntities: true,
  }) as Node;
  const article = one(doc, "ARTICLE");
  const meta = one(article, "META_COMMUN");
  const id = value(meta, "ID");
  if (!/^LEGIARTI\d{12}$/.test(id)) return;
  const dates = one(article, "META_ARTICLE");
  const text = one(one(article, "CONTEXTE"), "TEXTE");
  const body = content(one(one(article, "BLOC_TEXTUEL"), "CONTENU"))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const textId = text.attribs?.cid || one(text, "TITRE_TXT").attribs?.id_txt;
  if (!textId) throw new Error(`Article incomplet : ${id}`);
  return {
    id,
    textId,
    title: value(text, "TITRE_TXT"),
    num: value(dates, "NUM"),
    nature: text.attribs?.nature || "",
    state: value(dates, "ETAT"),
    start: value(dates, "DATE_DEBUT"),
    end: value(dates, "DATE_FIN"),
    url: `https://www.legifrance.gouv.fr/${text.attribs?.nature === "CODE" ? "codes" : "loda"}/article_lc/${id}`,
    content: body,
    excerpt: body.slice(0, 320),
    nota: content(one(one(article, "NOTA"), "CONTENU")).trim(),
    path: all(text, "TITRE_TM").map((n) => content(n).trim()),
    versions: all(one(article, "VERSIONS"), "LIEN_ART")
      .map((n) => ({
        id: n.attribs?.id || "",
        start: n.attribs?.debut || "",
        end: n.attribs?.fin || "",
        state: n.attribs?.etat || "",
        num: n.attribs?.num || "",
      }))
      .filter((v) => /^LEGIARTI\d{12}$/.test(v.id)),
    links: all(one(article, "LIENS"), "LIEN").map((n) => ({
      id: n.attribs?.id || "",
      title: content(n).trim(),
      type: n.attribs?.typelien || "",
    })),
  };
}
export function parseLegiText(xml: string) {
  const doc = parseDocument(xml, {
    xmlMode: true,
    decodeEntities: true,
  }) as Node;
  const root = one(doc, "TEXTE_VERSION");
  const id = value(one(root, "META_COMMUN"), "ID");
  if (!/^(LEGI|JORF)TEXT\d{12}$/.test(id)) return;
  const meta = one(root, "META_TEXTE_VERSION");
  return {
    id,
    title: value(meta, "TITREFULL") || value(meta, "TITRE"),
    nature: value(one(root, "META_COMMUN"), "NATURE"),
    state: value(meta, "ETAT"),
  };
}
