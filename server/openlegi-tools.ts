import { z } from "zod";
import { OpenlegiError } from "./search-failures";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

const term = z.string().trim().min(1).max(1000);
const filter = z.string().trim().min(1).max(150);
const filters = z.array(filter).max(20);
const order = {
  search: term,
  champ: filter.optional(),
  type_recherche: filter.optional(),
  sort: filter.optional(),
};
const page = {
  ...order,
  page_number: z.number().int().min(1).max(10000).optional(),
  page_size: z.number().int().min(1).max(100).optional(),
};
const panorama = { ...page, panorama: z.boolean().optional() };
const decisions = {
  ...panorama,
  date_debut: z.iso.date().nullish(),
  date_fin: z.iso.date().nullish(),
};
const noArguments = z.strictObject({});
const decisionId = (prefix: string) =>
  z.strictObject({
    identifiant: z.string().regex(new RegExp("^" + prefix + "[0-9]{1,24}$")),
  });
const catalog = {
  dernier_journal_officiel: z.strictObject({
    nb_jo: z.number().int().min(1).max(10).optional(),
    llm_formatter: z.boolean().optional(),
  }),
  get_decision_administrative: decisionId("CETATEXT"),
  get_decision_cnil: decisionId("CNILTEXT"),
  get_decision_constitutionnelle: decisionId("CONSTEXT"),
  get_decision_financiere: decisionId("JUFITEXT"),
  get_decision_judiciaire: decisionId("JURITEXT"),
  lister_codes_juridiques: noArguments,
  lister_emetteurs_jorf: noArguments,
  lister_natures_textes_jorf: noArguments,
  recherche_journal_officiel: z.strictObject({
    ...order,
    date_publication: z.tuple([z.iso.date(), z.iso.date()]).nullish(),
    ministeres: filters.nullish(),
    emetteurs: filters.nullish(),
    text_types: filters.nullish(),
    max_results: z.number().int().min(1).max(100).optional(),
    full_text: z.boolean().optional(),
  }),
  rechercher_code: z.strictObject({ ...page, code_name: filter.optional() }),
  rechercher_conventions_collectives: z.strictObject(panorama),
  rechercher_dans_texte_legal: z.strictObject({
    ...page,
    text_id: filter.optional(),
  }),
  rechercher_decisions_cnil: z.strictObject({
    ...panorama,
    nature_delib: filters.nullish(),
  }),
  rechercher_decisions_constitutionnelles: z.strictObject(panorama),
  rechercher_jurisprudence_administrative: z.strictObject({
    ...decisions,
    publication_recueil: filters.nullish(),
  }),
  rechercher_jurisprudence_financiere: z.strictObject({
    ...decisions,
    juridiction: filters.nullish(),
    publication_recueil: filters.nullish(),
  }),
  rechercher_jurisprudence_judiciaire: z.strictObject({
    ...decisions,
    juridiction_judiciaire: z.union([filter, filters]).nullish(),
    publication_bulletin: z.union([filter, filters]).nullish(),
  }),
};

function schemaFor(name: string) {
  return Object.hasOwn(catalog, name)
    ? catalog[name as keyof typeof catalog]
    : undefined;
}

// Advertise the intersection with our own catalogue. A remote tool description
// or schema is also untrusted input and must not become model instructions.
export function approvedOpenlegiTools(
  advertised: readonly { name: string }[],
): Tool[] {
  return [...new Set(advertised.map((tool) => tool.name))].flatMap((name) => {
    const schema = schemaFor(name);
    if (!schema) return [];
    const { $schema, ...inputSchema } = z.toJSONSchema(schema, {
      target: "draft-7",
    });
    return [
      {
        name,
        description:
          "Recherche juridique Openlegi : " + name.replaceAll("_", " "),
        inputSchema: inputSchema as Tool["inputSchema"],
      },
    ];
  });
}

export function checkedOpenlegiArguments(name: string, args: unknown) {
  const schema = schemaFor(name);
  if (!schema) throw new OpenlegiError("removed", 400);
  const result = schema.safeParse(args);
  if (!result.success) throw new OpenlegiError("invalid", 400);
  return result.data;
}
