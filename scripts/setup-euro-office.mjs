import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const dir = resolve(process.env.DATA_DIR || ".data");
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = resolve(dir, "euro-office.json");
const config = existsSync(file)
  ? JSON.parse(readFileSync(file, "utf8"))
  : {
      url: "http://127.0.0.1:8085",
      callbackBase: "http://host.lima.internal:3001",
      jwtSecret: randomBytes(48).toString("base64url"),
    };
writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
chmodSync(file, 0o600);
const env = resolve(dir, "euro-office.env");
writeFileSync(env, `EURO_OFFICE_JWT_SECRET=${config.jwtSecret}\n`, {
  mode: 0o600,
});
chmodSync(env, 0o600);
const integrated =
  spawnSync("docker", ["compose", "version"], { stdio: "ignore" }).status === 0;
const result = spawnSync(
  integrated ? "docker" : "docker-compose",
  [
    ...(integrated ? ["compose"] : []),
    "--env-file",
    env,
    "-f",
    "compose.euro-office.yaml",
    "up",
    "--build",
    "-d",
  ],
  { stdio: "inherit" },
);
if (result.status !== 0) process.exit(result.status || 1);
console.log(
  "Euro-Office démarre sur http://127.0.0.1:8085. Configuration privée enregistrée ; aucun secret affiché.",
);
