import { Router } from "express";
import { z } from "zod";
import { legiStatus, requireLegi, legiId } from "./legi-index";
import { legiWarning, legiReference } from "../shared/legi";
import type { ToolDef } from "./providers";
export const legiApi = Router();
legiApi.get("/status", (_req, res) => res.json(legiStatus()));
legiApi.get("/texts", (req, res) => {
  const q = z
    .object({
      query: z.string().max(200).default(""),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
    })
    .parse(req.query);
  res.json(requireLegi().texts(q.query, q.offset));
});
legiApi.post("/search", (req, res) => res.json(requireLegi().search(req.body)));
legiApi.get("/articles/:id", (req, res) =>
  res.json(requireLegi().article(legiId.parse(req.params.id))),
);
export const legiTools: ToolDef[] = [
  {
    name: "rechercher_legi_local",
    description:
      "Rechercher dans le corpus LEGI local (codes et textes non codifiés, versions historiques). Sans synchronisation : ne vaut pas vérification du droit actuel. Résultats abrégés : lire l’article avant citation.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Mots clés, identifiant LEGIARTI ou numéro exact (ex. L. 123-1).",
        },
        textId: { type: "string" },
        at: {
          type: "string",
          description:
            "Date d’application YYYY-MM-DD selon les métadonnées de l’export.",
        },
        nature: { type: "string", enum: ["all", "CODE", "TNC"] },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "lire_article_legi_local",
    description:
      "Lire intégralement une version d’article LEGI : contenu, dates, notes, versions et URL de citation.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Identifiant LEGIARTI reçu dans les résultats.",
        },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
];
export function callLegiTool(name: string, args: Record<string, unknown>) {
  if (name === "rechercher_legi_local")
    return JSON.stringify({
      warning: legiWarning,
      ...requireLegi().search({ ...args, limit: 5, offset: 0 }),
    });
  if (name === "lire_article_legi_local") {
    const article = requireLegi().article(legiId.parse(args.id));
    if (article.content.length + article.nota.length > 160000)
      throw new Error(
        "Article trop volumineux pour le contexte IA ; consulter son texte intégral dans la bibliothèque LEGI.",
      );
    return JSON.stringify({
      warning: legiWarning,
      reference: legiReference(article),
      ...article,
    });
  }
  throw new Error("Outil LEGI inconnu.");
}
