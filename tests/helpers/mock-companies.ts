// Preloaded by the isolated browser test server only.
import { mockInpi } from "./mock-inpi";
import { mockBodacc } from "./mock-bodacc";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname.endsWith(".inpi.fr")) return mockInpi(url, init);
  if (
    url.hostname === "bodacc-datadila.opendatasoft.com" ||
    url.hostname.endsWith(".bodacc.fr")
  )
    return mockBodacc(url, init);
  if (url.hostname === "recherche-entreprises.api.gouv.fr") {
    if (url.pathname !== "/search") return new Response(null, { status: 404 });
    const q = url.searchParams.get("q");
    const rows =
      q === "Absente"
        ? []
        : [
            {
              siren: "552100554",
              nom_complet: "Société Fictive des Cimes",
              nature_juridique: "5710",
              etat_administratif: "A",
              activite_principale: "62.01Z",
              statut_diffusion: "O",
              siege: {
                siret: "55210055400015",
                adresse: "10 RUE DE LA SIMULATION 75001 PARIS",
                statut_diffusion: "O",
              },
              dirigeants: [
                { nom: "Exemple", prenoms: "Louise", qualite: "Présidente" },
              ],
              finances: { "2025": { ca: 125000, resultat_net: 2300 } },
            },
          ];
    return Response.json({
      results: rows,
      total_results: rows.length,
      page: 1,
      per_page: 5,
      total_pages: 1,
    });
  }
  return originalFetch(input, init);
};
