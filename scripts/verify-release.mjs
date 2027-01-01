// Recheck the files that will be uploaded. Never extract a submitted tarball,
// run its code or follow paths from a checksum manifest.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  archiveArgs,
  checkApplicationVersion,
  checkDatabaseEngines,
  usesWolfi,
} from "./release-evidence.mjs";
import { imageVex, rootProduct } from "./image-vex.mjs";
import { verifiedFixes, verifiedClamavSources } from "./image-fixes.mjs";
import { clamavReference, officeUsesWolfi } from "./image-sources.mjs";
import { officeSources } from "./office-inventory.mjs";
import { names } from "./image-policy.mjs";
import {
  checkCaddy,
  checkEuroOffice,
  checkScannerCurl,
  checkScannerXml,
  eligible,
  summarize,
} from "./audit-images.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
function read(dir, name) {
  const file = join(dir, name);
  assert.ok(lstatSync(file).isFile(), "Fichier irrégulier " + name);
  return readFileSync(file);
}

export function verifyAudit(
  dir,
  build,
  now = Date.now(),
  officeDockerfile,
  requirements = {},
) {
  const audit = JSON.parse(read(dir, "audit.json"));
  assert.deepEqual(audit, build.audit, "Rapport différent de build.json");
  const { images } = audit;
  assert.equal(audit.eligible, true);
  assert.ok(images?.runtime, "Analyse incomplète");
  assert.equal(images.runtime.id, build.dockerId);
  assert.match(build.native.sha256, /^[a-f0-9]{64}$/);
  assert.equal(build.native.platform, "linux");
  assert.ok(["arm64", "x64"].includes(build.native.arch));
  const arch = build.native.arch === "x64" ? "amd64" : "arm64";
  checkDatabaseEngines(build.native, build.version, requirements.runtimeWolfi);
  const drafts = [];
  const clamavWolfi = usesWolfi(requirements.clamavDockerfile ?? "");
  for (const name of names) {
    const item = images[name];
    assert.ok(item, "Analyse incomplète " + name);
    assert.match(item.id, /^sha256:[a-f0-9]{64}$/);
    const inventory = read(dir, name + ".spdx.json");
    const results = read(dir, name + ".grype.json");
    assert.equal(sha(inventory), item.inventorySha256, "Inventaire " + name);
    assert.equal(sha(results), item.reportSha256, "Rapport " + name);
    const sbom = JSON.parse(inventory);
    assert.match(sbom.spdxVersion, /^SPDX-2\.[23]$/);
    assert.ok(sbom.packages.length > 1);
    assert.equal(sbom.packages.length, item.packages);
    if (name === "clamav" && !clamavWolfi) {
      checkScannerXml(sbom);
      if (requirements.curlBackport) checkScannerCurl(sbom);
    }
    if (name === "caddy") {
      checkCaddy(sbom);
      if (requirements.scratch)
        assert.equal(
          item.components?.layout,
          "scratch",
          "Image Caddy non minimale",
        );
    }
    if (name === "runtime") {
      checkApplicationVersion(sbom, build.version);
      for (const [component, version] of [
        ["node", build.native.node.slice(1)],
        ["sqlcipher", build.native.version],
      ]) {
        assert.ok(
          sbom.packages.some(
            (p) => p.name === component && p.versionInfo === version,
          ),
          "Version incohérente de " + component,
        );
      }
    } else {
      assert.ok(
        build.images.includes(item.reference),
        "Image absente de la compilation " + name,
      );
    }
    const report = JSON.parse(results);
    if (requirements.minimal && (name === "runtime" || name === "clamav")) {
      assert.equal(item.components?.layout, "minimal", "Image non minimale");
      assert.equal(
        item.components.distribution,
        (name === "runtime" ? requirements.runtimeWolfi : clamavWolfi)
          ? "wolfi"
          : undefined,
        "Distribution différente de la révision vérifiée",
      );
      if (item.components.distribution === "wolfi")
        assert.equal(
          report.distro?.name,
          "wolfi",
          "Distribution Grype absente",
        );
    }
    if (name === "clamav" && clamavWolfi) {
      assert.equal(
        item.reference,
        clamavReference(requirements.clamavDockerfile),
      );
      assert.deepEqual(
        item.sources,
        verifiedClamavSources(
          sbom,
          report,
          item.components,
          requirements.clamavDockerfile,
        ),
        "Sources ClamAV incohérentes",
      );
    } else if (name === "euro-office" && officeUsesWolfi(officeDockerfile)) {
      assert.equal(report.distro?.name, "wolfi", "Distribution Grype absente");
      assert.deepEqual(
        item.sources,
        officeSources(sbom, arch, item.sources?.wolfiManifest),
        "Sources Euro-Office incohérentes",
      );
    } else assert.equal(item.sources, undefined);
    if (name === "clamav" && requirements.minimal && !clamavWolfi) {
      assert.deepEqual(
        item.backports,
        verifiedFixes(
          sbom,
          report,
          item.components,
          requirements.clamavDockerfile,
          requirements.ledger,
        ),
        "Correctifs ClamAV incohérents",
      );
    } else assert.equal(item.backports, undefined);
    if (name === "euro-office") {
      assert.equal(
        checkEuroOffice(sbom, item.reference, officeDockerfile),
        arch,
        "Architecture du paquet Euro-Office différente de l’application",
      );
      rootProduct(sbom, report, arch);
    } else {
      const vex = imageVex(name, item.id, sbom, report, item.components);
      assert.equal(item.components.arch, arch, "Architecture différente");
      if (vex) {
        const file = name + ".openvex.json";
        const bytes = read(dir, file);
        assert.equal(
          sha(bytes),
          item.vexSha256,
          "Empreinte OpenVEX différente",
        );
        assert.deepEqual(JSON.parse(bytes), vex, "Projet OpenVEX incohérent");
        drafts.push(file);
      } else assert.equal(item.vexSha256, undefined);
    }
    assert.equal(
      report.source.target.userInput,
      item.image,
      "Image analysée " + name,
    );
    for (const [key, value] of Object.entries(summarize(report, now))) {
      assert.deepEqual(
        item[key],
        value,
        "Analyse incohérente " + name + " · " + key,
      );
    }
  }
  assert.deepEqual(
    readdirSync(dir)
      .filter((f) => f.endsWith(".openvex.json"))
      .sort(),
    drafts.sort(),
    "Projets OpenVEX inattendus",
  );
  // Even a valid VEX draft or a verified backport cannot remove a match.
  assert.ok(eligible(images), "Analyse incomplète ou bloquante");
}

export function verifyPackage(dir, commit, version, expectedTar) {
  assert.match(version, /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?$/);
  const archive = "peritumia-" + version + "-source.tar.gz";
  const bytes = read(dir, archive);
  const metadata = read(dir, "build.json");
  const build = JSON.parse(metadata);
  assert.equal(build.commit, commit, "Révision différente");
  assert.equal(build.version, version, "Version différente");
  const sbom = read(dir, "runtime.spdx.json");
  assert.equal(sha(sbom), build.audit.images.runtime.inventorySha256);
  const checksum = sha(bytes) + "  " + archive + "\n";
  assert.equal(read(dir, archive + ".sha256").toString(), checksum);
  assert.equal(
    read(dir, "SHA256SUMS").toString(),
    checksum +
      sha(sbom) +
      "  runtime.spdx.json\n" +
      sha(metadata) +
      "  build.json\n",
    "Manifeste SHA-256 incohérent",
  );
  // Comparing the uncompressed Git archive includes file modes, the commit
  // header and every source byte, independently of the gzip implementation.
  const actual = gunzipSync(bytes, { maxOutputLength: expectedTar.length });
  assert.ok(
    actual.equals(expectedTar),
    "Archive différente de la révision Git",
  );
  return build;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [dir, reports, ref = "HEAD"] = process.argv.slice(2);
  assert.ok(
    dir && reports && process.argv.length <= 5,
    "npm run release:verify -- DOSSIER_LIVRAISON DOSSIER_ANALYSES [RÉVISION]",
  );
  const git = (...args) =>
    execFileSync("git", args, { maxBuffer: 64 * 1024 * 1024 });
  const commit = git(
    "rev-parse",
    "--verify",
    "--end-of-options",
    ref + "^{commit}",
  )
    .toString()
    .trim();
  if (process.env.GITHUB_SHA) assert.equal(commit, process.env.GITHUB_SHA);
  const { version } = JSON.parse(git("show", commit + ":package.json"));
  const build = verifyPackage(
    dir,
    commit,
    version,
    git(...archiveArgs(commit, version)),
  );
  const officeDockerfile = git(
    "show",
    commit + ":deploy/images/euro-office/Dockerfile",
  ).toString();
  // Earlier releases used Alpine for Caddy and the stock Debian libcurl.
  // Derive the required checks from the verified commit, never the report.
  const dockerfile = (service) =>
    git(
      "show",
      commit + ":deploy/images/" + service + "/Dockerfile",
    ).toString();
  const clamavDockerfile = dockerfile("clamav");
  const minimal = /^FROM scratch AS runtime$/m.test(clamavDockerfile);
  verifyAudit(reports, build, Date.now(), officeDockerfile, {
    runtimeWolfi: usesWolfi(git("show", commit + ":Dockerfile").toString()),
    scratch: /^FROM scratch AS runtime$/m.test(dockerfile("caddy")),
    curlBackport: clamavDockerfile.includes("/build/libcurl.deb"),
    minimal,
    ledger:
      minimal && !usesWolfi(clamavDockerfile)
        ? JSON.parse(git("show", commit + ":scripts/image-fixes.json"))
        : undefined,
    clamavDockerfile,
  });
  console.log(
    version,
    commit,
    "· archive, empreintes et quatre analyses vérifiées",
  );
}
