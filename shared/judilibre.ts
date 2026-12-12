import { z } from "zod";

export type JudilibreEnvironment = "sandbox" | "production";
export type JudilibreStatus = {
  configured: boolean;
  environment: JudilibreEnvironment;
  mode: "key" | "oauth";
};
export type JudilibreSettings = { environment: JudilibreEnvironment } & (
  | { mode: "key"; keyId: string }
  | { mode: "oauth"; clientId: string; clientSecret: string }
);
export type JudilibreHit = {
  environment?: JudilibreEnvironment;
  id: string;
  title: string;
  url: string;
  date: string;
  number: string;
  ecli?: string;
  chamber?: string;
  solution?: string;
  jurisdiction?: string;
  snippet?: string;
};
export type JudilibreDecision = JudilibreHit & {
  text: string;
  sourceToken?: string;
};
export type JudilibreResults = {
  results: JudilibreHit[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

export const judilibreQueryMax = 500;
export const judilibrePageSizeMax = 50;
export const judilibreResultLimit = 10000;
export const judilibreIdSchema = z
  .string()
  .regex(/^[0-9a-f]{24}$/i)
  .toLowerCase();
export const judilibreJurisdictions: Record<string, string> = {
  cc: "Cour de cassation",
  ca: "Cour d’appel",
  tj: "Tribunal judiciaire",
  tcom: "Tribunal de commerce",
  cph: "Conseil de prud’hommes",
};
export const judilibreChambers: Record<string, string> = {
  civ1: "Première chambre civile",
  civ2: "Deuxième chambre civile",
  civ3: "Troisième chambre civile",
  comm: "Chambre commerciale",
  soc: "Chambre sociale",
  cr: "Chambre criminelle",
  pl: "Assemblée plénière",
  mi: "Chambre mixte",
};
export const judilibreSolutions: Record<string, string> = {
  cassation: "Cassation",
  rejet: "Rejet",
  annulation: "Annulation",
  avis: "Avis",
  decheance: "Déchéance",
  designation: "Désignation",
  irrecevabilite: "Irrecevabilité",
  nonlieu: "Non-lieu",
  qpc: "QPC avec renvoi",
  qpcother: "Autres QPC",
  rabat: "Rabat",
  renvoi: "Renvoi",
};

const filter = (labels: Record<string, string>) =>
  z
    .string()
    .refine((value) => Object.hasOwn(labels, value))
    .optional();
export const judilibreQuerySchema = z
  .strictObject({
    query: z
      .string()
      .trim()
      .min(1)
      .max(judilibreQueryMax)
      .refine((q) => !/\p{Cc}/u.test(q)),
    page: z.number().int().min(0).max(9999).optional(),
    pageSize: z.number().int().min(1).max(judilibrePageSizeMax).optional(),
    chamber: filter(judilibreChambers),
    solution: filter(judilibreSolutions),
    jurisdiction: filter(judilibreJurisdictions),
    dateStart: z.iso.date().optional(),
    dateEnd: z.iso.date().optional(),
    sort: z.enum(["date", "score"]).optional(),
    order: z.enum(["asc", "desc"]).optional(),
  })
  .refine(
    (value) =>
      !value.dateStart || !value.dateEnd || value.dateStart <= value.dateEnd,
    "Plage de dates invalide.",
  )
  .refine(
    (value) =>
      ((value.page ?? 0) + 1) * (value.pageSize ?? 10) <= judilibreResultLimit,
    "Limite de pagination atteinte.",
  );
export type JudilibreQuery = z.infer<typeof judilibreQuerySchema>;
