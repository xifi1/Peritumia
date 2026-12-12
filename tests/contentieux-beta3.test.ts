import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { degrees, PDFDocument } from "pdf-lib";
import type { Piece } from "../src/types";
import { auditReferences, compareCitation } from "../shared/citation-audit";
import {
  datesOf,
  datedPassages,
  differences,
  pleadingProposals,
  supportingPassages,
} from "../shared/litigation-analysis";
import { stampPdf } from "../server/exhibit-stamp";
import { extractDocument } from "../server/documents";
import { runWithAccess, type Access } from "../server/access";

test("Références juridiques · articles, pourvois, zones fournies et intitulés dans une décision", () => {
  const text =
    "Art. L. 212-1 du code de la consommation « La mention est fictive. »\nCass., n° 20-10.123 « Le reçu est daté du mois de juin. »\nCE, 5 mai 2024, n° 456789\nCETATEXT000000000001\nECLI:FR:CCASS:2024:C100012";
  const refs = auditReferences([{ number: 2, text }]);
  assert.deepEqual(
    refs.map((r) => r.query),
    [
      "L212-1",
      "20-10.123",
      "456789",
      "CETATEXT000000000001",
      "ECLI:FR:CCASS:2024:C100012",
    ],
  );
  assert.equal(refs[0].code, "Code de la consommation");
  for (const ref of refs)
    assert.equal(
      text.slice(ref.offset, ref.offset + ref.label.length),
      ref.label,
    );
  assert.equal(
    compareCitation(refs[0], "La mention est fictive.", "article").status,
    "Concordance textuelle",
  );
  assert.equal(
    compareCitation(refs[0], "La mention est réelle.", "article").status,
    "Divergence",
  );
  const sentence = "Le reçu est daté du mois de juin.";
  const structured = JSON.stringify({
    number: "20-10.123",
    text: sentence,
    zones: { moyens: [{ start: 0, end: sentence.length }] },
  });
  const result = compareCitation(refs[1], structured, "decision");
  assert.equal(result.status, "À examiner");
  assert.match(result.zone!, /Moyens des parties/);
  const raw = "20-10.123\nPar ces motifs\n" + sentence;
  assert.equal(compareCitation(refs[1], raw, "search").status, "À examiner");
  assert.equal(
    compareCitation(refs[1], raw, "piece").status,
    "Concordance textuelle",
  );
  assert.match(compareCitation(refs[1], raw, "piece").zone!, /Par ces motifs/);
  assert.equal(
    compareCitation(refs[1], raw.replace("20-10", "22-10"), "piece").status,
    "À examiner",
  );
});

function piece(
  matterId: string,
  name: string,
  text: string,
  number: number,
): Piece {
  return {
    id: randomUUID(),
    name,
    matterId,
    pages: [{ number: 1, text }],
    number,
    size: text.length,
    createdAt: "",
  };
}
const claim =
  "Demande le paiement du solde Horizon de 6 000 EUR le 12 juin 2026.";
const receipt =
  "Le paiement du solde Horizon de 3 000 EUR est daté du 15 juin 2026.";
test("Propositions locales · comparer les jeux, les dates réelles, les montants et les extraits exacts", () => {
  assert.deepEqual(
    datesOf("1er août 2024, 29/02/2023, 2024-02-29 et 12.06.2026"),
    ["2024-08-01", "2024-02-29", "2026-06-12"],
  );
  const document = piece("m", "conclusions.md", "  Introduction. " + claim, 1);
  const proof = piece("m", "preuve.md", receipt, 2);
  assert.equal(datedPassages([document])[0].date, "2026-06-12");
  const [proposal] = pleadingProposals(document);
  assert.equal(proposal.source.quote, claim);
  assert.equal(document.pages[0].text.slice(proposal.source.offset), claim);
  const prior = {
    id: "p",
    status: "À traiter" as const,
    source: proposal.source,
    title: "Solde",
    reply: "",
    evidenceId: null,
  };
  const next = piece(
    "m",
    "conclusions_2.md",
    claim.replace("6 000", "9 000"),
    3,
  );
  assert.equal(
    pleadingProposals(next, {
      id: "s",
      revision: 1,
      date: "",
      pieceId: document.id,
      title: "",
      points: [prior],
    })[0].old?.id,
    "p",
  );
  const matches = supportingPassages(proposal.source, [
    proof,
    piece("m", "autre.md", "Dépôt d'un dossier sans rapport.", 4),
  ]);
  assert.deepEqual(
    matches.map((m) => m.pieceId),
    [proof.id],
  );
  assert.deepEqual(differences(claim, receipt), [
    "Dates différentes",
    "Montants différents",
  ]);
  assert.deepEqual(differences("1 500,00 euros", "1.500 €"), []);
});

const stamp = {
  office: "Cabinet fictif",
  position: "Haut à droite" as const,
  opacity: 80,
  allPages: false,
};
async function original() {
  const pdf = await PDFDocument.create();
  for (const angle of [0, 90, 180, 270]) {
    const page = pdf.addPage();
    page.setRotation(degrees(angle));
    page.setCropBox(10, 10, 520, 720);
    page.drawText("Justificatif fictif de paiement et de livraison", {
      x: 45,
      y: 400,
      size: 12,
    });
  }
  return Buffer.from(await pdf.save());
}
test("Tamponnage · première page ou toutes les orientations, sans altération de l’original", async () => {
  const pdf = await original();
  const originalHash = createHash("sha256").update(pdf).digest("hex");
  for (const allPages of [false, true]) {
    const bytes = await stampPdf(pdf, 15, { ...stamp, allPages });
    const pages = await extractDocument(bytes, "tampon.pdf");
    assert.equal(pages.length, 4);
    for (const page of pages) {
      assert.match(page.text, /Justificatif fictif/);
      assert.equal(
        page.text.includes("PIÈCE N° 15"),
        allPages || page.number === 1,
      );
    }
  }
  assert.equal(createHash("sha256").update(pdf).digest("hex"), originalHash);
  await assert.rejects(
    stampPdf(pdf, 2, { ...stamp, office: "⚖️" }),
    /caractère non pris en charge/,
  );
});

test("Contrôles côté serveur · consentement, sources, dossier, concurrence, révisions et droit d’export", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-cas-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { citationLookup, chronologyWord, replyWord, stampSelection } =
    await import("../server/beta-litigation");
  const { deliverySources, attachOriginal, sourceBytes } =
    await import("../server/matter-delivery");
  const { saveMatterNote } = await import("../server/matter-notes");
  const { saveLitigation } = await import("../server/litigation");
  const access: Access = {
    userId: "a",
    workspaceId: randomUUID(),
    sessionId: "s",
    role: "admin",
    validate: () => true,
  };
  try {
    const lookup = { kind: "judicial", query: "20-12.345", consent: true };
    assert.deepEqual(citationLookup(lookup), {
      tool: "rechercher_jurisprudence_judiciaire",
      args: { search: "20-12.345" },
    });
    assert.deepEqual(
      citationLookup({ ...lookup, query: "JURITEXT000000000111" }),
      {
        tool: "get_decision_judiciaire",
        args: { identifiant: "JURITEXT000000000111" },
      },
    );
    assert.throws(() => citationLookup({ ...lookup, client: "Mme Test" }));
    assert.throws(() => citationLookup({ ...lookup, consent: false }));
    assert.throws(() =>
      citationLookup({ ...lookup, query: "20-12.345 Mme Test" }),
    );
    assert.throws(() =>
      citationLookup({
        kind: "code",
        code: "Mme Test",
        query: "42",
        consent: true,
      }),
    );
    await runWithAccess(access, async () => {
      const mid = randomUUID(),
        other = randomUUID();
      for (const id of [mid, other])
        store.put("matters", {
          id,
          title: "Affaire",
          reference: "FICTIF",
          visibility: "team",
        } as any);
      const submission = piece(mid, "conclusions.md", claim, 1),
        proof = piece(mid, "reçu.md", receipt, 2),
        foreign = piece(other, "autre.md", receipt, 3);
      for (const doc of [submission, proof, foreign]) store.put("pieces", doc);
      const source = pleadingProposals(submission)[0].source;
      const second = datedPassages([proof])[0].source;
      const id = randomUUID();
      const content = {
        kind: "fact",
        text: "Dette",
        status: "Contesté",
        date: "2026-06-12",
        source,
        evidence: [{ source: second, role: "Contredit" }],
      };
      const save = (support: typeof second) =>
        saveMatterNote(mid, {
          id,
          expected: 0,
          content: {
            ...content,
            evidence: [{ source: support, role: "Contredit" }],
          },
        });
      assert.throws(() => save(source), /déjà rattaché/);
      assert.throws(
        () => save({ ...second, pieceId: foreign.id }),
        /introuvable/,
      );
      assert.throws(() => save({ ...second, offset: 8 }), /correspond plus/);
      assert.equal(save(second).revision, 1);
      const refs = [{ id, revision: 1 }];
      await assert.rejects(chronologyWord(other, refs), /chronologie a changé/);
      await assert.rejects(
        chronologyWord(mid, [{ id, revision: 2 }]),
        /chronologie a changé/,
      );
      assert.ok((await chronologyWord(mid, refs)).length);
      const setId = randomUUID();
      saveLitigation(mid, {
        action: "start",
        id: setId,
        title: "Conclusions",
        date: "2026-06-11",
        pieceId: submission.id,
        previousId: null,
        expected: 0,
      });
      const point = {
        id: randomUUID(),
        title: "Demande",
        status: "En préparation",
        reply: "À revoir",
        source,
        evidenceId: proof.id,
        evidenceSource: second,
      };
      const savePoint = (evidenceSource: typeof second) =>
        saveLitigation(mid, {
          id: setId,
          action: "point",
          expected: 1,
          point: { ...point, evidenceSource },
        });
      assert.throws(
        () => savePoint({ ...second, quote: "Autre texte" }),
        /correspond plus/,
      );
      assert.throws(
        () => savePoint({ ...second, pieceId: foreign.id }),
        /pièce d’appui/,
      );
      savePoint(second);
      const selected = { id: setId, revision: 2 };
      await assert.rejects(
        replyWord(mid, { ...selected, revision: 1 }),
        /modifié/,
      );
      assert.ok((await replyWord(mid, selected)).length);
      const pdf = await original();
      const doc = {
        ...piece(mid, "contrat.pdf", "Extrait", 4),
        size: pdf.length,
        contentHash: createHash("sha256").update(pdf).digest("hex"),
      };
      store.put("pieces", doc);
      attachOriginal(mid, doc.id, pdf);
      const file = deliverySources(mid).find((f) => f.id === doc.id)!;
      const body = { stamp, files: [file] };
      await assert.rejects(
        stampSelection(mid, { stamp, files: [file, file] }),
        /double/,
      );
      await assert.rejects(
        stampSelection(mid, {
          stamp,
          files: [{ ...file, revision: "f".repeat(64) }],
        }),
        /modifiée/,
      );
      assert.ok(Buffer.isBuffer(await stampSelection(mid, body)));
      assert.ok((await sourceBytes(mid, file)).equals(pdf));
      store.db
        .prepare("INSERT INTO matter_policies VALUES (?,?)")
        .run(
          mid,
          JSON.stringify({ ...store.policyFor(mid), exporter: "autre" }),
        );
      await assert.rejects(chronologyWord(mid, refs), /responsable/);
      await assert.rejects(replyWord(mid, selected), /responsable/);
      await assert.rejects(stampSelection(mid, body), /responsable/);
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
