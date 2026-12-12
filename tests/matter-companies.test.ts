import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { runWithAccess, type Access } from "../server/access";
import { initialParty } from "../shared/intake";
import { companyIdentification } from "../shared/matter-companies";
import { companyBriefMarkdown } from "../shared/company-brief";
import type { Matter } from "../src/types";
import { mockBodacc } from "./helpers/mock-bodacc";

test("Fiche entreprise · contact, ancien nom, SIREN, contrôle privé, actualisation et dissociation atomique", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-company-"));
  process.env.DATA_DIR = dir;
  const { db, deleteMatter } = await import("../server/store");
  await import("../server/auth");
  const { saveOpening, newContact, matterIntake, previewIntake, saveParties } =
    await import("../server/intake");
  const { searchCompanies } = await import("../server/company-search");
  const { matterCompanies, requireMatterCompany } =
    await import("../server/matter-companies");
  const { bodaccSummary, changeBodacc } = await import("../server/bodacc");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const siren = "552100554";
  const access: Access = {
    workspaceId: randomUUID(),
    userId: "test-a",
    role: "editor",
    sessionId: "test",
    validate: () => true,
  };
  const as = <T>(fn: () => T, overrides: Partial<Access> = {}) =>
    runWithAccess({ ...access, ...overrides }, fn);
  const matter = (
    client: string,
    visibility: Matter["visibility"] = "private",
  ): Matter => ({
    id: randomUUID(),
    title: "Dossier " + client,
    client,
    visibility,
    reference: "DOS-TEST",
    area: "Civil",
    createdAt: "",
    updatedAt: "",
  });
  const old = matter("Ancienne dénomination", "team");
  let companyName = "Ancienne dénomination";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    calls++;
    assert.equal(input.hostname, "recherche-entreprises.api.gouv.fr");
    const siren = input.searchParams.get("q")!;
    return Response.json({
      page: 1,
      per_page: 5,
      total_pages: 1,
      total_results: 1,
      results: [
        {
          siren,
          nom_complet: companyName,
          statut_diffusion: companyName === "[PROTÉGÉ]" ? "P" : "O",
          siege: {
            adresse: "RUE DU SIEGE",
            siret: siren + "00015",
            statut_diffusion: "O",
          },
          dirigeants: [
            { nom: "Exemple", prenoms: "Jean", qualite: "Président" },
          ],
          finances: { 2025: { ca: 0, resultat_net: -800 } },
        },
      ],
    });
  });
  const lookup = () =>
    as(async () => (await searchCompanies({ query: siren })).results[0]);
  const hit = await lookup();
  const before = [
    {
      ...initialParty(old.client),
      company: { ...hit, name: "Falsifiée", url: "https://incorrect.invalid" },
    },
  ];
  const contact = as(() => newContact({ parties: before, id: randomUUID() }));
  assert.equal(contact.parties[0].company?.name, old.client);
  assert.doesNotMatch(
    JSON.stringify(contact),
    /Falsifiée|incorrect.invalid|sourceToken/,
  );
  as(() =>
    saveOpening(old, {
      contactId: contact.id,
      expected: contact.revision,
      parties: contact.parties,
    }),
  );
  const initial = as(() => requireMatterCompany(old.id, siren));
  assert.equal(initial.party, old.client);
  assert.match(companyIdentification(initial), /RUE DU SIEGE/);
  assert.equal(
    as(() => matterCompanies(old.id), { role: "reader", userId: "lecteur" })
      .length,
    1,
  );
  assert.throws(
    () =>
      as(() => requireMatterCompany(old.id, siren, true), { role: "reader" }),
    { status: 403 },
  );
  assert.throws(
    () => as(() => matterCompanies(old.id), { workspaceId: "different" }),
    { status: 404 },
  );
  assert.throws(
    () => as(() => previewIntake({ parties: before }), { sessionId: "other" }),
    { status: 409 },
  );
  assert.throws(() => as(() => previewIntake({ parties: contact.parties })), {
    status: 409,
  });
  companyName = "Nouvelle dénomination";
  const second = await lookup();
  const current = matter("Nouvelle personne");
  const parties = [
    initialParty(current.client),
    { ...initialParty(companyName), role: "adverse", company: second },
  ];
  const matches = as(() => previewIntake({ parties }));
  assert.equal(matches.length, 1);
  assert.equal(matches[0].siren, siren);
  assert.equal(matches[0].party, old.client);
  assert.throws(
    () => as(() => saveOpening(current, { parties, reviewed: [] })),
    { status: 409 },
  );
  assert.throws(() => as(() => matterCompanies(current.id)), { status: 404 });
  as(() =>
    saveOpening(current, { parties, reviewed: matches.map((m) => m.key) }),
  );
  assert.equal(
    as(() => requireMatterCompany(current.id, siren)).role,
    "adverse",
  );
  assert.throws(
    () => as(() => matterCompanies(current.id), { userId: "colleague" }),
    { status: 404 },
  );
  assert.equal(
    as(() => previewIntake({ parties: [initialParty(companyName)] }), {
      userId: "colleague",
    }).length,
    0,
  );
  const file = as(() => matterIntake(old.id))!;
  const updated = as(() =>
    saveParties(file.id, {
      expected: file.revision,
      parties: [{ ...initialParty(old.client), company: second }],
    }),
  );
  const company = as(() => requireMatterCompany(old.id, siren));
  assert.equal(company.id, initial.id);
  assert.equal(company.revision, 2);
  assert.equal(company.name, companyName);
  assert.throws(
    () =>
      as(() =>
        saveParties(file.id, { expected: file.revision, parties: before }),
      ),
    { status: 409 },
  );
  assert.throws(
    () =>
      as(() =>
        saveParties(file.id, {
          expected: updated.revision,
          parties: [...updated.parties, ...before],
        }),
      ),
    { status: 400 },
  );
  await as(() =>
    changeBodacc(
      old.id,
      siren,
      {
        action: "check",
        consent: true,
        companyId: company.id,
        page: 0,
        filters: {},
      },
      mockBodacc,
    ),
  );
  const summary = as(() => bodaccSummary(old.id, siren));
  assert.equal(summary.count, 2);
  const text = companyBriefMarkdown({
    company,
    bodacc: summary,
    pieces: [],
    at: new Date().toISOString(),
  });
  assert.match(text, /Radiation/);
  assert.match(text, /Jean Exemple/);
  assert.match(text, /Chiffre d’affaires 0/);
  assert.match(text, /-800/);
  assert.doesNotMatch(text, /sourceToken|Falsifiée/);
  const removal = {
    expected: updated.revision,
    parties: [initialParty(old.client)],
  };
  assert.throws(() => as(() => saveParties(file.id, removal)), { status: 409 });
  assert.equal(as(() => matterIntake(old.id))!.revision, updated.revision);
  assert.equal(as(() => bodaccSummary(old.id, siren)).count, 2);
  const detached = as(() =>
    saveParties(file.id, { ...removal, removedCompanies: [siren] }),
  );
  assert.equal(as(() => matterCompanies(old.id)).length, 0);
  as(() =>
    saveParties(file.id, { expected: detached.revision, parties: before }),
  );
  assert.notEqual(as(() => requireMatterCompany(old.id, siren)).id, initial.id);
  assert.equal(as(() => bodaccSummary(old.id, siren)).count, 0);
  as(() => deleteMatter(old.id));
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS n FROM matter_companies WHERE matter_id=?")
      .get(old.id)?.n,
    0,
  );
  assert.equal(calls, 2);

  // The generic protected label must never cause a match across distinct SIRENs.
  companyName = "[PROTÉGÉ]";
  const masked = await lookup();
  const other = await as(
    async () => (await searchCompanies({ query: "123456789" })).results[0],
  );
  as(() =>
    newContact({
      id: randomUUID(),
      parties: [{ ...initialParty("Client A"), company: masked }],
    }),
  );
  const check = (company: typeof masked) =>
    as(() =>
      previewIntake({ parties: [{ ...initialParty("Client B"), company }] }),
    );
  assert.equal(check(other).length, 0);
  assert.equal(check(masked)[0].siren, siren);
});
