import { createHash } from "node:crypto";
import { postgresFixture } from "./pg-files.fixture.mjs";
import { rabbitFixture } from "./rabbit-inventory.fixture.mjs";

const digest = (text) => createHash("sha256").update(text).digest("hex");

export function officeFixture(
  arch,
  root = { SPDXID: "SPDXRef-Image", name: "editor" },
) {
  const sbom = postgresFixture();
  const rabbit = rabbitFixture();
  sbom.files.push(...rabbit.files);
  sbom.packages.push(root);
  sbom.relationships.push({
    spdxElementId: "SPDXRef-DOCUMENT",
    relationshipType: "DESCRIBES",
    relatedSpdxElement: root.SPDXID,
  });
  const cpu = arch === "amd64" ? "x86_64" : "aarch64";
  const rows = [];
  for (const [name, versionInfo, origin = name] of [
    ["wolfi-baselayout", "20230201-r31"],
    ["erlang-29", "29.2.1-r0"],
    ["valkey-9.2", "9.2.2-r1"],
    ["nginx-mainline", "1.31.11-r0"],
    ["libstdc++", "16.2.0-r6", "gcc"],
  ]) {
    const url =
      "pkg:apk/wolfi/" +
      encodeURIComponent(name) +
      "@" +
      versionInfo +
      "?arch=" +
      cpu +
      "&distro=wolfi-20230201" +
      (origin !== name ? "&upstream=" + origin : "");
    sbom.packages.push({
      name,
      versionInfo,
      SPDXID: "SPDXRef-APK-" + rows.length,
      externalRefs: [
        {
          referenceType: "purl",
          referenceLocator: url,
          referenceCategory: "PACKAGE-MANAGER",
        },
      ],
    });
    rows.push([name, versionInfo, origin, "a".repeat(40), "MIT"].join("\t"));
  }
  const paths = {
    "/usr/share/peritumia/office.tsv":
      "euro-office-documentserver\t9.3.10-0\t" + arch + "\n",
    "/usr/share/peritumia/pg.sha256":
      "a89fd70efbad6a08c7dbed8d4872e3af30170d9e5ca9dc7906523be95b4e692d\n",
    "/usr/share/peritumia/rabbit.sha256":
      "0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280\n",
    "/usr/share/peritumia/wolfi.tsv": rows.sort().join("\n") + "\n",
    "/usr/share/peritumia/office.list": "list",
    "/usr/share/peritumia/office.md5sums": "checksums",
    "/usr/lib/apk/db/installed": "apk",
    "/var/www/euro-office/documentserver/server/DocService/docservice":
      "docservice",
    "/var/www/euro-office/documentserver/server/FileConverter/converter":
      "converter",
  };
  for (const [path, content] of Object.entries(paths)) {
    sbom.files.push({
      fileName: path.slice(1),
      SPDXID: "SPDXRef-Office-File-" + sbom.files.length,
      checksums: [{ algorithm: "SHA256", checksumValue: digest(content) }],
    });
  }
  return { sbom, readInside: (path) => paths[path] ?? rabbit.readInside(path) };
}
