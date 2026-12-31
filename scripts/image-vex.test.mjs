import assert from "node:assert/strict";
import test from "node:test";
import { imageFixture } from "../tests/helpers/image-components.mjs";
import { imageVex } from "./image-vex.mjs";

function context(name, arch = "amd64") {
  const { sbom, target, collect } = imageFixture(name, arch);
  const proof = collect();
  const report = { source: { target }, matches: [] };
  function add(id, component) {
    const pkg = sbom.packages.find((p) => p.name === component);
    report.matches.push({
      vulnerability: { id },
      artifact: {
        name: component,
        version: pkg.versionInfo,
        purl: pkg.externalRefs[0].referenceLocator,
      },
    });
  }
  return {
    report,
    target,
    proof,
    add,
    vex: () => imageVex(name, proof.id, sbom, report, proof),
  };
}

test("OpenVEX ne déclare que les composants vérifiés pour une image et une architecture", () => {
  for (const arch of ["amd64", "arm64"]) {
    for (const name of ["runtime", "clamav", "caddy"]) {
      const { report, proof, target, add, vex } = context(name, arch);
      assert.equal(vex(), null);
      const ids = [];
      if (name !== "caddy") {
        add("CVE-2026-151128", "perl-base");
        ids.push("CVE-2026-151128");
        add("CVE-2026-0000", "perl-base");
        if (name === "clamav") {
          add("CVE-2026-111951", "libcurl4t64");
          ids.push("CVE-2026-111951");
          add("CVE-2026-74860", "libxml2");
          ids.push("CVE-2026-74860");
          add("CVE-2026-11856", "libcurl4t64");
          add("CVE-2026-6653", "libxml2");
        }
      } else {
        add("CVE-2026-157324", "busybox");
        ids.push("CVE-2026-157324");
        add("CVE-2026-157325", "busybox");
      }
      const raw = structuredClone(report);
      const doc = vex();
      assert.deepEqual(
        doc.statements.map((s) => s.vulnerability.name),
        ids,
      );
      for (const st of doc.statements) {
        assert.equal(st.status, "not_affected");
        assert.equal(st.justification, "vulnerable_code_not_present");
        assert.ok(st.status_notes.includes(proof.id));
        assert.equal(
          st.products[0].hashes["sha-256"],
          target.manifestDigest.slice(7),
        );
        assert.equal(
          new URL(st.products[0]["@id"]).searchParams.get("arch"),
          arch,
        );
      }
      assert.deepEqual(report, raw);
      assert.deepEqual(doc, vex());
    }
  }
});

test("Refuse une preuve absente ou un autre manifeste, identifiant de paquet ou doublon", () => {
  const { report, proof, target, add, vex } = context("runtime");
  add("CVE-2026-151129", "perl-base");
  const manifest = target.manifestDigest;
  target.manifestDigest = "sha256:" + "0".repeat(64);
  assert.throws(vex, /Manifeste/);
  target.manifestDigest = manifest;
  const original = target.userInput;
  target.userInput = "runtime:other";
  assert.throws(vex, /Référence OCI/);
  target.userInput = original;
  add("CVE-2026-151129", "perl-base");
  assert.throws(vex, /ambigu/);
  report.matches.pop();
  report.matches[0].artifact.purl += ".1";
  assert.throws(vex, /PURL/);
  proof.absent = [];
  assert.throws(vex, /Preuves de composants/);
});
