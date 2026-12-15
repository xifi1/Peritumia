import { createHash, randomUUID } from "node:crypto";
import { dayInParis } from "../shared/prebilling";
import type { Matter, Piece } from "../src/types";
import { currentAccess, requireAdmin, runWithAccess } from "./access";
import { db, saveImportedPiece, writeDraft } from "./store";
import { attachOriginal } from "./matter-delivery";
import { saveDeadline } from "./deadlines";
import { saveOpening } from "./intake";
import { saveLitigation } from "./litigation";
import { saveMatterNote } from "./matter-notes";
import { feeStatement, saveFeeStatement } from "./matter-fees";
import { changeBilling } from "./prebilling";
import { PublicError } from "./public-error";
import { serverMode } from "./runtime";

function day(offset: number) {
  const d = new Date(dayInParis() + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function sampleMatter(reference: string, title: string, area: string): Matter {
  const stamp = new Date().toISOString();
  return saveOpening(
    {
      id: randomUUID(),
      reference,
      title,
      area,
      client: "Atelier des Brumes",
      visibility: "team",
      contacts: "Inès Rivage · direction · ines@brumes.example",
      createdAt: stamp,
      updatedAt: stamp,
    },
    undefined,
  );
}

function piece(matter: Matter, name: string, text: string) {
  const result = saveImportedPiece({
    id: randomUUID(),
    matterId: matter.id,
    name: name + ".txt",
    size: Buffer.byteLength(text),
    pages: [{ number: 1, text }],
    contentHash: createHash("sha256").update(text).digest("hex"),
    createdAt: new Date().toISOString(),
  });
  attachOriginal(matter.id, result.id, Buffer.from(text));
  return result;
}

function passage(p: Piece) {
  return {
    kind: "piece",
    pieceId: p.id,
    page: 1,
    offset: 0,
    quote: p.pages[0].text,
  };
}

function fees({ id, reference }: Matter, cents: number) {
  const service = randomUUID();
  const statement = saveFeeStatement(id, {
    expected: 0,
    content: {
      scope: "Exercice de facturation",
      terms: "Montants fictifs TTC",
      convention: "Convention " + reference,
      entries: [
        {
          id: service,
          kind: "service",
          label: "Analyse des pièces",
          cents,
          date: day(-12),
          approval: "",
        },
        {
          id: randomUUID(),
          kind: "service",
          label: "Rendez-vous de suivi",
          cents: 12000,
          date: day(0),
          approval: "",
        },
        {
          id: randomUUID(),
          kind: "advance",
          label: "Provision",
          cents: 10000,
          date: day(-15),
          approval: "",
          receipt: {
            payer: "Atelier des Brumes",
            capacity: "client",
            mandate: "",
            basis: "instructions",
            instructions: "Convention fictive",
            accounting: "EX-" + reference,
          },
        },
      ],
    },
  });
  const result = changeBilling(id, feeStatement, {
    expected: 0,
    confirmed: true,
    action: {
      kind: "validate",
      statement: statement.revision,
      note: "",
      through: day(-10),
      reasons: {},
      useAdvances: false,
      decisions: { [service]: "charge" },
    },
  });
  changeBilling(id, feeStatement, {
    expected: result.revision,
    confirmed: true,
    action: {
      kind: "invoice",
      id: result.batches[0].id,
      reference: "FAC-" + reference,
      due: day(-2),
    },
  });
}

function populate() {
  const contract = sampleMatter(
    "ESSAI-02",
    "Atelier des Brumes · Maintenance",
    "Droit des contrats",
  );
  piece(
    contract,
    "Contrat de maintenance",
    "Le prestataire assurera la maintenance des machines de l’Atelier des Brumes. Le prix annuel est de 12 000 euros HT. Le préavis est de 30 jours.",
  );
  piece(
    contract,
    "Avenant de maintenance",
    "Le prix annuel de la maintenance est de 14 400 euros HT. Le préavis est de 90 jours.",
  );
  fees(contract, 24000);
  const matter = sampleMatter(
    "ESSAI-01",
    "Atelier des Brumes c. Mobilier Solance",
    "Droit commercial",
  );
  const mid = matter.id;
  const delivery = piece(
    matter,
    "Bon du transporteur",
    "Le transporteur confirme la livraison du mobilier à l’Atelier des Brumes le 16 novembre 2025. Le bon ne comporte pas de signature du client.",
  );
  const claim = piece(
    matter,
    "Conclusions de Mobilier Solance",
    "La livraison du mobilier a eu lieu le 20 novembre 2025. Mobilier Solance demande la condamnation de l’Atelier des Brumes à payer 6 000 euros au titre du solde de la facture.",
  );
  const setId = randomUUID();
  saveLitigation(mid, {
    id: setId,
    action: "start",
    expected: 0,
    previousId: null,
    title: "Demande en paiement de Mobilier Solance",
    date: "2026-02-02",
    pieceId: claim.id,
  });
  saveLitigation(mid, {
    id: setId,
    action: "point",
    expected: 1,
    point: {
      id: randomUUID(),
      title: "Solde de la facture après livraison du mobilier",
      source: passage(claim),
      status: "En préparation",
      reply: "La date de livraison du mobilier est contestée.",
      evidenceId: delivery.id,
      evidenceSource: passage(delivery),
    },
  });
  saveMatterNote(mid, {
    id: randomUUID(),
    expected: 0,
    content: {
      kind: "fact",
      date: "2025-11-16",
      text: "Livraison du mobilier selon le bon du transporteur",
      status: "Contesté",
      source: passage(delivery),
    },
  });
  writeDraft({
    id: randomUUID(),
    matterId: mid,
    title: "Projet de conclusions à relire",
    updatedAt: new Date().toISOString(),
    html: "<h1>Conclusions en réponse</h1><h2>Sur la livraison du mobilier</h2><p>La livraison du mobilier est intervenue le 16 novembre 2025 (pièce n° 101).</p><p>Le solde de 6 000 euros réclamé par Mobilier Solance reste contesté.</p>",
  });
  const decision = piece(
    matter,
    "Jugement fictif",
    "Le bon du transporteur ne permet pas de confirmer la livraison de tout le mobilier. Une partie du prix est contestée. Par ces motifs, condamne l’Atelier des Brumes à payer 4 500 euros à Mobilier Solance et rejette le surplus de la demande.",
  );
  saveDeadline(mid, {
    id: randomUUID(),
    expected: 0,
    content: {
      title: "Présenter le jugement au client",
      dueDate: day(3),
      assigneeId: currentAccess().userId,
      pieceId: decision.id,
      page: 1,
      reminderDays: 3,
      completed: false,
    },
  });
  fees(matter, 36000);
}

// The destination and all identifiers are server-generated. An interrupted or
// repeated activation must never append fixtures to an existing workspace.
export function openTrialWorkspace() {
  if (serverMode)
    throw new PublicError("Essai réservé à une installation locale.", 403);
  const actor = currentAccess(true);
  db.exec("BEGIN IMMEDIATE");
  try {
    const previous = db
      .prepare("SELECT workspace_id FROM trial_workspaces WHERE user_id=?")
      .get(actor.userId);
    if (previous) {
      db.exec("COMMIT");
      return String(previous.workspace_id);
    }
    const workspaceId = randomUUID();
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      workspaceId,
      "Cabinet des Alizés · Essai fictif",
      "team",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      actor.userId,
      workspaceId,
      "admin",
    );
    db.prepare(
      "INSERT INTO trial_workspaces(user_id,workspace_id) VALUES(?,?)",
    ).run(actor.userId, workspaceId);
    db.prepare("INSERT INTO onboarding VALUES(?,?,?,?)").run(
      actor.userId,
      workspaceId,
      4,
      "completed",
    );
    runWithAccess({ ...actor, workspaceId, role: "admin" }, populate);
    db.exec("COMMIT");
    return workspaceId;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// Only the active trial can be erased. The association lives in the database,
// never in a name, a client-controlled flag or the contents of a matter.
export function eraseTrialWorkspace(workspaceId: string): string {
  const actor = requireAdmin();
  if (serverMode || actor.workspaceId !== workspaceId)
    throw new PublicError(
      "Ouvrez votre cabinet d’essai local avant de l’effacer.",
      403,
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const ownTrial = db
      .prepare(
        "SELECT 1 FROM trial_workspaces WHERE user_id=? AND workspace_id=?",
      )
      .get(actor.userId, workspaceId);
    if (!ownTrial)
      throw new PublicError(
        "Seul le créateur peut effacer son cabinet d’essai.",
        403,
      );
    const home = db
      .prepare(
        "SELECT w.id FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.user_id=? AND w.kind='individual' AND w.id<>?",
      )
      .get(actor.userId, workspaceId);
    if (!home)
      throw new PublicError(
        "Espace personnel indisponible. Aucune suppression effectuée.",
        409,
      );

    // Attached files and versions cascade from records, preferences and
    // calendars from memberships, templates from workspaces. Standalone
    // intake forms and tokens also need to be removed. Keep security history.
    for (const table of [
      "records",
      "intake_files",
      "credentials",
      "invitations",
      "onboarding",
      "memberships",
    ])
      db.prepare(`DELETE FROM ${table} WHERE workspace_id=?`).run(workspaceId);
    for (const table of [
      "security_ai_denials",
      "security_preferences",
      "security_controls",
    ])
      db.prepare(`DELETE FROM ${table} WHERE workspace=?`).run(workspaceId);
    db.prepare("DELETE FROM workspaces WHERE id=?").run(workspaceId);
    db.exec("COMMIT");
    return String(home.id);
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
