import type { MatterCompany } from "./matter-companies";
import type { BodaccSummary } from "./bodacc";
import type { InpiImportedPiece } from "./inpi";
import { partyRoleLabels } from "./intake";
export type CompanyBrief = {
  company: MatterCompany;
  bodacc: BodaccSummary;
  pieces: InpiImportedPiece[];
  at: string;
};

export const dateFR = (s: string) =>
  s.slice(0, 10).split("-").reverse().join("/");
export function money(value?: number) {
  return value == null
    ? "non publié"
    : new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency: "EUR",
        maximumFractionDigits: 2,
      }).format(value);
}
// External text is data even in the document generated from the preview.
function plain(s: string) {
  return s.replace(/[\n\r]/g, " ").replace(/[\\`*_[\]<>#!|~]/g, "\\$&");
}
export function companyBriefMarkdown({
  company: c,
  bodacc: b,
  pieces,
  at,
}: CompanyBrief) {
  const identity = [
    partyRoleLabels[c.role] + " · " + c.party,
    "SIREN " + c.siren + (c.siret ? " · SIRET " + c.siret : ""),
    c.legalForm && "Forme juridique · " + c.legalForm,
    c.status && "État administratif · " + c.status,
    c.activity && "Activité · " + c.activity,
    c.headOffice && "Siège social · " + c.headOffice,
    c.address &&
      c.address !== c.headOffice &&
      "Adresse de l’établissement · " + c.address,
    "Dirigeants déclarés · " + (c.leaders.join(", ") || "non renseignés"),
  ]
    .filter((line): line is string => !!line)
    .map((line) => "- " + plain(line))
    .join("\n");
  const finances = c.finances
    ?.map(
      (f) =>
        "- " +
        plain(f.year) +
        " · Chiffre d’affaires " +
        money(f.revenue) +
        " · Résultat net " +
        money(f.profit),
    )
    .join("\n");
  const notices = b.notices.map(
    (n) =>
      "- " +
      dateFR(n.published) +
      " · " +
      plain([n.title, n.type, n.court].filter(Boolean).join(" · ")) +
      (n.multiCompany
        ? " (autres références au registre, rôle de l’entreprise à vérifier)"
        : "") +
      " · [Avis " +
      plain(n.id) +
      "](" +
      n.url +
      ")",
  );
  const docs = pieces.map(
    (p) =>
      "- " +
      (p.environment === "sandbox" ? "ESSAI INPI · " : "") +
      (p.number ? "Pièce n° " + p.number + " · " : "") +
      plain(p.name) +
      " · " +
      plain(p.id) +
      " · import du " +
      dateFR(p.importedAt),
  );
  return [
    "# Synthèse d’entreprise — " + plain(c.name),
    "Fiche du " +
      dateFR(at) +
      " établie à partir des informations déjà consultées dans le dossier.",
    "## Identification",
    identity,
    "Vérifier les pouvoirs de signature et la qualité du représentant dans les actes à jour.",
    "## Données financières publiques",
    finances || "Aucun chiffre disponible dans la fiche consultée.",
    "Source de l’identité et des chiffres · [Annuaire des entreprises](" +
      c.url +
      "), consultation du " +
      dateFR(c.retrievedAt) +
      ".",
    "## Publications au BODACC",
    b.lastCheckedAt
      ? "Dernière interrogation le " +
        dateFR(b.lastCheckedAt) +
        ". " +
        b.count +
        " annonce(s) enregistrée(s), dont " +
        b.unread +
        " à lire. La sélection couvre uniquement les pages consultées."
      : "Aucune interrogation enregistrée pour cette fiche.",
    ...notices,
    b.count > notices.length
      ? "Seules les " +
        notices.length +
        " publications les plus récentes figurent ici."
      : "",
    "## Actes et comptes du RNE",
    ...(docs.length
      ? docs
      : ["Aucun document INPI importé dans ce dossier pour cette entreprise."]),
    "Avant toute utilisation, contrôler les sources, les rectificatifs et les publications plus récentes. L’absence de résultat ne permet pas de conclure à l’absence de procédure ni à la solvabilité de l’entreprise.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
