import { PublicError } from "./public-error";
import { posix } from "node:path";
import type JSZip from "jszip";
import { openCheckedZip, wordZipLimits, readZipPart } from "./document-zip";
import {
  DOMImplementation,
  DOMParser,
  XMLSerializer,
  type Document,
  type Element,
  type Node,
} from "@xmldom/xmldom";
import { invalidWordCharacter } from "../shared/workflows";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const strictWord = "http://purl.oclc.org/ooxml/wordprocessingml/main";
const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
const contentTypes =
  "http://schemas.openxmlformats.org/package/2006/content-types";
const xml = "http://www.w3.org/XML/1998/namespace";
const docType =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const dotType =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml";
const MiB = 1024 * 1024;
const serializer = new XMLSerializer();
const unsupported = () =>
  new PublicError("Choisissez un document Word DOCX ou un modèle DOTX valide.");
const active = () =>
  new PublicError(
    "Importez une copie Word sans macros, objets incorporés ni ressources externes à charger.",
  );
const tooLarge = () =>
  new PublicError("Le contenu du modèle Word dépasse la taille admise.");
const isWord = (el: Element, local: string) =>
  (el.namespaceURI === word || el.namespaceURI === strictWord) &&
  el.localName === local;

type WordDocument = Document & { readonly documentElement: Element };

function requireRoot(doc: Document): WordDocument {
  if (!doc.documentElement) throw unsupported();
  return doc as WordDocument;
}

function parseXml(bytes: Buffer) {
  let source: string;
  try {
    const encoding =
      bytes[0] === 255 && bytes[1] === 254
        ? "utf-16le"
        : bytes[0] === 254 && bytes[1] === 255
          ? "utf-16be"
          : "utf-8";
    source = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw unsupported();
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw active();
  if (invalidWordCharacter.test(source)) throw unsupported();
  const parser = new DOMParser({
    onError: () => {
      throw unsupported();
    },
  });
  try {
    return requireRoot(parser.parseFromString(source, "application/xml"));
  } catch {
    throw unsupported();
  }
}

// Iterate in document order without relying on the call stack for uploaded XML.
function* elements(
  root: Element,
  skipContents?: (el: Element) => boolean,
): Generator<Element> {
  let current: Node | null = root;
  while (current) {
    if (current.nodeType === 1) yield current as Element;
    if (
      current.firstChild &&
      !(current.nodeType === 1 && skipContents?.(current as Element))
    )
      current = current.firstChild;
    else {
      while (current !== root && !current.nextSibling)
        current = current.parentNode!;
      if (current === root) return;
      current = current.nextSibling;
    }
  }
}
function validatePart(doc: WordDocument, filename: string) {
  const root = doc.documentElement;
  if (
    filename.endsWith(".rels") &&
    (root.namespaceURI !== pkg || root.localName !== "Relationships")
  )
    throw unsupported();
  const fieldStack: string[][] = [];
  const checkInstruction = (instr: string) => {
    if (
      /^\s*(?:DDEAUTO|DDE|INCLUDETEXT|INCLUDEPICTURE|LINK|DATABASE|IMPORT|RD)\b/i.test(
        instr,
      )
    )
      throw active();
  };
  for (const el of elements(root)) {
    if (!el.localName) throw unsupported();
    if (el.namespaceURI === pkg && el.localName === "Relationship") {
      const type = el.getAttribute("Type") ?? "";
      const target = (el.getAttribute("Target") ?? "").trim();
      if (
        /\/(?:oleObject|package|control|activeXControlBinary|vbaProject|attachedTemplate|aFChunk)$/i.test(
          type,
        )
      )
        throw active();
      const external =
        (el.getAttribute("TargetMode") ?? "").toLowerCase() === "external";
      if (external || /^(?:[a-z][a-z\d+.-]*:|\/\/|\\)/i.test(target)) {
        if (
          !external ||
          !/^https?:\/\/(?:schemas\.openxmlformats\.org\/officeDocument\/2006|purl\.oclc\.org\/ooxml\/officeDocument)\/relationships\/hyperlink$/.test(
            type,
          ) ||
          !/^(?:https?:\/\/|mailto:|tel:)/i.test(target)
        )
          throw active();
      }
    }
    if (
      el.namespaceURI === contentTypes &&
      /macroEnabled|vbaProject|activeX|oleObject/i.test(
        el.getAttribute("ContentType") ?? "",
      )
    )
      throw active();
    if (isWord(el, "object") || isWord(el, "altChunk") || isWord(el, "control"))
      throw active();
    if (isWord(el, "fldSimple"))
      checkInstruction(el.getAttributeNS(el.namespaceURI!, "instr") ?? "");
    if (isWord(el, "fldChar")) {
      const kind = el.getAttributeNS(el.namespaceURI!, "fldCharType");
      if (kind === "begin") fieldStack.push([]);
      if (kind === "end" && fieldStack.length)
        checkInstruction(fieldStack.pop()!.join(""));
    }
    if (isWord(el, "instrText")) {
      const text = el.textContent ?? "";
      const parts = fieldStack.at(-1);
      if (parts) parts.push(text);
      else checkInstruction(text);
    }
    if (
      el.namespaceURI === "urn:schemas-microsoft-com:vml" &&
      /^(?:image|imagedata|fill)$/i.test(el.localName) &&
      /^(?:[a-z][a-z\d+.-]*:|[\\/]{2})/i.test(el.getAttribute("src") ?? "")
    )
      throw active();
    if (el.namespaceURI === "http://www.w3.org/2000/svg") {
      if (["script", "foreignObject"].includes(el.localName)) throw active();
      const externalCss = (value: string) =>
        /@import/i.test(value) ||
        Array.from(value.matchAll(/url\(\s*["']?([^)"']+)/gi)).some(
          (match) => !match[1].trim().startsWith("#"),
        );
      if (el.localName === "style" && externalCss(el.textContent ?? ""))
        throw active();
      for (const attr of Array.from(el.attributes))
        if (
          !attr.localName ||
          /^on/i.test(attr.localName) ||
          (attr.localName === "href" &&
            !/^(?:#|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(
              attr.value,
            )) ||
          externalCss(attr.value)
        )
          throw active();
    }
  }
  for (const remainder of fieldStack) checkInstruction(remainder.join(""));
}

async function openPackage(
  buffer: Buffer,
  forDeposit = false,
  inspect?: (root: Element) => void,
) {
  const maxInputMiB = forDeposit ? 20 : 10;
  if (!buffer.length || buffer.length > maxInputMiB * MiB)
    throw new PublicError(
      `Le fichier Word doit peser au plus ${maxInputMiB} Mo.`,
    );
  let zip: JSZip;
  try {
    zip = await openCheckedZip(buffer, wordZipLimits);
  } catch {
    throw unsupported();
  }
  const entries = Object.values(zip.files);
  if (entries.length > 2000) throw tooLarge();
  const budget = { remaining: wordZipLimits.total };
  const stories = new Map<string, WordDocument>();
  let manifest: WordDocument | undefined;
  let main = "";
  for (const entry of entries) {
    if (entry.dir) continue;
    if (
      entry.unsafeOriginalName !== entry.name ||
      /^(?:\/|\w+:)|\\/.test(entry.name)
    )
      throw unsupported();
    if (
      /(?:^|\/)(?:vba[^/]*\.bin|activeX|embeddings)(?:\/|$)/i.test(
        entry.name,
      ) ||
      (!forDeposit && /(?:^|\/)_xmlsignatures(?:\/|$)/i.test(entry.name))
    )
      throw active();
    const isXml = /\.(?:xml|rels|svg)$/i.test(entry.name);
    const bytes = await readZipPart(
      entry,
      budget,
      wordZipLimits.part(entry.name),
      isXml,
    );
    if (!isXml) continue;
    const doc = parseXml(bytes);
    validatePart(doc, entry.name);
    const root = doc.documentElement;
    inspect?.(root);
    if (entry.name === "[Content_Types].xml") manifest = doc;
    if (entry.name === "_rels/.rels") {
      for (const item of Array.from(
        root.getElementsByTagNameNS(pkg, "Relationship"),
      )) {
        if ((item.getAttribute("Type") ?? "").endsWith("/officeDocument")) {
          if (main) throw unsupported();
          main = posix.normalize(
            (item.getAttribute("Target") ?? "").replace(/^\//, ""),
          );
        }
      }
    }
    if (["document", "hdr", "ftr"].some((kind) => isWord(root, kind)))
      stories.set(entry.name, doc);
  }
  const doc = stories.get(main);
  const body =
    doc &&
    (Array.from(doc.documentElement.childNodes).find(
      (n) => n.nodeType === 1 && isWord(n as Element, "body"),
    ) as Element | undefined);
  if (
    !body ||
    !doc ||
    !isWord(doc.documentElement, "document") ||
    !manifest ||
    manifest.documentElement.namespaceURI !== contentTypes ||
    manifest.documentElement.localName !== "Types"
  )
    throw unsupported();
  const mainType = Array.from(
    manifest.getElementsByTagNameNS(contentTypes, "Override"),
  ).find((el) => el.getAttribute("PartName") === "/" + main);
  if (
    !mainType ||
    ![docType, dotType].includes(mainType.getAttribute("ContentType") ?? "")
  )
    throw unsupported();
  return { zip, stories, main, body, manifest, mainType };
}

export async function validateDepositedWord(buffer: Buffer) {
  const { mainType } = await openPackage(buffer, true);
  if (mainType.getAttribute("ContentType") !== docType) throw unsupported();
}

// Inspect the saved package, including headers, footers, footnotes and
// detached comments. Neither deleted text nor comment bodies leave the parser.
export async function inspectTransmissionWord(buffer: Buffer) {
  const found = {
    comments: false,
    changes: false,
    hidden: false,
    placeholders: false,
    text: "",
  };
  const text: string[] = [];
  let length = 0;
  const { mainType } = await openPackage(buffer, true, (root) => {
    const story = ["document", "hdr", "ftr", "footnotes", "endnotes"].some(
      (kind) => isWord(root, kind),
    );
    for (const el of elements(
      root,
      (item) =>
        isWord(item, "moveFrom") ||
        isWord(item, "del") ||
        isWord(item, "comment"),
    )) {
      if (el.namespaceURI !== word && el.namespaceURI !== strictWord) continue;
      const name = el.localName;
      if (!name) throw unsupported();
      if (
        /^(comment|commentReference|commentRangeStart|commentRangeEnd)$/.test(
          name,
        )
      )
        found.comments = true;
      if (!story) continue;
      if (
        /^(ins|del|delText|moveFrom|moveTo|move(?:From|To)Range(?:Start|End)|[a-z]+PrChange|tblGridChange|cellIns|cellDel|cellMerge|numberingChange)$/.test(
          name,
        )
      )
        found.changes = true;
      const enabled = !/^(?:off|false|0)$/i.test(
        el.getAttributeNS(el.namespaceURI, "val") ?? "",
      );
      if (enabled && (name === "vanish" || name === "webHidden"))
        found.hidden = true;
      if (enabled && name === "showingPlcHdr") found.placeholders = true;
      if (name === "instrText" || name === "fldSimple") {
        const code =
          name === "instrText"
            ? el.textContent
            : el.getAttributeNS(el.namespaceURI, "instr");
        if (/\b(?:MERGEFIELD|FILLIN|FORMTEXT)\b/i.test(code ?? ""))
          found.placeholders = true;
      }
      if (name === "p" || name === "br" || name === "tab" || name === "t") {
        const value =
          name === "t" ? (el.textContent ?? "") : name === "tab" ? " " : "\n";
        length += value.length;
        if (length > 2_000_000) throw tooLarge();
        text.push(value);
      }
    }
  });
  if (mainType.getAttribute("ContentType") !== docType) throw unsupported();
  found.text = text.join("").trim();
  return found;
}

type Package = Awaited<ReturnType<typeof openPackage>>;

// Word can split one visible token into several styled/proofed runs. Keep each
// text node in place, and insert a replacement into the first character's run.
function textGroups(paragraph: Element) {
  const groups: Element[][] = [];
  let group: Element[] = [];
  let layout = false;
  function visit(parent: Element, depth: number) {
    if (depth > 100) throw unsupported();
    for (const n of Array.from(parent.childNodes)) {
      if (n.nodeType !== 1) continue;
      const el = n as Element;
      if (isWord(el, "t")) group.push(el);
      else if (
        [
          "tab",
          "br",
          "cr",
          "sym",
          "drawing",
          "pict",
          "fldChar",
          "fldSimple",
          "instrText",
          "sectPr",
          "p",
          "del",
          "moveFrom",
        ].some((name) => isWord(el, name))
      ) {
        layout = true;
        if (group.length) groups.push(group);
        group = [];
      } else visit(el, depth + 1);
    }
  }
  visit(paragraph, 0);
  if (group.length) groups.push(group);
  return { groups, layout };
}

function setText(el: Element, value: string) {
  const doc = el.ownerDocument!;
  const lines = value.split(/(\n|\t)/);
  const qualified = (name: string) =>
    el.prefix ? el.prefix + ":" + name : name;
  const parent = el.parentNode!;
  const next = el.nextSibling;
  el.textContent = lines[0];
  el.setAttributeNS(xml, "xml:space", "preserve");
  for (let i = 1; i < lines.length; i += 2) {
    parent.insertBefore(
      doc.createElementNS(
        el.namespaceURI,
        qualified(lines[i] === "\n" ? "br" : "tab"),
      ),
      next,
    );
    const text = el.cloneNode(false) as Element;
    text.textContent = lines[i + 1];
    parent.insertBefore(text, next);
  }
}

function inspectStories(file: Package, answers?: ReadonlyMap<string, string>) {
  const fields = new Set<string>();
  let marker: Element | undefined;
  const changed = new Set<string>();
  let expanded = 0;
  for (const [name, doc] of file.stories) {
    const ns = doc.documentElement.namespaceURI!;
    for (const paragraph of Array.from(doc.getElementsByTagNameNS(ns, "p"))) {
      const { groups, layout } = textGroups(paragraph);
      for (const nodes of groups) {
        const parts = nodes.map((el) => el.textContent ?? "");
        const text = parts.join("");
        if (!text.includes("{{") && !text.includes("}}")) continue;
        const output = parts.map(() => "");
        let i = 0,
          offset = 0,
          pos = 0;
        // Copy or skip [pos,end) into each original text run in a single pass.
        function advance(end: number, copy: boolean) {
          while (pos < end) {
            while (offset >= parts[i].length) {
              i++;
              offset = 0;
            }
            const length = Math.min(end - pos, parts[i].length - offset);
            if (copy && answers)
              output[i] += parts[i].slice(offset, offset + length);
            pos += length;
            offset += length;
          }
        }
        for (const token of text.matchAll(/\{\{([^{}\r\n]+)\}\}/g)) {
          const label = token[1].trim().normalize("NFC");
          if (
            !label ||
            label.length > 180 ||
            /\{\{|\}\}/.test(text.slice(pos, token.index))
          )
            throw new PublicError(
              "Vérifiez les champs {{Libellé}} du fichier Word.",
            );
          advance(token.index, true);
          while (offset >= parts[i].length) {
            i++;
            offset = 0;
          }
          if (label === "Contenu") {
            if (
              marker ||
              paragraph.parentNode !== file.body ||
              layout ||
              groups.length !== 1 ||
              text.trim() !== token[0]
            )
              throw new PublicError(
                "Placez {{Contenu}} une seule fois dans un paragraphe vide du corps du document.",
              );
            marker = paragraph;
          } else {
            fields.add(label);
            if (answers) {
              const value = (
                answers.get(label)?.trim() || "[À COMPLÉTER]"
              ).replace(/\r\n?/g, "\n");
              if (invalidWordCharacter.test(value))
                throw new PublicError(
                  "Une réponse contient un caractère incompatible avec Word.",
                );
              expanded += value.length;
              if (expanded > 1_000_000) throw tooLarge();
              output[i] += value;
            }
          }
          advance(token.index + token[0].length, false);
        }
        if (/\{\{|\}\}/.test(text.slice(pos)))
          throw new PublicError(
            "Vérifiez les champs {{Libellé}} du fichier Word.",
          );
        if (answers) {
          advance(text.length, true);
          nodes.forEach((el, index) => {
            if (output[index] !== parts[index]) setText(el, output[index]);
          });
          changed.add(name);
        }
      }
    }
  }
  return { fields: [...fields], marker, changed };
}

export async function inspectWordTemplate(buffer: Buffer) {
  const file = await openPackage(buffer);
  const { fields, marker } = inspectStories(file);
  return { fields, contentMarker: Boolean(marker) };
}

function writeXml(zip: JSZip, name: string, doc: Document) {
  // Output is UTF-8 even if the original XML arrived as UTF-16.
  const source = serializer
    .serializeToString(doc)
    .replace(/^(<\?xml\s[^?]*?\bencoding=["'])[^"']+/i, "$1UTF-8");
  zip.file(name, source, { createFolders: false });
}
function inNamespace(el: Element, ns: string) {
  if (el.namespaceURI === ns) return el;
  // The generated DOCX uses Transitional WordprocessingML, while a cabinet
  // can supply Strict OOXML. Only convert namespace declarations, never text.
  const converted = serializer
    .serializeToString(el)
    .replaceAll(`xmlns:w="${word}"`, `xmlns:w="${ns}"`);
  return parseXml(Buffer.from(converted)).documentElement;
}

function nextId(used: Set<string>, prefix = "") {
  let index = 1;
  return () => {
    while (used.has(prefix + index)) index++;
    const id = prefix + index++;
    used.add(id);
    return id;
  };
}

const numberingType =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml";
function partOverride(file: Package, path: string, type: string) {
  const override = file.manifest.createElementNS(contentTypes, "Override");
  override.setAttribute("PartName", "/" + path);
  override.setAttribute("ContentType", type);
  file.manifest.documentElement.appendChild(override);
}

async function targetNumbering(file: Package) {
  const dir = posix.dirname(file.main);
  const relsPath = posix.join(
    dir,
    "_rels",
    posix.basename(file.main) + ".rels",
  );
  const existing = file.zip.file(relsPath);
  const dom = new DOMImplementation();
  const rels = existing
    ? parseXml(await existing.async("nodebuffer"))
    : requireRoot(dom.createDocument(pkg, "Relationships", null));
  const relationships = Array.from(
    rels.getElementsByTagNameNS(pkg, "Relationship"),
  );
  const link = relationships.find((el) =>
    el.getAttribute("Type")?.endsWith("/numbering"),
  );
  if (link) {
    const target = link.getAttribute("Target") ?? "";
    const path = posix.resolve("/", dir, target).slice(1);
    const part = file.zip.file(path);
    if (!part) throw unsupported();
    const doc = parseXml(await part.async("nodebuffer"));
    if (!isWord(doc.documentElement, "numbering")) throw unsupported();
    return { path, doc };
  }
  let i = 1;
  let filename = "numbering.xml";
  while (file.zip.file(posix.join(dir, filename)))
    filename = `numbering${++i}.xml`;
  const path = posix.join(dir, filename);
  const ns = file.body.namespaceURI!;
  const relationBase =
    ns === strictWord
      ? "http://purl.oclc.org/ooxml/officeDocument/relationships"
      : "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const rel = rels.createElementNS(pkg, "Relationship");
  rel.setAttribute(
    "Id",
    nextId(
      new Set(relationships.map((el) => el.getAttribute("Id") ?? "")),
      "rId",
    )(),
  );
  rel.setAttribute("Type", relationBase + "/numbering");
  rel.setAttribute("Target", filename);
  rels.documentElement.appendChild(rel);
  writeXml(file.zip, relsPath, rels);
  partOverride(file, path, numberingType);
  if (
    !existing &&
    !Array.from(
      file.manifest.getElementsByTagNameNS(contentTypes, "Default"),
    ).some((el) => el.getAttribute("Extension")?.toLowerCase() === "rels")
  )
    partOverride(
      file,
      relsPath,
      "application/vnd.openxmlformats-package.relationships+xml",
    );
  writeXml(file.zip, "[Content_Types].xml", file.manifest);
  return {
    path,
    doc: requireRoot(dom.createDocument(ns, "w:numbering", null)),
  };
}

async function mergeLists(
  file: Package,
  generated: JSZip,
  sourceBody: Element,
) {
  const references = Array.from(
    sourceBody.getElementsByTagNameNS(word, "numId"),
  ).filter((ref) => ref.getAttributeNS(word, "val") !== "0");
  if (!references.length) return;
  const part = generated.file("word/numbering.xml");
  if (!part) throw unsupported();
  const source = parseXml(await part.async("nodebuffer"));
  const { path, doc } = await targetNumbering(file);
  const root = doc.documentElement,
    ns = root.namespaceURI!;
  function ids(kind: string, attr: string) {
    return new Set(
      Array.from(
        root.getElementsByTagNameNS(ns, kind),
        (el) => el.getAttributeNS(ns, attr) ?? "",
      ),
    );
  }
  const newNumId = nextId(ids("num", "numId"));
  const newAbstractId = nextId(ids("abstractNum", "abstractNumId"));
  const abstractIds = new Map<string, string>();
  const numIds = new Map<string, string>();
  function copy(kind: string, idAttr: string, id: string, newId: string) {
    const element = Array.from(source.getElementsByTagNameNS(word, kind)).find(
      (el) => el.getAttributeNS(word, idAttr) === id,
    );
    if (!element) throw unsupported();
    const result = doc.importNode(inNamespace(element, ns), true);
    result.setAttributeNS(ns, "w:" + idAttr, newId);
    return result;
  }
  for (const reference of references) {
    const original = reference.getAttributeNS(word, "val")!;
    let id = numIds.get(original);
    if (!id) {
      id = newNumId();
      const num = copy("num", "numId", original, id);
      const abstractRef = num.getElementsByTagNameNS(ns, "abstractNumId")[0];
      if (!abstractRef) throw unsupported();
      const key = abstractRef.getAttributeNS(ns, "val")!;
      let abstractId = abstractIds.get(key);
      const tail =
        root.getElementsByTagNameNS(ns, "numIdMacAtCleanup")[0] ?? null;
      if (!abstractId) {
        abstractId = newAbstractId();
        abstractIds.set(key, abstractId);
        root.insertBefore(
          copy("abstractNum", "abstractNumId", key, abstractId),
          root.getElementsByTagNameNS(ns, "num")[0] ?? tail,
        );
      }
      abstractRef.setAttributeNS(ns, "w:val", abstractId);
      root.insertBefore(num, tail);
      numIds.set(original, id);
    }
    reference.setAttributeNS(word, "w:val", id);
  }
  writeXml(file.zip, path, doc);
}

function distinctControls(file: Package, sourceBody: Element) {
  const controls = (root: Element) =>
    Array.from(
      root.getElementsByTagNameNS(root.namespaceURI, "sdtPr"),
      (el) => el.getElementsByTagNameNS(root.namespaceURI, "id")[0],
    ).filter(Boolean);
  const incoming = controls(sourceBody);
  if (!incoming.length) return;
  const used = new Set<string>();
  for (const story of file.stories.values())
    for (const id of controls(story.documentElement))
      used.add(id.getAttributeNS(id.namespaceURI, "val") ?? "");
  const fresh = nextId(used);
  for (const el of incoming) {
    const id = el.getAttributeNS(word, "val") ?? "";
    if (used.has(id)) el.setAttributeNS(word, "w:val", fresh());
    else used.add(id);
  }
}

export async function renderWordTemplate(
  buffer: Buffer,
  values: ReadonlyMap<string, string>,
  content: Buffer | null,
) {
  const file = await openPackage(buffer);
  const { marker, changed } = inspectStories(file, values);
  if (content) {
    const { zip: generated } = await openPackage(content, true);
    const doc = parseXml(
      await generated.file("word/document.xml")!.async("nodebuffer"),
    );
    const sourceBody = doc.getElementsByTagNameNS(word, "body")[0];
    await mergeLists(file, generated, sourceBody);
    distinctControls(file, sourceBody);
    const anchor =
      marker ??
      Array.from(file.body.childNodes).find(
        (n) => n.nodeType === 1 && isWord(n as Element, "sectPr"),
      ) ??
      null;
    for (const node of Array.from(sourceBody.childNodes)) {
      if (node.nodeType !== 1 || isWord(node as Element, "sectPr")) continue;
      const block = inNamespace(node as Element, file.body.namespaceURI!);
      file.body.insertBefore(
        file.body.ownerDocument!.importNode(block, true),
        anchor,
      );
    }
    changed.add(file.main);
  }
  if (marker) file.body.removeChild(marker);
  if (file.mainType.getAttribute("ContentType") === dotType) {
    file.mainType.setAttribute("ContentType", docType);
    writeXml(file.zip, "[Content_Types].xml", file.manifest);
  } else if (!changed.size) return buffer;
  for (const filename of changed)
    writeXml(file.zip, filename, file.stories.get(filename)!);
  return file.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// Client correspondence starts from a fresh document. Only the active stationery
// and its linked images may cross over from the cabinet's working document.
export async function renderClientLetterhead(
  source: Buffer,
  values: ReadonlyMap<string, string>,
  content: Buffer,
) {
  const file = await openPackage(source);
  const target = await openPackage(content);
  const section = (body: Element) =>
    Array.from(body.childNodes).find(
      (n) => n.nodeType === 1 && isWord(n as Element, "sectPr"),
    ) as Element | undefined;
  const from = section(file.body),
    to = section(target.body);
  if (!from || !to) throw unsupported();
  const relPath = (name: string) =>
    posix.join(posix.dirname(name), "_rels", posix.basename(name) + ".rels");
  const readXml = async (zip: JSZip, name: string) => {
    const part = zip.file(name);
    if (!part) throw unsupported();
    return parseXml(await part.async("nodebuffer"));
  };
  const relationshipNs =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const mainRels = await readXml(file.zip, relPath(file.main));
  const outRels = await readXml(target.zip, relPath(target.main));
  const links = (doc: Document) =>
    Array.from(doc.getElementsByTagNameNS(pkg, "Relationship"));
  const newRelationship = nextId(
    new Set(links(outRels).map((r) => r.getAttribute("Id")!)),
    "rId",
  );
  const normalized = (el: Element) =>
    parseXml(
      Buffer.from(
        serializer
          .serializeToString(el)
          .replaceAll(strictWord, word)
          .replaceAll(
            "http://purl.oclc.org/ooxml/officeDocument/relationships",
            relationshipNs,
          ),
      ),
    ).documentElement;
  const override = (path: string, type: string) =>
    partOverride(target, path, type);
  const sourceType = (name: string) => {
    const explicit = Array.from(
      file.manifest.getElementsByTagNameNS(contentTypes, "Override"),
    ).find((el) => el.getAttribute("PartName") === "/" + name);
    const def = Array.from(
      file.manifest.getElementsByTagNameNS(contentTypes, "Default"),
    ).find(
      (el) =>
        el.getAttribute("Extension")?.toLowerCase() ===
        posix.extname(name).slice(1).toLowerCase(),
    );
    return (explicit ?? def)?.getAttribute("ContentType");
  };
  const children = (el: Element) =>
    Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
  const enabled = (el: Element | undefined) =>
    !!el &&
    !["0", "false", "off"].includes(
      el.getAttributeNS(el.namespaceURI, "val") ?? "",
    );
  const linkedPath = (link: Element) =>
    posix
      .resolve("/", posix.dirname(file.main), link.getAttribute("Target")!)
      .slice(1);
  const settingsLink = links(mainRels).find((link) =>
    link.getAttribute("Type")?.endsWith("/settings"),
  );
  const settings = settingsLink
    ? await readXml(file.zip, linkedPath(settingsLink))
    : undefined;
  const even = enabled(
    settings &&
      children(settings.documentElement).find((el) =>
        isWord(el, "evenAndOddHeaders"),
      ),
  );
  const firstPage = enabled(children(from).find((el) => isWord(el, "titlePg")));

  // Word stores earlier section boundaries in paragraph properties. Omitted
  // references inherit independently for each header/footer and page variant.
  const effective = new Map<string, Element>();
  const isReference = (el: Element) =>
    isWord(el, "headerReference") || isWord(el, "footerReference");
  for (const section of elements(file.body)) {
    if (!isWord(section, "sectPr")) continue;
    const parent = section.parentNode as Element;
    if (
      section !== from &&
      !(
        isWord(parent, "pPr") &&
        parent.parentNode &&
        isWord(parent.parentNode as Element, "p")
      )
    )
      continue;
    for (const ref of children(section).filter(isReference)) {
      const variant = ref.getAttributeNS(ref.namespaceURI, "type");
      if (
        variant === "default" ||
        (variant === "first" && firstPage) ||
        (variant === "even" && even)
      )
        effective.set(ref.localName + "/" + variant, ref);
    }
  }
  const active = new Map<Element, string>();
  const activeStories = new Map([[file.main, file.stories.get(file.main)!]]);
  for (const ref of effective.values()) {
    const kind = isWord(ref, "headerReference") ? "header" : "footer";
    const rId = Array.from(ref.attributes).find(
      (a) => a.localName === "id",
    )?.value;
    const link = links(mainRels).find(
      (r) =>
        r.getAttribute("Id") === rId &&
        r.getAttribute("Type")?.endsWith("/" + kind),
    );
    if (!link) throw unsupported();
    const path = linkedPath(link);
    const story = file.stories.get(path);
    if (!story) throw unsupported();
    active.set(ref, path);
    activeStories.set(path, story);
  }
  // Keep fields belonging to the active stories only. A different section
  // may refer to a previous client and should not enter the output package.
  for (const n of Array.from(file.body.childNodes))
    if (n !== from) file.body.removeChild(n);
  const letterhead = { ...file, stories: activeStories };
  const { fields } = inspectStories(letterhead);
  for (const field of fields)
    if (!values.get(field)?.trim())
      throw new PublicError(
        `Renseignez le champ du papier à en-tête : ${field}.`,
      );
  inspectStories(letterhead, values);
  let media = 0,
    story = 0;
  const layout = [
    "headerReference",
    "footerReference",
    "pgSz",
    "pgMar",
    "titlePg",
    "pgBorders",
  ];
  for (const n of Array.from(to.childNodes))
    if (n.nodeType === 1 && layout.some((name) => isWord(n as Element, name)))
      to.removeChild(n);
  const first = to.firstChild;
  for (const element of [
    ...effective.values(),
    ...children(from).filter((el) => !isReference(el)),
  ]) {
    if (!layout.some((name) => isWord(element, name))) continue;
    const copy = to.ownerDocument!.importNode(normalized(element), true);
    if (
      isWord(element, "headerReference") ||
      isWord(element, "footerReference")
    ) {
      const kind = isWord(element, "headerReference") ? "header" : "footer";
      const path = active.get(element)!;
      const root = normalized(activeStories.get(path)!.documentElement);
      const used = new Set<string>();
      for (const child of elements(root)) {
        if (
          [
            "del",
            "ins",
            "moveFrom",
            "moveTo",
            "commentRangeStart",
            "commentReference",
            "vanish",
            "dataBinding",
          ].some((name) => isWord(child, name))
        )
          throw new PublicError(
            "Acceptez les révisions et retirez les commentaires et le texte masqué des en-têtes et pieds de page.",
          );
        for (const attr of Array.from(child.attributes))
          if (
            attr.namespaceURI === relationshipNs ||
            attr.localName === "relid"
          )
            used.add(attr.value);
      }
      const filename = `client-${kind}-${++story}.xml`;
      const outPath = posix.join(posix.dirname(target.main), filename);
      // Images linked from the old body, custom XML, comments and properties
      // never enter the output package, even as unreferenced components.
      if (used.size) {
        const originalRels = await readXml(file.zip, relPath(path));
        const newRels = requireRoot(
          new DOMImplementation().createDocument(pkg, "Relationships", null),
        );
        for (const id of used) {
          const r = links(originalRels).find(
            (rel) => rel.getAttribute("Id") === id,
          );
          if (!r) throw unsupported();
          const type = r.getAttribute("Type")?.split("/").pop();
          const child = newRels.importNode(r, true);
          child.setAttribute("Type", relationshipNs + "/" + type);
          if (type === "image" && r.getAttribute("TargetMode") !== "External") {
            const img = posix
              .resolve("/", posix.dirname(path), r.getAttribute("Target")!)
              .slice(1);
            const mime = sourceType(img);
            if (!file.zip.file(img) || !mime?.startsWith("image/"))
              throw unsupported();
            const fileName = `media/client-logo-${++media}${posix.extname(img)}`;
            const fullPath = posix.join(posix.dirname(target.main), fileName);
            target.zip.file(
              fullPath,
              await file.zip.file(img)!.async("nodebuffer"),
            );
            override(fullPath, mime);
            child.setAttribute("Target", fileName);
          } else if (
            type !== "hyperlink" ||
            r.getAttribute("TargetMode") !== "External"
          )
            throw new PublicError(
              "Ce papier à en-tête contient un objet qui ne peut pas être repris dans le courrier.",
            );
          newRels.documentElement.appendChild(child);
        }
        writeXml(target.zip, relPath(outPath), newRels);
      }
      target.zip.file(outPath, serializer.serializeToString(root));
      override(
        outPath,
        `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml`,
      );
      const rel = outRels.createElementNS(pkg, "Relationship");
      const fresh = newRelationship();
      rel.setAttribute("Id", fresh);
      rel.setAttribute("Target", filename);
      rel.setAttribute("Type", relationshipNs + "/" + kind);
      outRels.documentElement.appendChild(rel);
      copy.setAttributeNS(relationshipNs, "r:id", fresh);
    }
    to.insertBefore(copy, first);
  }
  if (even) {
    const settings = await readXml(target.zip, "word/settings.xml");
    if (!settings.getElementsByTagNameNS(word, "evenAndOddHeaders").length)
      settings.documentElement.appendChild(
        settings.createElementNS(word, "w:evenAndOddHeaders"),
      );
    writeXml(target.zip, "word/settings.xml", settings);
  }
  writeXml(target.zip, relPath(target.main), outRels);
  writeXml(target.zip, target.main, target.stories.get(target.main)!);
  writeXml(target.zip, "[Content_Types].xml", target.manifest);
  return target.zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}
