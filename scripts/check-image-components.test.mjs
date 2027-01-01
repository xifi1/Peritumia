import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { imageFixture as fixture } from "../tests/helpers/image-components.mjs";
import test from "node:test";
import {
  checkImageComponents,
  collectImageComponents,
  validateImageComponents,
} from "./check-image-components.mjs";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const id = "sha256:" + hash("image");
const container = hash("temporary");

function scratch(t, arch = "arm64") {
  const dir = mkdtempSync(join(tmpdir(), "caddy-scratch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { sbom } = fixture("caddy", arch);
  const version = "v2.11.9";
  const name = "github.com/caddyserver/caddy/v2";
  const sum = hash("caddy module");
  const answer = version + " h1:" + Buffer.from(sum, "hex").toString("base64");
  sbom.packages[0] = {
    name,
    versionInfo: version,
    externalRefs: [
      {
        referenceType: "purl",
        referenceLocator: "pkg:golang/" + name + "@" + version,
      },
    ],
    checksums: [{ algorithm: "SHA256", checksumValue: sum }],
  };
  for (const path of ["srv", "config/caddy", "data/caddy"]) {
    mkdirSync(join(dir, path), { recursive: true });
    if (path !== "srv") chmodSync(join(dir, path), 0o1777);
  }
  sbom.files = [
    "usr/bin/caddy",
    "etc/ssl/certs/ca-certificates.crt",
    "etc/mime.types",
    "etc/caddy/Caddyfile",
    "usr/share/caddy/index.html",
    "usr/share/licenses/caddy/LICENSE",
  ].map((fileName) => {
    const path = join(dir, fileName);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, fileName);
    chmodSync(
      path,
      fileName === "usr/bin/caddy"
        ? 0o755
        : fileName.endsWith("LICENSE")
          ? 0o444
          : 0o644,
    );
    return {
      fileName,
      checksums: [{ algorithm: "SHA256", checksumValue: hash(fileName) }],
    };
  });
  writeFileSync(join(dir, ".dockerenv"), "");
  mkdirSync(join(dir, "dev/pts"), { recursive: true });
  writeFileSync(join(dir, "dev/console"), "");
  symlinkSync("/proc/mounts", join(dir, "etc/mtab"));
  const calls = [];
  const check = (output = answer) =>
    checkImageComponents("caddy", id, sbom, (cmd, ...args) => {
      assert.equal(cmd, "docker");
      calls.push(args);
      if (args[0] === "image") return id + " linux " + arch;
      assert.equal(args[0], "container");
      if (args[1] === "create") {
        assert.ok(
          args.includes("--read-only") && args.includes("--network=none"),
        );
        assert.deepEqual(args.slice(-3), [
          "--entrypoint=/usr/bin/caddy",
          id,
          "version",
        ]);
        return container;
      }
      assert.equal(args.at(-1), container);
      if (args[1] === "export") {
        assert.equal(args[2], "--output");
        execFileSync("tar", ["-cf", args[3], "-C", dir, "."], {
          env: { PATH: process.env.PATH, COPYFILE_DISABLE: "1" },
        });
      } else if (args[1] === "start") return output;
      else if (args[1] === "inspect") return id + " exited 0";
      else assert.equal(args[1], "rm");
    });
  return { sbom, check, dir, calls };
}

test("Caddy scratch doit concorder avec le module Go, les six fichiers exportés et leur inventaire", (t) => {
  for (const arch of ["amd64", "arm64"]) {
    const { sbom, check, calls } = scratch(t, arch);
    const proof = check();
    assert.equal(proof.layout, "scratch");
    assert.equal(Object.keys(proof.files).length, 6);
    assert.equal(calls.at(-1)[1], "rm");
    validateImageComponents("caddy", id, sbom, proof);
    assert.throws(() => check("v2.11.9 h1:errone"), /module Caddy/);
    assert.throws(() =>
      validateImageComponents("caddy", id, sbom, { ...proof, files: {} }),
    );
    sbom.packages.push({
      name: "libcrypto3",
      externalRefs: [
        {
          referenceType: "purl",
          referenceLocator: "pkg:apk/alpine/libcrypto3@3",
        },
      ],
    });
    assert.throws(() => check(), /Paquet inattendu/);
    sbom.packages.pop();
    sbom.files.pop();
    assert.throws(() => check(), /LICENSE/);
  }
});

test("Caddy scratch accepte uniquement les répertoires de montage vides de BuildKit", (t) => {
  const { sbom, check, dir } = scratch(t);
  for (const fileName of ["dev", "proc", "sys"]) {
    mkdirSync(join(dir, fileName), { recursive: true });
    sbom.files.push({
      fileName,
      fileTypes: ["OTHER"],
      checksums: [{ algorithm: "SHA1", checksumValue: "0".repeat(40) }],
    });
  }
  const proof = check();
  validateImageComponents("caddy", id, sbom, proof);
  const mount = sbom.files.at(-1);
  mount.checksums[0].checksumValue = "1".repeat(40);
  assert.throws(() => check());
  mount.checksums[0].checksumValue = "0".repeat(40);
  mount.fileName = "dev/unexpected";
  assert.throws(() => check(), /Chemin SPDX inattendu/);
  mount.fileName = "sys";
  writeFileSync(join(dir, "sys/extra"), "unexpected");
  assert.throws(() => check(), /Fichier inattendu/);
});

test("Caddy scratch refuse les outils cachés, liens, empreintes ou droits incohérents avant démarrage", (t) => {
  const { dir, check, calls } = scratch(t);
  const file = join(dir, "etc/mime.types");
  writeFileSync(file, "other");
  assert.throws(() => check(), /Empreinte incorrecte/);
  writeFileSync(file, "etc/mime.types");
  chmodSync(join(dir, "config/caddy"), 0o755);
  assert.throws(() => check(), /config\/caddy/);
  chmodSync(join(dir, "config/caddy"), 0o1777);
  const extra = join(dir, "usr/bin/ssl_client");
  writeFileSync(extra, "tool");
  assert.throws(() => check(), /inattendu/);
  rmSync(extra);
  writeFileSync(join(dir, "dev/console"), "unexpected");
  assert.throws(() => check(), /dev\/console/);
  writeFileSync(join(dir, "dev/console"), "");
  rmSync(join(dir, "etc/mtab"));
  symlinkSync("/proc/version", join(dir, "etc/mtab"));
  assert.throws(() => check(), /etc\/mtab/);
  rmSync(join(dir, "etc/mtab"));
  rmSync(file);
  symlinkSync("caddy/Caddyfile", file);
  assert.throws(() => check(), /non régulier/);
  assert.ok(!calls.some((a) => a[1] === "start"));
  assert.equal(calls.filter((a) => a[1] === "rm").length, 6);
});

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

test("Les images minimales vérifient les bibliothèques et refusent les composants réintroduits", () => {
  for (const arch of ["amd64", "arm64"])
    for (const name of ["runtime", "clamav"]) {
      const { sbom, collect } = fixture(name, arch);
      const lib =
        "usr/lib/" + (arch === "amd64" ? "x86_64" : "aarch64") + "-linux-gnu/";
      sbom.packages.shift();
      for (const pkg of ["libc6", "libc-bin", "libgcc-s1", "libstdc++6"])
        sbom.packages.push({ name: pkg, versionInfo: "1.0" });
      for (const pkg of ["libssl3t64", "openssl", "openssl-provider-legacy"])
        sbom.packages.push({
          name: pkg,
          versionInfo: "3.5.10-1~deb13u1+peritumia1",
        });
      const paths = [
        lib + "libc.so.6",
        lib + "libcrypto.so.3",
        lib + "libssl.so.3",
        "usr/lib/locale/C.utf8/LC_CTYPE",
        lib + "libstdc++.so.6.0.33",
        ...(name === "runtime"
          ? ["usr/local/bin/node"]
          : [lib + "libcurl.so.4.8.0", lib + "libxml2.so.2.9.14"]),
      ];
      const rows = [];
      for (const pkg of sbom.packages.filter((p) => p.versionInfo)) {
        pkg.SPDXID = "package-" + pkg.name;
        pkg.externalRefs = [
          {
            referenceType: "purl",
            referenceLocator:
              "pkg:deb/debian/" +
              encodeURIComponent(pkg.name) +
              "@" +
              encodeURIComponent(pkg.versionInfo) +
              "?arch=" +
              arch,
          },
        ];
        rows.push(
          [
            pkg.name + ":" + arch,
            pkg.versionInfo,
            pkg.name,
            pkg.versionInfo,
          ].join("\t"),
        );
      }
      sbom.files = paths.map((fileName, i) => ({
        SPDXID: "file-" + i,
        fileName,
        checksums: [{ algorithm: "SHA256", checksumValue: hash(fileName) }],
      }));
      for (const [i, owner] of [
        [0, "libc6"],
        [1, "libssl3t64"],
        [2, "libssl3t64"],
        [4, "libstdc++6"],
      ])
        sbom.relationships.push({
          relationshipType: "CONTAINS",
          spdxElementId: "package-" + owner,
          relatedSpdxElement: "file-" + i,
        });
      const output =
        paths.map((p) => hash(p) + "  /" + p + "\n").join("") + rows.join("\n");
      const proof = collect(paths, output);
      assert.equal(proof.layout, "minimal");
      assert.throws(
        () => collect(paths, output + "\n" + rows[0]),
        /Inventaire Debian/,
      );
      const edge = sbom.relationships.pop();
      assert.throws(() => collect(paths, output), /libstdc/);
      sbom.relationships.push(edge);
      assert.deepEqual(
        collect(
          [...paths, "app/node_modules/hono/dist/middleware/mount/"],
          output,
        ),
        proof,
      );
      validateImageComponents(name, id, sbom, proof);
      assert.throws(
        () =>
          collect(
            paths,
            output.replace(hash(lib + "libcrypto.so.3"), hash("other")),
          ),
        /Empreinte incorrecte/,
      );
      for (const file of [
        "opt/lib/libsqlite3.so.0.8.6",
        "usr/bin/infocmp",
        "usr/bin/nsenter",
        "sbin/mount",
        "lib/libacl.so.1",
        "usr/bin/perl",
        "opt/locale/yi_US/LC_CTYPE",
        "usr/share/i18n/charmaps/CP1255.gz",
      ]) {
        assert.throws(() => collect([...paths, file], output), /inattendu/);
        sbom.files.push({ fileName: file });
        assert.throws(() => collect(paths, output), /inattendu/);
        sbom.files.pop();
      }
      sbom.packages.push({ name: "libmount1" });
      assert.throws(() => collect(paths, output), /indésirable/);
      sbom.packages.pop();
      sbom.packages.at(-1).versionInfo = "3.5.10-1~deb13u1";
      assert.throws(() => collect(paths, output), /Rétroportage OpenSSL/);
    }
});

test("Wolfi rapproche les paquets APK de l’export, de l’architecture et de SQLCipher", () => {
  for (const arch of ["amd64", "arm64"]) {
    const cpu = arch === "amd64" ? "x86_64" : "aarch64";
    const names = [
      "wolfi-baselayout",
      "glibc-2.44",
      "glibc-2.44-locale-posix",
      "libgcc",
      "libstdc++",
      "libacl1",
      "openssl-4.0-libcrypto",
      "ca-certificates-bundle",
      "coreutils",
      "dash",
      "libatomic",
      "ttf-dejavu",
      "tesseract-eng",
      "tesseract-fra",
      "tzdata",
    ];
    const manifest = [];
    const packages = names.map((name) => {
      const versionInfo =
        name === "openssl-4.0-libcrypto" ? "4.0.5_git20261229-r0" : "1.0-r1";
      const source = name === "libstdc++" ? "gcc" : name;
      manifest.push(
        [name, versionInfo, source, "a".repeat(40), "MIT"].join("\t"),
      );
      return {
        name,
        versionInfo,
        SPDXID: name,
        externalRefs: [
          {
            referenceType: "purl",
            referenceLocator:
              "pkg:apk/wolfi/" +
              encodeURIComponent(name) +
              "@" +
              versionInfo +
              "?arch=" +
              cpu +
              "&distro=wolfi-20230201&upstream=" +
              encodeURIComponent(source),
          },
        ],
      };
    });
    packages.push({ name: "sqlcipher", SPDXID: "sqlcipher" });
    const owners = {
      "usr/lib/apk/db/installed": null,
      "usr/lib/libc.so.6": "glibc-2.44",
      "usr/lib/libgcc_s.so.1": "libgcc",
      "usr/lib/libcrypto.so.4": "openssl-4.0-libcrypto",
      "usr/share/peritumia/libcrypto.a.sha256": null,
      "usr/share/peritumia/openssl-4.0-dev.spdx.json": null,
      "usr/share/tessdata/fra.traineddata": "tesseract-fra",
      "usr/share/tessdata/eng.traineddata": "tesseract-eng",
      "usr/share/fonts/ttf-dejavu/DejaVuSans.ttf": "ttf-dejavu",
      "usr/lib/locale/C.utf8/LC_CTYPE": "glibc-2.44-locale-posix",
      "usr/lib/libstdc++.so.6.0.36": "libstdc++",
      "usr/local/bin/node": null,
    };
    const paths = Object.keys(owners);
    const files = paths.map((fileName) => ({
      fileName,
      SPDXID: fileName,
      checksums: [{ algorithm: "SHA256", checksumValue: hash(fileName) }],
    }));
    const relationships = paths.map((file) => ({
      relationshipType: "CONTAINS",
      spdxElementId: owners[file],
      relatedSpdxElement: file,
    }));
    relationships.push({
      relationshipType: "STATIC_LINK",
      spdxElementId: "sqlcipher",
      relatedSpdxElement: "openssl-4.0-libcrypto",
    });
    const sbom = { packages, files, relationships };
    const output = [
      ...paths.map((path) => hash(path) + "  /" + path),
      ...manifest,
    ].join("\n");
    const check = (entries = paths, proof = output) =>
      collectImageComponents("runtime", id, sbom, arch, entries, proof);
    const result = check([...paths, "usr/lib/libacl.so.1.2.2400"]);
    assert.equal(result.distribution, "wolfi");
    validateImageComponents("runtime", id, sbom, result);
    assert.throws(() => check([...paths, "usr/lib/libcrypto.so.3"]));
    assert.throws(() => check([...paths, "usr/bin/infocmp"]));
    assert.throws(
      () => check(paths, output.replace("\tgcc\t", "\tother\t")),
      /Inventaire Wolfi/,
    );
    assert.throws(() =>
      check(paths, output.replace("a".repeat(40), "unknown")),
    );
    const ref = packages[0].externalRefs[0];
    const original = ref.referenceLocator;
    ref.referenceLocator = original.replace(cpu, "other");
    assert.throws(() => check());
    ref.referenceLocator = original;
    relationships.pop();
    assert.throws(() => check(), /Lien statique/);
  }
});
