import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const script = resolve("deploy/images/clamav/check-signatures.sh");
const maxAge =
  Number(
    readFileSync("deploy/clamd.conf", "utf8").match(
      /^FailIfCvdOlderThan (\d+)$/m,
    )[1],
  ) * 86400;
const version = "ClamAV 1.5.5/28204/Mon Dec  7 06:25:44 2026";

// Run the actual health check. Simulate the pinned image's GNU date and
// FreshClam output, including on hosts with BSD date and no antivirus.
function ready(dir, age, output = version) {
  const result = spawnSync(
    "sh",
    [
      "-c",
      `
    freshclam() { test "$1" = --version || return 1; printf '%s\\n' "$REPORT"; }
    date() {
      case "$*" in
        '-d Mon Dec  7 06:25:44 2026 +%s') echo 1796624744 ;;
        '+%s') echo "$((1796624744 + AGE))" ;;
        *) return 1 ;;
      esac
    }
    . "$SCRIPT"
  `,
      "sh",
      dir,
    ],
    {
      env: { REPORT: output, AGE: String(age), SCRIPT: script },
      encoding: "utf8",
    },
  );
  assert.ifError(result.error);
  return result.status === 0;
}

test("Le serveur attend une base ClamAV complète et assez récente avant de lancer le scanner", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-signatures-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "main.cvd"), "main");
  assert.equal(ready(dir, 0), false);
  writeFileSync(join(dir, "daily.cvd"), "daily");
  assert.equal(ready(dir, maxAge - 1), true);
  assert.equal(ready(dir, maxAge), false);
  assert.equal(ready(dir, -1), false);
  assert.equal(ready(dir, 0, "ClamAV 1.5.5"), false);
  assert.equal(ready(dir, 0, "ClamAV 1.5.5/28204/invalide"), false);
  writeFileSync(join(dir, "daily.cvd"), "");
  assert.equal(ready(dir, 0), false);
  writeFileSync(join(dir, "daily.cld"), "updated");
  assert.equal(ready(dir, 0), true);
});
