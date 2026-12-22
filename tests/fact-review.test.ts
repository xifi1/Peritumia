import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewedBlocks, type ChatBlock } from "../shared/chat-review";
import { answerText } from "../server/response-review";

const user = (text: string, id = "message-0"): ChatBlock => ({
  id,
  role: "user",
  label: "Demande",
  text,
});
const sheet = (status: string): ChatBlock => ({
  id: "workflow",
  role: "context",
  label: "Fiche",
  text:
    "Pièces déjà communiquées\nFiche (JSON) : " +
    JSON.stringify({ "Pièces citées et annexes": status }),
});
const known = sheet(
  "Le document d’expertise est déjà connu. Le devis seul est joint.",
);
const estimate: ChatBlock = {
  id: "piece-0",
  role: "context",
  label: "Prérapport",
  text: "[Pièce : Prérapport.pdf — p. 2]\nÉvaluation communiquée par la société Craie.",
};
const sent = "Mission et prérapport, déjà communiqués, non annexés.";
const bill = user(
  "Facture de 2 400 € TTC. Le client annonce un virement de 800 €.",
);
const receipt = user(
  "Transfert rectifié à 600 €. Un relevé confirme un seul encaissement de 400 € imputé à cette facture.",
  "message-2",
);
const email = user(
  "Rédige uniquement un courriel de trois phrases au débiteur.",
  "message-4",
);
const reply = (content: string, reviewed: ChatBlock[]) =>
  answerText(content, { editor: false, reviewed });
const draft = (content: string, reviewed: ChatBlock[], note = "") =>
  answerText("<<<DOCUMENT>>>\n" + content + "\n<<<FIN_DOCUMENT>>>\n" + note, {
    editor: false,
    reviewed,
    document: { stage: "draft", references: [] },
  });

test("Le statut du prérapport reste distinct de la communication d’une estimation", () => {
  const inputs = [known, estimate, user("Je valide le plan.")];
  const result = draft(sent, inputs);
  assert.match(result.notices ?? "", /communication.*pièce/iu);
  assert.equal(result.content, sent);
  assert.equal(result.documentStage, "draft");
  assert.equal(
    draft("Mission et prérapport, déjà connus, non annexés.", inputs).notices,
    undefined,
  );
  assert.equal(
    draft("Évaluation communiquée par Craie.", inputs).notices,
    undefined,
  );
  assert.equal(
    draft("Le prérapport n’a pas été communiqué.", inputs).notices,
    undefined,
  );
  assert.equal(draft("Le devis est joint.", inputs, sent).notices, sent);
  const confirmed = sheet(
    "La mission et le prérapport ont déjà été communiqués aux parties.",
  );
  assert.equal(draft(sent, [confirmed, estimate]).notices, undefined);
  const partial = sheet(
    "La mission est déjà connue. Le cabinet a communiqué le prérapport à Craie.",
  );
  assert.equal(
    draft("Prérapport communiqué à Craie.", [partial]).notices,
    undefined,
  );
  assert.match(
    draft("Prérapport reçu par Craie.", [partial]).notices ?? "",
    /communication/iu,
  );
  assert.match(
    draft("Mission déjà communiquée.", [partial]).notices ?? "",
    /communication/iu,
  );
});

test("L’envoi est établi et la réception reste sans confirmation", () => {
  const declared = sheet(
    "La mission est déjà connue. Le cabinet a transmis le prérapport le 18 décembre 2026.",
  );
  for (const note of [
    "La réception du prérapport reste sans confirmation.",
    "La réception du prérapport le 18 décembre 2026 n’est pas établie.",
    "La réception du prérapport reste à confirmer.",
    "La réception du prérapport est incertaine.",
    "La réception du prérapport demeure non confirmée.",
    "La réception du prérapport le 18 décembre 2026 fait-elle l’objet d’une preuve ?",
  ])
    assert.equal(reply(note, [declared]).notices, undefined, note);
  assert.match(
    reply(
      "Le bordereau confirme la réception du prérapport le 18 décembre 2026.",
      [declared],
    ).notices ?? "",
    /communication de chaque pièce/iu,
  );
});

test("Un relevé et un encaissement ne précisent ni le titulaire du compte ni l’exigibilité", () => {
  const inputs = [bill, receipt, email];
  const bank = "Nos relevés ne font apparaître qu’un encaissement de 400 €.";
  const balance = "Le **solde restant dû** s’établit à ce jour à 2 000 € TTC.";
  for (const text of [
    bank,
    "Notre relevé indique un encaissement.",
    "Les relevés confirment le paiement.",
  ]) {
    assert.match(reply(text, inputs).notices ?? "", /titulaire/iu);
  }
  for (const text of [balance, "Le solde de la facture est exigible."]) {
    assert.match(reply(text, inputs).notices ?? "", /exigibilité/iu);
  }
  const content = bank + " " + balance;
  const result = reply(content, inputs);
  assert.equal(result.content, content);
  assert.match(result.notices!, /titulaire[\s\S]*exigibilité/iu);
  assert.doesNotMatch(result.notices!, /400|600|800/);
  for (const text of [
    "Un règlement de 400 € a été constaté. Le solde de la facture est de 2 000 €.",
    "Le relevé confirme un règlement. L’exigibilité reste à vérifier.",
    "Les éléments relevés confirment un règlement.",
    "Le solde n’est pas exigible.",
  ])
    assert.equal(reply(text, inputs).notices, undefined);
  const confirmed = user(
    "Nos deux relevés confirment un seul règlement. Le solde de la facture est exigible.",
  );
  assert.equal(reply(content, [bill, confirmed, email]).notices, undefined);
  assert.equal(
    reply(content, [bill, receipt, confirmed, email]).notices,
    undefined,
  );
  const limited = user(
    "Un relevé confirme un règlement. L’exigibilité reste à vérifier.",
  );
  assert.match(
    reply(balance, [bill, limited, email]).notices ?? "",
    /exigibilité/iu,
  );
  assert.equal(
    reply("Le solde est dûment calculé.", inputs).notices,
    undefined,
  );
});

test("Le nombre de relevés et leur attribution sont contrôlés séparément", () => {
  const two = user("Deux relevés confirment un seul virement.");
  assert.match(
    reply("Nos relevés confirment le virement.", [two]).notices ?? "",
    /titulaire/iu,
  );
  assert.equal(
    reply("Les relevés confirment le virement.", [two]).notices,
    undefined,
  );
  const one = user("Notre relevé confirme un règlement.");
  assert.match(
    reply("Nos relevés confirment le règlement.", [one]).notices ?? "",
    /nombre/iu,
  );
  assert.equal(
    reply("Notre relevé confirme le règlement.", [one]).notices,
    undefined,
  );
});

test("Une question ou une réserve ne confirme aucun statut et ne déclenche pas d’alerte", () => {
  const inputs = [bill, receipt, known];
  for (const text of [
    "Ce montant ne suffit pas à établir que la somme est exigible.",
    "Rien ne permet d’affirmer que le solde de la facture est dû.",
    "Il reste à vérifier si la facture est exigible.",
    "Le solde de la facture est exigible ?",
    "Si le solde est dû, il faudra préciser la date.",
    "La mission a déjà été communiquée ?",
  ]) {
    assert.equal(reply(text, inputs).notices, undefined, text);
    assert.match(
      reply("Le solde de 2 000 € est exigible.", [...inputs, user(text)])
        .notices ?? "",
      /exigibilité/iu,
    );
  }
  assert.match(
    reply("Le solde est exigible. La date reste à vérifier.", inputs).notices ??
      "",
    /exigibilité/iu,
  );
});

test("Les rappels dépendent uniquement des éléments encore visibles après la relecture", () => {
  const prior = {
    ...user("Nos relevés confirment un solde exigible.", "message-1"),
    role: "assistant" as const,
  };
  const removed = reviewedBlocks([known, receipt, bill, email], {
    edits: { workflow: "", "message-2": "" },
    aliases: [],
  });
  const content = sent + " Nos relevés confirment un paiement.";
  assert.equal(reply(content, removed).notices, undefined);
  assert.equal(reply(content, [prior, email]).notices, undefined);
  const warnings = reply(content, [known, bill, prior, receipt, email]).notices;
  assert.match(warnings ?? "", /communication/iu);
  assert.match(warnings ?? "", /titulaire/iu);
});
