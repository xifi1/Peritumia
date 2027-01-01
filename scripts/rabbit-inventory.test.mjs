import assert from "node:assert/strict";
import test from "node:test";
import { rabbitInventory } from "./rabbit-inventory.mjs";
import { rabbitFixture } from "./rabbit-inventory.fixture.mjs";

function setup() {
  const { files, readInside } = rabbitFixture();
  const server = {
    name: "rabbitmq-server",
    versionInfo: "4.4.2",
    SPDXID: "SPDXRef-Peritumia-RabbitMQ",
    externalRefs: [
      {
        referenceType: "purl",
        referenceLocator: "pkg:generic/rabbitmq-server@4.4.2",
      },
    ],
  };
  const sbom = { packages: [server], relationships: [], files };
  return { sbom, server, readInside };
}

test("Un seul produit RabbitMQ contient les 81 modules, reliés au fichier .app exact", () => {
  const { sbom, server, readInside } = setup();
  rabbitInventory(sbom, server, readInside);
  assert.equal(sbom.packages.length, 82);
  assert.equal(sbom.relationships.length, 81);
  assert.equal(
    sbom.packages.filter((p) => p.name === "rabbitmq-server").length,
    1,
  );
  const external = sbom.packages.filter((p) =>
    p.externalRefs[0].referenceLocator.startsWith("pkg:hex/"),
  );
  assert.equal(external.length, 28);
  assert.equal(
    external.find((p) => p.name === "syslog").externalRefs[0].referenceLocator,
    "pkg:hex/syslog_app@4.0.0",
  );
  assert.equal(
    sbom.packages.find((p) => p.name === "osiris").versionInfo,
    "1.13.0",
  );
  const original = structuredClone(sbom);
  rabbitInventory(sbom, server, readInside);
  rabbitInventory(sbom, server);
  assert.deepEqual(sbom, original);
});

test("Le manifeste, la licence, le serveur, la signature des modules et l’archive sont contrôlés", () => {
  for (const suffix of [
    "rabbit.app",
    "LICENSE-MPL-2.0",
    "rabbitmq-server",
    "applications.tsv",
    "archive.sha256",
    "rabbit.beam",
  ]) {
    const { sbom, server, readInside } = setup();
    const file = sbom.files.find((f) => f.fileName.endsWith("/" + suffix));
    file.checksums[0].checksumValue = "0".repeat(64);
    assert.throws(() => rabbitInventory(sbom, server, readInside));
  }
  for (const name of ["archive.sha256", "applications.tsv"]) {
    const { sbom, server, readInside } = setup();
    assert.throws(() =>
      rabbitInventory(sbom, server, (path) =>
        path.endsWith(name) ? "" : readInside(path),
      ),
    );
  }
});

test("Refuse une seconde identité, une collision, une attache modifiée ou l’omission d’un module", () => {
  for (const modify of [
    (s) =>
      s.packages.push({
        SPDXID: "SPDXRef-Other",
        name: "rabbitmq",
        externalRefs: [
          {
            referenceType: "purl",
            referenceLocator: "pkg:github/rabbitmq/rabbitmq-server@4.4.2",
          },
        ],
      }),
    (s) => s.packages.push({ ...s.packages.at(-1) }),
    (s) => s.packages.pop(),
    (s) => s.files.pop(),
    (s) => s.files.push({ ...s.files.at(-1) }),
    (s) => (s.relationships[0].spdxElementId = "SPDXRef-Unknown"),
    (s) => s.relationships.pop(),
    (s) => (s.packages[1].versionInfo = "0.0"),
    (s) =>
      (s.packages[1].externalRefs[0].referenceLocator =
        "pkg:generic/other@4.4.2"),
  ]) {
    const { sbom, server, readInside } = setup();
    rabbitInventory(sbom, server, readInside);
    modify(sbom);
    assert.throws(() => rabbitInventory(sbom, server));
  }
});
