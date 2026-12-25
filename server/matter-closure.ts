import { PublicError } from "./public-error";
import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type {
  ClosureEvent,
  ClosurePoint,
  ClosureReview,
} from "../shared/matter-closure";
import type { Matter } from "../src/types";
import { currentAccess } from "./access";
import { pendingDeposits } from "./client-deposits";
import { requestedPieces } from "./client-followup";
import { deadlineMembers, listDeadlines, saveDeadline } from "./deadlines";
import { consumeInputDraft } from "./input-drafts";
import { handoverHistory } from "./matter-delivery";
import "./document-threads";
import { matterNotes } from "./matter-notes";
import {
  canReadDraftVersion,
  db,
  draftVersionSharedWithTeam,
  get,
  put,
} from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS matter_closures (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, request_hash TEXT NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY (matter_id, revision)
)`);

const change = z.object({
  action: z.enum(["close", "reopen"]),
  snapshot: z.string().regex(/^[a-f0-9]{64}$/),
  assignments: z.record(z.string().max(80), z.uuid()),
  reasons: z.record(z.string().max(80), z.string().trim().max(500)).default({}),
  inputDraft: z
    .object({
      userId: z.uuid(),
      workspaceId: z.uuid(),
      revision: z.int().nonnegative(),
    })
    .optional(),
});
const digest = (data: unknown) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const displayDate = (date: string) => date.split("-").reverse().join("/");

function review(matterId: string) {
  const matter = get<Matter>("matters", matterId);
  if (!matter) throw fail("Dossier introuvable.", 404);
  const { members, currentUserId } = deadlineMembers(matterId);
  const deadlines = listDeadlines(matterId).filter((d) => !d.completed);
  const points: ClosurePoint[] = deadlines.map((deadline) => ({
    key: "deadline:" + deadline.id,
    kind: "deadline",
    label: displayDate(deadline.dueDate) + " · " + deadline.title,
    revision: deadline.revision,
    assigneeId: deadline.assigneeId,
    assigneeName: deadline.assigneeName,
  }));
  // A file can arrive, or be sent back for replacement, without changing
  // the request revision. Never close against an outdated collection state.
  const deposits = pendingDeposits([matterId]).map(
    ({ requestId, receipt }) => ({ requestId, receipt }),
  );
  const received = new Set(deposits.map((d) => d.requestId));
  for (const request of requestedPieces(matterId)) {
    if (!request.received)
      points.push({
        key: "request:" + request.id,
        kind: "request",
        label:
          request.label +
          " · " +
          request.provider +
          (received.has(request.id) ? " · dépôt reçu à vérifier" : ""),
        revision: request.revision,
      });
  }
  for (const note of matterNotes(matterId)) {
    if (
      note.kind === "check" &&
      !note.resolved &&
      note.category === "Justificatif manquant"
    ) {
      const version = note.source?.kind === "version" ? note.source : undefined;
      points.push({
        key: "check:" + note.id,
        kind: "check",
        label: note.text,
        revision: note.revision,
        version,
        restrictedToCurrentUser:
          version &&
          !draftVersionSharedWithTeam(version.draftId, version.versionId),
      });
    }
  }
  // Include all accessible revisions, even if a thread was opened and resolved
  // since the dialog was loaded. Never project a message into closure history.
  const threads = db
    .prepare(
      `SELECT t.id,t.draft_id,t.version_id,t.revision,t.resolved,
    json_extract(d.data,'$.title') title, json_extract(v.data,'$.number') number
    FROM document_threads t JOIN records d ON d.id=t.draft_id
    JOIN records v ON v.id=t.version_id WHERE t.matter_id=?
    AND json_extract(d.data,'$.matterId')=t.matter_id ORDER BY t.rowid`,
    )
    .all(matterId)
    .filter((row) =>
      canReadDraftVersion(String(row.draft_id), String(row.version_id)),
    );
  for (const [index, row] of threads.entries()) {
    if (row.resolved) continue;
    const draftId = String(row.draft_id),
      versionId = String(row.version_id);
    points.push({
      key: "thread:" + row.id,
      kind: "thread",
      label: row.title + " · v" + row.number + " · discussion " + (index + 1),
      revision: Number(row.revision),
      version: { kind: "version", draftId, versionId },
      restrictedToCurrentUser: !draftVersionSharedWithTeam(draftId, versionId),
    });
  }
  const receipts: string[] = [];
  for (const delivery of handoverHistory(matterId)) {
    const label =
      delivery.recipient + " · remise du " + displayDate(delivery.date);
    if (delivery.receipt) {
      receipts.push(label + " · reçu le " + displayDate(delivery.receipt.date));
    } else {
      points.push({ key: "receipt:" + delivery.id, kind: "receipt", label });
    }
  }
  const rows = db
    .prepare(
      "SELECT request_hash, content FROM matter_closures WHERE matter_id = ? ORDER BY revision DESC",
    )
    .all(matterId);
  const history = rows.map((row) => {
    const event: ClosureEvent = JSON.parse(String(row.content));
    // A check can refer to a Word version that has since become private.
    event.assignments = event.assignments.filter(
      ({ version }) =>
        !version || canReadDraftVersion(version.draftId, version.versionId),
    );
    return event;
  });
  const closed = !!matter.closedAt;
  if (closed) {
    const assigned = new Map(
      history[0]?.assignments.map((entry) => [entry.key, entry]),
    );
    for (const point of points) {
      const previous = assigned.get(point.key);
      if (
        point.kind !== "deadline" &&
        previous &&
        previous.revision === point.revision &&
        (!point.restrictedToCurrentUser ||
          previous.assigneeId === currentUserId)
      ) {
        point.reason = previous.reason;
        point.assigneeId = previous.assigneeId;
        point.assigneeName = previous.assigneeName;
      }
    }
  }
  const data: ClosureReview = {
    closed,
    snapshot: digest([
      matterId,
      currentUserId,
      history.length,
      closed,
      points,
      deposits,
      threads,
      receipts,
    ]),
    currentUserId,
    members,
    points,
    receipts,
    history,
  };
  return { matter, data, deadlines, lastHash: rows[0]?.request_hash };
}

export function closureReview(matterId: string) {
  return review(matterId).data;
}

export function changeClosure(matterId: string, input: unknown) {
  const { userId, workspaceId } = currentAccess(true);
  const body = change.parse(input);
  const closing = body.action === "close";
  const { inputDraft } = body;
  if (inputDraft) {
    if (inputDraft.userId !== userId || inputDraft.workspaceId !== workspaceId)
      throw fail("Le compte ou l’espace actif a changé.", 403);
    if (!closing)
      throw fail("La réouverture ne modifie aucun brouillon de clôture.");
  }
  const requestHash = digest([
    userId,
    body.action,
    body.snapshot,
    Object.entries(body.assignments).sort(),
    Object.entries(body.reasons).sort(),
    ...(inputDraft ? [inputDraft.revision] : []),
  ]);
  db.exec("BEGIN IMMEDIATE");
  try {
    const { matter, data, deadlines, lastHash } = review(matterId);
    if (requestHash === lastHash) {
      db.exec("COMMIT");
      return matter;
    }
    if (body.snapshot !== data.snapshot || data.closed === closing)
      throw fail(
        "Le dossier a changé. Actualisez le bilan avant de confirmer.",
        409,
      );

    const members = new Map(
      data.members.map((member) => [member.id, member.name]),
    );
    const author = members.get(userId);
    if (!author) throw fail("Vous ne pouvez plus modifier ce dossier.", 403);
    const points = closing ? data.points : [];
    if (Object.keys(body.assignments).length !== points.length)
      throw fail("Désignez un responsable pour chaque point en attente.");
    const assignments = points.map((point) => {
      const assigneeId = body.assignments[point.key];
      if (point.restrictedToCurrentUser && assigneeId !== userId)
        throw fail(
          "Vous seul pouvez assurer le suivi de cette version Word à accès restreint.",
        );
      const assigneeName = members.get(assigneeId);
      if (!assigneeName)
        throw fail("Choisissez un responsable pouvant modifier ce dossier.");
      const reason =
        point.kind === "thread" ? body.reasons[point.key] : undefined;
      if (point.kind === "thread" && !reason)
        throw fail(
          "Résolvez chaque discussion Word ou justifiez son report et ses suites.",
        );
      return { ...point, assigneeId, assigneeName, reason };
    });
    if (closing) {
      if (inputDraft)
        consumeInputDraft(
          "matter-closure-" + data.snapshot,
          matterId,
          inputDraft.revision,
        );
      for (const deadline of deadlines) {
        const assigneeId = body.assignments["deadline:" + deadline.id];
        if (assigneeId !== deadline.assigneeId)
          saveDeadline(matterId, {
            id: deadline.id,
            expected: deadline.revision,
            content: { ...deadline, assigneeId },
          });
      }
    }
    const at = new Date().toISOString();
    const event: ClosureEvent = {
      action: body.action,
      author,
      at,
      assignments,
    };
    db.prepare(
      "INSERT INTO matter_closures(matter_id,revision,request_hash,content) VALUES (?,?,?,?)",
    ).run(
      matterId,
      data.history.length + 1,
      requestHash,
      JSON.stringify(event),
    );
    const updated = { ...matter, updatedAt: at, closedAt: closing ? at : null };
    put("matters", updated);
    db.exec("COMMIT");
    return updated;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const matterClosureApi = Router();
matterClosureApi.get("/:id/closure", (req, res) =>
  res.json(closureReview(req.params.id)),
);
matterClosureApi.post("/:id/closure", (req, res) =>
  res.json(changeClosure(req.params.id, req.body)),
);
