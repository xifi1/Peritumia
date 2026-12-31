import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { imageFixture as fixture } from "../tests/helpers/image-components.mjs";
import test from "node:test";
import {
  checkImageComponents,
  validateImageComponents,
} from "./check-image-components.mjs";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const id = "sha256:" + hash("image");
const container = hash("temporary");

test("La preuve hors ligne exige l’image, l’architecture et les empreintes exactes", () => {
  for (const arch of ["amd64", "arm64"])
    for (const name of ["runtime", "clamav", "caddy"]) {
      const { sbom, collect } = fixture(name, arch);
      const proof = JSON.parse(JSON.stringify(collect()));
      validateImageComponents(name, id, sbom, proof);
      assert.equal(proof.id, id);
      assert.equal(proof.arch, arch);
      for (const change of [
        { id: "sha256:" + hash("different") },
        { os: "other" },
        { arch: "other" },
        { files: {} },
        { versions: {} },
        { absent: [] },
      ])
        assert.throws(() =>
          validateImageComponents(name, id, sbom, { ...proof, ...change }),
        );
      sbom.files[0].checksums[0].checksumValue = hash("modified");
      assert.throws(() => validateImageComponents(name, id, sbom, proof));
    }
});

test("Perl est contrôlé à la fois dans SPDX et dans les chemins hors paquets", () => {
  for (const name of ["runtime", "clamav"]) {
    for (const module of [
      "Module/Load.pm",
      "Archive/Tar.pm",
      "Pod/Text.pm",
      "CPAN/Meta/YAML.pm",
    ]) {
      const { paths, sbom, collect } = fixture(name);
      const fileName = "opt/vendor/" + module;
      assert.throws(() => collect([...paths, fileName]), /Module Perl/);
      assert.throws(() => collect([...paths, fileName + "c"]), /Module Perl/);
      sbom.files.push({ fileName });
      assert.throws(() => collect(), /Module Perl/);
    }
    const { paths, sbom, collect } = fixture(name);
    assert.throws(() => collect(paths.slice(0, -1)), /modules Perl/);
    sbom.files.pop();
    assert.throws(() => collect(), /Inventaire Perl/);
  }
});

test("La bibliothèque curl reste requise dans le scanner, son client et les liaisons Python sont exclus", () => {
  const { paths, sbom, collect } = fixture("clamav");
  for (const file of [
    "opt/bin/curl",
    "usr/lib/libxml2.py",
    "opt/libxml2mod.cpython-313-x86_64-linux-gnu.so",
    "opt/__pycache__/libxml2.cpython-313.pyc",
    "usr/local/lib/pycurl.so",
    "dist-packages/libxml2/__init__.py",
  ])
    assert.throws(() => collect([...paths, file]), /curl|Python/);
  for (const name of ["curl", "python3-libxml2", "python3-pycurl"]) {
    sbom.packages.push({ name });
    assert.throws(() => collect(), /curl ou Python/);
    sbom.packages.pop();
  }
  assert.throws(() => collect(paths.slice(1)), /absent/);
  sbom.files.splice(1, 1);
  assert.throws(() => collect(), /libcurl/);
});

test("Un httpd, une liste vide, partielle ou contradictoire bloquent Caddy", () => {
  const { paths, output, sbom, collect } = fixture("caddy");
  for (const tail of [
    "",
    "ls",
    "cat\nls\nsh\nsha256sum\nhttpd",
    "cat\nls\nsh\nsha256sum\nls",
  ])
    assert.throws(() => collect(paths, output.split("[")[0] + tail), /BusyBox/);
  assert.throws(() => collect([...paths, "usr/sbin/httpd"]), /httpd/);
  const proof = collect();
  const truncated = { ...proof, applets: proof.applets.slice(1) };
  assert.throws(() => validateImageComponents("caddy", id, sbom, truncated));
  proof.applets.push("httpd");
  assert.throws(
    () => validateImageComponents("caddy", id, sbom, proof),
    /httpd/,
  );
  sbom.packages.push({ name: "busybox-extras" });
  assert.throws(() => collect(), /busybox-extras/);
});

test("Une preuve ambiguë ou des relevés incomplets ne suffisent pas", () => {
  const { paths, output, sbom, collect } = fixture();
  for (const value of ["", output.slice(1), output + "extra"])
    assert.throws(() => collect(paths, value));
  sbom.files.push(sbom.files[0]);
  assert.throws(() => collect(), /ambigu/);
  sbom.files.pop();
  sbom.packages.push(sbom.packages[0]);
  assert.throws(() => collect(), /ambigu/);
});

test("L’export précède la sonde isolée et seul son conteneur temporaire est retiré, même après erreur", () => {
  const { paths, output, sbom, collect } = fixture("runtime", "arm64");
  for (const failure of ["", "export", "start", "status", "hash"]) {
    const calls = [];
    function fake(command, ...args) {
      calls.push([command, ...args]);
      if (command === "bash") {
        assert.equal(args.at(-1), container);
        assert.ok(args.includes("pipefail"));
        if (failure === "export") throw Error("export failed");
        return paths.map((p) => "./" + p).join("\n");
      }
      assert.equal(command, "docker");
      if (args[0] === "image") return id + " linux arm64";
      assert.equal(args[0], "container");
      if (args[1] === "create") {
        for (const value of [
          id,
          "--pull=never",
          "--platform=linux/arm64",
          "--network=none",
          "--read-only",
          "--cap-drop=ALL",
          "--user=65534:65534",
        ])
          assert.ok(args.includes(value));
        assert.ok(
          !args.some((arg) => /^(-v|--mount|--volume|--privileged)/.test(arg)),
        );
        return container;
      }
      assert.equal(args.at(-1), container);
      if (args[1] === "start") {
        if (failure === "start") throw Error("start failed");
        return failure === "hash" ? output.slice(1) : output;
      }
      if (args[1] === "inspect")
        return id + " exited " + (failure === "status" ? "1" : "0");
      assert.equal(args[1], "rm");
    }
    const call = () => checkImageComponents("runtime", id, sbom, fake);
    if (failure) assert.throws(call);
    else assert.deepEqual(call(), collect());
    assert.equal(calls[2][0], "bash");
    assert.deepEqual(calls.at(-1), [
      "docker",
      "container",
      "rm",
      "-fv",
      container,
    ]);
  }
});

test("Un tag mutable ou une identité Docker incohérente ne peut jamais lancer la sonde", () => {
  const { sbom } = fixture();
  let calls = 0;
  const fake = () => {
    calls++;
    return "sha256:" + hash("wrong") + " linux amd64";
  };
  assert.throws(() => checkImageComponents("runtime", "latest", sbom, fake));
  assert.equal(calls, 0);
  assert.throws(() => checkImageComponents("runtime", id, sbom, fake));
  assert.equal(calls, 1);
});
