import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { summarize } from "./audit-images.mjs";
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
      version: "4.21.0",
    },
    audit: { eligible: true, images },
  };
  const runtimePackages = [
    { name: "node", versionInfo: "24.24.0" },
    { name: "sqlcipher", versionInfo: "4.21.0" },
  ];
  const inventory = JSON.stringify({
    spdxVersion: "SPDX-2.3",
    packages: runtimePackages,
  });
  for (const name of ["runtime", "clamav", "caddy", "euro-office"]) {
    const image = name + ":local";
    const report = {
      source: { target: { userInput: image } },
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
    const packages =
      name === "clamav"
        ? [
            { name: "clamav", versionInfo: "1.5.5" },
            {
              name: "libxml2",
              versionInfo: "2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia1",
            },
          ]
        : name === "caddy"
          ? proxyPackages()
          : runtimePackages;
    const sbom = JSON.stringify({ spdxVersion: "SPDX-2.3", packages });
    put(name + ".spdx.json", sbom);
    put(name + ".grype.json", results);
    const id = "sha256:" + hash(name);
    images[name] = {
      image,
      id,
      packages: packages.length,
      inventorySha256: hash(sbom),
      reportSha256: hash(results),
      ...summarize(report, now),
    };
    if (name === "runtime") build.dockerId = id;
    else {
      images[name].reference = name + "@" + id;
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
      const inventory = JSON.stringify({ spdxVersion: "SPDX-2.3", packages });
      put(name + ".spdx.json", inventory);
      images[name].inventorySha256 = hash(inventory);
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
    versionInfo: unpatched.versionInfo + "+peritumia1",
  };
  for (const packages of [
    [root, engine],
    [root, engine, unpatched],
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
