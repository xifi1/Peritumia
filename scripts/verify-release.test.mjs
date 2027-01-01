import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { imageFixture } from "../tests/helpers/image-components.mjs";
import { collectOfficeSources, summarize } from "./audit-images.mjs";
import { officeFixture } from "./office-inventory.fixture.mjs";
import { officeReference } from "./image-sources.mjs";
import { imageVex } from "./image-vex.mjs";
import { checkDatabaseEngines, packageRelease } from "./release-evidence.mjs";
import {
  verifyAudit as verifyRevisionAudit,
  verifyPackage,
} from "./verify-release.mjs";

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
// The historical fixtures predate the change of distribution. Always
// supply their original single-stage recipe, even from a Wolfi checkout.
const legacyOffice = "FROM " + office + "\n";
const verifyAudit = (dir, build, time, source = legacyOffice, options) =>
  verifyRevisionAudit(dir, build, time, source, options);
const editorVersion = office.match(/:v([\d.]+)@/)[1] + "-0";
const editorPackage = (arch) => ({
  name: "euro-office-documentserver",
  versionInfo: editorVersion,
  externalRefs: [
    {
      referenceType: "purl",
      referenceLocator: `pkg:deb/ubuntu/euro-office-documentserver@${editorVersion}?arch=${arch}&distro=ubuntu-24.04`,
    },
  ],
});
const editor = editorPackage("amd64");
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

function fixture(t, arch = "amd64") {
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
      legiBindingSha256: hash("binding"),
      fts5PatchSha256: hash(
        readFileSync("third-party/patches/sqlite-fts5.patch"),
      ),
      platform: "linux",
      arch: arch === "amd64" ? "x64" : "arm64",
      node: "v24.24.0",
      version: "4.22.0",
      openssl: { node: "3.5.10", cabinet: "OpenSSL 3.5.10" },
      sqlite: {
        node: "3.54.1",
        cabinet: { version: "3.55.0", fts5: 1 },
        legi: { version: "3.55.0", fts5: 1 },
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
    "euro-office": [editorPackage(arch)],
  };
  let inventory;
  const base = {};
  for (const name of ["runtime", "clamav", "caddy", "euro-office"]) {
    const image = name + ":local";
    const id = "sha256:" + hash(name);
    const probe = imageFixture(name, arch, id);
    if (name === "euro-office")
      probe.sbom.packages = probe.sbom.packages.filter(
        (pkg) => pkg.SPDXID === "SPDXRef-Root",
      );
    const report = {
      source: { target: probe.target },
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
      ...probe.sbom,
    };
    const combined = [...base[name].packages, ...packages[name]];
    const sbom = JSON.stringify({ ...base[name], packages: combined });
    if (name === "runtime") inventory = sbom;
    put(name + ".spdx.json", sbom);
    put(name + ".grype.json", results);
    images[name] = {
      image,
      id,
      ...(name === "euro-office" ? {} : { components: probe.collect() }),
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

test("Euro-Office doit correspondre à la plateforme du cabinet et au manifeste OCI analysé", (t) => {
  for (const arch of ["amd64", "arm64"]) {
    const { dir, build, save, put, verifyInventory } = fixture(t, arch);
    const other = arch === "amd64" ? "arm64" : "amd64";
    const verify = () => verifyAudit(dir, build, now);
    verify();
    assert.throws(
      () => verifyInventory("euro-office", [editorPackage(other)]),
      /Architecture du paquet Euro-Office/,
    );
    verifyInventory("euro-office", [editorPackage(arch)]);
    const item = build.audit.images["euro-office"];
    const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"));
    const change = (file, field, edit) => {
      const value = read(file);
      edit(value);
      const bytes = JSON.stringify(value);
      put(file, bytes);
      item[field] = hash(bytes);
      save();
    };
    const changeRoot = (from, to) =>
      change("euro-office.spdx.json", "inventorySha256", (sbom) => {
        const root = sbom.packages.find((pkg) => pkg.SPDXID === "SPDXRef-Root");
        const ref = root.externalRefs[0];
        ref.referenceLocator = ref.referenceLocator.replace(
          "arch=" + from,
          "arch=" + to,
        );
      });
    changeRoot(arch, other);
    assert.throws(verify, /Architecture OCI incohérente/);
    changeRoot(other, arch);
    verify();
    change("euro-office.grype.json", "reportSha256", (report) => {
      report.source.target.manifestDigest = "sha256:" + hash("autre image");
    });
    assert.throws(verify, /Manifeste Grype/);
  }
});

test("La recette Euro-Office Wolfi impose toutes les preuves à la relecture", (t) => {
  const source = readFileSync("deploy/images/euro-office/Dockerfile", "utf8");
  for (const arch of ["amd64", "arm64"]) {
    const { dir, build, save, put } = fixture(t, arch);
    const item = build.audit.images["euro-office"];
    const read = (file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
    const inventory = "euro-office.spdx.json";
    const results = "euro-office.grype.json";
    const report = read(results);
    const root = read(inventory).packages.find(
      (pkg) => pkg.SPDXID === "SPDXRef-Root",
    );
    const { sbom, readInside } = officeFixture(arch, root);
    sbom.spdxVersion = "SPDX-2.3";
    const sources = collectOfficeSources(sbom, arch, readInside);
    report.distro = { name: "wolfi" };
    const verify = () => verifyRevisionAudit(dir, build, now, source);
    // The pinned upstream did not change. The new recipe must still reject
    // the older inventory that only contains a Debian editor record.
    assert.throws(verify, /Distribution Grype/);
    function replace(s, metadata, analysis = report) {
      const data = JSON.stringify(s);
      const findings = JSON.stringify(analysis);
      put(inventory, data);
      put(results, findings);
      item.inventorySha256 = hash(data);
      item.reportSha256 = hash(findings);
      item.packages = s.packages.length;
      if (metadata === undefined) delete item.sources;
      else item.sources = metadata;
      save();
    }
    replace(sbom, sources);
    verify();
    assert.throws(() => verifyRevisionAudit(dir, build, now, legacyOffice));
    replace(sbom, undefined);
    assert.throws(verify, /Manifeste Wolfi/);
    replace(sbom, sources, { ...report, distro: { name: "ubuntu" } });
    assert.throws(verify, /Distribution Grype/);
    replace(sbom, { ...sources, packages: sources.packages + 1 });
    assert.throws(verify, /Sources Euro-Office/);
    for (const file of [
      "opt/pgsql/bin/postgres",
      "opt/rabbitmq/applications.tsv",
      "usr/share/peritumia/office.tsv",
    ]) {
      const modified = structuredClone(sbom);
      modified.files = modified.files.filter((f) => f.fileName !== file);
      replace(modified, sources);
      assert.throws(verify, file);
    }
    for (const name of [
      "postgresql",
      "rabbitmq-server",
      "euro-office-documentserver",
      "erlang-29",
    ]) {
      const modified = structuredClone(sbom);
      modified.packages = modified.packages.filter((p) => p.name !== name);
      replace(modified, sources);
      assert.throws(verify, name);
    }
  }
});

test("Une image valide de l’autre plateforme bloque la livraison des quatre services", (t) => {
  const other = fixture(t, "arm64");
  for (const name of ["runtime", "clamav", "caddy", "euro-office"]) {
    const { dir, build, save, put } = fixture(t, "amd64");
    for (const suffix of [".spdx.json", ".grype.json"]) {
      const file = name + suffix;
      put(file, readFileSync(join(other.dir, file)));
    }
    build.audit.images[name] = other.build.audit.images[name];
    save();
    assert.throws(() => verifyAudit(dir, build, now), /Architecture/);
  }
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

test("L’archive et l’attestation exigent zéro détection même si le bilan annonce un succès", (t) => {
  const previous = process.env.PERITUMIA_TESTED_IMAGE_ID;
  t.after(() => {
    if (previous === undefined) delete process.env.PERITUMIA_TESTED_IMAGE_ID;
    else process.env.PERITUMIA_TESTED_IMAGE_ID = previous;
  });
  for (const name of ["runtime", "clamav", "caddy", "euro-office"]) {
    const { dir, build, save, put } = fixture(t);
    const item = build.audit.images[name];
    const file = name + ".grype.json";
    const report = JSON.parse(readFileSync(join(dir, file), "utf8"));
    report.matches.push({
      artifact: { name: "test", version: "1.0" },
      vulnerability: {
        id: "CVE-TEST",
        severity: "Negligible",
        fix: { state: "wont-fix", versions: [] },
      },
    });
    const raw = JSON.stringify(report);
    put(file, raw);
    item.reportSha256 = hash(raw);
    save();
    const verify = () => verifyAudit(dir, build, now);
    assert.throws(verify, /incohérente .* · counts/);
    Object.assign(item, summarize(report, now));
    save();
    assert.throws(verify, /bloquante/);
    process.env.PERITUMIA_TESTED_IMAGE_ID = build.dockerId;
    const prepare = () =>
      packageRelease(
        "peritumia-test-1-2-app:tested",
        "",
        null,
        build,
        build.audit,
      );
    assert.throws(prepare, /bloquante/);
    // Older reports could have non-zero counters with an empty blocking list.
    item.blocking = [];
    save();
    assert.throws(verify, /incohérente .* · blocking/);
    assert.throws(prepare, /bloquante/);
  }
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

test("Les images historiques ne remplacent pas les nouvelles images minimales et corrigées", (t) => {
  const { dir, build } = fixture(t);
  assert.throws(
    () => verifyAudit(dir, build, now, undefined, { minimal: true }),
    /Image non minimale/,
  );
  assert.throws(
    () => verifyAudit(dir, build, now, undefined, { curlBackport: true }),
    /libcurl/,
  );
  assert.throws(
    () => verifyAudit(dir, build, now, undefined, { scratch: true }),
    /Caddy non minimale/,
  );
});

test("Recalcule les alertes et refuse une base périmée même si le bilan indique un succès", (t) => {
  const { dir, build, save } = fixture(t);
  assert.throws(() => verifyAudit(dir, build, now + 49 * 3600_000), /périmée/);
  build.audit.images.caddy.counts.High++;
  save();
  assert.throws(() => verifyAudit(dir, build, now), /incohérente caddy/);
  build.audit.images.caddy.counts.High--;
  build.audit.images.clamav.blocking.push({ id: "TEST" });
  save();
  assert.throws(
    () => verifyAudit(dir, build, now),
    /incohérente clamav · blocking/,
  );
});

test("Vérifie le projet OpenVEX et maintient le blocage même si le projet est conforme", (t) => {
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
  assert.throws(verify, /bloquante/);
  assert.equal(item.counts.High, 1);
  draft.statements[0].status = "fixed";
  assert.throws(verify, /Empreinte OpenVEX/);
  put(file, JSON.stringify(draft));
  assert.throws(verify, /Projet OpenVEX incohérent/);
});

test("Accepte les preuves SQLite historiques de la RC4 uniquement pour la RC4", () => {
  const previous = {
    version: "4.22.0",
    sqlite: {
      cabinet: { version: "3.55.0", fts5: 1 },
      legi: { version: "3.54.1", fts5: 1 },
    },
  };
  checkDatabaseEngines(previous, "0.1.0-rc.4");
  assert.throws(
    () => checkDatabaseEngines(previous, "0.1.0-rc.5"),
    /SQLite de LEGI/,
  );
  previous.sqlite.legi.fts5 = 0;
  assert.throws(() => checkDatabaseEngines(previous, "0.1.0-rc.4"), /FTS5/);
});

test("Refuse de confondre le pilote LEGI, le moteur de Node et le module r2", (t) => {
  const { dir, build, save } = fixture(t);
  const verify = () => {
    save();
    verifyAudit(dir, build, now);
  };
  const { native } = build;
  native.legiBindingSha256 = hash("autre pilote");
  assert.throws(verify, /Module LEGI/);
  native.legiBindingSha256 = native.sha256;
  native.sqlite.legi.version = native.sqlite.node;
  assert.throws(verify, /SQLite de LEGI/);
  native.sqlite.legi.version = native.sqlite.cabinet.version;
  native.sqlite.node = "";
  assert.throws(verify, /SQLite de Node/);
  native.sqlite.node = "3.54.1";
  native.fts5PatchSha256 = hash("autre correctif");
  assert.throws(verify, /correctifs FTS5/);
});

test("Vérifie les deux moteurs, le relevé des composants et les projets VEX supplémentaires", (t) => {
  const { dir, build, save, put } = fixture(t);
  const verify = () => {
    save();
    verifyAudit(dir, build, now);
  };
  const { cabinet, legi } = build.native.sqlite;
  const openssl = build.native.openssl;
  delete build.native.openssl;
  assert.throws(verify, /OpenSSL de Node/);
  build.native.openssl = { node: openssl.node };
  assert.throws(verify, /OpenSSL du cabinet/);
  build.native.openssl = openssl;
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
