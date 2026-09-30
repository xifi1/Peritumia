// Copies only the existing Openlegi connection into ignored local state.
// No endpoint, header, token or credential is printed.
import fs from "node:fs";
import os from "node:os";
import TOML from "@iarna/toml";
const config = TOML.parse(
  fs.readFileSync(`${os.homedir()}/.codex/config.toml`, "utf8"),
);
const entry = Object.entries(config.mcp_servers || {}).find(([name]) =>
  /openlegi/i.test(name),
);
if (!entry?.[1]?.url)
  throw new Error("Aucune connexion HTTP Openlegi trouvée.");
fs.mkdirSync(".data", { recursive: true, mode: 0o700 });
fs.writeFileSync(
  ".data/openlegi.json",
  JSON.stringify({ url: entry[1].url, headers: entry[1].http_headers || {} }),
  { mode: 0o600 },
);
console.log("Connexion Openlegi configurée dans les données locales privées.");
