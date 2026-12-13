import { auditReferences, type LegalRef } from "../shared/citation-audit";
import { checkExhibits } from "../shared/exhibits";
import { teleIssues, type DeliverySource } from "../shared/matter-delivery";
import type { PreflightIssue, PreflightSelection } from "../shared/preflight";
import type { Matter } from "../src/types";
import type { RequestedPiece } from "../shared/client-followup";
import { versionCitationEntries } from "./research-citations";
import { reviewsForVersion } from "./source-reviews";
import { db, getDraftVersion, policyFor } from "./store";
import { approvalCount } from "./matter-policy";
import "./version-approvals";
import type { preflightWord } from "./documents";

type Add = (
  level: PreflightIssue["level"],
  group: PreflightIssue["group"],
  message: string,
) => void;

export function dossierChecks(
  matter: Matter,
  selection: PreflightSelection,
  files: DeliverySource[],
  requests: RequestedPiece[],
  add: Add,
) {
  if (!files.length)
    add(
      "review",
      "pieces",
      "Aucun fichier numérique sélectionné. Contrôlez séparément toute remise papier.",
    );
  if (selection.recipientSet === false)
    add(
      "fix",
      "recipient",
      "Indiquez le nom du destinataire dans la préparation de la remise.",
    );
  if (selection.target === "client" && !matter.client.trim())
    add("fix", "recipient", "Renseignez le client dans la fiche du dossier.");
  if (selection.target === "court") {
    if (!matter.court?.trim())
      add(
        "review",
        "recipient",
        "Renseignez la juridiction dans la fiche du dossier.",
      );
    if (!matter.docket?.trim())
      add(
        "review",
        "recipient",
        "Vérifiez le numéro de rôle du dossier ou confirmez qu’il reste à attribuer.",
      );
  }
  const pending = requests.filter((request) => !request.received).length;
  if (pending)
    add(
      "review",
      "pieces",
      `Demandes de pièces encore en attente dans le suivi client (${pending}). Vérifiez si elles concernent cette transmission.`,
    );
  const unlinked = requests.filter(
    (request) => request.received && !request.pieceId,
  ).length;
  if (unlinked)
    add(
      "review",
      "pieces",
      `Pièces reçues sans fichier rattaché dans le suivi client (${unlinked}). Vérifiez les originaux papier ou rattachez les fichiers.`,
    );

  const numbers = new Set<number>();
  const opponents = new Set<number>();
  const filings = selection.items.flatMap((item) =>
    item.filing
      ? [{ id: item.id, revision: item.revision, ...item.filing }]
      : [],
  );
  for (const file of files) {
    if (file.kind !== "piece") continue;
    if (file.number && numbers.has(file.number))
      add(
        "fix",
        "pieces",
        "Numéro de pièce attribué plusieurs fois dans le dossier. Corrigez le registre.",
      );
    if (file.number) numbers.add(file.number);
    if (file.opponentNumber) {
      if (opponents.has(file.opponentNumber))
        add(
          "fix",
          "pieces",
          "Numéro de pièce adverse attribué plusieurs fois. Vérifiez le registre adverse.",
        );
      opponents.add(file.opponentNumber);
    }
  }
  const ordered = [...numbers].sort((a, b) => a - b);
  if (ordered.some((n, i) => i > 0 && n !== ordered[i - 1] + 1))
    add(
      "review",
      "pieces",
      "La numérotation des pièces sélectionnées présente un saut. Comparez le lot avec le bordereau.",
    );
  if (filings.length) {
    // teleIssues prefixes some diagnostics with a source filename. Never copy
    // these labels into the anonymous report.
    const errors = teleIssues(filings, files);
    if (errors.length)
      add(
        "fix",
        "pieces",
        `Dépôt Télérecours non conforme aux contrôles de préparation (${errors.length}). Vérifiez les noms, formats, tailles et numéros du lot.`,
      );
  }
}

export function approvalChecks(matter: Matter, file: DeliverySource, add: Add) {
  const version = getDraftVersion(file.id, file.revision);
  const double = policyFor(matter.id).doubleApproval;
  if (!version) {
    add(
      double ? "fix" : "review",
      "approvals",
      "Version non identifiable. Enregistrez une nouvelle version Word puis contrôlez ses visas.",
    );
    return;
  }
  const count = approvalCount(version.id);
  const states = db
    .prepare(
      "SELECT state FROM version_approvals WHERE draftId=? AND versionId=? AND state IN ('pending','corrections')",
    )
    .all(file.id, version.id);
  if (states.some((row) => row.state === "corrections"))
    add(
      "fix",
      "approvals",
      "Corrections demandées sur cette version. Ouvrez l’historique et traitez les demandes avant une nouvelle validation.",
    );
  if (states.some((row) => row.state === "pending"))
    add(
      "review",
      "approvals",
      "Visa en attente sur cette version. Consultez la demande dans l’historique.",
    );
  if (double && count < 2)
    add(
      "fix",
      "approvals",
      `Double visa requis, ${count} sur 2 obtenu. Faites valider cette version par deux collègues distincts.`,
    );
  else if (!count && !states.length && matter.visibility === "team")
    add(
      "review",
      "approvals",
      "Aucun visa sur cette version partagée. Vérifiez si une relecture par un collègue est nécessaire.",
    );
  return version.number;
}

// A check on another version, another quote or a similarly named article does
// not validate the current citation. Ignore unreferenced quoted phrases.
function referenceKey(ref: LegalRef) {
  return JSON.stringify([ref.kind, ref.query, ref.code, ref.quote]);
}
function referenceChecks(file: DeliverySource, text: string, add: Add) {
  const refs = auditReferences([{ number: 1, text }]);
  if (refs.length === 250)
    add(
      "review",
      "sources",
      "Limite de 250 références atteinte. Vérifiez les références restantes manuellement.",
    );
  const versioned =
    file.kind === "document" && !file.revision.startsWith("legacy-");
  const entries = versioned
    ? versionCitationEntries(file.id, file.revision)
    : [];
  const reviewed = new Set(
    versioned
      ? reviewsForVersion(file.id, file.revision).flatMap((review) =>
          review.article && review.officialCheckDate ? [review.article.id] : [],
        )
      : [],
  );
  const confirmed = new Map<string, number>();
  let errors = 0;
  let limited = 0;
  for (const { ref, history } of entries) {
    const status = history[0]?.state;
    if (status === "Citation à corriger") errors++;
    if (status === "Portée limitée") limited++;
    if (status === "Appui confirmé") {
      const key = referenceKey(ref);
      confirmed.set(key, (confirmed.get(key) ?? 0) + 1);
    }
  }
  const pending = refs.filter((ref) => {
    if (ref.kind === "excerpt" || reviewed.has(ref.query)) return false;
    const key = referenceKey(ref);
    const count = confirmed.get(key) ?? 0;
    if (!count) return true;
    confirmed.set(key, count - 1);
    return false;
  }).length;
  if (errors)
    add(
      "fix",
      "sources",
      `Citations signalées à corriger (${errors}). Relisez le contrôle des références de cette version.`,
    );
  if (limited)
    add(
      "review",
      "sources",
      `Références de portée limitée (${limited}). Vérifiez leur emploi dans le document.`,
    );
  if (pending)
    add(
      "review",
      "sources",
      `Références juridiques sans confirmation retrouvée (${pending}). Vérifiez la source officielle et la date applicable.`,
    );
}

export function wordChecks(
  file: DeliverySource,
  word: Awaited<ReturnType<typeof preflightWord>>,
  register: DeliverySource[],
  selected: Set<string>,
  add: Add,
) {
  if (word.comments)
    add(
      "fix",
      "word",
      "Commentaires Word présents, même s’ils sont résolus. Supprimez-les de la copie à transmettre.",
    );
  if (word.changes)
    add(
      "fix",
      "word",
      "Modifications suivies encore présentes. Acceptez ou refusez chaque modification dans Word puis enregistrez une nouvelle copie.",
    );
  if (word.hidden)
    add(
      "review",
      "word",
      "Texte marqué comme masqué. Affichez les caractères masqués et inspectez le contenu.",
    );
  if (!word.text)
    add(
      "review",
      "fields",
      "Aucun texte lisible détecté dans le DOCX. Vérifiez le rendu visuel.",
    );
  const text = word.text.slice(0, 250_000);
  if (word.text.length > text.length)
    add(
      "review",
      "fields",
      "Analyse textuelle limitée aux 250 000 premiers caractères. Relisez la suite du document.",
    );
  if (
    word.placeholders ||
    /\{\{[^{}\n]{0,256}\}\}|\[(?:[^\]\n]{0,120}(?:à compléter|à renseigner|à vérifier|à préciser|préciser|insérer|nom du|date de)[^\]\n]{0,120}|[. …•_-]*|nom|prénom|date|adresse|montant|signature)\]|_{4,}|\b(?:XXX+|TODO|TBD)\b|\bchamp à remplir\b/iu.test(
      text,
    )
  )
    add(
      "fix",
      "fields",
      "Champs incomplets ou repères de modèle détectés. Recherchez les balises, les champs de fusion et les mentions à compléter.",
    );
  if (
    /\b(?:note interne|commentaire interne|ne pas (?:diffuser|transmettre|communiquer)|réservé au cabinet)\b/iu.test(
      text,
    )
  )
    add(
      "review",
      "word",
      "Mention à usage interne repérée. Relisez la destination du document avant de le joindre.",
    );
  if (file.kind !== "document") return;
  referenceChecks(file, text, add);
  const missing: string[] = [],
    omitted: string[] = [],
    ambiguous: string[] = [];
  for (const ref of checkExhibits(text, register)) {
    const label =
      (ref.side === "adverse" ? "adverse " : "") + "n° " + ref.number;
    if (ref.manualRangeEnd !== undefined || ref.names.length > 1)
      ambiguous.push(label);
    else if (!ref.names.length) missing.push(label);
    else if (
      !register.some(
        (piece) =>
          selected.has(piece.id) &&
          (ref.side === "adverse"
            ? piece.opponentNumber === ref.number
            : !piece.opponentNumber && piece.number === ref.number),
      )
    )
      omitted.push(label);
  }
  const list = (items: string[]) =>
    items.slice(0, 12).join(", ") + (items.length > 12 ? "…" : "");
  if (missing.length)
    add(
      "fix",
      "pieces",
      "Pièces citées absentes du dossier · " +
        list(missing) +
        ". Corrigez les renvois ou ajoutez les pièces.",
    );
  if (omitted.length)
    add(
      "review",
      "pieces",
      "Pièces citées hors sélection · " +
        list(omitted) +
        ". Vérifiez les pièces à joindre.",
    );
  if (ambiguous.length)
    add(
      "review",
      "pieces",
      "Numéros ou plages à rapprocher du bordereau · " + list(ambiguous) + ".",
    );
}
