import { createHash } from "node:crypto";
import { collectImageComponents } from "../../scripts/check-image-components.mjs";
const hash = (s) => createHash("sha256").update(s).digest("hex");
export function imageFixture(
  name = "runtime",
  arch = "amd64",
  id = "sha256:" + hash("image"),
) {
  const lib =
    "usr/lib/" + (arch === "amd64" ? "x86_64" : "aarch64") + "-linux-gnu/";
  const versions = { "perl-base": "5.40.1-6+deb13u1" };
  let files = ["usr/bin/perl"];
  if (name === "runtime") files.push("usr/local/bin/node");
  if (name === "clamav") {
    Object.assign(versions, {
      libcurl4t64: "8.14.1-2+deb13u7",
      libxml2: "2.12.7+dfsg+really2.9.14-2.1+deb13u3+peritumia2",
    });
    files.push(lib + "libcurl.so.4.8.0", lib + "libxml2.so.2.9.14");
  }
  if (name === "caddy") {
    delete versions["perl-base"];
    versions.busybox = "1.37.0-r35";
    files = ["bin/busybox", "usr/bin/caddy"];
  }
  const paths = [...files];
  if (name !== "caddy")
    paths.push(lib + "perl-base/strict.pm", lib + "perl-base/warnings.pm");
  const sbom = {
    packages: Object.entries(versions).map(([name, versionInfo]) => ({
      name,
      versionInfo,
    })),
    files: paths.map((fileName) => ({
      fileName,
      checksums: [{ algorithm: "SHA256", checksumValue: hash(fileName) }],
    })),
  };
  const output =
    files.map((p) => hash(p) + "  /" + p + "\n").join("") +
    (name === "caddy" ? "[\n[[\ncat\nls\nsh\nsha256sum\n" : "");
  const collect = (listing = paths, result = output) =>
    collectImageComponents(name, id, sbom, arch, listing, result);
  const digest = hash("manifest " + id);
  const target = {
    userInput: name + ":local",
    manifestDigest: "sha256:" + digest,
  };
  const root = {
    name: name + "-image",
    SPDXID: "SPDXRef-Root",
    checksums: [{ algorithm: "SHA256", checksumValue: digest }],
    externalRefs: [
      {
        referenceType: "purl",
        referenceLocator:
          "pkg:oci/" +
          name +
          "@sha256%3A" +
          digest +
          "?arch=" +
          arch +
          "&tag=local",
      },
    ],
  };
  for (const p of sbom.packages) {
    const apk = name === "caddy";
    const prefix = apk ? "pkg:apk/alpine/" : "pkg:deb/debian/";
    const cpu = apk ? (arch === "amd64" ? "x86_64" : "aarch64") : arch;
    p.externalRefs = [
      {
        referenceType: "purl",
        referenceLocator:
          prefix +
          p.name +
          "@" +
          encodeURIComponent(p.versionInfo) +
          "?arch=" +
          cpu,
      },
    ];
  }
  sbom.packages.push(root);
  sbom.creationInfo = { created: "2026-12-30T06:21:02Z" };
  sbom.relationships = [
    {
      spdxElementId: "SPDXRef-DOCUMENT",
      relationshipType: "DESCRIBES",
      relatedSpdxElement: root.SPDXID,
    },
  ];
  return { paths, sbom, output, collect, target };
}
