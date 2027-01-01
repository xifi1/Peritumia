import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { imageFixture } from "../tests/helpers/image-components.mjs";
import { summarize } from "./audit-images.mjs";
import { officeReference } from "./image-sources.mjs";
import { imageVex } from "./image-vex.mjs";
import { packageRelease } from "./release-evidence.mjs";
import { verifyAudit, verifyPackage } from "./verify-release.mjs";

const hash = (data) => createHash("sha256").update(data).digest("hex");
test("Une reconstruction après le test d’installation ne peut pas remplacer l’image qualifiée", () => {
  const previous = process.env.PERITUMIA_TESTED_IMAGE_ID;
  try {
    process.env.PERITUMIA_TESTED_IMAGE_ID = "sha256:" + hash("installation");
    const rebuilt = { dockerId: "sha256:" + hash("maintenance") };
    assert.throws(
      () => packageRelease("peritumia-test-1-2-app:tested", "", null, rebuilt),
      /diffère de celle du test/,
    );
    assert.throws(
      () => packageRelease("peritumia-test-1-2-app:local", "", null, rebuilt),
      /:tested/,
    );
  } finally {
    if (previous === undefined) delete process.env.PERITUMIA_TESTED_IMAGE_ID;
    else process.env.PERITUMIA_TESTED_IMAGE_ID = previous;
  }
});

const now = Date.parse("2026-12-15T10:00:00Z");
const office = officeReference();
const editor = {
  name: "euro-office-documentserver",
  versionInfo: office.match(/:v([\d.]+)@/)[1] + "-0",
};
const application = (versionInfo) => ({
  name: "peritumia",
  versionInfo,
  externalRefs: [
    {
      referenceType: "purl",
      referenceLocator: "pkg:npm/peritumia@" + versionInfo,
    },
  ],
});
function proxyPackages() {
  const prefix = "go.opentelemetry.io/otel/exporters/otlp/";
  return [
    { name: "github.com/caddyserver/caddy/v2", versionInfo: "v2.11.9" },
    { name: prefix + "otlptrace", versionInfo: "v1.48.0" },
    ...["otlplog", "otlpmetric", "otlptrace"].flatMap((kind) =>
      ["grpc", "http"].map((transport) => ({
        name: prefix + kind + "/" + kind + transport,
        versionInfo: kind === "otlplog" ? "v0.24.0" : "v1.48.0",
      })),
    ),
  ];
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-evidence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (file, bytes) => writeFileSync(join(dir, file), bytes);
  const images = {};
  const build = {
    commit: "a".repeat(40),
    version: "1.0.0-rc.1",
    images: [],
    native: {
      sha256: hash("binding"),
      platform: "linux",
      arch: "x64",
      node: "v24.24.0",
      version: "4.22.0",
      sqlite: {
        cabinet: { version: "3.55.0", fts5: 1 },
        legi: { version: "3.54.1", fts5: 1 },
      },
    },
    audit: { eligible: true, images },
  };
  const packages = {
    runtime: [
      application(build.version),
      { name: "node", versionInfo: "24.24.0" },
      { name: "sqlcipher", versionInfo: "4.22.0" },
    ],
    clamav: [{ name: "clamav", versionInfo: "1.5.5" }],
    caddy: proxyPackages(),
    "euro-office": [{ name: "root" }, editor],
  };
  let inventory;
  const base = {};
  for (const name of ["runtime", "clamav", "caddy", "euro-office"]) {
    const image = name + ":local";
    const id = "sha256:" + hash(name);
    const probe =
      name === "euro-office" ? null : imageFixture(name, "amd64", id);
    const report = {
      source: { target: probe?.target ?? { userInput: image } },
      descriptor: {
        name: "grype",
        version: "test",
        db: { status: { valid: true, built: new Date(now).toISOString() } },
        configuration: {
          "only-fixed": false,
          "only-notfixed": false,
          "ignore-wontfix": "",
          "vex-documents": [],
          exclude: [],
        },
      },
      matches: [],
    };
    const results = JSON.stringify(report);
    base[name] = {
      spdxVersion: "SPDX-2.3",
      ...(probe?.sbom ?? { packages: [] }),
    };
    const combined = [...base[name].packages, ...packages[name]];
    const sbom = JSON.stringify({ ...base[name], packages: combined });
    if (name === "runtime") inventory = sbom;
    put(name + ".spdx.json", sbom);
    put(name + ".grype.json", results);
    images[name] = {
      image,
      id,
      ...(probe ? { components: probe.collect() } : {}),
      packages: combined.length,
      inventorySha256: hash(sbom),
      reportSha256: hash(results),
      ...summarize(report, now),
    };
    if (name === "runtime") build.dockerId = id;
    else {
      images[name].reference =
        name === "euro-office" ? office : name + "@" + id;
      build.images.push(images[name].reference);
    }
  }
  const tar = Buffer.from("source originale");
  function save(content = tar) {
    put("audit.json", JSON.stringify(build.audit));
    const file = "peritumia-" + build.version + "-source.tar.gz";
    const data = gzipSync(content);
    const line = hash(data) + "  " + file + "\n";
    put(file, data);
    put(file + ".sha256", line);
    const metadata = JSON.stringify(build);
    put("build.json", metadata);
    put(
      "SHA256SUMS",
      line +
        hash(inventory) +
        "  runtime.spdx.json\n" +
        hash(metadata) +
        "  build.json\n",
    );
  }
  save();
  return {
    dir,
    build,
    put,
    save,
    verifyInventory(name, packages) {
      const original = base[name];
      packages = [
        ...original.packages.filter((p) => p.name !== "libxml2"),
        ...packages,
      ];
      const updated = JSON.stringify({ ...original, packages });
      if (name === "runtime") inventory = updated;
      put(name + ".spdx.json", updated);
      images[name].inventorySha256 = hash(updated);
      images[name].packages = packages.length;
      save();
      verifyAudit(dir, build, now);
    },
    verify: () => verifyPackage(dir, build.commit, build.version, tar),
  };
}

test("Vérifie les empreintes et le contenu Git même si le manifeste a été recalculé", (t) => {
  const { put, save, verify, build } = fixture(t);
  assert.deepEqual(verify(), build);
  put("SHA256SUMS", "");
  assert.throws(verify, /Manifeste/);
  save(Buffer.from("source originale".toUpperCase()));
  assert.throws(verify, /Archive différente/);
});

test("Rattache chaque rapport et l’inventaire distribué à la compilation", (t) => {
  const { dir, build, put, verify } = fixture(t);
  verifyAudit(dir, verify(), now);
  put("euro-office.grype.json", "{}");
  assert.throws(() => verifyAudit(dir, build, now), /Rapport euro-office/);
  put("runtime.spdx.json", "{}");
  assert.throws(verify);
});

test("Rattache le paquet npm de Peritumia à la version livrée malgré des empreintes recalculées", (t) => {
  const { build, verifyInventory } = fixture(t);
  const current = application(build.version);
  const other = application("1.0.0-beta.1");
  const container = { ...current, primaryPackagePurpose: "CONTAINER" };
  const check = (...apps) =>
    verifyInventory("runtime", [
      { name: "node", versionInfo: build.native.node.slice(1) },
      { name: "sqlcipher", versionInfo: build.native.version },
      ...apps,
    ]);
  assert.throws(() => check(), /Peritumia absent/);
  assert.throws(() => check(container), /Peritumia absent/);
  assert.throws(() => check(other), /Version de Peritumia/);
  assert.throws(() => check(current, other), /ambigu/);
  assert.throws(() => check(current, current), /ambigu/);
  for (const externalRefs of [
    undefined,
    other.externalRefs,
    [...current.externalRefs, ...other.externalRefs],
  ]) {
    assert.throws(() => check({ ...current, externalRefs }), /Identifiant npm/);
  }
  check(container, current);
});

test("Revérifie Euro-Office malgré des empreintes et une liste d’images recalculées", (t) => {
  const { dir, build, save, verifyInventory } = fixture(t);
  const root = { name: "root" };
  const older = { ...editor, versionInfo: "9.0.0-0" };
  for (const packages of [
    [root, { name: "other" }],
    [root, older],
    [root, editor, older],
  ]) {
    assert.throws(
      () => verifyInventory("euro-office", packages),
      /Inventaire Euro-Office/,
    );
  }
  verifyInventory("euro-office", [root, editor]);
  const changed = office.replace(/@sha256:.+/, "@sha256:" + "b".repeat(64));
  build.audit.images["euro-office"].reference = changed;
  build.images[build.images.indexOf(office)] = changed;
  save();
  assert.throws(() => verifyAudit(dir, build, now), /Référence Euro-Office/);
  verifyAudit(dir, build, now, "FROM " + changed + "\n");
});

test("Refuse une image ClamAV sans le correctif XML même si les empreintes concordent", (t) => {
  const { verifyInventory } = fixture(t);
  const unpatched = {
    name: "libxml2",
    versionInfo: "2.12.7+dfsg+really2.9.14-2.1+deb13u3",
  };
  const engine = { name: "clamav", versionInfo: "1.5.5" };
  const root = { name: "scanner" };
  const patched = {
    name: "libxml2",
    versionInfo: unpatched.versionInfo + "+peritumia2",
  };
  for (const packages of [
    [root, engine],
    [root, engine, unpatched],
    [
      root,
      engine,
      { ...unpatched, versionInfo: unpatched.versionInfo + "+peritumia1" },
    ],
    [root, engine, patched, unpatched],
  ]) {
    assert.throws(() => verifyInventory("clamav", packages), /libxml2/);
  }
});

test("Vérifie les sept exporteurs OTLP et le retrait de curl même avec des empreintes recalculées", (t) => {
  const { verifyInventory } = fixture(t);
  const verifyProxy = (packages) => verifyInventory("caddy", packages);
  const [caddy, ...exporters] = proxyPackages();
  for (const name of ["curl", "libcurl"]) {
    assert.throws(() => verifyProxy([caddy, ...exporters, { name }]), /curl/);
  }
  for (const item of exporters) {
    const rest = [caddy, ...exporters.filter((p) => p !== item)];
    const older = item.name.includes("otlplog") ? "v0.23.9" : "v1.47.10";
    assert.throws(() => verifyProxy(rest), /Inventaire Caddy/);
    assert.throws(
      () => verifyProxy([...rest, { ...item, versionInfo: older }]),
      /Inventaire Caddy/,
    );
  }
  const [trace, ...rest] = exporters;
  for (const versionInfo of ["v1.48.0-rc.1", "unknown", "1.5.0", "0.99.0"]) {
    assert.throws(
      () => verifyProxy([caddy, ...rest, { ...trace, versionInfo }]),
      /otlptrace/,
    );
  }
  assert.throws(() => verifyProxy([caddy, ...exporters, trace]), /ambigu/);
  verifyProxy([caddy, ...rest, { ...trace, versionInfo: "v1.48.1" }]);
  verifyProxy([caddy, ...rest, { ...trace, versionInfo: "1.49.0" }]);
});

test("Une exclusion Grype bloque l’attestation même avec des empreintes recalculées", (t) => {
  const { dir, build, save, put } = fixture(t);
  const item = build.audit.images["euro-office"];
  const file = "euro-office.grype.json";
  const report = JSON.parse(readFileSync(join(dir, file), "utf8"));
  report.ignoredMatches = [{ vulnerability: { id: "CVE-TEST" } }];
  const raw = JSON.stringify(report);
  put(file, raw);
  item.reportSha256 = hash(raw);
  save();
  assert.throws(
    () => verifyAudit(dir, build, now),
    /incohérente euro-office · suppressed/,
  );
  item.suppressed = 1;
  save();
  assert.throws(() => verifyAudit(dir, build, now), /bloquante/);
});

test("Recalcule les alertes et refuse une base périmée même si le bilan indique un succès", (t) => {
  const { dir, build, save } = fixture(t);
  assert.throws(() => verifyAudit(dir, build, now + 49 * 3600_000), /périmée/);
  build.audit.images.caddy.counts.High++;
  save();
  assert.throws(() => verifyAudit(dir, build, now), /incohérente caddy/);
  build.audit.images.clamav.blocking.push({ id: "TEST" });
  save();
  assert.throws(() => verifyAudit(dir, build, now), /bloquante/);
});

test("Exige le projet OpenVEX attendu et le recalcule même si son empreinte a été modifiée", (t) => {
  const { dir, build, save, put } = fixture(t);
  const read = (file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
  const item = build.audit.images.runtime;
  const sbom = read("runtime.spdx.json");
  const report = read("runtime.grype.json");
  const pkg = sbom.packages.find((p) => p.name === "perl-base");
  report.matches.push({
    vulnerability: {
      id: "CVE-2026-151128",
      severity: "High",
      fix: { state: "not-fixed", versions: [] },
    },
    artifact: {
      name: pkg.name,
      version: pkg.versionInfo,
      purl: pkg.externalRefs[0].referenceLocator,
    },
  });
  const raw = JSON.stringify(report);
  put("runtime.grype.json", raw);
  Object.assign(item, summarize(report, now), { reportSha256: hash(raw) });
  const draft = imageVex("runtime", item.id, sbom, report, item.components);
  const file = "runtime.openvex.json";
  const verify = () => {
    item.vexSha256 = hash(JSON.stringify(draft));
    save();
    verifyAudit(dir, build, now);
  };
  assert.throws(verify, /runtime\.openvex\.json/);
  put(file, JSON.stringify(draft));
  verify();
  assert.equal(item.counts.High, 1);
  draft.statements[0].status = "fixed";
  assert.throws(verify, /Empreinte OpenVEX/);
  put(file, JSON.stringify(draft));
  assert.throws(verify, /Projet OpenVEX incohérent/);
});

test("Vérifie les deux moteurs, le relevé des composants et les projets VEX supplémentaires", (t) => {
  const { dir, build, save, put } = fixture(t);
  const verify = () => {
    save();
    verifyAudit(dir, build, now);
  };
  const { cabinet, legi } = build.native.sqlite;
  cabinet.version = "3.54.1";
  assert.throws(verify, /SQLite du cabinet/);
  cabinet.version = "3.55.0";
  legi.fts5 = 0;
  assert.throws(verify, /FTS5/);
  legi.fts5 = 1;
  const proxy = build.audit.images.caddy;
  const proof = proxy.components;
  delete proxy.components;
  assert.throws(verify, /Preuves/);
  proxy.components = proof;
  verify();
  put("extra.openvex.json", "{}");
  assert.throws(verify, /OpenVEX inattendus/);
});
