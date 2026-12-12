// Only preloaded in the isolated Playwright server. Never send test queries to PISTE.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!url.hostname.endsWith(".piste.gouv.fr")) return realFetch(input, init);
  if (
    url.hostname !== "sandbox-api.piste.gouv.fr" ||
    new Headers(init?.headers).get("KeyId") !== "judilibre-e2e-fictif"
  )
    return new Response(null, { status: 403 });
  const hit = {
    id: "abcdef123456789012345678",
    jurisdiction: "cc",
    chamber: "soc",
    solution: "rejet",
    decision_date: "2025-02-14",
    number: "24-19.876",
    ecli: "ECLI:FR:CCASS:2025:SO99999",
  };
  if (url.pathname.endsWith("/search"))
    return Response.json({
      page: 0,
      page_size: Number(url.searchParams.get("page_size")),
      next_page: null,
      total: 1,
      results: [hit],
    });
  if (
    url.pathname.endsWith("/decision") &&
    url.searchParams.get("id") === hit.id
  )
    return Response.json({
      ...hit,
      text: "Préambule hors sélection.\nLe motif concerne EntrepriseExemple.\nDispositif hors sélection.",
    });
  return new Response(null, { status: 404 });
};
export {};
