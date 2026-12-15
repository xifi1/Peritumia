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
  const inventory = JSON.stringify({
    spdxVersion: "SPDX-2.3",
    packages: [
      { name: "node", versionInfo: "24.24.0" },
      { name: "sqlcipher", versionInfo: "4.21.0" },
    ],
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
    put(name + ".spdx.json", inventory);
    put(name + ".grype.json", results);
    const id = "sha256:" + hash(name);
    images[name] = {
      image,
      id,
      packages: 2,
      inventorySha256: hash(inventory),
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
