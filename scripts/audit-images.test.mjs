import test from "node:test";
import assert from "node:assert/strict";
import {
  checkCaddy,
  checkEuroOffice,
  collectOfficeSources,
  checkFilters,
  checkScannerCurl,
  eligible,
  includeClamAV,
  markdown,
  summarize,
} from "./audit-images.mjs";
import { zeroFindings } from "./image-policy.mjs";
import { officeFixture } from "./office-inventory.fixture.mjs";
import { officeSources } from "./office-inventory.mjs";

const now = Date.parse("2026-12-12T12:00:00Z");
const database = "2026-12-12T06:00:00Z";
const names = ["runtime", "clamav", "caddy", "euro-office"];

for (const arch of ["amd64", "arm64"]) {
  test(
    "Euro-Office Wolfi relie les paquets aux fichiers de l’image " + arch,
    () => {
      const { sbom, readInside } = officeFixture(arch);
      const proof = collectOfficeSources(sbom, arch, readInside);
      assert.equal(proof.packages, 5);
      assert.equal(proof.postgresql.files, 11);
      const before = structuredClone(sbom);
      assert.deepEqual(officeSources(sbom, arch, proof.wolfiManifest), proof);
      assert.deepEqual(sbom, before);
      assert.throws(() =>
        officeSources(sbom, arch, proof.wolfiManifest + "\n"),
      );
      for (const path of [
        "usr/lib/apk/db/installed",
        "usr/share/peritumia/office.list",
        "usr/share/peritumia/office.md5sums",
        "usr/share/peritumia/office.tsv",
        "usr/share/peritumia/wolfi.tsv",
        "usr/share/peritumia/rabbit.sha256",
        "usr/share/peritumia/pg.sha256",
        "opt/pgsql/bin/postgres",
        "opt/rabbitmq/plugins/rabbit-4.4.2/ebin/rabbit.beam",
        "var/www/euro-office/documentserver/server/DocService/docservice",
        "var/www/euro-office/documentserver/server/FileConverter/converter",
      ]) {
        const damaged = structuredClone(sbom);
        damaged.files = damaged.files.filter((f) => f.fileName !== path);
        assert.throws(
          () => officeSources(damaged, arch, proof.wolfiManifest),
          path,
        );
      }
    },
  );
}

test("Euro-Office ne remplace ni les preuves du binaire ni les APK manquants", () => {
  for (const modify of [
    (s) => s.packages.splice(0, 1),
    (s) => s.packages.pop(),
    (s) => s.packages.push(structuredClone(s.packages.at(-1))),
    (s) =>
      s.packages.push({
        externalRefs: [
          { referenceType: "purl", referenceLocator: "pkg:deb/ubuntu/autre@1" },
        ],
      }),
    (s) => {
      const ref = s.packages.at(-1).externalRefs[0];
      ref.referenceLocator = ref.referenceLocator.replace("x86_64", "aarch64");
    },
    (s) => {
      const ref = s.packages.at(-1).externalRefs[0];
      ref.referenceLocator = ref.referenceLocator.replace("gcc", "other");
    },
  ]) {
    const { sbom, readInside } = officeFixture("amd64");
    modify(sbom);
    assert.throws(() => collectOfficeSources(sbom, "amd64", readInside));
  }
});
test("FreshClam exige exactement le rétroportage libcurl vérifié", () => {
  const pkg = { name: "libcurl4t64", versionInfo: "8.24.0-1~deb13+peritumia1" };
  const old = { ...pkg, versionInfo: "8.14.1-2+deb13u7" };
  checkScannerCurl({ packages: [pkg] });
  for (const packages of [[], [old], [old, pkg], [pkg, pkg]])
    assert.throws(() => checkScannerCurl({ packages }), /libcurl/);
});

test("Le contrôle du proxy exige Caddy et refuse les paquets curl et libcurl", () => {
  const caddy = { name: "github.com/caddyserver/caddy/v2" };
  assert.throws(() => checkCaddy({ packages: [] }), /module principal/);
  for (const name of ["curl", "libcurl"]) {
    assert.throws(
      () => checkCaddy({ packages: [caddy, { name }] }),
      new RegExp("paquet indésirable " + name),
    );
  }
});

test("Refus des règles locales qui masqueraient une alerte avant le calcul du seuil", () => {
  const config = "ignore: []\nexclude: []\nvex-documents: []";
  checkFilters(config);
  for (const field of ["ignore", "exclude", "vex-documents"]) {
    assert.throws(() =>
      checkFilters(config.replace(field + ": []", field + ":\n  - custom")),
    );
  }
  assert.throws(() => checkFilters(""));
});
function report(...pairs) {
  return {
    descriptor: {
      name: "grype",
      version: "test",
      db: { status: { valid: true, built: database } },
      configuration: {
        "only-fixed": false,
        "only-notfixed": false,
        "ignore-wontfix": "",
        "vex-documents": [],
        exclude: [],
      },
    },
    matches: pairs.map(([severity, state], i) => ({
      vulnerability: {
        id: "CVE-TEST-" + i,
        severity,
        fix: { state, versions: state === "fixed" ? ["2.0"] : [] },
      },
      artifact: { name: "pkg-" + i, version: "1.0" },
    })),
  };
}
const clean = () =>
  Object.fromEntries(names.map((n) => [n, summarize(report(), now)]));

test("Chaque image bloque la livraison dès la première détection, avec ou sans correctif", () => {
  const images = clean();
  assert.equal(eligible(images), true);
  assert.match(markdown({ images, eligible: true }), /contrôle réussi/);
  for (const name of names) {
    for (const severity of [
      "Critical",
      "High",
      "Medium",
      "Low",
      "Negligible",
      "Unknown",
    ]) {
      for (const state of ["fixed", "wont-fix", "not-fixed", "unknown", ""]) {
        const item = summarize(report([severity, state]), now);
        const changed = { ...images, [name]: item };
        assert.equal(zeroFindings(item), false);
        assert.equal(eligible(changed), false);
        assert.deepEqual(item.blocking, [
          {
            id: "CVE-TEST-0",
            severity,
            package: "pkg-0",
            installed: "1.0",
            fixState: state,
            fixedIn: state === "fixed" ? ["2.0"] : [],
          },
        ]);
        assert.match(
          markdown({ images: changed, eligible: true }),
          /publication bloquée/,
        );
      }
    }
  }
});

test("Le bilan conserve chaque détection et distingue les corrections disponibles", () => {
  const images = clean();
  images.clamav = summarize(
    report(
      ["High", "wont-fix"],
      ["Critical", "not-fixed"],
      ["High", "unknown"],
      ["Unknown", ""],
      ["Medium", "fixed"],
      ["Low", "fixed"],
      ["Negligible", "not-fixed"],
    ),
    now,
  );
  assert.deepEqual(images.clamav.fixes, {
    available: 2,
    unavailable: 3,
    unknown: 2,
  });
  assert.equal(eligible(images), false);
  assert.ok(
    markdown({ images, eligible: false }).includes(
      "| clamav | 1 | 2 | 1 | 1 | 1 | 1 | 2 | 3 | 2 | 7 | 0 |",
    ),
  );
});

test("Une correspondance ignorée bloque aussi la publication Docker Hub", () => {
  for (const name of names) {
    const images = clean();
    const raw = report();
    raw.ignoredMatches = [];
    images[name] = summarize(raw, now);
    assert.equal(zeroFindings(images[name]), true);
    assert.equal(eligible(images), true);
    raw.ignoredMatches = report(["Low", "not-fixed"]).matches;
    images[name] = summarize(raw, now);
    assert.equal(images[name].suppressed, 1);
    assert.equal(zeroFindings(images[name]), false);
    assert.equal(eligible(images), false);
    const summary = markdown({ images, eligible: eligible(images) });
    assert.match(summary, /publication bloquée/);
    assert.ok(
      summary.includes(
        `| ${name} | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |`,
      ),
    );
    delete images[name].suppressed;
    assert.equal(eligible(images), false);
  }
  for (const ignoredMatches of [null, "", { length: 0 }]) {
    assert.throws(
      () => summarize({ ...report(), ignoredMatches }, now),
      /ignoredMatches/,
    );
  }
});

test("Les bilans incomplets ou conformes à l’ancien seuil ne valent jamais zéro", () => {
  const images = clean();
  const { counts, fixes } = images.runtime;
  for (const field of Object.keys(images.runtime)) {
    const item = { ...images.runtime };
    delete item[field];
    assert.equal(zeroFindings(item), false, field);
  }
  for (const patch of [
    { counts: {} },
    { counts: { ...counts, Unknown: 1 } },
    { counts: { ...counts, Low: "0" } },
    { counts: { ...counts, Other: 1 } },
    { fixes: {} },
    { fixes: { ...fixes, unavailable: 1 } },
    { blocking: { length: 0 } },
    { blocking: [{ id: "CVE-TEST" }] },
    { database: "invalide" },
    { grype: "" },
  ]) {
    const item = { ...images.runtime, ...patch };
    assert.equal(zeroFindings(item), false);
    assert.equal(eligible({ ...images, runtime: item }), false);
  }
  assert.equal(eligible(undefined), false);
  assert.equal(eligible({ ...images, unexpected: images.runtime }), false);
});

test("Un contrôle absent ou utilisant une autre base ou version de Grype interdit la livraison", () => {
  for (const name of names) {
    const images = clean();
    images[name].grype = "autre";
    assert.equal(eligible(images), false);
    images[name].grype = "test";
    images[name].database = "2026-12-11T08:00:00Z";
    assert.equal(eligible(images), false);
    delete images[name];
    assert.equal(eligible(images), false);
    assert.match(markdown({ images, eligible: false }), /Échec du contrôle/);
  }
});

test("Une base non valide, trop ancienne ou des résultats filtrés sont refusés", () => {
  for (const override of [
    { "only-fixed": true },
    { "only-notfixed": true },
    { "ignore-wontfix": "wont-fix" },
    { "vex-documents": ["exemption"] },
    { exclude: ["test"] },
  ]) {
    const result = report();
    Object.assign(result.descriptor.configuration, override);
    assert.throws(() => summarize(result, now));
  }
  assert.throws(() => summarize(report(), now + 48 * 3600_000));
  assert.throws(() => summarize(report(), now - 24 * 3600_000));
  const result = report();
  result.descriptor.db.status.valid = false;
  assert.throws(() => summarize(result, now));
  assert.throws(() => summarize(report(["High", "invalid"]), now));
  assert.throws(() => summarize(report(["Urgent", "fixed"]), now));
  assert.throws(() => summarize({ ...report(), matches: null }, now));
});

test("Euro-Office exige le paquet unique de la version et de l’image épinglées", () => {
  const ref =
    "ghcr.io/euro-office/documentserver:v9.12.34@sha256:" + "a".repeat(64);
  const source = "FROM " + ref + "\n";
  const purl = "pkg:deb/ubuntu/euro-office-documentserver@9.12.34-0";
  const packageRef = (query) => ({
    referenceType: "purl",
    referenceLocator: purl + "?" + query,
  });
  const editor = {
    name: "euro-office-documentserver",
    versionInfo: "9.12.34-0",
    externalRefs: [packageRef("arch=amd64&distro=ubuntu-24.04")],
  };
  const check = (packages, reference = ref) =>
    checkEuroOffice({ packages }, reference, source);
  assert.equal(check([{ name: "other" }, editor]), "amd64");
  assert.equal(
    check([
      {
        ...editor,
        externalRefs: [packageRef("distro=ubuntu-24.04&arch=arm64")],
      },
    ]),
    "arm64",
  );
  for (const externalRefs of [
    undefined,
    [],
    [packageRef("arch=arm64"), packageRef("arch=amd64")],
    [packageRef("arch=x86_64")],
    [packageRef("distro=ubuntu-24.04")],
    [packageRef("arch=amd64&arch=amd64")],
    [packageRef("arch=amd64&arch=arm64")],
    [{ referenceType: "purl", referenceLocator: purl + "~rc1?arch=amd64" }],
  ])
    assert.throws(
      () => check([{ ...editor, externalRefs }]),
      /PURL Euro-Office|Architecture du paquet Euro-Office/,
    );
  for (const packages of [
    [],
    [{ name: editor.name + "-other" }],
    [editor, editor],
    [editor, { ...editor, versionInfo: "9.12.33-0" }],
  ]) {
    assert.throws(() => check(packages), /absent ou ambigu/);
  }
  for (const versionInfo of [
    undefined,
    "9.12.3-0",
    "9.12.340-0",
    "9.12.34",
    "9.12.34-1",
    "9.12.34-0~rc1",
  ]) {
    assert.throws(
      () => check([{ ...editor, versionInfo }]),
      /version attendue/,
    );
  }
  assert.throws(
    () => check([editor], ref.slice(0, -1) + "b"),
    /Référence Euro-Office/,
  );
  assert.throws(() =>
    checkEuroOffice({ packages: [editor] }, ref, source + source),
  );
});

test("La version réelle de ClamAV complète le SPDX et doit correspondre à l’image épinglée", () => {
  const sbom = {
    packages: [],
    relationships: [
      { relationshipType: "DESCRIBES", relatedSpdxElement: "root" },
    ],
  };
  const reference = "clamav/clamav:1.5.5-debian@sha256:" + "a".repeat(64);
  assert.throws(() => includeClamAV(sbom, reference, "ClamAV 1.5.4"));
  assert.throws(() => includeClamAV(sbom, reference, ""));
  includeClamAV(sbom, reference, "ClamAV 1.5.5/1234/Date");
  includeClamAV(sbom, reference, "ClamAV 1.5.5");
  assert.equal(sbom.packages.length, 1);
  assert.equal(sbom.packages[0].versionInfo, "1.5.5");
  assert.equal(
    sbom.relationships[1].relatedSpdxElement,
    sbom.packages[0].SPDXID,
  );
});
