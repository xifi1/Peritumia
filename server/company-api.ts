import { Router } from "express";
import { matterCompanies, requireMatterCompany } from "./matter-companies";
import { bodaccSummary } from "./bodacc";
import { inpiPieces } from "./inpi-pieces";
import type { CompanyBrief } from "../shared/company-brief";

export const matterCompanyApi = Router();
matterCompanyApi.get("/:id/companies", (req, res) => {
  res
    .set("Cache-Control", "private, no-store")
    .json(matterCompanies(req.params.id));
});
matterCompanyApi.get("/:id/companies/:siren/brief", (req, res) => {
  const { id, siren } = req.params;
  const company = requireMatterCompany(id, siren);
  const brief: CompanyBrief = {
    company,
    at: new Date().toISOString(),
    bodacc: bodaccSummary(id, siren),
    pieces: inpiPieces(id, siren),
  };
  res.set("Cache-Control", "private, no-store").json(brief);
});
