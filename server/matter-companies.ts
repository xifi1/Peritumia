import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, get } from "./store";
import { currentAccess } from "./access";
import { auditMatter } from "./matter-policy";
import type { IntakeParty } from "../shared/intake";
import type { MatterCompany } from "../shared/matter-companies";

// Company data lives in the versioned intake file. The link gives downstream
// services a stable identity across edits, and a new one after a removal.
db.exec(`CREATE TABLE IF NOT EXISTS matter_companies (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  siren TEXT NOT NULL,
  id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL,
  PRIMARY KEY (matter_id, siren)
)`);
const fail = (message: string, status = 409) =>
  new PublicError(message, status);

function authorize(mid: string, write: boolean) {
  currentAccess(write);
  if (!z.uuid().safeParse(mid).success || !get("matters", mid))
    throw fail("Dossier introuvable.", 404);
}

// Call within the intake transaction so parties, links and referrals commit together.
export function syncMatterCompanies(
  mid: string,
  parties: IntakeParty[],
  before: IntakeParty[] = [],
  removed: string[] = [],
) {
  authorize(mid, true);
  const old = db
    .prepare("SELECT siren FROM matter_companies WHERE matter_id=?")
    .all(mid);
  const next = new Set(parties.map((p) => p.company?.siren).filter(Boolean));
  for (const row of old) {
    const siren = String(row.siren);
    if (next.has(siren)) continue;
    if (!removed.includes(siren))
      throw fail(
        "Confirmez le retrait de l’entreprise et de sa veille BODACC.",
      );
    db.prepare(
      "DELETE FROM matter_companies WHERE matter_id=? AND siren=?",
    ).run(mid, siren);
    auditMatter(mid, "Entreprise dissociée de la fiche des parties");
  }
  for (const p of parties) {
    if (!p.company) continue;
    const { siren } = p.company;
    const prev = before.find((item) => item.company?.siren === siren);
    if (
      prev &&
      prev.name === p.name &&
      prev.role === p.role &&
      JSON.stringify(prev.company) === JSON.stringify(p.company)
    )
      continue;
    db.prepare(
      `INSERT INTO matter_companies(matter_id,siren,id,revision) VALUES(?,?,?,1)
      ON CONFLICT(matter_id,siren) DO UPDATE SET revision=revision+1`,
    ).run(mid, siren, randomUUID());
    auditMatter(
      mid,
      prev
        ? "Fiche entreprise actualisée"
        : "Entreprise rattachée à une partie",
    );
  }
}

export function matterCompanies(mid: string, write = false): MatterCompany[] {
  authorize(mid, write);
  const file = db
    .prepare(
      "SELECT parties FROM intake_files WHERE matter_id=? AND workspace_id=?",
    )
    .get(mid, currentAccess().workspaceId);
  if (!file) return [];
  const parties = JSON.parse(String(file.parties)) as IntakeParty[];
  const links = db
    .prepare("SELECT id,siren,revision FROM matter_companies WHERE matter_id=?")
    .all(mid);
  return parties.flatMap(({ name, role, company }) => {
    if (!company) return [];
    const row = links.find((r) => r.siren === company.siren);
    if (!row) return [];
    return [
      {
        ...company,
        id: String(row.id),
        party: name,
        role,
        revision: Number(row.revision),
      },
    ];
  });
}
export function requireMatterCompany(
  mid: string,
  siren: string,
  write = false,
): MatterCompany {
  const company = matterCompanies(mid, write).find((c) => c.siren === siren);
  if (!company) throw fail("Entreprise introuvable dans ce dossier.", 404);
  return company;
}
