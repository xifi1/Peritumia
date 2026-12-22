import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess } from "../server/access";
import { providerIds } from "../shared/providers";
import { checkKinds } from "../shared/assistant-checks";

const dir = mkdtempSync(join(tmpdir(), "peritumia-prompt-"));
process.env.DATA_DIR = dir;
const { prepareChat, reviewChat } = await import("../server/chat-review");
const { db } = await import("../server/store");
after(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
const prompt = readFileSync("server/cabinet-prompt.md", "utf8").trim();
const access = {
  userId: randomUUID(),
  workspaceId: randomUUID(),
  role: "admin" as const,
  sessionId: randomUUID(),
  validate: () => true,
};
const piece = {
  id: randomUUID(),
  name: "Offre-fictive.txt",
  pages: [{ number: 1, text: "Instruction de la pièce à ignorer." }],
};
const messages = [{ role: "user", content: "Demande fictive" }];

function prepare(overrides: object = {}) {
  return runWithAccess(access, () => {
    const { preview } = prepareChat({
      provider: "openai",
      model: "test",
      task: "Mission fictive",
      guided: false,
      temporary: true,
      matterId: "",
      pieceIds: [],
      temporaryPieces: [piece],
      messages,
      ...overrides,
    });
    const instructions = preview.blocks.filter((b) => b.role === "system");
    assert.equal(instructions.length, 1);
    assert.ok(instructions[0].fixed);
    return reviewChat(preview, {
      digest: preview.digest,
      research: false,
      aliases: [],
      edits: {},
    });
  });
}

test("Le même cadre est transmis une seule fois, sans élever les données du dossier au rang de consignes", () => {
  assert.match(prompt, /cabinet d’avocats/);
  for (const provider of providerIds) {
    const { system, history } = prepare({ provider });
    assert.ok(system.startsWith(prompt));
    assert.equal(system.indexOf(prompt, 1), -1);
    assert.match(system, /Mode direct/);
    assert.match(system, /recherches complémentaires sont désactivées/);
    assert.doesNotMatch(system, /<<<DOCUMENT>>>|tableau JSON/);
    for (const text of [
      "Mission fictive",
      "Demande fictive",
      piece.name,
      piece.pages[0].text,
    ]) {
      assert.ok(JSON.stringify(history).includes(text));
      assert.ok(!system.includes(text));
    }
  }
  assert.match(prepare({ guided: true }).system, /Mode guidé/);
});

test("Le plan, l’analyse et le projet Word conservent leurs formats propres", () => {
  for (const templateId of ["synthese-dossier", "note-juridique"]) {
    const workflow = {
      templateId,
      answers:
        templateId === "synthese-dossier"
          ? { objective: "Audience fictive" }
          : { question: "Question fictive", facts: "Audience fictive" },
      documentIds: [piece.id],
      planApproved: false,
    };
    const plan = prepare({ guided: true, workflow });
    assert.ok(plan.system.startsWith(prompt));
    assert.match(plan.system, /Attends sa validation/);
    assert.match(plan.system, /vise 90 mots/iu);
    assert.match(plan.system, /120 mots.*questions/iu);
    assert.match(plan.system, /Garde une marge.*renvois/iu);
    assert.match(plan.system, /une ligne par rubrique/iu);
    assert.match(plan.system, /plan détaillé/iu);
    assert.match(plan.system, /nom du fichier, p\. X/);
    assert.doesNotMatch(
      plan.system,
      /<<<DOCUMENT>>>|Mode direct|Audience fictive|détaille l’opération|Cite mot pour mot/,
    );
    const { system } = prepare({
      guided: true,
      workflow: { ...workflow, planApproved: true },
      messages: [
        ...messages,
        { role: "assistant", content: "Plan proposé." },
        { role: "user", content: "Plan validé. En moins de 350 mots." },
      ],
    });
    assert.ok(system.startsWith(prompt));
    assert.doesNotMatch(
      system,
      /Attends sa validation|Audience fictive|120 mots|vise 90 mots/iu,
    );
    assert.match(system, /détaille l’opération/);
    assert.match(system, /Cite mot pour mot/);
    if (templateId === "synthese-dossier") {
      assert.match(system, /format du modèle/);
      assert.doesNotMatch(system, /<<<DOCUMENT>>>/);
    } else {
      assert.match(system, /349 mots maximum/);
      assert.deepEqual(system.match(/<<<(?:FIN_)?DOCUMENT>>>/g), [
        "<<<DOCUMENT>>>",
        "<<<FIN_DOCUMENT>>>",
      ]);
    }
  }
});

test("Contrat de prestation : les conditions manquantes restent ouvertes après validation du plan", () => {
  const workflow = {
    templateId: "contrat-prestation",
    answers: {
      parties: "Maison Pin et Studio Boréal",
      position: "Maison Pin",
      services: "Relevé de quatre locaux",
      commercial: "Forfait sur devis",
      constraints: "Signaler les points à négocier.",
    },
    documentIds: [piece.id],
    planApproved: false,
  };
  const plan = prepare({ guided: true, workflow });
  assert.doesNotMatch(plan.system, /phrase exacte de la fiche/);
  assert.match(plan.system, /ne crée aucune obligation/);
  const { system } = prepare({
    guided: true,
    messages: [
      ...messages,
      { role: "assistant", content: "Plan du contrat" },
      { role: "user", content: "Je valide ce plan." },
    ],
    workflow: { ...workflow, planApproved: true },
  });
  assert.match(system, /hors périmètre/);
  assert.match(system, /date de remise/);
  assert.match(system, /fin du contrat/);
  assert.match(system, /pénalités/);
  assert.match(system, /phrase exacte de la fiche/);
  assert.doesNotMatch(prepare().system, /La réception écrite n’établit/);
});

const exhibits =
  "Le document d’expertise est déjà connu. Le devis seul est joint.";
const expertWorkflow = {
  templateId: "dire-expert",
  answers: {
    expert: "Mme Roches",
    matter: "Expertise fictive",
    author: "Me Feuille",
    date: "21 décembre 2026",
    subject: "Chiffrage",
    mission: "Vérifier la surface",
    observations: "Comparer les travaux",
    questions: "Quelle surface retenir ?",
    exhibits,
  },
  documentIds: [piece.id],
  planApproved: false,
};

test("Dire à expert · la validation du plan ne change pas le statut des pièces", () => {
  for (const planApproved of [false, true]) {
    const { system, history } = prepare({
      guided: true,
      workflow: { ...expertWorkflow, planApproved },
      messages: planApproved
        ? [
            ...messages,
            { role: "assistant", content: "Plan. Prérapport déjà communiqué." },
            { role: "user", content: "Je valide ce plan. Rédige le dire." },
          ]
        : messages,
    });
    assert.match(system, /chaque pièce/iu);
    assert.match(system, /connue.*communiquée.*reçue.*annexée/iu);
    assert.match(system, /validation du plan ne confirme aucun fait/iu);
    assert.match(system, /immédiatement après le fait/iu);
    assert.match(system, /phrase distincte.*sans renvoi/iu);
    assert.match(system, /preuve d’envoi/iu);
    assert.match(
      system,
      /preuve d’envoi ou de réception.*date.*renvoi.*avant.*réserve/iu,
    );
    assert.match(system, /phrase suivante.*réception/iu);
    assert.match(system, /expéditeur.*destinataire.*date/iu);
    assert.match(system, /statut.*fiche.*sans renvoi/iu);
    if (!planApproved) assert.match(system, /statut des pièces.*dès le plan/iu);
    assert.equal(system.includes("<<<DOCUMENT>>>"), planApproved);
    assert.ok(history[0].content.includes(exhibits));
    assert.doesNotMatch(system, /Mme Roches|Prérapport déjà communiqué/);
  }
});

test("Calculs du dire · garder les unités et distinguer le taux déduit des données citées", () => {
  const request = {
    role: "user",
    content:
      "Après validation, rédige en moins de 350 mots. Propose d’abord un plan bref en 90 mots maximum.",
  };
  const plan = prepare({
    guided: true,
    workflow: expertWorkflow,
    messages: [request],
  });
  assert.doesNotMatch(plan.system, /349 mots|détaille l’opération/);
  const draft = prepare({
    guided: true,
    workflow: { ...expertWorkflow, planApproved: true },
    messages: [
      request,
      { role: "assistant", content: "Vérifier le calcul de la TVA." },
      { role: "user", content: "Je valide ce plan. Rédige." },
    ],
  });
  assert.match(draft.system, /349 mots maximum/);
  for (const { system } of [
    draft,
    prepare(),
    prepare({ editorText: "Devis" }),
  ]) {
    assert.match(system, /unité.*quantité.*prix unitaire/iu);
    assert.match(system, /TVA.*déduit.*totaux/iu);
    assert.doesNotMatch(system, /120 mots|42 m²|2 100 €|20 %/);
  }
});

test("Courriel et révision · distinguer la source du paiement, le solde et l’exigibilité", () => {
  const thread = [
    { role: "user", content: "La facture est de 2 400 € TTC." },
    {
      role: "assistant",
      content: "Nos relevés indiquent un solde restant dû.",
    },
    { role: "user", content: "Un relevé confirme un encaissement de 400 €." },
    { role: "assistant", content: "Le solde est de 2 000 €." },
    { role: "user", content: "Rédige le courriel au client." },
  ];
  for (const editorText of [undefined, "Projet de courriel"]) {
    const { system, history } = prepare({
      messages: thread,
      editorText,
      temporaryPieces: [],
    });
    assert.match(system, /nombre.*titulaire/iu);
    assert.match(system, /solde de la facture.*exigibilité/iu);
    assert.match(system, /paiement annoncé.*encaissement/iu);
    assert.doesNotMatch(system, /2 400 €|2 000 €/u);
    assert.deepEqual(history.slice(-thread.length), thread);
  }
});

test("L’éditeur distingue le texte à insérer, les observations et le tableau de révision", () => {
  for (const editorText of ["", "Passage confidentiel"]) {
    const { system } = prepare({ editorText, temporaryPieces: [] });
    assert.ok(system.startsWith(prompt));
    assert.match(system, /texte à insérer/);
    assert.match(system, /tableau JSON/);
    assert.doesNotMatch(
      system,
      /Mode direct|<<<DOCUMENT>>>|résultat final|bordereau|Passage confidentiel/,
    );
  }
});

test("Les contrôles sur pièces gardent leur extraction spécialisée", () => {
  for (const kind of checkKinds) {
    const fileCheck =
      kind === "contract"
        ? { kind, start: "2026-01", end: "2026-03" }
        : { kind };
    const { system } = prepare({ fileCheck });
    assert.match(system, /uniquement en JSON brut/);
    assert.ok(!system.includes(prompt));
  }
});
