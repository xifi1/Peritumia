import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mammoth from "mammoth";
import JSZip from "jszip";
import { checkAct } from "../shared/act-consistency";
import { negotiationExcerpt } from "../shared/negotiations";
import { runWithAccess, type Role } from "../server/access";

test("Les contrôles de cohérence retrouvent les occurrences et les fichiers joints", () => {
  const text = [
    "Article 1er – Objet",
    "2.1 Résiliation",
    "Annexe A : Planning",
    "Voir les articles 1, 2.1 et 7. Voir l’annexe A et l’annexe II.",
    "Selon les articles 1103 et 1104 du code civil.",
    "Le terme {{Durée}} reste [À COMPLÉTER].",
    "À l’article 7, le nom [à renseigner] et {{Durée}}.",
  ].join("\r\n");
  const findings = checkAct(text);
  assert.deepEqual(
    findings.map((f) => [f.kind, f.reference]),
    [
      ["article", "7"],
      ["annex", "annexe II"],
      ["field", "{{Durée}}"],
      ["field", "[À COMPLÉTER]"],
      ["article", "article 7"],
      ["field", "[à renseigner]"],
      ["field", "{{Durée}}"],
    ],
  );
  assert.equal(
    checkAct(text, ["Annexe II - Prix.pdf"]).some((f) => f.kind === "annex"),
    false,
  );
  for (const f of findings)
    assert.equal(
      f.paragraph.slice(f.offset, f.offset + f.reference.length),
      f.reference,
    );
  assert.deepEqual(checkAct("Article 1 – Objet\nVoir l’article 1."), []);
  const inventory =
    "Liste des annexes\nAnnexe A – Tarifs\nAnnexe B – Planning\nSignature du contrat\nAnnexe B – Planning\nDates de livraison";
  assert.deepEqual(
    checkAct(inventory).map((f) => f.reference),
    ["Annexe A"],
  );
});

test("Renvois intermédiaires, conventions externes identifiées et extraits comparés longs", () => {
  const text = [
    "Article 1 – Objet",
    "Article 3 – Renouvellement",
    "Les articles 1 à 3 de la convention s’appliquent.",
    "Voir les articles 99 à 102 de la convention collective applicable.",
    "Voir l’article 7 de la Convention européenne des droits de l’homme.",
    "Voir l’article 9 de la présente convention.",
    "Voir les articles 1 à 9007199254740991.",
  ].join("\n");
  assert.deepEqual(
    checkAct(text).map((f) => [f.kind, f.reference, f.missingTargets]),
    [
      ["range", "1 à 3", ["2"]],
      ["article", "article 9", undefined],
      ["range", "1 à 9007199254740991", undefined],
      ["article", "9007199254740991", undefined],
    ],
  );
  const excerpt = negotiationExcerpt(
    ["Avant ".repeat(1200)],
    ["Position adverse ".repeat(700)],
  );
  assert.ok(excerpt.length <= 4000);
  assert.match(excerpt, /\[…\]\nAprès — Position adverse/);
  assert.match(excerpt, /\[…\]$/);
});

test("Points de négociation révisables, versions, droits et export Word sur liste autorisée", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-negotiations-"));
  process.env.DATA_DIR = dir;
  const { db, saveDraft, draftVersions, remove, put } =
    await import("../server/store");
  const {
    saveNegotiation,
    negotiationPoints,
    negotiationHistory,
    negotiationWord,
  } = await import("../server/negotiations");
  const ws = randomUUID(),
    ws2 = randomUUID(),
    user = randomUUID();
  function act<T>(
    fn: () => T,
    role: Role = "admin",
    workspaceId = ws,
    userId = user,
  ): T {
    return runWithAccess(
      { workspaceId, userId, role, sessionId: userId, validate: () => true },
      fn,
    );
  }
  try {
    const m = { id: randomUUID(), visibility: "private" };
    act(() => put("matters", m));
    const draft = {
      id: randomUUID(),
      matterId: m.id,
      title: "Titre interne confidentiel",
      html: "<p>Article 2</p>",
      updatedAt: new Date().toISOString(),
    };
    act(() => saveDraft(draft));
    act(() => saveDraft({ ...draft, html: "<p>Article 2 : prix</p>" }));
    const [v2, v1] = act(() => draftVersions(draft.id));
    const input = {
      id: randomUUID(),
      expected: 0,
      content: {
        clause: "Préavis",
        request: "90 jours",
        response: "30 jours",
        mandate: "secret plafond",
        decision: "secret client",
        status: "open",
        versionId: v2.id,
        referenceId: v1.id,
        excerpt: "secret sélection",
      },
    };
    const one = act(() => saveNegotiation(draft.id, input));
    assert.deepEqual(
      act(() => saveNegotiation(draft.id, input)),
      one,
    );
    const change = {
      ...input,
      expected: 1,
      content: { ...input.content, status: "agreed", response: "45 jours" },
    };
    const two = act(() => saveNegotiation(draft.id, change));
    assert.equal(two.revision, 2);
    assert.deepEqual(
      act(() => negotiationPoints(draft.id)),
      [two],
    );
    assert.deepEqual(
      act(() => negotiationHistory(draft.id, input.id)),
      [two, one],
    );
    assert.throws(() => act(() => saveNegotiation(draft.id, input)), {
      status: 409,
    });
    assert.throws(
      () => act(() => saveNegotiation(draft.id, change), "reader"),
      { status: 403 },
    );
    assert.throws(() => act(() => negotiationPoints(draft.id), "admin", ws2), {
      status: 404,
    });
    assert.throws(
      () =>
        act(
          () => negotiationHistory(draft.id, input.id),
          "editor",
          ws,
          randomUUID(),
        ),
      { status: 404 },
    );
    assert.throws(
      () =>
        act(() =>
          saveNegotiation(draft.id, {
            ...input,
            id: randomUUID(),
            content: { ...input.content, versionId: randomUUID() },
          }),
        ),
      { status: 400 },
    );
    await assert.rejects(
      act(() =>
        negotiationWord(draft.id, { entries: [{ id: one.id, revision: 1 }] }),
      ),
      { status: 409 },
    );
    const buffer = await act(() =>
      negotiationWord(draft.id, { entries: [{ id: two.id, revision: 2 }] }),
    );
    const word = (await mammoth.extractRawText({ buffer })).value;
    assert.match(word, /Préavis/);
    assert.match(word, /90 jours/);
    assert.match(word, /45 jours/);
    const pkg = await JSZip.loadAsync(buffer);
    for (const f of Object.values(pkg.files).filter(
      (f) => !f.dir && f.name.endsWith(".xml"),
    )) {
      assert.doesNotMatch(
        await f.async("string"),
        /secret|Titre interne|Accord obtenu/,
      );
    }
    act(() => remove("drafts", draft.id));
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM negotiation_revisions").get()!.n,
      0,
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
