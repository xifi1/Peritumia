import { existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { state } from "../server/maintenance.mjs";

// A manual installation stays locked across reboots. Only an operator with
// Docker access can provide the passphrase through the ephemeral tmpfs.
if (state(process.env.DATA_DIR || "/data") === "manual") {
  process.env.PERITUMIA_PASSPHRASE_FILE = "/dev/shm/peritumia-unlock";
  console.log(
    "Base verrouillée. Utilisez la commande up du lanceur pour la déverrouiller.",
  );
  while (!existsSync(process.env.PERITUMIA_PASSPHRASE_FILE)) await wait(250);
}
await import("../server/index.ts");
