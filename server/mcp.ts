import { createMcpConnection } from "./mcp-client";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { dataDir } from "./store";
const configPath = resolve(dataDir, "openlegi.json");
const local = existsSync(configPath)
  ? JSON.parse(readFileSync(configPath, "utf8"))
  : {};
const url = process.env.OPENLEGI_URL || local.url;
const headers: Record<string, string> = process.env.OPENLEGI_TOKEN
  ? { Authorization: `Bearer ${process.env.OPENLEGI_TOKEN}` }
  : local.headers || {};
const connection = createMcpConnection(url, headers);
export const mcpStatus = connection.status;
export const connectMcp = connection.connect;
export const getTools = connection.getTools;
export const callTool = connection.callTool;
