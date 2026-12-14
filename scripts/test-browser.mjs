import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

// Use a separate temporary database per shard, as on CI. Every account still
// follows normal registration and the per-address limit remains unchanged.
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const options = process.argv.slice(2);
const groups = options.length
  ? [options]
  : [1, 2, 3, 4].map((n) => [`--shard=${n}/4`]);
for (const group of groups) {
  const result = spawnSync(process.execPath, [cli, "test", ...group], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
