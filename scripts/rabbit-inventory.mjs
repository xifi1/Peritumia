// Syft inventories the files in the generic UNIX distribution, but does not
// turn Erlang .app manifests into packages. The caller owns the server record.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const version = "4.4.2";
const archive = "rabbitmq-server-generic-unix-" + version + ".tar.xz";
const sha = "0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280";
const digest = (text) => createHash("sha256").update(text).digest("hex");
const prefix = "SPDXRef-Peritumia-RabbitMQ-App-";
const location =
  "https://github.com/rabbitmq/rabbitmq-server/releases/download/v" +
  version +
  "/" +
  archive;

function modulesFromFiles(sbom, readInside) {
  const files = new Map();
  for (const f of sbom.files ?? []) {
    if (!f.fileName.startsWith("opt/rabbitmq/")) continue;
    const rel = f.fileName.slice("opt/rabbitmq/".length);
    assert.ok(!files.has(rel), "Fichier RabbitMQ ambigu " + rel);
    files.set(rel, f);
  }
  function hash(path) {
    const hashes = files
      .get(path)
      ?.checksums?.filter((c) => c.algorithm === "SHA256");
    assert.equal(
      hashes?.length,
      1,
      "Empreinte RabbitMQ absente ou ambiguë " + path,
    );
    assert.match(hashes[0].checksumValue, /^[a-f0-9]{64}$/, path);
    return hashes[0].checksumValue;
  }
  function match(path, text) {
    assert.equal(hash(path), digest(text), path);
    if (readInside !== undefined) {
      const actual = readInside("/opt/rabbitmq/" + path);
      assert.ok(actual === text || actual === text.slice(0, -1), path);
    }
  }
  match("archive.sha256", sha + "  " + archive + "\n");
  assert.equal(
    hash("LICENSE-MPL-2.0"),
    "1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5",
  );
  assert.equal(
    hash("sbin/rabbitmq-server"),
    "7539f0250dfc228d9b112d3666ce72575c391f0a465adc9a57bbe8dadcfe525a",
  );
  assert.equal(
    hash("plugins/rabbit-4.4.2/ebin/rabbit.beam"),
    "5c8fb3fe2a65d99587e45168fc3412b0d2ed4f7e13e16d2f5594f1243d9c31e7",
  );
  const apps = [];
  for (const path of [...files.keys()].sort()) {
    if (!path.endsWith(".app")) continue;
    const m =
      /^plugins\/([a-z0-9_]+)-([0-9][a-zA-Z0-9.+~-]*)\/ebin\/\1\.app$/.exec(
        path,
      );
    assert.ok(m, path);
    apps.push({ name: m[1], version: m[2], path, hash: hash(path) });
  }
  assert.equal(apps.length, 81, "Applications RabbitMQ incomplètes");
  assert.equal(
    new Set(apps.map((m) => m.name)).size,
    81,
    "Applications RabbitMQ ambiguës",
  );
  const text = apps
    .map((m) => [m.name, m.version, m.path, m.hash].join("\t") + "\n")
    .join("");
  // Anchor the entire set of .app files to the checked release, independently
  // of the generated manifest. Rewriting the TSV and the files cannot pass.
  assert.equal(
    digest(text),
    "931218805114177a818586a6fbd55d7300974f08ddbadd6f9b209d7e81986fab",
    "Applications RabbitMQ modifiées",
  );
  match("applications.tsv", text);
  return apps;
}

function modulePackage(app) {
  // The release carries 52 applications from the main build, 28 Hex packages
  // and a Git build of Osiris. Keep Osiris' observed .app version (1.13.0).
  const packageName =
    app.version === version
      ? "generic/rabbitmq/" + app.name
      : app.name === "osiris"
        ? "generic/osiris"
        : "hex/" + (app.name === "syslog" ? "syslog_app" : app.name);
  return {
    SPDXID: prefix + app.name.replaceAll("_", "-"),
    name: app.name,
    versionInfo: app.version,
    filesAnalyzed: false,
    downloadLocation: location,
    sourceInfo: app.path + " SHA256 " + app.hash,
    licenseDeclared: "NOASSERTION",
    licenseConcluded: "NOASSERTION",
    copyrightText: "NOASSERTION",
    externalRefs: [
      {
        referenceCategory: "PACKAGE-MANAGER",
        referenceType: "purl",
        referenceLocator: "pkg:" + packageName + "@" + app.version,
      },
    ],
  };
}

export function rabbitInventory(sbom, pkg, readInside) {
  assert.equal(pkg.name, "rabbitmq-server");
  assert.equal(pkg.versionInfo, version);
  const candidates = sbom.packages.filter(
    (p) =>
      p.SPDXID === pkg.SPDXID ||
      (p.externalRefs ?? []).some(
        (r) =>
          r.referenceType === "purl" &&
          /^pkg:(?:github\/rabbitmq\/rabbitmq-server|generic\/rabbitmq-server)@/.test(
            r.referenceLocator,
          ),
      ),
  );
  assert.equal(candidates.length, 1, "Produit RabbitMQ ambigu");
  assert.equal(candidates[0], pkg);
  const apps = modulesFromFiles(sbom, readInside);
  for (const app of apps) {
    const expected = modulePackage(app);
    const matches = sbom.packages.filter((p) => p.SPDXID === expected.SPDXID);
    if (readInside !== undefined && !matches.length)
      sbom.packages.push(expected);
    else
      assert.deepEqual(
        matches,
        [expected],
        "Module RabbitMQ incohérent " + app.name,
      );
    const edge = {
      spdxElementId: pkg.SPDXID,
      relationshipType: "CONTAINS",
      relatedSpdxElement: expected.SPDXID,
    };
    const edges = sbom.relationships.filter(
      (r) =>
        r.relatedSpdxElement === expected.SPDXID &&
        r.relationshipType === "CONTAINS",
    );
    if (readInside !== undefined && !edges.length)
      sbom.relationships.push(edge);
    else
      assert.deepEqual(
        edges,
        [edge],
        "Rattachement RabbitMQ incohérent " + app.name,
      );
  }
  assert.equal(
    sbom.packages.filter((p) => p.SPDXID?.startsWith(prefix)).length,
    apps.length,
  );
  return sbom;
}
