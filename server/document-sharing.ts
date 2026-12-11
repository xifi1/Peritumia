import { Router } from "express";
import { z } from "zod";
import { draftSharingOptions, shareDraft } from "./store";
import { invalidateOffice } from "./office";

const matterId = z.union([z.uuid(), z.literal("")]);
const version = z.union([z.uuid(), z.literal("")]);
export const documentSharingApi = Router();
documentSharingApi.get("/drafts/:id/sharing", (req, res) => {
  res.json(
    draftSharingOptions(
      z.uuid().parse(req.params.id),
      matterId.parse(req.query.matterId),
    ),
  );
});
documentSharingApi.post("/drafts/:id/sharing", (req, res) => {
  const input = z
    .object({
      action: z.enum(["copy", "history"]),
      requestId: z.uuid(),
      matterId,
      versionId: version,
      expectedHead: version,
      expectedCount: z.number().int().nonnegative(),
    })
    .parse(req.body);
  const { draft, moved } = shareDraft(z.uuid().parse(req.params.id), input);
  if (moved) invalidateOffice(draft.id);
  res.json(draft);
});
