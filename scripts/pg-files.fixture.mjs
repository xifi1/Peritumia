import { createHash } from "node:crypto";

const hash = (text) => createHash("sha256").update(text).digest("hex");
export function postgresFixture() {
  const sums = {
    "share/peritumia/source.sha256":
      "4584016fcfad8f684b8b2bf7b14b656002f0fa22508186798d9a9bad0f7e013f",
    "share/peritumia/source.json":
      "1ccef9fd21a7ea2a5a8c5bf5d4b8e708100842c1b762ff3c1cfb2052adb5bf2d",
  };
  for (const name of [
    "bin/postgres",
    "bin/psql",
    "bin/initdb",
    "bin/pg_ctl",
    "bin/pg_isready",
    "lib/plpgsql.so",
    "share/peritumia/needed.txt",
    "share/peritumia/configure.txt",
    "share/peritumia/COPYRIGHT",
  ])
    sums[name] = hash(name);
  sums["share/peritumia/SHA256SUMS"] = hash(
    Object.keys(sums)
      .sort()
      .map((path) => sums[path] + "  " + path + "\n")
      .join(""),
  );
  return {
    packages: [
      {
        SPDXID: "SPDXRef-Postgres",
        name: "postgresql",
        versionInfo: "19.0",
        externalRefs: [
          {
            referenceCategory: "PACKAGE-MANAGER",
            referenceType: "purl",
            referenceLocator: "pkg:generic/postgresql@19.0",
          },
          {
            referenceCategory: "SECURITY",
            referenceType: "cpe23Type",
            referenceLocator:
              "cpe:2.3:a:postgresql:postgresql:19.0:*:*:*:*:*:*:*",
          },
        ],
      },
    ],
    files: Object.entries(sums).map(([name, checksumValue], i) => ({
      fileName: "opt/pgsql/" + name,
      SPDXID: "SPDXRef-File-" + i,
      checksums: [{ algorithm: "SHA256", checksumValue }],
    })),
    relationships: [
      {
        spdxElementId: "SPDXRef-Postgres",
        relatedSpdxElement: "SPDXRef-File-2",
        relationshipType: "OTHER",
        comment: "evident-by: binary cataloger",
      },
    ],
  };
}
