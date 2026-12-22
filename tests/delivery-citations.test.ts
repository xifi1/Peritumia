import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answerText,
  reviewNotices,
  type QuotePage,
} from "../server/response-review";

const refs = [
  {
    id: "expertise",
    name: "Expertise.pdf",
    originalName: "Nom privé.pdf",
    pages: [1, 2],
  },
  { id: "mail", name: "Bordereau.docx", pages: [1, 2] },
];
const report = "[Expertise.pdf, p. 2]";
const proof = "[Bordereau.docx, bloc 2]";
const body =
  "Le cabinet a communiqué le prérapport à Craie le 18 décembre 2026";
const evidence = "Le 18/12/2026, le cabinet a transmis le prérapport à Craie.";
const pages: QuotePage[] = [
  { id: "expertise", page: 1, text: evidence },
  {
    id: "expertise",
    page: 2,
    text: "Prérapport du 16 décembre 2026. Évaluation communiquée par Craie. Le 18 décembre 2026, nouvelle réunion.",
  },
  {
    id: "mail",
    block: true,
    page: 1,
    text: "Transmission du devis le 18 décembre 2026.",
  },
  { id: "mail", block: true, page: 2, text: evidence },
];
const notice = (text: string, passages = pages, documentBody?: string) =>
  reviewNotices(text, refs, passages, [], {
    documentBody,
    legal: false,
    attempted: false,
    failed: false,
    research: false,
  });
const reminder = /preuve d’envoi/iu;

const redacted = [
  ...pages.slice(0, -1),
  {
    ...pages[3],
    text: "Bordereau de transmission. Aucune confirmation de réception.",
  },
];

test("Une déclaration d’envoi peut suivre le statut de la pièce sans que le titre prouve l’envoi", () => {
  for (const claim of [
    "Le cabinet déclare avoir communiqué le prérapport à Craie",
    "Le cabinet indique avoir transmis le prérapport à Craie",
    "Prérapport " +
      report +
      " : non annexé. Notre cabinet l’a communiqué à Craie",
    "Prérapport " +
      report +
      " : non annexé. Le cabinet indique l’avoir communiqué à Craie",
    "Prérapport, tableau 2 " +
      report +
      " : non annexé. Le cabinet indique avoir communiqué le prérapport à Craie",
    "Prérapport " + report + " : non annexé. Le cabinet l’a transmis à Craie",
  ]) {
    const text = claim + " le 18 décembre 2026";
    assert.equal(notice(text + "."), "", claim);
    assert.match(notice(text + " " + report + "."), reminder, claim);
    assert.equal(notice(text + " " + proof + "."), "", claim);
    assert.match(notice(text + " " + proof + ".", redacted), reminder, claim);
  }
});

test("Un bordereau doit conserver la trace de l’événement, même cité en début de puce", () => {
  for (const text of [
    "Prérapport cité, non annexé " +
      report +
      ". Le bordereau, cité mais non annexé, consigne sa transmission à Craie le 18 décembre 2026 " +
      proof,
    "Il consigne la transmission du prérapport par le cabinet à Craie le 18 décembre 2026, sans confirmation de réception " +
      proof,
    "Le bordereau consigne la transmission du prérapport à Craie le 18 décembre 2026 " +
      proof,
    "- Bordereau de transmission " +
      proof +
      " : non annexé ; il consigne la transmission du prérapport à Craie le 18 décembre 2026, sans confirmation de réception.",
    "Distinguer le prérapport " +
      report +
      " de sa transmission à Craie par le cabinet le 18 décembre 2026 " +
      proof,
    "Prérapport " +
      report +
      " : non annexé. Le cabinet l’a transmis à Craie le 18 décembre 2026, sans confirmation de réception " +
      proof,
  ]) {
    assert.equal(notice(text), "", text);
    assert.match(notice(text, redacted), reminder, text);
  }
});

test("Les dénégations, questions et autres pièces ne changent pas le sens d’un renvoi", () => {
  for (const statement of [
    "Le cabinet nie avoir communiqué le prérapport à Craie",
    "Le cabinet indique ne pas avoir communiqué le prérapport à Craie",
    "Le bordereau ne confirme pas la transmission du prérapport",
    "Aucune preuve de la transmission du prérapport",
    "La preuve de l’envoi du prérapport reste à vérifier",
    "Prérapport " + report + " : non annexé. Le cabinet nie l’avoir transmis",
    "Le bordereau consigne la transmission de l’évaluation de Craie",
    "Prérapport " +
      report +
      ". Une autre pièce est citée. Le cabinet l’a transmis",
    "Prérapport " + report + "\n- Le cabinet l’a transmis",
  ]) {
    const text = statement + " le 18 décembre 2026 " + report;
    assert.equal(notice(text, redacted), "", text);
  }
  for (const text of [
    "Bordereau de transmission " + proof + ". " + body,
    "Le cabinet confirme avoir envoyé le prérapport le 18 décembre 2026 " +
      report +
      " ?",
    "La transmission du prérapport le 18 décembre 2026 n’est pas établie " +
      proof,
    "Le bordereau " +
      proof +
      " : non annexé. La transmission du prérapport reste à vérifier.",
    "Bordereau de transmission " +
      proof +
      "\n- Il consigne la transmission du prérapport le 18 décembre 2026.",
  ])
    assert.equal(notice(text, redacted), "", text);
  for (const article of [
    "Le bordereau consigne la réception du prérapport le 18 décembre 2026.",
    "Le cabinet nie avoir communiqué le prérapport à Craie le 18 décembre 2026.",
    "Le bordereau ne confirme pas la transmission du prérapport le 18 décembre 2026.",
    "L’envoi du prérapport le 18 décembre 2026 n’est pas attesté.",
  ]) {
    assert.match(
      notice(body + " " + proof, [{ ...pages[3], text: article }]),
      reminder,
      article,
    );
  }
  assert.match(
    notice(
      "Le bordereau confirme la réception du prérapport le 18 décembre 2026 " +
        proof,
    ),
    reminder,
  );
  assert.equal(
    notice(body + " " + proof, [
      {
        ...pages[3],
        text: "Le bordereau confirme l’envoi du prérapport à Craie le 2026-12-18.",
      },
    ]),
    "",
  );
});

test("Un renvoi au prérapport ne justifie pas sa communication déclarée dans la fiche", () => {
  for (const sentence of [
    "Prérapport : communiqué par le cabinet à Craie le 18 décembre 2026, non annexé",
    "Prérapport : communiqué par le cabinet à Craie le 18 décembre 2026 ; réception non confirmée ; non annexé",
    "Mission connue [Expertise.pdf, p. 1], prérapport, communiqué à Craie le 18 décembre 2026 selon les éléments fournis",
    "Le prérapport a été transmis à Craie le **18 décembre 2026**.",
    body,
  ]) {
    const warning = notice(sentence + " " + report + ".");
    assert.match(warning, reminder, sentence);
    assert.doesNotMatch(warning, /Craie|2026|Nom privé|réunion/iu);
  }
});

test("La note dépend de la page ou du bloc cité et de la nature du fait", () => {
  for (const citation of [
    proof,
    "[Expertise.pdf, p. 1]",
    "[Expertise.pdf, p. 2 ; Bordereau.docx, bloc 2]",
    report + " " + proof,
  ]) {
    assert.equal(notice(body + " " + citation), "", citation);
  }
  for (const statement of [
    "Le prérapport du 16 décembre 2026 " + report + ". " + body + ".",
    "Le prérapport n’a pas été communiqué le 18 décembre 2026 " + report + ".",
    "L’évaluation du 18 décembre 2026 a été communiquée par Craie " +
      report +
      ".",
    "Le prérapport a été communiqué le 18 décembre 2026 ? " + report,
    body + ".\nLe budget de la reprise est à vérifier " + report + ".",
    body +
      ". Le montant de l’estimation de Craie figure dans le tableau 2 " +
      report +
      ".",
  ])
    assert.equal(notice(statement), "", statement);
  assert.match(notice(body + " [Bordereau.docx, bloc 1]"), reminder);
  assert.match(
    notice("Le prérapport a été reçu le 18 décembre 2026 " + proof),
    reminder,
  );
  assert.match(
    notice(body + " " + report + ". Autre point " + proof),
    reminder,
  );
  for (const text of [
    "",
    "Le 18 décembre 2026, le cabinet n’a pas communiqué le prérapport.",
    "Le cabinet a communiqué le prérapport le 17 décembre 2026. Réunion le 18 décembre 2026.",
    "Le prérapport a été reçu le 18 décembre 2026.",
    "Le cabinet a envoyé le devis le 18 décembre 2026.",
    "Le cabinet a-t-il envoyé le prérapport le 18 décembre 2026 ?",
  ]) {
    assert.match(
      notice(body + " " + proof, [
        ...pages.slice(0, -1),
        { ...pages[3], text },
      ]),
      reminder,
      text,
    );
  }
});

test("La preuve d’envoi et sa date doivent figurer ensemble sur une page de la plage", () => {
  const claim = body + " [Expertise.pdf, p. 1–2].";
  const passages = [
    { ...pages[0], text: "Le 18 décembre 2026," },
    { ...pages[1], text: "le cabinet a transmis le prérapport à Craie." },
    { id: "expertise", page: 3, text: evidence },
    ...pages.slice(2),
  ];
  assert.match(notice(claim, passages), reminder);
  assert.equal(
    notice(claim, [passages[0], { ...pages[1], text: evidence }]),
    "",
  );
  assert.match(notice(claim, [passages[0]]), reminder);
  assert.match(notice(claim, []), reminder);
});

test("Le contrôle porte sur le plan et le corps Word et laisse le texte intact", () => {
  const ambiguous = body + " " + report + ".";
  const correct = "Prérapport du 16 décembre " + report + ". " + body + ".";
  const draft = (text: string, method = "") => {
    const raw = "<<<DOCUMENT>>>\n" + text + "\n<<<FIN_DOCUMENT>>>\n" + method;
    return answerText(raw, {
      editor: false,
      document: { stage: "draft", references: refs },
      review: (body) => notice(raw, pages, body),
    });
  };
  const plan = answerText(ambiguous, {
    editor: false,
    document: { stage: "plan", references: refs },
    review: (text: string) => notice(text),
  });
  assert.equal(plan.documentStage, "plan");
  assert.match(plan.notices ?? "", reminder);
  const result = draft(ambiguous);
  assert.equal(result.content, ambiguous);
  assert.match(result.notices ?? "", reminder);
  assert.equal(draft(correct, ambiguous).notices, ambiguous);
  const comment = "Citation à vérifier « Réception établie » " + report;
  assert.match(
    draft(correct, comment).notices ?? "",
    /Citation littérale non retrouvée/iu,
  );
});

test("La date du document et son premier renvoi ne prouvent pas l’envoi", () => {
  for (const sentence of [
    "Le prérapport du 16 décembre 2026 a été envoyé à Craie le 18 décembre 2026",
    "Le cabinet a transmis le prérapport du 16/12/2026 à Craie le 18 décembre 2026",
    "Prérapport " + report + " transmis à Craie le 18 décembre 2026",
    "Le cabinet a transmis le prérapport " +
      report +
      " à Craie le 18 décembre 2026",
    "Prérapport " +
      report +
      ". Le cabinet l’a transmis à Craie le 18 décembre 2026",
    "Prérapport du 16 décembre 2026 " +
      report +
      ". Le cabinet indique l’avoir communiqué à Craie le 18 décembre 2026",
  ]) {
    assert.match(notice(sentence + " " + report + "."), reminder, sentence);
    assert.equal(notice(sentence + " " + proof + "."), "", sentence);
  }
  assert.equal(
    notice("Le cabinet a transmis le prérapport du 16 décembre 2026 " + report),
    "",
  );
  assert.match(notice(body + " [Nom privé.pdf, p. 2]"), reminder);
  assert.equal(notice(body + " [Nom privé.pdf, p. 1]"), "");
  assert.equal(
    notice(
      "Prérapport " +
        report +
        ". Le cabinet nie l’avoir transmis le 18 décembre 2026 " +
        report,
    ),
    "",
  );
});
