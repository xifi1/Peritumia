// Evidence of component presence or absence in the final, local image.
// Independent of Grype. Neither the report nor its severity is changed here.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const perl = [
  "Module/Load.pm",
  "Archive/Tar.pm",
  "Pod/Text.pm",
  "CPAN/Meta/YAML.pm",
];
const packages = {
  runtime: ["perl-base"],
  clamav: ["perl-base", "libcurl4t64", "libxml2"],
  caddy: ["busybox"],
};
const hex = /^[a-f0-9]{64}$/;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const proxyFiles = [
  "usr/bin/caddy",
  "usr/share/licenses/caddy/LICENSE",
  "etc/ssl/certs/ca-certificates.crt",
  "etc/mime.types",
  "etc/caddy/Caddyfile",
  "usr/share/caddy/index.html",
];
const proxyDirs = new Set([
  ".",
  // Some BuildKit versions retain the empty mount points in the layer.
  "dev",
  "proc",
  "sys",
  "srv",
  "data",
  "data/caddy",
  "config",
  "config/caddy",
  "usr",
  "usr/bin",
  "usr/share",
  "usr/share/caddy",
  "usr/share/licenses",
  "usr/share/licenses/caddy",
  "etc",
  "etc/ssl",
  "etc/ssl/certs",
  "etc/caddy",
]);

function checkIdentity(name, id) {
  assert.ok(Object.hasOwn(packages, name), "Image non prise en charge");
  assert.match(id, /^sha256:[a-f0-9]{64}$/);
}

function unique(values, label) {
  assert.equal(values.length, 1, label + " absent ou ambigu");
  return values[0];
}

// Examine both the SPDX filenames and the complete exported directory listing.
// A package-only inventory would miss files copied outside the package manager.
function checkPaths(name, paths) {
  for (const path of paths) {
    assert.ok(
      typeof path === "string" && !/[\r\n\0]/.test(path),
      "Chemin ambigu",
    );
    if (name === "caddy") {
      assert.doesNotMatch(path, /(^|\/)httpd$/);
      continue;
    }
    const source = "/" + path.replace(/\.pmc$/, ".pm");
    for (const file of perl)
      assert.ok(!source.endsWith("/" + file), "Module Perl détecté : " + file);
    if (name === "clamav") {
      assert.doesNotMatch(path, /(^|\/)curl$/i, "Client curl détecté");
      assert.doesNotMatch(
        path,
        /(^|\/)((libxml2mod|pycurl)(\.[^/]*)?|libxml2(\.[^/]*)?\.py[co]?|(?:site|dist)-packages\/libxml2)(\/|$)/i,
        "Liaison Python détectée",
      );
    }
  }
}

function modules(paths) {
  return paths.filter((p) => /\.pmc?$/.test(p)).sort();
}

function checksum(item, path) {
  const { checksumValue } = unique(
    item.checksums.filter((c) => c.algorithm === "SHA256"),
    path,
  );
  assert.match(checksumValue, hex);
  return checksumValue;
}

function scratchInventory(sbom, proof, requireFile) {
  let roots = 0;
  for (const pkg of sbom.packages) {
    const ref = unique(
      pkg.externalRefs.filter((r) => r.referenceType === "purl"),
      "PURL",
    );
    if (ref.referenceLocator.startsWith("pkg:oci/")) roots++;
    else
      assert.ok(
        ref.referenceLocator.startsWith("pkg:golang/"),
        "Paquet inattendu dans Caddy scratch : " + pkg.name,
      );
  }
  assert.equal(roots, 1, "Racine OCI manquante ou ambiguë");
  const caddy = unique(
    sbom.packages.filter((p) => p.name === "github.com/caddyserver/caddy/v2"),
    "Caddy",
  );
  assert.match(caddy.versionInfo, /^v2\.\d+\.\d+$/);
  proof.layout = "scratch";
  proof.versions.caddy = caddy.versionInfo;
  proof.moduleSha256 = checksum(caddy, "Module Caddy");
  proof.absent = ["busybox", "httpd", "ssl_client"];
  for (const f of sbom.files) {
    if (proxyFiles.includes(f.fileName)) continue;
    assert.ok(
      proxyDirs.has(f.fileName),
      "Chemin SPDX inattendu dans Caddy scratch : " + f.fileName,
    );
    assert.deepEqual(f.fileTypes, ["OTHER"]);
    // Syft encodes directories with a placeholder, never a content digest.
    assert.deepEqual(f.checksums, [
      { algorithm: "SHA1", checksumValue: "0".repeat(40) },
    ]);
  }
  for (const file of proxyFiles) requireFile(file);
}

function inventory(name, id, sbom, arch) {
  checkIdentity(name, id);
  assert.ok(arch === "amd64" || arch === "arm64", "Architecture non contrôlée");
  const lib =
    "usr/lib/" + (arch === "amd64" ? "x86_64" : "aarch64") + "-linux-gnu/";
  const paths = sbom.files.map(({ fileName }) => fileName);
  checkPaths(name, paths);
  const versions = {};
  const scratch =
    name === "caddy" && !sbom.packages.some((p) => p.name === "busybox");
  for (const pkg of scratch ? [] : packages[name]) {
    const { versionInfo } = unique(
      sbom.packages.filter((p) => p.name === pkg),
      pkg,
    );
    assert.match(versionInfo, /^[0-9][a-zA-Z0-9.+:~-]*$/);
    versions[pkg] = versionInfo;
  }
  const files = {};
  function requireFile(path) {
    const file = unique(
      sbom.files.filter((f) => f.fileName === path),
      path,
    );
    files[path] = checksum(file, path);
  }
  const proof = { id, os: "linux", arch, versions, files };
  const has = (pattern) => sbom.packages.some((p) => pattern.test(p.name));
  if (scratch) {
    scratchInventory(sbom, proof, requireFile);
  } else if (name === "caddy") {
    assert.ok(!has(/^busybox-extras$/), "busybox-extras présent");
    requireFile("bin/busybox");
    requireFile("usr/bin/caddy");
    proof.absent = ["httpd"];
  } else {
    assert.ok(!has(/^perl-modules(?:-|$)/), "Paquet de modules Perl présent");
    requireFile("usr/bin/perl");
    const pm = modules(paths);
    for (const file of ["strict.pm", "warnings.pm"])
      assert.ok(
        pm.includes(lib + "perl-base/" + file),
        "Inventaire Perl incomplet",
      );
    proof.perlModules = pm.length;
    proof.perlModulesSha256 = sha256(pm.join("\n") + "\n");
    proof.absent = [...perl];
    if (name === "runtime") requireFile("usr/local/bin/node");
    else {
      assert.ok(
        !has(/^(curl|python[23]?-(libxml2|pycurl)|pycurl)$/i),
        "Paquet curl ou Python présent",
      );
      for (const library of ["libcurl", "libxml2"]) {
        const prefix = lib + library + ".so.";
        requireFile(
          unique(
            paths.filter(
              (p) =>
                p.startsWith(prefix) &&
                /^\d+\.\d+\.\d+$/.test(p.slice(prefix.length)),
            ),
            library,
          ),
        );
      }
      proof.absent.push("curl", "libxml2.py", "libxml2mod", "pycurl");
    }
  }
  return proof;
}

function checkApplets(proof, applets) {
  assert.ok(
    Array.isArray(applets) &&
      applets.every((a) => typeof a === "string" && /^[\w.+[\]-]+$/.test(a)),
    "Liste BusyBox invalide",
  );
  assert.equal(new Set(applets).size, applets.length, "Doublon BusyBox");
  for (const applet of ["cat", "ls", "sh", "sha256sum"])
    assert.ok(applets.includes(applet), "Liste BusyBox incomplète");
  assert.ok(!applets.includes("httpd"), "Applet BusyBox httpd présente");
  proof.applets = [...applets].sort();
  proof.appletsSha256 = sha256(proof.applets.join("\n") + "\n");
}

// Reconcile a previously collected proof with the exact ID and SPDX files.
// Offline verification checks consistency, it cannot reproduce a Docker run.
export function validateImageComponents(name, id, sbom, components) {
  assert.ok(components?.arch, "Preuves de composants absentes pour " + name);
  const expected = inventory(name, id, sbom, components.arch);
  if (name === "caddy" && expected.layout !== "scratch")
    checkApplets(expected, components.applets);
  assert.deepEqual(
    components,
    expected,
    "Preuves de composants incohérentes pour " + name,
  );
}

export function collectImageComponents(name, id, sbom, arch, paths, output) {
  const proof = inventory(name, id, sbom, arch);
  assert.notEqual(proof.layout, "scratch", "Export complet de Caddy requis");
  checkPaths(name, paths);
  const lines = output.trimEnd().split("\n");
  for (const [file, hash] of Object.entries(proof.files)) {
    assert.ok(paths.includes(file), "Fichier absent de l’export : " + file);
    assert.equal(
      lines.shift(),
      hash + "  /" + file,
      "Empreinte incorrecte : " + file,
    );
  }
  if (name === "caddy") checkApplets(proof, lines);
  else {
    assert.equal(lines.length, 0, "Sortie de contrôle inattendue");
    assert.equal(
      sha256(modules(paths).join("\n") + "\n"),
      proof.perlModulesSha256,
      "Liste des modules Perl différente de l’inventaire",
    );
  }
  return proof;
}

function run(cmd, ...args) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, LC_ALL: "C", TAR_OPTIONS: "" },
  }).trimEnd();
}

// Scratch has no shell or hashing utility. Read only known regular members
// through tar's stdout. Never extract an image tree onto the host.
function checkScratchExport(container, proof, exec) {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-caddy-"));
  const archive = join(dir, "rootfs.tar");
  try {
    exec("docker", "container", "export", "--output", archive, container);
    const names = run("tar", "-tf", archive).split("\n");
    const details = run("tar", "-tvf", archive).split("\n");
    assert.equal(details.length, names.length, "Export ambigu");
    const seen = new Set();
    for (const [i, raw] of names.entries()) {
      const path = raw.replace(/^\.\//, "").replace(/\/$/, "") || ".";
      const mode = details[i].slice(0, 10);
      assert.ok(!seen.has(path), "Doublon dans l’export Caddy : " + path);
      seen.add(path);
      if (proxyDirs.has(path) || ["dev/pts", "dev/shm"].includes(path)) {
        assert.equal(mode[0], "d", path);
        if (path === "data/caddy" || path === "config/caddy")
          assert.equal(mode, "drwxrwxrwt", path);
        continue;
      }
      if (path === "etc/mtab") {
        assert.equal(mode[0], "l", path);
        assert.ok(details[i].endsWith("etc/mtab -> /proc/mounts"), path);
        continue;
      }
      // Docker can add these empty mount points to the exported filesystem.
      const placeholder = [
        ".dockerenv",
        "dev/console",
        "etc/hosts",
        "etc/hostname",
        "etc/resolv.conf",
      ].includes(path);
      assert.ok(
        placeholder || Object.hasOwn(proof.files, path),
        "Fichier inattendu dans Caddy scratch : " + path,
      );
      assert.equal(mode[0], "-", "Fichier non régulier : " + path);
      if (!placeholder)
        assert.equal(
          mode,
          path === "usr/bin/caddy"
            ? "-rwxr-xr-x"
            : path === "usr/share/licenses/caddy/LICENSE"
              ? "-r--r--r--"
              : "-rw-r--r--",
          path,
        );
      const bytes = execFileSync("tar", ["-xOf", archive, raw], {
        env: { ...process.env, LC_ALL: "C", TAR_OPTIONS: "" },
        maxBuffer: 128 * 1024 * 1024,
      });
      if (placeholder) assert.equal(bytes.length, 0, path);
      else {
        assert.ok(bytes.length, "Fichier vide : " + path);
        assert.equal(
          sha256(bytes),
          proof.files[path],
          "Empreinte incorrecte : " + path,
        );
      }
    }
    for (const path of [...proxyFiles, "data/caddy", "config/caddy", "srv"])
      assert.ok(seen.has(path), "Chemin absent de l’export Caddy : " + path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// No live service, host directory, secrets or cabinet volumes. Export before
// starting the probe, including paths normally hidden under image volumes.
export function checkImageComponents(name, id, sbom, exec = run) {
  checkIdentity(name, id);
  const inspect = exec(
    "docker",
    "image",
    "inspect",
    "--format",
    "{{.Id}} {{.Os}} {{.Architecture}}",
    id,
  );
  const arch = inspect.split(" ")[2];
  assert.equal(inspect, id + " linux " + arch);
  const proof = inventory(name, id, sbom, arch);
  const scratch = proof.layout === "scratch";
  const commands =
    'sha256sum "$@"' + (name === "caddy" ? "\n/bin/busybox --list" : "");
  const container = exec(
    "docker",
    "container",
    "create",
    "--pull=never",
    "--platform=linux/" + arch,
    "--network=none",
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--user=65534:65534",
    "--no-healthcheck",
    "--workdir=/",
    ...(scratch
      ? ["--entrypoint=/usr/bin/caddy", id, "version"]
      : [
          "--entrypoint=/bin/sh",
          id,
          "-ec",
          commands,
          "probe",
          ...Object.keys(proof.files).map((file) => "/" + file),
        ]),
  );
  assert.match(container, hex);
  try {
    let paths;
    if (scratch) checkScratchExport(container, proof, exec);
    else {
      const listing = exec(
        "bash",
        "-o",
        "pipefail",
        "-c",
        'docker container export "$1" | tar -tf -',
        "probe",
        container,
      );
      paths = listing
        .split("\n")
        .map((p) => p.replace(/^\.\//, "").replace(/\/$/, ""));
    }
    const output = exec("docker", "container", "start", "-a", container);
    assert.equal(
      exec(
        "docker",
        "container",
        "inspect",
        "--format",
        "{{.Image}} {{.State.Status}} {{.State.ExitCode}}",
        container,
      ),
      id + " exited 0",
    );
    if (scratch) {
      const sum = Buffer.from(proof.moduleSha256, "hex").toString("base64");
      assert.equal(
        output,
        proof.versions.caddy + " h1:" + sum,
        "Version ou module Caddy incohérent",
      );
      return proof;
    }
    return collectImageComponents(name, id, sbom, arch, paths, output);
  } finally {
    exec("docker", "container", "rm", "-fv", container);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [name, id, file] = process.argv.slice(2);
  assert.equal(
    process.argv.length,
    5,
    "node scripts/check-image-components.mjs NOM ID INVENTAIRE.spdx.json",
  );
  console.log(
    JSON.stringify(
      checkImageComponents(name, id, JSON.parse(readFileSync(file, "utf8"))),
      null,
      2,
    ),
  );
}
