import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import type { BodaccRequest } from "../server/bodacc";
import { bodaccPageSize, bodaccMaxPage } from "../shared/bodacc";
import type { IntakeParty } from "../shared/intake";
import { mockBodacc } from "./helpers/mock-bodacc";

const siren = "552100554";
const admin: Access = {
  userId: randomUUID(),
  workspaceId: randomUUID(),
  sessionId: "s",
  role: "admin",
  validate: () => true,
};
const reader: Access = { ...admin, userId: randomUUID(), role: "reader" };
const parties: IntakeParty[] = [
  {
    name: "Client confidentiel",
    role: "client",
    aliases: [],
    company: {
      name: "Société démo",
      siren,
      address: "",
      leaders: [],
      url: "",
      retrievedAt: new Date().toISOString(),
    },
  },
];
const row = {
  id: "B20260101099",
  dateparution: "2026-03-15",
  typeavis: "annonce",
  familleavis: "modification",
  registre: ["552 100 554"],
  url_complete: "https://example.invalid/",
  personnes: "Nom privé",
};
const payload =
  (results: unknown[], total = results.length): BodaccRequest =>
  async () =>
    Response.json({ total_count: total, results });

test("BODACC · veille manuelle par rattachement, sans réseau", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-bodacc-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  t.after(() => {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await import("../server/intake");
  const { syncMatterCompanies } = await import("../server/matter-companies");
  const { bodaccSummary, bodaccBoard, changeBodacc } =
    await import("../server/bodacc");
  function setup() {
    const mid = randomUUID();
    runWithAccess(admin, () => {
      const matter = {
        id: mid,
        title: "Affaire confidentielle",
        visibility: "team",
      };
      store.put("matters", matter);
      store.db
        .prepare(
          "INSERT INTO intake_files(id,workspace_id,owner_id,matter_id,parties,revision,created_at) VALUES (?,?,?,?,?,1,?)",
        )
        .run(
          randomUUID(),
          admin.workspaceId,
          admin.userId,
          mid,
          JSON.stringify(parties),
          new Date().toISOString(),
        );
      syncMatterCompanies(mid, parties);
    });
    const view = (params: unknown = {}, access = admin) =>
      runWithAccess(access, () => bodaccBoard(mid, siren, params));
    const change = (
      input: unknown,
      send: BodaccRequest = mockBodacc,
      access = admin,
    ) => runWithAccess(access, () => changeBodacc(mid, siren, input, send));
    const check = {
      action: "check",
      companyId: view().companyId,
      consent: true,
      page: 0,
      filters: {},
    };
    const summary = () => runWithAccess(admin, () => bodaccSummary(mid, siren));
    return { mid, view, change, check, summary };
  }

  await t.test(
    "Consentement, rôle, visibilité et critères sont contrôlés avant tout envoi",
    async () => {
      const { mid, change, check, view } = setup();
      let count = 0;
      const spy: BodaccRequest = async (url, init) => {
        count++;
        return mockBodacc(url, init);
      };
      for (const input of [
        { ...check, consent: false },
        { ...check, companyId: randomUUID() },
        { ...check, page: bodaccMaxPage + 1 },
        { ...check, filters: { to: "2026-02-29" } },
        { ...check, filters: { from: "2026-02-02", to: "2026-01-01" } },
        { ...check, filters: { family: "inconnue" } },
        { ...check, filters: { query: "Nom privé" } },
      ])
        await assert.rejects(change(input, spy));
      await assert.rejects(change(check, spy, reader), /lecture seule/);
      const outsider: Access = { ...admin, workspaceId: randomUUID() };
      await assert.rejects(change(check, spy, outsider), /introuvable/);
      assert.throws(() => view({}, outsider), /introuvable/);
      await assert.rejects(
        runWithAccess(admin, () => changeBodacc(mid, "123456789", check, spy)),
        /introuvable/,
      );
      assert.equal(view({}, reader).checkCount, 0);
      assert.equal(count, 0);
      const filters = {
        family: "collective",
        from: "2026-01-19",
        to: "2026-01-19",
      };
      let target: URL | undefined;
      let init: RequestInit | undefined;
      const board = await change(
        { ...check, filters },
        async (url, options) => {
          target = url;
          init = options;
          return spy(url, options);
        },
      );
      assert.equal(count, 1);
      assert.equal(init?.credentials, "omit");
      assert.equal(init?.redirect, "error");
      assert.equal(init?.body, undefined);
      assert.deepEqual(init?.headers, { accept: "application/json" });
      assert.equal(target?.origin, "https://bodacc-datadila.opendatasoft.com");
      assert.equal(
        target?.searchParams.get("where"),
        '("552100554" IN registre OR "552 100 554" IN registre) AND familleavis="collective" AND dateparution>=date\'2026-01-19\' AND dateparution<=date\'2026-01-19\'',
      );
      for (const privateText of [
        mid,
        check.companyId,
        "Client",
        "Société",
        admin.userId,
        admin.workspaceId,
      ])
        assert.ok(!decodeURIComponent(String(target)).includes(privateText));
      assert.equal(board.count, 1);
      assert.equal(board.items[0].eventDate, "2026-01-12");
      assert.equal(board.items[0].published, "2026-01-19");
      assert.match(board.items[0].title, /ouverture de liquidation judiciaire/);
      assert.equal(board.items[0].multiCompany, false);
      assert.deepEqual(board.selected?.filters, filters);
    },
  );

  await t.test(
    "Rapprochement exact, avis communs, doublons, champs et liens maîtrisés",
    async () => {
      const { change, check, summary } = setup();
      const rows = [
        row,
        row,
        { ...row, id: "B20260101100", registre: ["55210055400004"] },
        {
          ...row,
          id: "B20260101101",
          registre: ["552100553"],
          personnes: siren,
        },
        { ...row, id: "B20260101102", registre: ["RCS " + siren] },
        { ...row, id: "/annonce" },
        {
          ...row,
          id: "B20260101103",
          registre: ["123456789", siren],
          familleavis: "collective",
          jugement: JSON.stringify({
            nature: "Nom privé",
            complementJugement: "Nom privé",
          }),
        },
        { ...row, id: "B20260101104" },
        { ...row, id: "B20260101104", typeavis: "annulation" },
        { ...row, id: "B20260101105", registre: null },
      ];
      const board = await change(check, payload(rows));
      assert.equal(board.selected?.ignored, rows.length - 2);
      assert.equal(board.items[0].title, "Modification");
      assert.equal(
        board.items[0].url,
        "https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:" +
          row.id,
      );
      assert.equal(board.items[1].multiCompany, true);
      assert.doesNotMatch(JSON.stringify(board), /example\.invalid|Nom privé/);
      assert.equal(summary().count, 2);
      const filtered = await change(
        { ...check, filters: { family: "modification", from: "2026-03-16" } },
        payload(rows),
      );
      assert.equal(filtered.selected?.ignored, rows.length);
      assert.equal(filtered.count, 2);
    },
  );

  await t.test(
    "La lecture est partagée au sein du dossier. Une rectification conserve la version antérieure.",
    async () => {
      const { view, summary, change, check } = setup();
      const other = setup();
      const first = await change(check);
      const [item] = first.items;
      const mark = {
        action: "read",
        id: item.id,
        companyId: first.companyId,
        read: true,
        revision: item.revision,
      };
      await assert.rejects(change(mark, mockBodacc, reader), /lecture seule/);
      const read = await change(mark);
      assert.equal(read.unread, 1);
      assert.equal(view({ unread: "1" }, reader).items[0].title, "Radiation");
      assert.equal(view({ family: "radiation" }).filteredCount, 1);
      assert.equal(other.summary().count, 0);
      assert.throws(
        () => other.view({ checkId: first.selected!.id }),
        /introuvable/,
      );
      assert.equal((await change({ ...mark, read: false })).unread, 2);
      await change(mark);
      const again = await change(check);
      assert.equal(again.unread, 1);
      assert.equal(again.selected?.added, 0);
      assert.equal(again.selected?.changed, 0);
      const updated = await change(
        check,
        payload([
          {
            ...row,
            id: item.id,
            typeavis: "rectificatif",
            familleavis: "collective",
          },
        ]),
      );
      assert.equal(updated.selected?.added, 0);
      assert.equal(updated.selected?.changed, 1);
      assert.equal(updated.items[0].type, "Avis rectificatif");
      assert.equal(updated.unread, 2);
      assert.equal(updated.items[0].firstSeen, item.firstSeen);
      const archived = view({ checkId: first.selected!.id }).items[0];
      assert.equal(archived.historical, true);
      assert.equal(archived.type, "Avis initial");
      await assert.rejects(change(mark), /annonce a changé/);
      assert.equal(summary().lastCheckedAt, updated.selected?.checkedAt);
      assert.equal(summary().notices[0].revision, 2);
    },
  );

  await t.test(
    "Pages distantes, pagination locale et historique restent distincts",
    async () => {
      const { view, summary, change, check } = setup();
      const rows = Array.from({ length: bodaccPageSize + 3 }, (_, i) => ({
        ...row,
        id: "B20260101" + (100 + i),
      }));
      const send: BodaccRequest = async (url, init) => {
        const offset = Number(url.searchParams.get("offset"));
        return payload(
          rows.slice(offset, offset + bodaccPageSize),
          rows.length,
        )(url, init);
      };
      assert.equal((await change(check, send)).selected?.hasMore, true);
      const next = await change({ ...check, page: 1 }, send);
      assert.equal(next.selected?.hasMore, false);
      assert.equal(next.selected?.added, 3);
      assert.equal(view({ page: "1" }).items.length, 3);
      assert.equal(view().count, rows.length);
      assert.equal(summary().notices.length, 10);
      for (let i = 0; i < 4; i++) await change(check, payload([]));
      assert.equal(view().checkCount, 6);
      assert.equal(view({ historyPage: 1 }).checks.length, 1);
      assert.equal(view().count, rows.length);
    },
  );

  await t.test(
    "Les échecs du fournisseur laissent intact le dernier relevé",
    async () => {
      const { view, change, check } = setup();
      const saved = await change(check);
      await assert.rejects(
        change(
          check,
          async () => new Response("donnée privée", { status: 429 }),
        ),
        /quota/,
      );
      await assert.rejects(
        change(check, async () => new Response("donnée privée")),
        /inexploitable/,
      );
      await assert.rejects(
        change(
          check,
          async () =>
            new Response("{}", { headers: { "content-length": "3000000" } }),
        ),
        /inexploitable/,
      );
      await assert.rejects(change(check, payload([row], 0)), /inexploitable/);
      await assert.rejects(change(check, payload([], 5)), /inexploitable/);
      await assert.rejects(
        change(check, async () => {
          throw Object.assign(new Error("donnée privée"), { status: 500 });
        }),
        /connexion/,
      );
      assert.equal(view().checkCount, 1);
      assert.equal(view().last?.id, saved.last?.id);
    },
  );

  await t.test(
    "Accès révoqué en vol et retrait du rattachement empêchent une écriture tardive",
    async () => {
      const { mid, view, change, check } = setup();
      let active = true;
      const pending = change(check, mockBodacc, {
        ...admin,
        validate: () => active,
      });
      active = false;
      await assert.rejects(pending, /droits ont changé/);
      assert.equal(view().count, 0);
      await change(check);
      const slow = change(check);
      const duplicate = change(check);
      runWithAccess(admin, () => {
        syncMatterCompanies(mid, [], parties, [siren]);
        syncMatterCompanies(mid, parties);
      });
      await assert.rejects(duplicate, /déjà en cours/);
      await assert.rejects(slow, /rattachement/);
      assert.notEqual(view().companyId, check.companyId);
      assert.equal(view().count, 0);
      assert.equal(view().checkCount, 0);
    },
  );
});
