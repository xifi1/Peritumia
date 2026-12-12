import { useState } from "react";
import { api } from "./api";
import { Modal } from "./components";
import {
  checkExhibits,
  type ExhibitFinding,
  type ExhibitNumber,
  type ExhibitOccurrence,
} from "../shared/exhibits";

import { downloadBlob } from "./download";

export async function wordText(file: Blob) {
  return (await wordAnalysis(file)).text;
}

export async function wordAnalysis(file: Blob) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  async function readXml(path: string) {
    const part = zip.file(path);
    if (!part) throw new Error("Une partie du fichier Word est introuvable.");
    const xml = new DOMParser().parseFromString(
      await part.async("string"),
      "application/xml",
    );
    if (xml.querySelector("parsererror"))
      throw new Error("Le texte du document Word est illisible.");
    return xml;
  }
  async function targets(source: string, kinds: string[]) {
    const slash = source.lastIndexOf("/") + 1;
    const path =
      source.slice(0, slash) + "_rels/" + source.slice(slash) + ".rels";
    if (!zip.file(path)) return [];
    const rels = (await readXml(path)).getElementsByTagNameNS(
      "*",
      "Relationship",
    );
    return Array.from(rels).flatMap((rel) => {
      const type = rel.getAttribute("Type")?.split("/").pop();
      const target = rel.getAttribute("Target");
      if (
        !target ||
        !type ||
        !kinds.includes(type) ||
        rel.getAttribute("TargetMode") === "External"
      )
        return [];
      // Resolve package part names locally without fetching an external resource.
      const base = new URL(source, "https://document.invalid");
      const resolved = new URL(target, base);
      return resolved.origin === base.origin
        ? [decodeURIComponent(resolved.pathname.slice(1))]
        : [];
    });
  }
  const main =
    (await targets("", ["officeDocument"]))[0] || "word/document.xml";
  const parts = [
    main,
    ...(await targets(main, ["footnotes", "endnotes", "header", "footer"])),
  ];
  const sections: string[] = [];
  let revisions = 0,
    comments = 0,
    references = 0;
  for (const path of new Set(await targets(main, ["comments"]))) {
    comments += (await readXml(path)).getElementsByTagNameNS(
      "*",
      "comment",
    ).length;
  }
  for (const part of new Set(parts)) {
    const xml = await readXml(part);
    references += xml.getElementsByTagNameNS("*", "commentReference").length;
    for (const name of [
      "ins",
      "del",
      "moveFrom",
      "moveTo",
      "rPrChange",
      "pPrChange",
      "tblPrChange",
      "trPrChange",
      "tcPrChange",
      "sectPrChange",
    ])
      revisions += xml.getElementsByTagNameNS("*", name).length;
    const paragraphs = Array.from(xml.getElementsByTagNameNS("*", "p"));
    for (const p of paragraphs) {
      sections.push(
        Array.from(p.getElementsByTagNameNS("*", "t"))
          .map((t) => t.textContent ?? "")
          .join(""),
      );
    }
  }
  return {
    text: sections.join("\n"),
    comments: Math.max(comments, references),
    revisions,
  };
}

type Review = {
  findings: ExhibitFinding[];
  file?: { blob: Blob; name: string };
};

export function useExhibitCheck() {
  const [review, setReview] = useState<Review>();
  async function inspect(text: string, matterId: string) {
    const register = await api<ExhibitNumber[]>(
      "/matters/" + matterId + "/exhibit-index",
    );
    setReview({ findings: checkExhibits(text, register) });
  }
  async function beforeDownload(blob: Blob, name: string, matterId: string) {
    if (!matterId) return downloadBlob(blob, name);
    const text = await wordText(blob);
    if (!checkExhibits(text, []).length) return downloadBlob(blob, name);
    const register = await api<ExhibitNumber[]>(
      "/matters/" + matterId + "/exhibit-index",
    );
    const findings = checkExhibits(text, register);
    if (findings.every((f) => f.names.length === 1))
      return downloadBlob(blob, name);
    setReview({ findings, file: { blob, name } });
  }
  return { review, inspect, beforeDownload, close: () => setReview(undefined) };
}

export default function ExhibitCheck({
  review,
  close,
  onLocate,
}: {
  review: Review;
  close: () => void;
  onLocate?: (occurrence: ExhibitOccurrence) => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  async function locate(occurrence: ExhibitOccurrence) {
    setWorking(true);
    setError("");
    try {
      if (await onLocate?.(occurrence)) close();
      else
        throw new Error(
          "Le passage a changé ou se trouve dans une note. Son texte contrôlé figure ci-dessous.",
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const missing = review.findings.filter((f) => f.names.length !== 1);
  return (
    <Modal title="Vérifier les pièces citées" wide onClose={close}>
      <div className="exhibit-check">
        <p role="status">
          {review.findings.length
            ? missing.length
              ? missing.length + " référence(s) à vérifier dans le bordereau."
              : "Toutes les références identifiées correspondent au bordereau."
            : "Aucune référence numérotée à une pièce identifiée."}
        </p>
        {review.findings.map((f) => (
          <details
            key={[f.side, f.number, f.manualRangeEnd].join("-")}
            open={f.names.length !== 1 || undefined}
          >
            <summary>
              <strong>
                Pièce {f.side === "adverse" ? "adverse " : "du cabinet "}n°{" "}
                {f.number}
                {f.manualRangeEnd !== undefined && " à " + f.manualRangeEnd}
              </strong>{" "}
              ·{" "}
              {f.manualRangeEnd !== undefined
                ? "Plage de numéros à vérifier manuellement"
                : f.names.length
                  ? f.names.join(" / ")
                  : "Absente du bordereau"}{" "}
              · {f.occurrences.length} citation(s)
            </summary>
            {f.occurrences.map((o, index) => (
              <div key={index}>
                <small>Paragraphe {o.paragraphIndex + 1}</small>
                <blockquote>
                  {o.paragraph.slice(Math.max(0, o.offset - 160), o.offset)}
                  <mark>{o.reference}</mark>
                  {o.paragraph.slice(
                    o.offset + o.reference.length,
                    o.offset + o.reference.length + 180,
                  )}
                </blockquote>
                {onLocate && (
                  <button
                    className="text-button"
                    disabled={working}
                    onClick={() => void locate(o)}
                  >
                    Atteindre ce passage dans le document
                  </button>
                )}
              </div>
            ))}
          </details>
        ))}
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button className="secondary" onClick={close}>
            Fermer la vérification
          </button>
          {review.file && (
            <button
              className="primary"
              onClick={() => {
                downloadBlob(review.file!.blob, review.file!.name);
                close();
              }}
            >
              Télécharger après relecture
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
