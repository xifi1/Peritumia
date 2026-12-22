import type { ChatBlock } from "./chat-review";
export type Detection = { kind: string; value: string; block: boolean };
// Deliberately bounded patterns, shared between local preview and final server checks.
// Matches are ephemeral and must never be logged.
const detectors: [string, RegExp, boolean][] = [
  ["Clé privée", /-----BEGIN (?:[A-Z0-9 ]{0,30})PRIVATE KEY-----/gu, true],
  [
    "Secret d’accès",
    /\b(?:sk-[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9]{20,}|(?:Bearer |(?:api[_ -]?key|mot de passe|password|jeton|secret)[ \t]{0,8}[:=][ \t]{0,8}["']?)[^\s,"'}]{8,})/giu,
    true,
  ],
  ["IBAN français", /\bFR\d{2}(?:[ ]?[A-Z0-9]){23}\b/giu, true],
  [
    "Numéro de sécurité sociale",
    /\b[12][ .-]?\d{2}[ .-]?(?:0[1-9]|1[0-2])[ .-]?(?:\d{2}|2[AB])[ .-]?\d{3}[ .-]?\d{3}[ .-]?\d{2}\b/giu,
    true,
  ],
  [
    "Courriel",
    /\b[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,160}\.[A-Z]{2,24}\b/giu,
    false,
  ],
  [
    "Téléphone",
    /(?<!\d)(?:\+33[ .-]?|0)[1-9](?:[ .-]?\d{2}){4}(?!\d)/gu,
    false,
  ],
];
export function sensitiveValues(
  blocks: (Pick<ChatBlock, "text" | "fixed"> &
    Partial<Pick<ChatBlock, "role" | "label">>)[],
) {
  const seen = new Set<string>(),
    results: Detection[] = [];
  for (const [kind, pattern, block] of detectors)
    for (const item of blocks) {
      if (item.fixed || !item.text.trim()) continue;
      const text = (
        item.role === "context"
          ? (item.label ?? "") + "\n" + item.text
          : item.text
      ).normalize("NFC");
      for (const [value] of text.matchAll(pattern)) {
        if (seen.has(value)) continue;
        seen.add(value);
        results.push({ kind, value, block });
        if (results.length === 100) return results;
      }
    }
  return results;
}
export function riskMessage(findings: Detection[], acknowledged = false) {
  if (findings.some((f) => f.kind === "Clé privée"))
    return "Retirez le passage contenant une clé privée avant l’envoi.";
  if (findings.some((f) => f.block))
    return "Masquez les secrets et identifiants sensibles détectés avant l’envoi.";
  if (findings.length && !acknowledged)
    return "Vérifiez les coordonnées détectées ou masquez-les avant de confirmer.";
  return "";
}
