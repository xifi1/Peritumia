// One release rule for the CI scans, archive, attestation and Docker Hub.
// Check the counters too: older reports only listed fixable High/Critical
// matches in "blocking", and a missing field is not evidence of zero.
import { isDeepStrictEqual } from "node:util";

export const names = ["runtime", "clamav", "caddy", "euro-office"];
export const levels = [
  "Critical",
  "High",
  "Medium",
  "Low",
  "Negligible",
  "Unknown",
];
const emptyCounts = Object.fromEntries(levels.map((level) => [level, 0]));
const emptyFixes = { available: 0, unavailable: 0, unknown: 0 };

export function zeroFindings(item) {
  return (
    typeof item?.grype === "string" &&
    item.grype.trim().length > 0 &&
    typeof item.database === "string" &&
    Number.isFinite(Date.parse(item.database)) &&
    isDeepStrictEqual(item.counts, emptyCounts) &&
    isDeepStrictEqual(item.fixes, emptyFixes) &&
    isDeepStrictEqual(item.blocking, []) &&
    item.suppressed === 0
  );
}

export function eligible(images) {
  return (
    Object.keys(images ?? {}).length === names.length &&
    names.every(
      (name) =>
        Object.hasOwn(images, name) &&
        zeroFindings(images[name]) &&
        images[name].database === images.runtime.database &&
        images[name].grype === images.runtime.grype,
    )
  );
}
