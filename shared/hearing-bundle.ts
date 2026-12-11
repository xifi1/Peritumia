import type { DeliverySource } from "./matter-delivery";
import type { DraftVersion } from "../src/types";
import type { ApprovalState } from "./version-approvals";

export type HearingVersion = DraftVersion & { approval: ApprovalState | null };
export type HearingOptions = {
  versions: HearingVersion[];
  pieces: DeliverySource[];
};
export function hearingPieceIssue(source: DeliverySource) {
  if (source.state === "missing" || source.state === "legacy")
    return "Original à rattacher";
  if (!source.number) return "Numéro de pièce manquant";
  if (!/\.(pdf|docx?|odt|rtf|txt|jpe?g|png|tiff?)$/i.test(source.name))
    return "Format à convertir pour l’impression";
  return "";
}
