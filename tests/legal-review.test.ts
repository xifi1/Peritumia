import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Access } from "../server/access";
import {
  amountHint,
  rulingCandidates,
  challengeDraft,
  impactOf,
  type LessonFields,
  type Report,
} from "../shared/legal-review";
import { maskExcerpt } from "../shared/cabinet-memory";
import type { Matter, Piece } from "../src/types";

const mid = randomUUID();
function piece(text: string, matterId: string = mid): Piece {
  return {
    id: randomUUID(),
    name: "Document fictif",
    matterId,
    pages: [{ number: 1, text }],
    createdAt: "",
    size: text.length,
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
test("Jugement · extraire les montants non ambigus et proposer des passages du dispositif", () => {
  assert.equal(amountHint("Solde de 2 345,50 €"), "2345,50");
  assert.equal(amountHint("4.000 euros"), "4000");
  assert.equal(amountHint("5 000 € et 20 euros"), "");
  for (const ambiguous of [
    "1,234.56 €",
    "1’234 €",
    "6 000 + 3 000 €",
    "1.234 567 €",
    "-2 000 euros",
    "− 50 €",
    "500 euros par mois",
    "300 € / jour",
    "Le tribunal ne condamne pas à payer 400 euros.",
    "2 000,123 €",
    "1.000,00 € et 2 €",
  ]) {
    assert.equal(amountHint(ambiguous), "", ambiguous);
  }
  const split = piece(
    "Par ces motifs, condamne la défenderesse à payer\n4 000 euros au titre de la livraison tardive.\nRejette le surplus.",
  );
  const first = rulingCandidates(split, "Livraison tardive")[0].source;
  assert.equal(
    first.quote,
    "Par ces motifs, condamne la défenderesse à payer\n4 000 euros au titre de la livraison tardive.",
  );
  assert.equal(amountHint(first.quote), "4000");
  const spaced = piece("Condamne à payer\r\n   \r\n4 000 euros.\n  ");
  assert.equal(
    rulingCandidates(spaced, "Paiement")[0].source.quote,
    spaced.pages[0].text.trim(),
  );
  const p = piece(
    "Rejette l’hypothèse. Par ces motifs : condamne au paiement de 4 000 euros. Ordonne la restitution des clés.",
  );
  const found = rulingCandidates(p, "Restitution des clés");
  assert.equal(found.length, 2);
  assert.match(found[0].source.quote, /Ordonne/);
  assert.equal(
    p.pages[0].text.slice(found[0].source.offset),
    found[0].source.quote,
  );
});
test("Impact · écarts partiels, libellés intervertis et dates manquantes", () => {
  const version = {
    id: randomUUID(),
    draftId: randomUUID(),
    number: 1,
    createdAt: "",
    title: "Projet",
  };
  const compare = (a: string, b: string) =>
    impactOf(piece(b), { facts: [], plans: {} }, [{ version, paragraphs: [a] }])
      .findings[0];
  const split = compare(
    "Le solde de 9 000 € se décompose en une facture de 6 000 € et des frais de 3 000 €.",
    "Le solde de 9 000 € se décompose en une facture de 5 000 € et des frais de 4 000 €.",
  );
  assert.ok(split.reasons.includes("Montants différents"));
  assert.match(split.reasons.join(" "), /6000,00.*5000,00/);
  assert.match(split.source!.quote, /5 000/);
  assert.equal(split.version!.id, version.id);
  const breakdown = compare(
    "Solde global 9 000 € réparti 6000 + 3000.",
    "Solde global 9 000 € réparti 5000 + 4000.",
  );
  assert.match(
    breakdown.reasons.join(" "),
    /6000,00.*3000,00.*5000,00.*4000,00/,
  );
  const swap = compare(
    "Facture de 6 000 € et frais de 3 000 €.",
    "Facture de 3 000 € et frais de 6 000 €.",
  );
  assert.match(swap.reasons.join(" "), /facture.*frais/);
  const lost = compare(
    "Livraison tardive le 1 juin 2026 et le 3 juin 2026.",
    "Livraison tardive le 1 juin 2026.",
  );
  assert.match(lost.reasons.join(" "), /Dates différentes.*2026-06-03/);
});
test("Contrôle · pièce citée prioritaire dans les deux ordres, deux bordereaux et négation", () => {
  const version = {
    id: randomUUID(),
    draftId: randomUUID(),
    number: 1,
    createdAt: "",
    title: "Projet",
  };
  const phrase = "La livraison tardive entraîne un préjudice de 8 000 euros";
  const cited = { ...piece(phrase.replace("8 000", "900")), number: 1 };
  const alternative = { ...piece(phrase), number: 2 };
  const adverse = { ...piece(phrase), number: 3, opponentNumber: 1 };
  const draft = { version, paragraphs: [phrase + " (pièce n° 1)."] };
  for (const files of [
    [cited, alternative],
    [alternative, cited],
  ]) {
    const report = challengeDraft(draft, { facts: [], plans: {} }, files);
    const hit = report.findings.find((f) => f.kind === "Preuve")!;
    assert.equal(hit.source!.pieceId, cited.id);
    assert.equal(hit.alternative!.pieceId, alternative.id);
    assert.ok(hit.reasons.includes("Montants différents"));
    assert.equal(
      report.findings.find((f) => f.kind === "Communication")!.citedId,
      cited.id,
    );
  }
  const adverseDraft = {
    version,
    paragraphs: [phrase + " (pièce adverse n° 1)."],
  };
  const result = challengeDraft(adverseDraft, { facts: [], plans: {} }, [
    cited,
    adverse,
  ]);
  assert.equal(
    result.findings.some((f) => f.kind === "Preuve"),
    false,
  );
  assert.equal(
    result.findings.find((f) => f.kind === "Communication")!.citedId,
    adverse.id,
  );
  const omitted = challengeDraft(
    draft,
    { facts: [], plans: {} },
    [alternative],
    [cited, alternative],
  );
  assert.match(omitted.findings[0].reasons.join(" "), /non vérifiable/);
  const argument = challengeDraft(
    { version, paragraphs: ["La livraison tardive est établie."] },
    {
      facts: [],
      set: {
        id: "set",
        pieceId: cited.id,
        title: "Titre",
        date: "",
        revision: 1,
        points: [
          {
            id: "p",
            title: "Livraison",
            source: source(cited),
            reply: "La livraison tardive n’est pas établie.",
            evidenceId: cited.id,
            status: "Répondu",
          },
        ],
      },
      plans: {
        p: {
          approved: true,
          stale: false,
          evidence: [],
          factIds: [],
          authorities: [],
          gap: "",
          counter: "",
          revision: 1,
          at: "",
        },
      },
    },
    [cited],
  );
  assert.match(argument.findings[0].reasons.join(" "), /Négation/);
});
test("Jurisprudence · masquer accents, ponctuations, variantes et tiers sans altérer la synthèse", () => {
  const result = maskExcerpt(
    "Échec. Elodie-Durand / E\u0301lodie Durand / ÉLODIE  DURAND, O’Neill et Durand E. Conf.005.",
    "Élodie Durand",
    ["O'Neill", "Durand E", "CONF-005"],
  );
  assert.equal(
    result,
    "Échec. [client] / [client] / [client], [confidentiel] et [confidentiel]. [confidentiel].",
  );
});
test("Relectures, rapprochement, exécution et jurisprudence du cabinet · révisions et confidentialité", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-jugement-"));
  process.env.DATA_DIR = dir;
  const { db, put, remove, saveDraft } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const {
    legalReport,
    legalState,
    lessons,
    lessonEvidence,
    changeLegalReview,
  } = await import("../server/legal-review");
  const { saveMatterNote, matterNotes } =
    await import("../server/matter-notes");
  const { saveLitigation, litigationState } =
    await import("../server/litigation");
  const access: Access = {
    workspaceId: randomUUID(),
    userId: "admin",
    sessionId: "session",
    role: "admin",
    validate: () => true,
  };
  function as<T>(work: () => T, overrides: Partial<Access> = {}) {
    return runWithAccess({ ...access, ...overrides }, work);
  }
  const matter: Matter = {
    id: mid,
    title: "Litige",
    client: "Orme",
    reference: "CONF-005",
    visibility: "team",
    area: "Civil",
    createdAt: "",
    updatedAt: "",
  };
  const otherId = randomUUID();
  const req = piece("Demande de 6 000 euros au titre de la livraison tardive.");
  const ruling = piece(
    "Condamne au paiement de 4 000 euros au titre de la livraison tardive.",
  );
  const extra = piece("Livraison tardive le 12 juin 2026.");
  const outside = piece("Autre demande", otherId);
  const post = (body: unknown) => changeLegalReview(mid, body);
  as(() => {
    put("matters", matter);
    put("matters", { ...matter, id: otherId });
    [req, ruling, extra, outside].forEach((p) => put("pieces", p));
    const setId = randomUUID();
    saveLitigation(mid, {
      action: "start",
      id: setId,
      pieceId: req.id,
      date: "2026-03-31",
      previousId: null,
      title: "Conclusions",
      expected: 0,
    });
    saveLitigation(mid, {
      action: "point",
      id: setId,
      expected: 1,
      point: {
        id: randomUUID(),
        title: "Livraison tardive",
        source: source(req),
        status: "À traiter",
        reply: "",
        evidenceId: null,
      },
    });
    saveMatterNote(mid, {
      id: randomUUID(),
      expected: 0,
      content: {
        kind: "fact",
        text: "Livraison tardive",
        date: "2026-06-01",
        status: "Contesté",
        source: null,
      },
    });
    const document = {
      id: randomUUID(),
      matterId: mid,
      title: "Projet",
      html: "<p>Livraison tardive le 1 juin 2026 (pièce n° 101).</p>",
      updatedAt: "",
    };
    saveDraft(document);
    const target = { kind: "impact", pieceId: extra.id };
    assert.throws(() => legalReport(mid, { ...target, pieceId: outside.id }), {
      status: 404,
    });
    const findings = legalReport(mid, target).findings;
    assert.deepEqual(
      findings.map((f) => f.kind),
      ["Fait", "Argument", "Projet"],
    );
    assert.ok(findings[0].reasons.includes("Dates différentes"));
    const review = {
      action: "review",
      target,
      key: findings[0].key,
      status: "À corriger",
      note: "Demander le bon daté",
      reserve: true,
      revision: 0,
    };
    assert.throws(() => as(() => post(review), { role: "reader" }), {
      status: 403,
    });
    assert.equal(
      (post(review) as Report).findings[0].review?.note,
      review.note,
    );
    assert.throws(() => post(review), { status: 409 });
    const reserve = matterNotes(mid).find((note) => note.kind === "check");
    assert.deepEqual(reserve?.source, source(extra));
    post({ ...review, revision: 1, note: "Demander le bon signé" });
    assert.equal(matterNotes(mid).filter((n) => n.kind === "check").length, 1);
    const check = {
      kind: "challenge",
      versionId: legalState(mid).drafts[0].id,
    };
    const findings2 = legalReport(mid, check).findings;
    assert.ok(
      findings2.some(
        (f) =>
          f.kind === "Argument" && f.reasons.includes("Moyen sans réponse"),
      ),
    );
    assert.ok(
      findings2.some(
        (f) => f.kind === "Renvoi" && f.reasons.includes("Pièce introuvable"),
      ),
    );
    post({ ...review, target: check, key: findings2[0].key });
    assert.deepEqual(matterNotes(mid).at(-1)?.source, {
      kind: "version",
      draftId: document.id,
      versionId: check.versionId,
    });
    saveDraft({ ...document, html: "<p>Nouvelles écritures.</p>" });
    assert.throws(() => legalReport(mid, check), { status: 409 });
    assert.throws(() => post({ ...review, key: findings[2].key }), {
      status: 409,
    });
    const cited = {
      ...piece("Livraison tardive confirmée."),
      number: 1,
      communicationLabel: null,
    };
    const register = piece("Pièce n° 1 · Livraison tardive.");
    const proof = piece("Accusé de réception du bordereau par Orme.");
    for (const file of [cited, register, proof]) put("pieces", file);
    saveDraft({
      ...document,
      html: "<p>Livraison tardive confirmée (pièce n° 1).</p>",
    });
    const target2 = {
      kind: "challenge",
      versionId: legalState(mid).drafts[0].id,
    };
    const comm = legalReport(mid, target2).findings.find(
      (f) => f.kind === "Communication",
    )!;
    assert.match(comm.reasons.join(" "), /interne/);
    const verify = {
      action: "review",
      target: target2,
      key: comm.key,
      revision: 0,
      status: "Vérifié",
      note: "Transmission rapprochée",
    };
    assert.throws(() => post(verify), { status: 400 });
    const communication = {
      register: source(register),
      proof: source(proof),
      recipient: "Orme",
      sent: "2025-01-15",
    };
    assert.throws(
      () =>
        post({
          ...verify,
          communication: { ...communication, proof: source(outside) },
        }),
      { status: 409 },
    );
    assert.throws(
      () =>
        post({
          ...verify,
          communication: { ...communication, proof: source(register) },
        }),
      { status: 400 },
    );
    assert.throws(
      () =>
        post({
          ...verify,
          communication: { ...communication, register: source(req) },
        }),
      { status: 400 },
    );
    post({ ...verify, communication });
    const reread = () =>
      legalReport(mid, target2).findings.find((f) => f.kind === "Communication")
        ?.review;
    assert.equal(reread()?.status, "Vérifié");
    remove("pieces", proof.id);
    assert.equal(reread()?.status, "À examiner");
    assert.equal(reread()?.communication, undefined);
    saveDraft({
      ...document,
      id: randomUUID(),
      title: "Projet très long",
      html: "<p>Livraison retardée.</p>".repeat(601),
    });
    const partial = legalReport(mid, target);
    assert.ok(partial.limited);
    assert.match(
      partial.scope.join(" "),
      /Projet très long.*partielle.*Projet · version 3 · non examinée/,
    );
    const line = {
      id: randomUUID(),
      revision: 0,
      title: "Livraison tardive",
      side: "Adversaire",
      request: source(req),
      ruling: source(ruling),
      judgmentId: ruling.id,
      verified: true,
      nature: "Somme unique",
      asked: 600000,
      awarded: 400000,
      outcome: "Partiellement accueillie",
      note: "Note confidentielle",
    };
    const enter = (data: typeof line) => post({ action: "line", line: data });
    assert.throws(
      () => enter({ ...line, ruling: line.request, judgmentId: req.id }),
      { status: 400 },
    );
    assert.throws(() => enter({ ...line, verified: false }), { status: 400 });
    assert.throws(() => enter({ ...line, nature: "À déterminer" }), {
      status: 400,
    });
    assert.throws(() => enter({ ...line, awarded: 300000 }), { status: 400 });
    const combined = {
      ...piece(
        "Demande de remise des clés.\nOrdonne la remise des clés.\nRejette le surplus.",
      ),
      name: "Décision.pdf",
    };
    put("pieces", combined);
    const part = (quote: string) => ({
      ...source(combined),
      quote,
      offset: combined.pages[0].text.indexOf(quote),
    });
    const work = {
      ...line,
      id: randomUUID(),
      title: "Remise des clés",
      nature: "Obligation de faire",
      outcome: "Accueillie",
      asked: null,
      awarded: null,
      judgmentId: combined.id,
      request: part("Demande de remise des clés."),
      ruling: part("Ordonne la remise des clés."),
    };
    post({ action: "line", line: work });
    const workLetter = post({
      action: "letter",
      lines: [{ id: work.id, revision: 1 }],
    }) as { text: string };
    assert.match(workLetter.text, /page 1 de la décision/);
    assert.doesNotMatch(workLetter.text, /montant/);
    const unquantified = { ...work, id: randomUUID(), nature: "Non chiffrée" };
    post({ action: "line", line: unquantified });
    assert.throws(
      () =>
        post({
          action: "execute",
          id: unquantified.id,
          revision: 1,
          debtor: "O",
          beneficiary: "A",
          checked: true,
        }),
      { status: 409 },
    );
    const sameAmount = {
      ...line,
      id: randomUUID(),
      title: "Frais de remplacement",
      side: "Client",
    };
    post({ action: "line", line: sameAmount });
    assert.throws(
      () =>
        post({
          action: "line",
          line: {
            ...sameAmount,
            id: randomUUID(),
            nature: "Obligation de faire",
            asked: null,
            awarded: null,
          },
        }),
      { status: 400 },
    );
    const missing = {
      ...line,
      id: randomUUID(),
      outcome: "Non retrouvée",
      verified: false,
      ruling: null,
      awarded: null,
      nature: "À déterminer",
    };
    post({ action: "line", line: missing });
    assert.throws(
      () =>
        post({ action: "letter", lines: [{ id: missing.id, revision: 1 }] }),
      { status: 409 },
    );
    assert.throws(
      () =>
        post({
          action: "execute",
          id: missing.id,
          revision: 1,
          debtor: "O",
          beneficiary: "A",
          checked: true,
        }),
      { status: 409 },
    );
    for (const quote of [
      "Ne condamne pas à payer 4 000 euros.",
      "Rejette la demande de 4 000 euros.",
      "Condamne à payer -4 000 euros.",
      "Ne condamne pas à payer 4 000 euros et rejette le surplus.",
      "Condamne à payer 4 000 euros par mois.",
    ]) {
      const sourceFile = piece(quote);
      put("pieces", sourceFile);
      assert.throws(
        () =>
          enter({
            ...line,
            judgmentId: sourceFile.id,
            ruling: source(sourceFile),
          }),
        { status: 400 },
      );
    }
    assert.throws(() => enter({ ...line, ruling: source(outside) }), {
      status: 409,
    });
    assert.throws(
      () => enter({ ...line, ruling: { ...line.ruling, offset: 1 } }),
      { status: 409 },
    );
    assert.throws(() => enter({ ...line, outcome: "Rejetée" }), {
      status: 400,
    });
    assert.throws(() => enter({ ...line, awarded: 700000 }), { status: 400 });
    assert.throws(() => as(() => enter(line), { role: "reader" }), {
      status: 403,
    });
    enter(line);
    assert.throws(() => enter(line), { status: 409 });
    const letter = { action: "letter", lines: [{ id: line.id, revision: 1 }] };
    const text = (post(letter) as { text: string }).text;
    assert.match(text, /partiellement accueillie/);
    assert.match(text, /4\s000,00/);
    assert.doesNotMatch(
      text,
      /Note confidentielle|Condamne au paiement|page 1/,
    );
    assert.throws(
      () => post({ ...letter, lines: [...letter.lines, ...letter.lines] }),
      { status: 400 },
    );
    const execute = {
      action: "execute",
      id: line.id,
      revision: 1,
      debtor: "Orme",
      beneficiary: "Aulne",
      checked: true,
    };
    post(execute);
    assert.throws(() => post(letter), { status: 409 });
    assert.throws(() => post({ ...execute, revision: 2 }), { status: 409 });
    const state = litigationState(mid);
    assert.equal(state.obligations.length, 1);
    assert.equal(state.obligations[0].cents, line.awarded);
    assert.deepEqual(state.obligations[0].source, line.ruling);
    assert.equal(
      legalState(mid).lines[0].obligationId,
      state.obligations[0].id,
    );
    const linkedLetter = {
      action: "letter",
      lines: [{ id: line.id, revision: 2 }],
    };
    const obligation = state.obligations[0];
    const correct = (expected: number, cents: number, passage = line.ruling) =>
      saveLitigation(mid, {
        ...obligation,
        action: "obligation",
        expected,
        cents,
        source: passage,
      });
    assert.equal((post(linkedLetter) as { text: string }).text, text);
    correct(1, 350000);
    assert.throws(() => post(linkedLetter), {
      status: 409,
      message: /Courrier suspendu/,
    });
    correct(2, line.awarded, source(extra));
    assert.throws(() => post(linkedLetter), {
      status: 409,
      message: /Courrier suspendu/,
    });
    correct(3, line.awarded);
    assert.equal((post(linkedLetter) as { text: string }).text, text);
    assert.equal(legalState(mid).lines[0].revision, 2);
    const fields = {
      court: "Tribunal fictif",
      date: "2026-07-14",
      theme: "Retard de livraison",
      argument: "Orme conteste le retard",
      reasoning: "Bon de livraison Aulne",
      lesson: "Garder les dates, CONF-005.",
    };
    const prepare = {
      id: line.id,
      revision: 2,
      fields,
      mask: ["Aulne"],
      action: "preview",
    };
    assert.throws(() => as(() => post(prepare), { role: "editor" }), {
      status: 403,
    });
    const preview = post(prepare) as LessonFields;
    assert.doesNotMatch(JSON.stringify(preview), /Orme|Aulne|CONF-005/);
    const policy = {
      purpose: "Repères de travail",
      compatibility: "Analyse interne justifiée",
      basis: "Fondement documenté",
      sensitiveBasis: "Absence",
      expiresOn: "2099-12-31",
    };
    const publish = {
      ...prepare,
      action: "publish",
      confirmed: true,
      preview,
      policy,
      reviewedPrivacy: true,
    };
    assert.throws(
      () =>
        post({ ...publish, policy: { ...policy, expiresOn: "2001-01-01" } }),
      { status: 400 },
    );
    assert.throws(() => post({ ...publish, preview: fields }), { status: 409 });
    correct(4, 350000);
    assert.throws(() => post(publish), { status: 409 });
    const checkedDiscrepancy = legalState(mid).discrepancies[line.id];
    assert.ok(checkedDiscrepancy);
    assert.throws(
      () => post({ ...publish, checkedDiscrepancy: "d".repeat(64) }),
      { status: 409 },
    );
    post({ ...publish, checkedDiscrepancy });
    assert.deepEqual(legalState(mid).policies[line.id], policy);
    assert.deepEqual(
      as(() => legalState(mid), { role: "editor" }).policies,
      {},
    );
    const entries = lessons(otherId, "livraison").entries;
    assert.equal(entries.length, 1);
    assert.equal(entries[0].discrepancy, true);
    assert.doesNotMatch(
      JSON.stringify(entries),
      /Repères de travail|Analyse interne justifiée/,
    );
    correct(5, line.awarded);
    assert.equal(lessons(otherId, "livraison").entries[0].discrepancy, false);
    saveLitigation(mid, {
      ...obligation,
      action: "obligation",
      expected: 6,
      debtor: "Autre débiteur",
    });
    assert.throws(() => post(linkedLetter), { status: 409 });
    assert.equal(lessons(otherId, "livraison").entries[0].discrepancy, true);
    const link = {
      matterId: mid,
      lineId: line.id,
      published: entries[0].published,
    };
    assert.deepEqual(lessonEvidence(otherId, link).passage, line.ruling);
    db.exec("SAVEPOINT expired_lesson");
    db.prepare(
      "UPDATE judgment_lessons SET content=json_set(content,'$.policy.expiresOn','2001-01-01') WHERE line_id=?",
    ).run(line.id);
    assert.equal(lessons(otherId, "").entries.length, 0);
    assert.deepEqual(legalState(mid).suspended, [line.id]);
    assert.throws(() => lessonEvidence(otherId, link), { status: 404 });
    db.exec("ROLLBACK TO expired_lesson; RELEASE expired_lesson");
    assert.doesNotMatch(
      JSON.stringify(entries),
      /Orme|Aulne|CONF-005|Note confidentielle/,
    );
    assert.equal(
      as(() => lessons(otherId, "livraison"), {
        userId: "reader",
        role: "reader",
      }).entries.length,
      1,
    );
    assert.throws(
      () => as(() => legalState(mid), { workspaceId: randomUUID() }),
      { status: 404 },
    );
    db.prepare("INSERT INTO matter_policies VALUES (?,?)").run(
      mid,
      JSON.stringify({ members: ["admin"] }),
    );
    assert.throws(
      () =>
        as(() => lessonEvidence(otherId, link), {
          userId: "reader",
          role: "reader",
        }),
      { status: 404 },
    );
    assert.equal(
      as(() => lessons(otherId, "livraison"), {
        userId: "reader",
        role: "reader",
      }).entries.length,
      0,
    );
    remove("pieces", ruling.id);
    assert.throws(() => lessonEvidence(otherId, link), { status: 409 });
    assert.equal(lessons(otherId, "").entries.length, 0);
    post({ action: "withdraw", id: line.id, published: entries[0].published });
    assert.deepEqual(legalState(mid).published, {});
  });
});
