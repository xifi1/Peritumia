import type { ReviewedRedaction } from "./pdf-redaction";

export type DeliverySource = {
  id: string;
  kind: "piece" | "document";
  label: string;
  name: string;
  exportLabel?: string;
  exportName?: string;
  number?: number;
  opponentNumber?: number;
  size: number;
  state: "attached" | "barreau" | "missing" | "legacy" | "word";
  revision: string;
};

export type DeliverySelection = {
  redaction?: ReviewedRedaction;
  id: string;
  revision: string;
  number: number;
  label: string;
};

export type Handover = {
  versions?: string[];
  id: string;
  date: string;
  recipient: string;
  kind: "client" | "successor";
  files: string[];
  paper: string[];
  receipt: { date: string; name: string } | null;
};

export type DeliveryOverview = {
  sources: DeliverySource[];
  history: Handover[];
};

export const teleFileLimit = 32 * 1024 * 1024;
const teleExtensions = new Set([
  "pdf",
  "doc",
  "docx",
  "odt",
  "rtf",
  "jpg",
  "jpeg",
  "tif",
  "tiff",
]);

export function safeFilePart(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[\x00-\x1f\x7f/\\:*?"<>|\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[. ]+|[. ]+$/g, "");
}

// A folder classification or a filesystem name never grants permission to share.
export function communicationLabel(piece: {
  communicationLabel?: string | null;
  folderImport?: unknown;
  label?: string;
  number?: number;
  name: string;
}) {
  if (
    piece.communicationLabel === null ||
    (piece.folderImport && !piece.communicationLabel)
  )
    return null;
  const label =
    piece.communicationLabel ?? (piece.label !== piece.name ? piece.label : "");
  return safeFilePart(label || "") || "Pièce " + piece.number;
}

export function communicationName(label: string, original: string) {
  const extension = original.match(/\.[a-z0-9]{1,8}$/i)?.[0] || "";
  const stem =
    extension && label.toLowerCase().endsWith(extension.toLowerCase())
      ? label.slice(0, -extension.length)
      : label;
  return (safeFilePart(stem).slice(0, 170) || "Pièce") + extension;
}

export function teleName(number: number, label: string, original: string) {
  const ext = original.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase() || "";
  const stem = label
    .trim()
    .replace(/\.[a-z0-9]{1,8}$/i, (suffix) =>
      suffix.slice(1).toLowerCase() === ext ? "" : suffix,
    )
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .replace(/[^a-zA-Z0-9 -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    name: String(number).padStart(3, "0") + " " + stem + (ext ? "." + ext : ""),
    ext,
    stem,
  };
}

export function teleIssues(
  selected: DeliverySelection[],
  sources: DeliverySource[],
) {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const issues: string[] = [];
  const numbers = new Set<number>();
  for (const item of selected) {
    const source = byId.get(item.id);
    if (
      !source ||
      source.kind !== "piece" ||
      source.revision !== item.revision
    ) {
      issues.push("La sélection a changé. Rouvrez la préparation.");
      continue;
    }
    const label = source.label;
    if (source.state === "missing" || source.state === "legacy")
      issues.push(label + " · original indisponible.");
    if (
      !Number.isInteger(item.number) ||
      item.number < 1 ||
      item.number > 999999
    )
      issues.push(label + " · indiquez un numéro de 1 à 999999.");
    else if (numbers.has(item.number))
      issues.push("Le numéro " + item.number + " est attribué plusieurs fois.");
    numbers.add(item.number);
    const file = teleName(item.number, item.label, source.name);
    if (!file.stem)
      issues.push(label + " · donnez un intitulé explicite à la copie.");
    if (file.name.length > 80)
      issues.push(
        label +
          " · raccourcissez le nom de la copie à 80 caractères, extension comprise.",
      );
    if (!teleExtensions.has(file.ext))
      issues.push(label + " · format non accepté par Télérecours.");
    if (source.size > teleFileLimit)
      issues.push(label + " · le fichier dépasse 32 Mo.");
  }
  const ordered = [...numbers].sort((a, b) => a - b);
  if (ordered.some((n, i) => i > 0 && n !== ordered[i - 1] + 1))
    issues.push("La numérotation du lot doit être continue.");
  return issues;
}
