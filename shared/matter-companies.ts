import type { CompanyHit } from "./company-search";
import type { PartyRole } from "./intake";
export const protectedCompanyName = "Identité protégée";
export type CompanySnapshot = Omit<CompanyHit, "sourceToken">;
export type MatterCompany = CompanySnapshot & {
  id: string;
  party: string;
  role: PartyRole;
  revision: number;
};

export function companyIdentification(c: CompanySnapshot) {
  return [
    c.name,
    c.legalForm,
    "SIREN " + c.siren,
    c.headOffice && "dont le siège est situé " + c.headOffice,
  ]
    .filter(Boolean)
    .join(", ");
}
