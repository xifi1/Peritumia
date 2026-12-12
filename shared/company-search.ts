import { z } from "zod";

export const sirenSchema = z.string().regex(/^\d{9}$/);
export const companyQueryLimit = 180;
export const companyPageSize = 5;

export function normalizeCompanyQuery(text: string) {
  const query = text.trim().replace(/\s+/gu, " ");
  const digits = query.replace(/[ .-]/g, "");
  return /^(?:\d{9}|\d{14})$/.test(digits) ? digits : query;
}
export const companyQuerySchema = z.strictObject({
  query: z
    .string()
    .max(companyQueryLimit)
    .refine((v) => !/\p{Cc}/u.test(v))
    .transform(normalizeCompanyQuery)
    .refine((v) => v.length >= 2 && /[\p{L}\d]/u.test(v)),
  page: z.number().int().min(1).default(1),
});
export type CompanyHit = {
  siren: string;
  name: string;
  address: string;
  headOffice?: string;
  siret?: string;
  legalForm?: string;
  activity?: string;
  status?: string;
  leaders: string[];
  url: string;
  retrievedAt: string;
  sourceToken: string;
  finances?: { year: string; revenue?: number; profit?: number }[];
};
export type CompanyResults = {
  results: CompanyHit[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};
