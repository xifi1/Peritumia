import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import {
  identifyGaps,
  graphFor,
  gapKey,
  type FileAnalysis,
} from "../shared/case-analysis";
import type { Matter, Piece } from "../src/types";

const mid = randomUUID();
function piece(text: string, name = "Courrier"): Piece {
  return {
    id: randomUUID(),
    matterId: mid,
    name,
    size: text.length,
    createdAt: "",
    pages: [{ number: 1, text }],
  };
}
function source(p: Piece) {
  return {
    kind: "piece" as const,
    pieceId: p.id,
    page: 1,
    offset: 0,
    quote: p.pages[0].text,
  };
}
test("Rapprochements interpièces · dates, durée, montants, règlement et limites", () => {
  const compare = (a: string, b: string) =>
    identifyGaps([piece(a), piece(b)])
      .result.map((x) => x.labels)
      .flat();
  assert.deepEqual(
    compare("Livraison le 9 mars 2026.", "Livraison le 10 mars 2026."),
    ["Dates différentes"],
  );
  assert.deepEqual(compare("Préavis de 90 jours.", "Préavis de 15 jours."), [
    "Durées différentes",
  ]);
  assert.deepEqual(compare("Préavis de trois mois.", "Préavis de 3 mois."), []);
  assert.deepEqual(
    compare("La facture est de 500 euros.", "La facture est de 500,00 €."),
    [],
  );
  assert.deepEqual(
    compare("La facture est de 500 euros.", "La facture est de 800 euros."),
    ["Montants différents"],
  );
  assert.deepEqual(
    compare(
      "Règlement reçu le 10 mars 2026.",
      "Règlement reçu le 10 mars 2026.",
    ),
    [],
  );
  assert.deepEqual(
    compare("La facture est payée.", "La facture est non payée."),
    ["Règlement contesté"],
  );
  assert.deepEqual(
    compare("Livraison le 9 mars 2026.", "Signature le 10 mars 2026."),
    [],
  );
  assert.deepEqual(
    identifyGaps([piece("Prix de 15 €. Prix de 23 €. ")]).result,
    [],
  );
  assert.equal(
    identifyGaps(
      Array.from({ length: 50 }, (_, i) => piece("Prix de " + i + " €.")),
    ).result.length,
    100,
  );
});
test("Dossier · point de lecture, écart, preuve, matrice, cohérence du projet Word et des habilitations", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-analyse-"));
  process.env.DATA_DIR = dir;
  const { put, db, remove } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { caseAnalysis, changeCaseAnalysis } =
    await import("../server/case-analysis");
  const { saveLitigation, litigationState } =
    await import("../server/litigation");
  const access: Access = {
    workspaceId: randomUUID(),
    userId: "editor",
    sessionId: "session",
    role: "editor",
    validate: () => true,
  };
  const as = <T>(fn: () => T, overrides: Partial<Access> = {}) =>
    runWithAccess({ ...access, ...overrides }, fn);
  const matter: Matter = {
    id: mid,
    title: "Réception",
    reference: "Client A",
    client: "Orme",
    visibility: "team",
    area: "Civil",
    createdAt: "",
    updatedAt: "",
  };
  const challenge = piece("Demande de paiement du solde.", "Assignation");
  const a = piece(
    "Orme indique une livraison le 12 juin 2026.",
    "Réception du 12",
  );
  const b = piece("Livraison le 19 juin 2026.", "Courrier confidentiel");
  const stranger = { ...piece("Pièce étrangère"), matterId: randomUUID() };
  const setId = randomUUID(),
    pointId = randomUUID();
  const post = (command: unknown) =>
    changeCaseAnalysis(mid, command) as FileAnalysis;
  as(() => {
    put("matters", matter);
    put("matters", { ...matter, id: stranger.matterId });
    [challenge, a, b, stranger].forEach((p) => put("pieces", p));
    saveLitigation(mid, {
      action: "start",
      id: setId,
      date: "2026-07-12",
      pieceId: challenge.id,
      title: "Premier jeu",
      previousId: null,
      expected: 0,
    });
    saveLitigation(mid, {
      action: "point",
      id: setId,
      expected: 1,
      point: {
        id: pointId,
        source: source(challenge),
        title: "Solde",
        reply: "",
        evidenceId: null,
        status: "À traiter",
      },
    });
    // Load retained metadata exactly as the comparator supplies it. Test records cannot support a filing.
    const precedent = {
      id: "b".repeat(24),
      number: "20-00.001",
      environment: "production",
      title: "Décision fictive retenue",
      url: "https://example.test/decision",
      date: "2026-01-02",
    };
    const sandbox = {
      ...precedent,
      id: "a".repeat(24),
      environment: "sandbox",
      title: "Essai exclu",
    };
    db.prepare(
      "INSERT INTO research_sheets(matter_id,revision,data) VALUES (?,1,?)",
    ).run(
      mid,
      JSON.stringify({
        columns: [],
        rows: [{ hit: precedent }, { hit: sandbox }],
      }),
    );
    const first = caseAnalysis(mid);
    assert.deepEqual(
      first.decisions.map((d) => d.id),
      [precedent.id],
    );
    const reading = post({ action: "read", stamp: first.stamp });
    assert.deepEqual(reading.reading?.changed, []);
    assert.equal(
      as(() => caseAnalysis(mid), { userId: "colleague" }).reading,
      undefined,
    );
    const { result: gaps } = identifyGaps([a, b]);
    const g = gaps[0];
    const input = {
      action: "ruling",
      left: g.left,
      right: g.right,
      state: "Écart confirmé",
      note: "vérifier le lieu",
      expected: 0,
    };
    assert.throws(() => post({ ...input, right: source(stranger) }), {
      status: 409,
    });
    assert.throws(() => as(() => post(input), { role: "reader" }), {
      status: 403,
    });
    const view = post(input);
    assert.equal(view.rulings[gapKey(g)].state, "Écart confirmé");
    assert.deepEqual(view.reading?.changed, ["Écarts"]);
    assert.throws(() => post(input), { status: 409 });
    const graph = graphFor(matter, [challenge, a, b], view, gaps);
    assert.ok(
      [...graph.nodes.values()].some(
        (n) => n.type === "Indice" && n.source?.pieceId === a.id,
      ),
    );
    assert.ok(graph.edges.some((e) => e.role === "Mention possible"));
    const plan = {
      factIds: [],
      authorities: [{ id: precedent.id, side: "Appui" }],
      evidence: [
        { source: source(a), side: "Appui" },
        { source: source(b), side: "Objection" },
      ],
      gap: "",
      counter: "Stratégie confidentielle",
    };
    const command = {
      action: "plan",
      setId,
      pointId,
      expectedSet: 2,
      stamp: view.stamp,
      expected: 0,
      reply: "Le paiement est établi.",
      approved: true,
      plan,
    };
    assert.throws(
      () => post({ ...command, plan: { ...plan, gap: "preuve manquante" } }),
      { status: 400 },
    );
    assert.throws(
      () =>
        post({
          ...command,
          plan: {
            ...plan,
            evidence: [{ side: "Objection", source: source(stranger) }],
          },
        }),
      { status: 409 },
    );
    assert.throws(
      () =>
        post({
          ...command,
          plan: {
            ...plan,
            authorities: [{ id: "a".repeat(24), side: "Appui" }],
          },
        }),
      { status: 409 },
    );
    assert.equal(litigationState(mid).sets[0].revision, 2);
    const saved = post(command);
    assert.equal(saved.plans[pointId].approved, true);
    assert.equal(saved.set?.points[0].status, "Répondu");
    assert.throws(() => post(command), { status: 409 });
    const draft = changeCaseAnalysis(mid, {
      action: "draft",
      stamp: saved.stamp,
    }) as { text: string };
    assert.match(draft.text, /Le paiement est établi/);
    assert.match(draft.text, /Réception du 12/);
    assert.match(draft.text, /Décision fictive retenue/);
    assert.doesNotMatch(draft.text, /Essai exclu/);
    assert.doesNotMatch(draft.text, /confidentiel/);
    remove("pieces", b.id);
    const changed = caseAnalysis(mid);
    assert.equal(changed.plans[pointId].stale, true);
    assert.equal(changed.plans[pointId].approved, false);
    assert.equal(Object.keys(changed.rulings).length, 0);
    assert.throws(() => post({ action: "draft", stamp: saved.stamp }), {
      status: 409,
    });
    assert.throws(() => post({ action: "draft", stamp: changed.stamp }), {
      status: 400,
    });
  });
  assert.throws(
    () => as(() => caseAnalysis(mid), { workspaceId: randomUUID() }),
    { status: 404 },
  );
});
