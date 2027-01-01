// Inspect one local platform before composing the Docker Hub image.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkFilters, scan } from "./audit-images.mjs";
import { zeroFindings } from "./image-policy.mjs";

const run = (binary, ...args) =>
  execFileSync(binary, args, { encoding: "utf8" }).trim();
const [arch, dir] = process.argv.slice(2);
assert.ok(
  ["arm64", "amd64"].includes(arch) && dir,
  "node scripts/audit-dockerhub.mjs arm64|amd64 NOUVEAU_DOSSIER",
);
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const revision = run(
  "git",
  "rev-parse",
  "--verify",
  "v" + version + "^{commit}",
);
const image = `xifi1/peritumia:${version}-${arch}`;
const [info] = JSON.parse(run("docker", "image", "inspect", image));
const label = (name) => info.Config.Labels["org.opencontainers.image." + name];
assert.equal(info.Architecture, arch);
assert.equal(info.Os, "linux");
assert.equal(info.Config.User, "node");
assert.equal(label("version"), version);
assert.equal(label("revision"), revision);
assert.equal(label("source"), "https://github.com/xifi1/Peritumia");
assert.equal(label("licenses"), "AGPL-3.0-only");
checkFilters(run("grype", "config", "--load"));
mkdirSync(dir, { mode: 0o700 });
const inImage = (...args) =>
  run(
    "docker",
    "run",
    "--rm",
    "--platform",
    "linux/" + arch,
    "--pull=never",
    "--network",
    "none",
    "--read-only",
    "--cap-drop",
    "ALL",
    info.Id,
    ...args,
  );
inImage(
  "sh",
  "-ec",
  `
  test "$(node -p 'process.getuid()')" = 1000
  for file in LICENSE NOTICE THIRD_PARTY_NOTICES.md dist/third-party-notices.txt /usr/local/share/doc/node/LICENSE; do
    test -s "$file"
  done
  for file in .env .env.docker .env.server .git .data backups releases /data/* /unlock/*; do
    test ! -e "$file"
  done
`,
);
assert.equal(
  inImage("node", "-p", "require('./package.json').version"),
  version,
);
const { summary, runtime } = scan("runtime", image, label("url"), dir);
const wolfi = summary.components.distribution === "wolfi";
const inventory = wolfi ? "wolfi.tsv" : "debian.tsv";
const packages = inImage("cat", "/usr/share/peritumia/" + inventory);
const header = wolfi
  ? "binary\tversion\tsource\trevision\tlicense"
  : "binary\tversion\tsource\tsource_version";
writeFileSync(join(dir, inventory), header + "\n" + packages + "\n");
assert.equal(summary.id, info.Id);
assert.equal(runtime.native.platform, "linux");
assert.equal(runtime.native.arch, arch === "amd64" ? "x64" : "arm64");
const eligible = zeroFindings(summary);
const report = {
  version,
  revision,
  arch,
  ...summary,
  native: runtime.native,
  eligible,
};
writeFileSync(join(dir, "audit.json"), JSON.stringify(report, null, 2) + "\n");
console.log(report);
assert.ok(
  eligible,
  "Docker Hub exige une analyse complète sans détection ni correspondance ignorée",
);
