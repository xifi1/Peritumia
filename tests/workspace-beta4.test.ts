import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { runWithAccess, type Access } from "../server/access";
import {
  datesFrom,
  identifyDocument,
  rankDestinations,
  mailTasks,
} from "../shared/office-intake";
import { rankText, searchTerms } from "../shared/workspace-search";
import { initialParty } from "../shared/intake";
import type { Piece, Matter } from "../src/types";
const client = "Cimes Alizé";
const content = [
  "Tribunal de commerce de Paris",
  "RG n° 26/18294",
  "Défendeur : Démo Rivage",
  "Demandeur : " + client,
  "R.C.S. Paris 552 100 554",
  "Ref. 431234567",
  "Audience le 15 avril 2027",
  "Audience le 31/02/2027",
  "Pièce 2 : Facture initiale",
  "Pièce 2 : Facture initiale",
  "Une mise en demeure de régler les factures échues est restée sans réponse.",
].join("\n");
const original: Piece = {
  id: randomUUID(),
  matterId: "",
  name: "projet.txt",
  size: content.length,
  pages: [{ number: 1, text: content }],
  createdAt: "",
  contentHash: "a".repeat(64),
};
test("Extraction en français, date réelle, fiche RCS, rapprochements et recherche élargie", () => {
  const hints = identifyDocument(original);
  assert.equal(hints.adverse, "Démo Rivage");
  assert.equal(hints.name, client);
  assert.equal(hints.docket, "26/18294");
  assert.deepEqual(hints.identifiers, ["552100554"]);
  assert.equal(hints.exhibits.length, 1);
  assert.equal(hints.dates.length, 1);
  assert.equal(hints.dates[0].date, "2027-04-15");
  assert.equal(
    datesFrom([{ number: 2, text: "à conclure le 1er août 2027" }])[0].date,
    "2027-08-01",
  );
  assert.equal(
    mailTasks("Bonjour. Merci de conclure avant le 4/4/2027.").length,
    1,
  );
  const result = rankDestinations(
    [
      { id: "a", client, reference: "DOS-2027-001" },
      { id: "b", client, closedAt: "date" },
    ] as Matter[],
    "Cimes ALIZE",
  );
  assert.deepEqual(
    result.map((r) => r.id),
    ["a"],
  );
  assert.ok(
    rankText(
      searchTerms("résiliation de la convention", true),
      "Rupture du contrat",
      true,
    ),
  );
  assert.equal(
    rankText(
      searchTerms("résiliation de la convention", false),
      "Rupture du contrat",
      false,
    ),
    undefined,
  );
});
test("Ouverture atomique, recherche limitée aux dossiers accessibles et abonnement agenda révocable", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-b4-intake-"));
  process.env.DATA_DIR = dir;
  const { db, list } = await import("../server/store");
  await import("../server/auth");
  await import("../server/research");
  await import("../server/exhibit-api");
  const { createMatter } = await import("../server/opening");
  const { setupCalendar, calendarByToken, issueCalendar, revokeCalendar } =
    await import("../server/calendar");
  const { searchWorkspace } = await import("../server/workspace-search");
  const { calendarCode, listDeadlines } = await import("../server/deadlines");
  const { requestedPieces } = await import("../server/client-followup");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  setupCalendar();
  const userId = randomUUID(),
    workspaceId = randomUUID(),
    other = randomUUID();
  const me: Access = {
    userId,
    workspaceId,
    role: "editor",
    sessionId: "u",
    validate: () => true,
  };
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    workspaceId,
    "Fictif",
    "team",
  );
  for (const u of [userId, other]) {
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      u,
      u + "@example.test",
      "Personne",
      "test",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      u,
      workspaceId,
      "editor",
    );
  }
  const hints = identifyDocument(original);
  const b = {
    title: hints.title,
    client,
    area: hints.area,
    docket: hints.docket,
    intake: { parties: [initialParty(client)], reviewed: [] },
    confirmed: {
      hash: original.contentHash,
      dates: hints.dates,
      requests: hints.exhibits,
    },
  };
  runWithAccess(me, () => {
    assert.throws(() => createMatter({ ...b, intake: undefined }, original));
    assert.throws(() =>
      createMatter(
        {
          ...b,
          confirmed: { ...b.confirmed, requests: ["Facture", "facture"] },
        },
        original,
      ),
    );
    assert.equal(list("matters").length, 0);
    assert.equal(list("pieces").length, 0);
    const m = createMatter(b, original);
    assert.equal(requestedPieces(m.id).length, 1);
    assert.equal(listDeadlines().length, 1);
    const query = { query: "cimes alize" };
    assert.equal(searchWorkspace(query).total, 2);
    const situation = {
      query: "Le client n’a toujours pas payé",
      kind: "piece",
      matterId: m.id,
      semantic: true,
    };
    const semantic = searchWorkspace(situation);
    assert.equal(semantic.total, 1);
    assert.deepEqual(semantic.hits[0].signals, ["Recouvrement de créance"]);
    assert.equal(semantic.hits[0].page, 1);
    assert.equal(semantic.coverage.pages, 1);
    assert.equal(searchWorkspace({ ...situation, semantic: false }).total, 0);
    assert.equal(
      searchWorkspace({ ...situation, matterId: randomUUID() }).total,
      0,
    );
    runWithAccess({ ...me, userId: other }, () => {
      const hidden = searchWorkspace(situation);
      assert.equal(hidden.total, 0);
      assert.equal(hidden.coverage.pages, 0);
    });
    assert.equal(
      searchWorkspace({ query: "18294", kind: "piece" }).hits[0].page,
      1,
    );
    runWithAccess({ ...me, userId: other }, () =>
      assert.equal(searchWorkspace(query).total, 0),
    );
    runWithAccess({ ...me, workspaceId: randomUUID() }, () =>
      assert.equal(searchWorkspace(query).total, 0),
    );
    const link = issueCalendar();
    const text = calendarByToken(link.token)!;
    assert.match(text, /DTSTART;VALUE=DATE:20270415/);
    // A random hexadecimal UID may contain the five docket digits by chance.
    const key = calendarCode(m.id, listDeadlines()[0].id);
    assert.ok(text.includes("UID:" + key + "@peritumia"));
    assert.ok(text.includes("SUMMARY:Échéance Peritumia · " + key.slice(0, 6)));
    const fields = text
      .replace("UID:" + key, "UID:")
      .replace(" · " + key.slice(0, 6), "");
    assert.doesNotMatch(fields, /Cimes|18294|Audience|Rivage|DOS-|Personne/);
    assert.equal(calendarByToken("bad"), undefined);
    const next = issueCalendar();
    assert.equal(calendarByToken(link.token), undefined);
    revokeCalendar();
    assert.equal(calendarByToken(next.token), undefined);
    const last = issueCalendar();
    db.prepare("UPDATE memberships SET role='reader' WHERE user_id=?").run(
      userId,
    );
    assert.equal(calendarByToken(last.token), undefined);
  });
});
