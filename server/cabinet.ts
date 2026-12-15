import { Router } from "express";
import { z } from "zod";
import type { Matter } from "../src/types";
import {
  type CabinetAccount,
  type CabinetDirectory,
  type ClientRecord,
  type FeeSummary,
} from "../shared/cabinet";
import {
  allocate,
  balance,
  dayInParis,
  lockedLines,
} from "../shared/prebilling";
import {
  absences,
  canDelegate,
  changeAbsences,
  initAbsences,
} from "./absences";
import "./auth";
import { currentAccess, requireAdmin } from "./access";
import { db, get, list } from "./store";
import { PublicError } from "./public-error";
import { feeStatement } from "./matter-fees";
import { clientId, changeClientIdentity } from "./client-identities";
import { trialReceipts } from "./receipt";
import { allocatePayment, reversePayment, billing } from "./prebilling";
import { contractPortfolio } from "./signed-contracts";

initAbsences();

export function cabinetDirectory(): CabinetDirectory {
  const { role } = currentAccess();
  return {
    trialReceipts: trialReceipts(),
    admin: role === "admin",
    canDelegate: canDelegate(),
    matters: list<Matter>("matters").map((m) => ({
      id: m.id,
      clientId: clientId(m),
      title: m.title,
      reference: m.reference || "",
      client: m.client || "",
      contacts: m.contacts || "",
      closed: !!m.closedAt,
      shared: m.visibility === "team",
    })),
  };
}

function account(matterId: string, today: string): CabinetAccount {
  const statement = feeStatement(matterId);
  const data = billing(matterId, statement);
  const pending = allocate(statement.entries, data, {}, false);
  const used = lockedLines(data.batches);
  const reported = new Set(
    data.batches.flatMap((b) =>
      b.lines.filter((l) => l.treatment === "defer").map((l) => l.id),
    ),
  );
  const provisions = statement.entries.reduce(
    (sum, e) =>
      sum + (e.kind === "advance" ? (e.cents ?? 0) - (used.get(e.id) ?? 0) : 0),
    0,
  );
  const bills = data.batches
    .map((b) => ({
      id: b.id,
      number: b.number,
      invoice: b.invoice,
      payments: b.payments,
      date: b.date,
      client: b.client,
      balance: balance(b),
    }))
    .filter((b, i) => !!b.invoice || data.batches[i].charges > 0);
  let unpaid = 0,
    overdue = 0,
    awaitingInvoice = 0;
  for (const b of bills) {
    if (!b.invoice) {
      awaitingInvoice += b.balance;
      continue;
    }
    unpaid += b.balance;
    if (b.invoice.due < today) overdue += b.balance;
  }
  return {
    matterId,
    revision: data.revision,
    charges: pending.charges,
    missing: pending.lines.filter((l) => !l.cents).length,
    provisions,
    awaitingInvoice,
    unpaid,
    overdue,
    bills,
    lines: pending.lines.map(({ date, id, kind, label, cents }) => ({
      date,
      id,
      kind,
      label,
      cents,
      deferred: reported.has(id),
    })),
  };
}

export function cabinetBilling() {
  requireAdmin();
  const today = dayInParis();
  return list<Matter>("matters").map((m) => account(m.id, today));
}

function summary({
  matterId,
  charges,
  missing,
  provisions,
  awaitingInvoice,
  unpaid,
  overdue,
}: FeeSummary): FeeSummary {
  return {
    matterId,
    charges,
    missing,
    provisions,
    awaitingInvoice,
    unpaid,
    overdue,
  };
}

// Read authorizations apply before joining explicitly verified identities. Return only
// the records necessary for the opened file, never portal tokens or uploads.
export function clientRecords(matterId: string): ClientRecord[] {
  const { role } = currentAccess();
  const source = get<Matter>("matters", matterId);
  if (!source) throw new PublicError("Dossier introuvable.", 404);
  const key = clientId(source);
  const matters = key
    ? list<Matter>("matters").filter((m) => clientId(m) === key)
    : [source];
  const today = dayInParis();
  const messages =
    db.prepare(`SELECT b.id,b.name title,coalesce(json_extract(e.details,'$.date'),'') date,
   coalesce(json_extract(e.details,'$.sender'),'') sender FROM barreau_messages b
   LEFT JOIN message_email_details e ON b.matter_id=e.matter_id AND b.id=e.message_id
   WHERE b.matter_id=? ORDER BY b.rowid DESC`);
  const events = db.prepare(`SELECT l.provider recipient,e.at,e.kind,e.text
    FROM client_portal_events e JOIN client_deposit_links l ON l.id=e.link_id
    WHERE l.matter_id=? AND e.kind NOT IN ('open','download') ORDER BY e.id DESC`);
  return matters.map((m) => ({
    matterId: m.id,
    ...(role === "admin" && { fees: summary(account(m.id, today)) }),
    contracts: contractPortfolio(m.id).map(
      ({ title, id, noticeBy, owner }) => ({ title, id, noticeBy, owner }),
    ),
    messages: messages.all(m.id) as ClientRecord["messages"],
    exchanges: events.all(m.id) as ClientRecord["exchanges"],
  }));
}

export const cabinetApi = Router();
cabinetApi.get("/", (_req, res) => res.json(cabinetDirectory()));
cabinetApi.post("/clients", (req, res) => {
  changeClientIdentity(req.body);
  res.json(cabinetDirectory());
});
cabinetApi.get("/clients/:id", (req, res) =>
  res.json(clientRecords(z.uuid().parse(req.params.id))),
);
cabinetApi.get("/billing", (_req, res) => res.json(cabinetBilling()));
cabinetApi.post("/billing", (req, res) =>
  res
    .status(201)
    .json(
      req.body?.kind === "reverse"
        ? reversePayment(req.body)
        : allocatePayment(req.body),
    ),
);
cabinetApi.get("/absences", (_req, res) => res.json(absences()));
cabinetApi.post("/absences", (req, res) => {
  changeAbsences(req.body);
  res.json(absences());
});
