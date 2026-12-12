// Deliberately synthetic notices. No requests leave the disposable test server.
export async function mockBodacc(
  url: URL,
  init?: RequestInit,
): Promise<Response> {
  const where = url.searchParams.get("where") ?? "";
  if (
    url.hostname !== "bodacc-datadila.opendatasoft.com" ||
    url.pathname !==
      "/api/explore/v2.1/catalog/datasets/annonces-commerciales/records" ||
    (init?.method ?? "GET") !== "GET" ||
    !where.includes('"552100554" IN registre')
  )
    return new Response(null, { status: 400 });
  const common = {
    typeavis: "annonce",
    registre: ["552 100 554", "552100554"],
    tribunal: "Greffe de démonstration",
  };
  const records = [
    {
      ...common,
      id: "A20260012501",
      familleavis: "collective",
      dateparution: "2026-01-19",
      jugement: JSON.stringify({
        nature: "Jugement d'ouverture de liquidation judiciaire",
        date: "2026-01-12",
      }),
    },
    {
      ...common,
      id: "B20260009702",
      familleavis: "radiation",
      dateparution: "2026-01-15",
    },
  ];
  const family = where.match(/familleavis="([a-z_]+)"/)?.[1];
  const from = where.match(/dateparution>=date'([\d-]+)'/)?.[1];
  const to = where.match(/dateparution<=date'([\d-]+)'/)?.[1];
  const selected = records.filter(
    (r) =>
      (!family || r.familleavis === family) &&
      (!from || r.dateparution >= from) &&
      (!to || r.dateparution <= to),
  );
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 20);
  return Response.json({
    total_count: selected.length,
    results: selected.slice(offset, offset + limit),
  });
}
