import { Router } from "express";
import { memoryApi } from "./cabinet-memory";
import { timeApi } from "./time-tracking";

export const betaWorkshopApi = Router();
betaWorkshopApi.use("/cabinet-memory", memoryApi);
betaWorkshopApi.use(timeApi);
