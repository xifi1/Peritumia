import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "@napi-rs/canvas";
import { runWithAccess, type Access } from "../server/access";
import type { ContractTerms } from "../shared/signed-contracts";
import type { Matter } from "../src/types";

const dir = mkdtempSync(join(tmpdir(), "peritumia-signed-contracts-"));
const owner: Access = {
  userId: randomUUID(),
  workspaceId: randomUUID(),
  sessionId: "test",
  role: "admin",
  validate: () => true,
};
let store: typeof import("../server/store");
let contracts: typeof import("../server/signed-contracts");
before(async () => {
  process.env.DATA_DIR = dir;
  store = await import("../server/store");
  contracts = await import("../server/signed-contracts");
});
after(() => {
  store?.db.close();
  rmSync(dir, { recursive: true, force: true });
});

const terms: ContractTerms = {
  title: "Contrat de maintenance",
  clause: "Préavis de trente jours.",
  page: 2,
  renewalOn: "2025-08-31",
  noticeBy: "2025-08-01",
  owner: "Me Durand",
  decision: "pending",
  notifiedOn: "",
};
const notified: ContractTerms = {
  ...terms,
  decision: "terminate",
  notifiedOn: "2025-07-30",
};
function pdf(name: string, pages: number) {
  const doc = new PDFDocument({ title: name });
  for (let i = 0; i < pages; i++) {
    doc.beginPage(200, 200).fillRect(5, 5, 30, 30);
    doc.endPage();
  }
  return { name, bytes: doc.close() };
}
const signed = pdf("Acte signé.pdf", 2);
const proof = pdf("Accusé.pdf", 1);

function newMatter(visibility: Matter["visibility"] = "private") {
  const id = randomUUID();
  const record: Matter = {
    id,
    title: "Contrat fictif",
    reference: "CON",
    area: "Contrats",
    client: "Client",
    createdAt: "",
    updatedAt: "",
    visibility,
  };
  store.put("matters", record);
  return id;
}

test("Une requête rejouée conserve sa révision et deux décisions concurrentes ne s’écrasent pas", () =>
  runWithAccess(owner, async () => {
    const mid = newMatter(),
      id = randomUUID();
    const create = () =>
      contracts.saveSignedContract(mid, id, 0, terms, signed);
    const [first, retry] = await Promise.all([create(), create()]);
    assert.deepEqual(retry, first);
    assert.equal(first.revision, 1);
    assert.equal(contracts.contractPortfolio(mid).length, 1);
    assert.deepEqual(contracts.contractFile(mid, id, "signed"), signed);
    const proposals: ContractTerms[] = ["Me Martin", "Me Robert"].map(
      (name) => ({ ...terms, owner: name }),
    );
    const results = await Promise.allSettled(
      proposals.map((input) => contracts.saveSignedContract(mid, id, 1, input)),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const conflict = results.find((r) => r.status === "rejected");
    assert.equal(conflict?.reason.status, 409);
    const current = contracts.contractPortfolio(mid)[0];
    assert.equal(current.revision, 2);
    const winning = proposals.find((p) => p.owner === current.owner)!;
    assert.deepEqual(
      await contracts.saveSignedContract(mid, id, 1, winning),
      current,
    );
    assert.deepEqual(contracts.contractFile(mid, id, "signed"), signed);
  }));

test("Le portefeuille et les deux PDF respectent le cabinet, la visibilité du dossier et le rôle", () =>
  runWithAccess(owner, async () => {
    const privateId = newMatter(),
      teamId = newMatter("team");
    const id = randomUUID(),
      teamContract = randomUUID();
    await contracts.saveSignedContract(
      privateId,
      id,
      0,
      notified,
      signed,
      proof,
    );
    await contracts.saveSignedContract(teamId, teamContract, 0, terms, signed);
    const colleague = {
      ...owner,
      userId: randomUUID(),
      role: "editor" as const,
    };
    const otherCabinet = { ...owner, workspaceId: randomUUID() };
    const assertHidden = async (viewer: Access) =>
      runWithAccess(viewer, async () => {
        assert.ok(!contracts.contractPortfolio().some((c) => c.id === id));
        assert.throws(() => contracts.contractPortfolio(privateId), {
          status: 404,
        });
        for (const kind of ["signed", "proof"] as const) {
          assert.throws(() => contracts.contractFile(privateId, id, kind), {
            status: 404,
          });
        }
        await assert.rejects(
          contracts.saveSignedContract(privateId, id, 1, notified),
          { status: 404 },
        );
      });
    await assertHidden(colleague);
    await assertHidden(otherCabinet);
    runWithAccess(otherCabinet, () =>
      assert.deepEqual(contracts.contractPortfolio(), []),
    );
    runWithAccess(colleague, () => {
      assert.deepEqual(
        contracts.contractPortfolio(teamId).map((c) => c.id),
        [teamContract],
      );
      assert.deepEqual(
        contracts.contractFile(teamId, teamContract, "signed"),
        signed,
      );
      assert.throws(() => contracts.contractFile(teamId, id, "proof"), {
        status: 404,
      });
    });
    await runWithAccess({ ...owner, role: "reader" }, async () => {
      assert.deepEqual(contracts.contractFile(privateId, id, "proof"), proof);
      await assert.rejects(
        contracts.saveSignedContract(privateId, id, 1, notified),
        { status: 403 },
      );
    });
  }));

test("La fiche exige une clause localisable, des dates cohérentes et un justificatif pour la notification", () =>
  runWithAccess(owner, async () => {
    const mid = newMatter(),
      id = randomUUID();
    await assert.rejects(
      contracts.saveSignedContract(mid, id, 0, terms),
      /contrat signé/i,
    );
    await assert.rejects(
      contracts.saveSignedContract(mid, id, 0, { ...terms, page: 3 }, signed),
      /page/i,
    );
    await assert.rejects(
      contracts.saveSignedContract(
        mid,
        id,
        0,
        { ...terms, noticeBy: "2025-09-01" },
        signed,
      ),
      /préavis/i,
    );
    assert.deepEqual(contracts.contractPortfolio(mid), []);
    await contracts.saveSignedContract(mid, id, 0, terms, signed);
    await assert.rejects(
      contracts.saveSignedContract(mid, id, 1, notified),
      /justificatif/i,
    );
    await assert.rejects(
      contracts.saveSignedContract(mid, id, 1, terms, undefined, proof),
      /notification/i,
    );
    await assert.rejects(
      contracts.saveSignedContract(
        mid,
        id,
        1,
        { ...notified, decision: "pending" },
        undefined,
        proof,
      ),
      /décision/i,
    );
    await assert.rejects(
      contracts.saveSignedContract(
        mid,
        id,
        1,
        { ...notified, notifiedOn: "2999-01-01" },
        undefined,
        proof,
      ),
    );
    await assert.rejects(
      contracts.saveSignedContract(mid, id, 1, notified, undefined, {
        name: "Reçu.pdf",
        bytes: Buffer.from("%PDF-invalide"),
      }),
    );
    assert.equal(contracts.contractPortfolio(mid)[0].revision, 1);
    assert.throws(() => contracts.contractFile(mid, id, "proof"), {
      status: 404,
    });
    const recorded = await contracts.saveSignedContract(
      mid,
      id,
      1,
      notified,
      undefined,
      proof,
    );
    assert.equal(recorded.revision, 2);
    assert.deepEqual(contracts.contractFile(mid, id, "proof"), proof);
    assert.deepEqual(
      await contracts.saveSignedContract(
        mid,
        id,
        1,
        notified,
        undefined,
        proof,
      ),
      recorded,
    );
  }));

test("Après notification, la clause, sa page, les dates, la décision et le justificatif restent liés à l’acte signé", () =>
  runWithAccess(owner, async () => {
    const mid = newMatter(),
      id = randomUUID();
    const recorded = await contracts.saveSignedContract(
      mid,
      id,
      0,
      notified,
      signed,
      proof,
    );
    const revisions: Partial<ContractTerms>[] = [
      { clause: "Autre clause" },
      { page: 1 },
      { renewalOn: "2025-09-01" },
      { noticeBy: "2025-08-02" },
      { notifiedOn: "2025-07-31" },
      { decision: "renew" },
    ];
    for (const change of revisions) {
      await assert.rejects(
        contracts.saveSignedContract(mid, id, 1, { ...notified, ...change }),
        { status: 409 },
        JSON.stringify(change),
      );
    }
    await assert.rejects(
      contracts.saveSignedContract(
        mid,
        id,
        1,
        notified,
        undefined,
        pdf("Reçu corrigé.pdf", 1),
      ),
      { status: 409 },
    );
    await assert.rejects(
      contracts.saveSignedContract(
        mid,
        id,
        1,
        notified,
        pdf("Autre version.pdf", 2),
      ),
    );
    assert.deepEqual(contracts.contractPortfolio(mid), [recorded]);
    assert.deepEqual(contracts.contractFile(mid, id, "signed"), signed);
    assert.deepEqual(contracts.contractFile(mid, id, "proof"), proof);
  }));
