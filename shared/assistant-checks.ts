export const checkKinds = [
  "invoice",
  "contract",
  "offers",
  "calendar",
  "judgment",
] as const;
export type CheckKind = (typeof checkKinds)[number];
export type FileCheck = { kind: CheckKind; start?: string; end?: string };
export const checks: Record<CheckKind, { title: string; help: string }> = {
  invoice: {
    title: "Solde de facture",
    help: "Précisez la facture et la date d’arrêté. Seuls les avoirs et encaissements attribuables sont à déduire.",
  },
  contract: {
    title: "Forfaits mensuels",
    help: "Choisissez la période inclusive. Un forfait initial et un avenant signé prenant effet en début de mois, sans prorata.",
  },
  offers: {
    title: "Deux devis avec transport",
    help: "Désignez les devis dans l’ordre A puis B. Comparez les prix HT à périmètre identique.",
  },
  calendar: {
    title: "Calendrier interne",
    help: "Gestion interne du lundi au vendredi. Précisez les fermetures dans les pièces. Exclut tout délai juridique ou de procédure.",
  },
  judgment: {
    title: "Motifs et dispositif",
    help: "Relevez séparément les demandes, les motifs et le dispositif. Vérifiez les passages dans les pièces originales.",
  },
};
export const formatCheck = (c: FileCheck) =>
  checks[c.kind].title +
  (c.kind === "contract" ? " · " + c.start + " – " + c.end : "");
export const citationChecks = `Cite séparément chaque pièce utilisée avec son nom exact, sans style dans les crochets. Pour un PDF, emploie [nom du fichier, p. X] et pour un DOCX, TXT ou MD, [nom du fichier, bloc X]. N’invente aucune pagination. Signale les erreurs OCR qui influencent l’analyse. Si des noms sont identiques, distingue les pièces par leur référence interne et signale toute ambiguïté. N’ajoute jamais au bordereau une annexe simplement mentionnée.`;
export const evidenceChecks = `${citationChecks}
Pour l’analyse d’une décision, sépare demandes, motifs et dispositif. Cite mot pour mot une phrase déterminante des motifs puis du dispositif, avec leurs renvois, si ces passages sont fournis. Garde l’objet des négations. Distingue la preuve d’un fait, de sa cause et du préjudice invoqué. Ne transforme pas une prétention en condamnation. Ne présente pas une reformulation entre guillemets.
Pour un calcul, indique les valeurs retenues et celles écartées, détaille l’opération et vérifie la cohérence interne. Selon le cas, décompose les tarifs par mois, les jours d’ouverture dans l’ordre ou les prix transport compris. N’assimile pas un montant exigible ou annoncé à un paiement constaté. Si les informations sont insuffisantes, indique ce qui manque.`;
export const ordinaryChecks =
  "Appuie chaque fait documentaire sur un extrait fourni. Attribue les autres faits déclarés sans leur inventer de renvoi. " + evidenceChecks +
  " Pour une demande de calcul, donne le résultat final une seule fois, à la fin du calcul.";
