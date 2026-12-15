import { z } from "zod";
import { clientKey } from "../shared/cabinet";
import { invalidWordCharacter } from "../shared/workflows";
import { currentAccess } from "./access";
import { PublicError } from "./public-error";
import { isTrialWorkspace } from "./trial-status";

export function trialReceipts() {
  return isTrialWorkspace(currentAccess().workspaceId);
}
export function requireTrialReceipts() {
  if (!trialReceipts())
    throw new PublicError(
      "Règlements et provisions réservés à l’espace d’essai fictif. Utilisez votre logiciel comptable pour les versements réels.",
      403,
    );
}
const text = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((t) => !invalidWordCharacter.test(t) && !/[\r\n]/.test(t));
export const receiptSchema = z
  .strictObject({
    payer: text,
    capacity: z.enum(["client", "agent"]),
    mandate: z.union([text, z.literal("")]),
    basis: z.enum(["instructions", "default"]),
    instructions: text,
    accounting: text,
  })
  .refine((r) => (r.capacity === "agent" ? !!r.mandate : !r.mandate));
export const correctionSchema = z.strictObject({
  reason: text,
  accounting: text,
});
export function checkReceipt(
  receipt: z.infer<typeof receiptSchema> | undefined,
  client: string,
) {
  requireTrialReceipts();
  if (
    !receipt ||
    !client?.trim() ||
    (receipt.capacity === "client" &&
      clientKey(receipt.payer) !== clientKey(client))
  ) {
    throw new PublicError(
      "Vérifiez le payeur, le débiteur, le mandat éventuel et les instructions d’imputation.",
    );
  }
  return receipt;
}
