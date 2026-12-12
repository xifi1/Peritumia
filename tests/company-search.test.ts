import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Access } from "../server/access";
import { resolveCompanyHit, searchCompanies } from "../server/company-search";
import { companyPageSize, companyQuerySchema } from "../shared/company-search";

const company = {
  siren: "123456789",
  nom_complet: "Société de simulation",
  statut_diffusion: "O",
  nature_juridique: "5710",
  etat_administratif: "A",
  activite_principale: "62.01Z",
  siege: {
    siret: "12345678900011",
    adresse: "3 rue Fictive",
    statut_diffusion: "O",
  },
  dirigeants: [
    {
      nom: "Exemple",
      prenoms: "Marie",
      qualite: "Présidente",
      date_de_naissance: "1987-04",
      nationalite: "Donnée exclue",
    },
    {
      denomination: "Gestion fictive",
      qualite: "Administrateur",
      siren: "111111111",
    },
    { nom: "[PROTÉGÉ]", prenoms: "Prénom confidentiel", qualite: "Président" },
  ],
  finances: {
    "2024": { ca: 12345, resultat_net: -20 },
    "2025": { ca: 0, resultat_net: null },
    "2023": { ca: null, resultat_net: null },
  },
  url: "https://incorrect.invalid",
  sourceToken: "jeton non fiable",
};
const access: Access = {
  role: "editor",
  userId: randomUUID(),
  workspaceId: randomUUID(),
  sessionId: randomUUID(),
  validate: () => true,
};
function response(
  results: unknown[] = [company],
  page = 1,
  total = results.length,
) {
  return Response.json({
    page,
    per_page: companyPageSize,
    total_results: total,
    total_pages: Math.ceil(total / companyPageSize),
    results,
  });
}
test("Critères limités aux termes et à la page, identifiants normalisés sans perdre les zéros", () => {
  assert.deepEqual(companyQuerySchema.parse({ query: " 012 345 678 " }), {
    query: "012345678",
    page: 1,
  });
  assert.deepEqual(
    companyQuerySchema.parse({ query: "012.345.678 - 01234", page: 2 }),
    { query: "01234567801234", page: 2 },
  );
  for (const input of [
    { query: " " },
    { query: "\ntexte" },
    { query: "Fictif", page: -1 },
    { query: "Fictif", page: 0 },
    { query: "Fictif", page: 1.5 },
    { query: "Fictif", url: "https://invalid.test" },
    { query: "Fictif", matterId: randomUUID() },
  ])
    assert.equal(companyQuerySchema.safeParse(input).success, false);
});

test("Recherche d’entreprises avec service public simulé", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const calls: { url: URL; options: RequestInit }[] = [];
  let reply: () => Response = () => response();
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL, options: RequestInit) => {
      calls.push({ url: new URL(String(input)), options });
      return reply();
    },
  );
  const search = (query = "Fictif", page = 1) =>
    runWithAccess(access, () => searchCompanies({ query, page }));

  await t.test(
    "Origine, pagination et données publiques minimales",
    async () => {
      reply = () => response([company], 2, 13);
      const page = await search("Bureau & Associés", 2);
      assert.equal(page.hasMore, true);
      const { url, options } = calls.at(-1)!;
      assert.equal(
        url.origin + url.pathname,
        "https://recherche-entreprises.api.gouv.fr/search",
      );
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        q: "Bureau & Associés",
        page: "2",
        per_page: "5",
        minimal: "true",
        include: "siege,dirigeants,finances",
      });
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.match(
        new Headers(options.headers).get("user-agent")!,
        /Peritumia/,
      );
      const hit = page.results[0];
      assert.equal(hit.siren, company.siren);
      assert.equal(hit.headOffice, "3 rue Fictive");
      assert.equal(hit.name, company.nom_complet);
      assert.equal(hit.legalForm, "SAS (5710)");
      assert.equal(
        hit.url,
        "https://annuaire-entreprises.data.gouv.fr/entreprise/123456789",
      );
      assert.notEqual(hit.sourceToken, company.sourceToken);
      assert.deepEqual(hit.leaders, [
        "Marie Exemple · Présidente",
        "Gestion fictive · Administrateur",
      ]);
      assert.deepEqual(JSON.parse(JSON.stringify(hit.finances)), [
        { year: "2025", revenue: 0 },
        { year: "2024", revenue: 12345, profit: -20 },
      ]);
      assert.doesNotMatch(
        JSON.stringify(hit),
        /Prénom confidentiel|1987|Donnée exclue|111111111|incorrect.invalid/,
      );
    },
  );

  await t.test(
    "Un SIRET distinct du siège conserve les deux adresses sans les confondre",
    async () => {
      const branch = {
        siret: "12345678900022",
        adresse: "12 voie Imaginaire",
        statut_diffusion: "O",
      };
      reply = () =>
        response([{ ...company, matching_etablissements: [branch] }]);
      const [hit] = (await search("123 456 789 00022")).results;
      assert.equal(calls.at(-1)?.url.searchParams.get("q"), "12345678900022");
      assert.match(
        calls.at(-1)?.url.searchParams.get("include")!,
        /matching_etablissements/,
      );
      assert.equal(hit.headOffice, company.siege.adresse);
      assert.equal(hit.address, branch.adresse);
      assert.equal(hit.siret, branch.siret);
      await assert.rejects(search("12345678900033"), { status: 502 });
      await assert.rejects(search("987654321"), { status: 502 });
    },
  );

  await t.test(
    "Données masquées, diffusion partielle, doublons et absence de résultats",
    async () => {
      now += 2000;
      reply = () =>
        response([
          { ...company, statut_diffusion: "P" },
          { ...company, siren: "200000001", statut_diffusion: "N" },
          {
            siren: "200000002",
            nom_complet: "[PROTÉGÉ]",
            nom_raison_sociale: "Nom à ne pas reconstruire",
          },
          {
            siren: "200000003",
            nom_complet: "Doublon",
            siren_conserve: company.siren,
          },
          {
            siren: "200000004",
            nom_complet: "Siège partiel",
            siege: { statut_diffusion: "P", adresse: "Adresse inaccessible" },
          },
        ]);
      const page = await search();
      assert.equal(page.results.length, 3);
      assert.equal(page.results[0].name, "Identité protégée");
      assert.deepEqual(page.results[0].leaders, []);
      assert.equal(page.results[0].address, "");
      assert.equal(page.results[2].headOffice, undefined);
      assert.doesNotMatch(
        JSON.stringify(page),
        /Société de simulation|Fictive|Marie|Nom à ne pas|Doublon|Adresse inaccessible/,
      );
      reply = () => response([]);
      assert.deepEqual((await search()).results, []);
    },
  );

  await t.test(
    "Sélection authentique liée à la session, sans nouvel appel au service",
    async () => {
      now += 2000;
      reply = () => response();
      const hit = (await search()).results[0];
      const count = calls.length;
      const resolve = (
        withAccess: Partial<Access> = {},
        siren = hit.siren,
        token = hit.sourceToken,
      ) =>
        runWithAccess({ ...access, ...withAccess }, () =>
          resolveCompanyHit(siren, token),
        );
      hit.leaders.length = 0;
      const first = resolve();
      first.name = "Altération";
      assert.equal(first.leaders.length, 2);
      assert.equal(resolve().name, company.nom_complet);
      assert.throws(() => resolve({}, "000000000"), { status: 409 });
      assert.throws(() => resolve({}, hit.siren, randomUUID()), {
        status: 409,
      });
      for (const key of ["sessionId", "userId", "workspaceId"])
        assert.throws(() => resolve({ [key]: randomUUID() }), { status: 409 });
      assert.throws(() => resolve({ role: "reader" }), { status: 403 });
      now += 31 * 60_000;
      assert.throws(() => resolve(), { status: 409 });
      assert.equal(calls.length, count);
    },
  );

  await t.test(
    "Origine et réponses contrôlées, vérification des droits après la requête",
    async () => {
      now += 2000;
      const before = calls.length;
      await assert.rejects(searchCompanies({ query: "Fictif" }), {
        status: 401,
      });
      await assert.rejects(
        runWithAccess(access, () =>
          searchCompanies({ query: "Fictif", url: "https://invalid.test" }),
        ),
        { status: 400 },
      );
      assert.equal(calls.length, before);
      let live = true;
      reply = () => {
        live = false;
        return response();
      };
      await assert.rejects(
        runWithAccess({ ...access, validate: () => live }, () =>
          searchCompanies({ query: "Fictif" }),
        ),
        { status: 401 },
      );
      for (const malformed of [
        () => response([{ ...company, siren: "abc" }]),
        () => response([company, company]),
        () => response([company], 9),
        () => new Response("{"),
        () =>
          new Response("Test", { headers: { "Content-Length": "5000000" } }),
      ]) {
        reply = malformed;
        await assert.rejects(search(), { status: 502 });
      }
      reply = () => {
        throw new Error("terme confidentiel");
      };
      await assert.rejects(
        search(),
        (e: Error) => !e.message.includes("confidentiel"),
      );
    },
  );

  await t.test(
    "Limite locale et délai du service sans transmission répétée",
    async () => {
      now += 2000;
      reply = () => response();
      for (let i = 0; i < 7; i++) await search();
      const before = calls.length;
      await assert.rejects(search(), { status: 429 });
      assert.equal(calls.length, before);
      now += 1001;
      reply = () =>
        new Response("détail confidentiel", {
          status: 429,
          headers: { "retry-after": "30" },
        });
      await assert.rejects(search(), { status: 429, retryAfter: 30 });
      now += 10000;
      await assert.rejects(search(), { status: 429, retryAfter: 20 });
      assert.equal(calls.length, before + 1);
      now += 20001;
      reply = () => response();
      assert.equal((await search()).results.length, 1);
    },
  );
});
