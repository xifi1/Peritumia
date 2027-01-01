import assert from "node:assert/strict";
import test from "node:test";
import { enrichOffice, checkOfficeInventory } from "./office-inventory.mjs";
import { rabbitFixture } from "./rabbit-inventory.fixture.mjs";

const pg = "a89fd70efbad6a08c7dbed8d4872e3af30170d9e5ca9dc7906523be95b4e692d";
const rabbit =
  "0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280";
const office = "euro-office-documentserver";
const server = "rabbitmq-server";
function read(arch, override = {}) {
  const { readInside } = rabbitFixture();
  const values = {
    "office.tsv": office + "\t9.3.10-0\t" + arch + "\n",
    "pg.sha256": pg,
    "rabbit.sha256": rabbit + "\n",
    ...override,
  };
  return (path) => {
    if (path.startsWith("/opt/rabbitmq/")) return readInside(path);
    assert.ok(path.startsWith("/usr/share/peritumia/"));
    return values[path.split("/").at(-1)];
  };
}
function image() {
  return {
    files: rabbitFixture().files,
    packages: [{ SPDXID: "SPDXRef-Image", name: "test-image" }],
    relationships: [
      {
        spdxElementId: "SPDXRef-DOCUMENT",
        relatedSpdxElement: "SPDXRef-Image",
        relationshipType: "DESCRIBES",
      },
    ],
  };
}
const pkg = (sbom, name) => sbom.packages.find((p) => p.name === name);

for (const arch of ["arm64", "amd64"]) {
  test(
    "Inventaire, empreintes et relecture sans modification sur " + arch,
    () => {
      const sbom = image();
      enrichOffice(sbom, arch, read(arch));
      assert.equal(sbom.packages.length, 4 + 81);
      assert.equal(
        pkg(sbom, office).externalRefs[0].referenceLocator,
        "pkg:deb/ubuntu/euro-office-documentserver@9.3.10-0?arch=" +
          arch +
          "&distro=ubuntu-24.04",
      );
      assert.equal(pkg(sbom, "postgresql").checksums[0].checksumValue, pg);
      assert.equal(pkg(sbom, server).checksums[0].checksumValue, rabbit);
      for (const [component, cpe] of [
        ["postgresql", "postgresql:postgresql:19.0"],
        [server, "broadcom:rabbitmq_server:4.4.2"],
        [server, "rabbitmq:rabbitmq-server:4.4.2"],
      ]) {
        assert.ok(
          pkg(sbom, component).externalRefs.some(
            (r) =>
              r.referenceType === "cpe23Type" &&
              r.referenceLocator === "cpe:2.3:a:" + cpe + ":*:*:*:*:*:*:*",
          ),
        );
      }
      const before = structuredClone(sbom);
      checkOfficeInventory(sbom, arch);
      assert.deepEqual(sbom, before);
      enrichOffice(sbom, arch, read(arch));
      assert.deepEqual(sbom, before);
      assert.throws(() =>
        checkOfficeInventory(sbom, arch === "amd64" ? "arm64" : "amd64"),
      );
    },
  );
}

test("Les identités Syft existantes et les dépendances homonymes sont conservées", () => {
  const sbom = image();
  const existing = {
    SPDXID: "SPDXRef-Existing",
    name: office,
    versionInfo: "9.3.10-0",
    externalRefs: [
      {
        referenceCategory: "SECURITY",
        referenceType: "cpe23Type",
        referenceLocator:
          "cpe:2.3:a:euro-office:euro-office-documentserver:9.3.10-0:*:*:*:*:*:*:*",
      },
    ],
  };
  const unrelated = {
    SPDXID: "SPDXRef-Other",
    name: "postgresql",
    versionInfo: "0.1",
    externalRefs: [
      { referenceType: "purl", referenceLocator: "pkg:npm/postgresql@0.1" },
    ],
  };
  sbom.packages.push(existing, structuredClone(unrelated));
  enrichOffice(sbom, "arm64", read("arm64"));
  assert.equal(sbom.packages.length, 5 + 81);
  assert.equal(pkg(sbom, office), existing);
  assert.equal(existing.externalRefs.length, 2);
  assert.deepEqual(sbom.packages[2], unrelated);
  checkOfficeInventory(sbom, "arm64");
});

test("La détection native Syft de PostgreSQL reste unique avec son lien vers le binaire", () => {
  const sbom = image();
  const binary = {
    SPDXID: "SPDXRef-Package-binary-postgresql-dd9db8d31fcf410b",
    name: "postgresql",
    versionInfo: "19.0",
    licenseDeclared: "NOASSERTION",
    downloadLocation: "NOASSERTION",
    externalRefs: [
      {
        referenceCategory: "SECURITY",
        referenceType: "cpe23Type",
        referenceLocator: "cpe:2.3:a:postgresql:postgresql:19.0:*:*:*:*:*:*:*",
      },
      {
        referenceCategory: "PACKAGE-MANAGER",
        referenceType: "purl",
        referenceLocator: "pkg:generic/postgresql@19.0",
      },
    ],
  };
  sbom.packages.push(binary);
  sbom.relationships.push({
    spdxElementId: binary.SPDXID,
    relationshipType: "OTHER",
    relatedSpdxElement: "SPDXRef-File-postgres",
    comment: "evident-by: /opt/pgsql/bin/postgres",
  });
  const before = structuredClone(sbom.relationships);
  enrichOffice(sbom, "arm64", read("arm64"));
  assert.deepEqual(
    sbom.packages.filter((p) => p.name === "postgresql"),
    [binary],
  );
  assert.deepEqual(sbom.relationships.slice(0, before.length), before);
  assert.equal(binary.licenseDeclared, "PostgreSQL");
  assert.equal(binary.checksums[0].checksumValue, pg);
  assert.equal(binary.externalRefs.length, 2);
  checkOfficeInventory(sbom, "arm64");
});

test("Aucune référence de sécurité préexistante ne disparaît de RabbitMQ", () => {
  const sbom = image();
  const observed = {
    referenceCategory: "SECURITY",
    referenceType: "cpe23Type",
    referenceLocator: "cpe:2.3:a:pivotal_software:rabbitmq:4.4.2:*:*:*:*:*:*:*",
  };
  sbom.packages.push({
    SPDXID: "SPDXRef-Existing-RabbitMQ",
    name: server,
    versionInfo: "4.4.2",
    externalRefs: [structuredClone(observed)],
  });
  enrichOffice(sbom, "amd64", read("amd64"));
  const refs = pkg(sbom, server).externalRefs;
  assert.deepEqual(refs[0], observed);
  assert.equal(refs.filter((r) => r.referenceType === "cpe23Type").length, 3);
  checkOfficeInventory(sbom, "amd64");
});

test("Rejet des preuves ambiguës, absentes ou hors plateforme", () => {
  for (const bad of [
    { "office.tsv": office + "\t9.3.10-0\tamd64" },
    { "office.tsv": office + "\t9.3.10-0\tarm64\nextra" },
    { "pg.sha256": pg + "  archive" },
    { "pg.sha256": undefined },
    { "rabbit.sha256": "0".repeat(64) },
  ]) {
    const sbom = image();
    assert.throws(() => enrichOffice(sbom, "arm64", read("arm64", bad)));
    assert.deepEqual(sbom, image());
  }
  assert.throws(() => enrichOffice(image(), "x64", read("x64")));
});

test("Rejet des altérations à la relecture et des collisions à l’enrichissement", () => {
  for (const modify of [
    (s) => {
      pkg(s, office).versionInfo = "9.3.9-0";
    },
    (s) => {
      pkg(s, server).checksums[0].checksumValue = pg;
    },
    (s) => {
      pkg(s, server).downloadLocation += ".other";
    },
    (s) => {
      pkg(s, "postgresql").externalRefs[0].referenceLocator =
        "pkg:generic/postgresql@16.15";
    },
    (s) => s.packages.push(structuredClone(pkg(s, server))),
    (s) => {
      pkg(s, server).SPDXID = pkg(s, office).SPDXID;
    },
  ]) {
    const sbom = enrichOffice(image(), "arm64", read("arm64"));
    modify(sbom);
    assert.throws(() => checkOfficeInventory(sbom, "arm64"));
    assert.throws(() => enrichOffice(sbom, "arm64", read("arm64")));
  }
  for (const modify of [
    (s) => s.relationships.pop(),
    (s) => s.packages.pop(),
    (s) => pkg(s, server).externalRefs.pop(),
    (s) => delete pkg(s, "postgresql").checksums,
  ]) {
    const sbom = enrichOffice(image(), "arm64", read("arm64"));
    modify(sbom);
    const before = structuredClone(sbom);
    assert.throws(() => checkOfficeInventory(sbom, "arm64"));
    assert.deepEqual(sbom, before);
  }
});
