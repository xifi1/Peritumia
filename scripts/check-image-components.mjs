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
const sslPackages = ["libssl3t64", "openssl", "openssl-provider-legacy"];
const excluded = [
  "perl-base",
  "libsqlite3-0",
  "liblastlog2-2",
  "libacl1",
  "acl",
  "libtinfo6",
  "libncurses6",
  "ncurses-base",
  "ncurses-bin",
  "libmount1",
  "libblkid1",
  "libuuid1",
  "libsmartcols1",
  "util-linux",
  "bsdutils",
  "mount",
  "dpkg",
  "apt",
];
const wolfiExcluded = excluded.filter((name) => name !== "libacl1");
const wolfiRequired = [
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
];
function checkMinimalPaths(paths, wolfi) {
  for (const path of paths) {
    // Wolfi coreutils links to the ACL library. Keep the ACL tools excluded.
    if (wolfi && /^usr\/lib\/libacl\.so\.1(?:\.\d+)*$/.test(path)) continue;
    if (wolfi)
      assert.doesNotMatch(path, /(^|\/)(?:apk|lib(?:ssl|crypto)\.so\.3)$/);
    assert.doesNotMatch(
      path,
      /(^|\/)(?:perl|localedef|nsenter|unshare|u?mount|infocmp|setfacl|getfacl|chacl|sqlite3|locale-archive|CP125[58](?:\.gz)?|lib(?:acl|sqlite3|lastlog2|mount|blkid|uuid|smartcols|tinfo|ncursesw?)\.so(?:\.\d+)*)$/,
      "Composant inattendu dans l’image minimale : " + path,
    );
    if (path.endsWith("/LC_CTYPE"))
      assert.equal(path, "usr/lib/locale/C.utf8/LC_CTYPE", "Locale inattendue");
  }
}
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

// Compare the complete selection made by dpkg-query at build time with
// Syft's independent reading of the final Debian status database.
function debianRows(sbom, arch) {
  const rows = [];
  for (const pkg of sbom.packages) {
    for (const ref of pkg.externalRefs ?? []) {
      const url = ref.referenceLocator;
      if (ref.referenceType !== "purl" || !url.startsWith("pkg:deb/debian/"))
        continue;
      assert.equal(
        decodeURIComponent(url.split("?")[0]),
        "pkg:deb/debian/" + pkg.name + "@" + pkg.versionInfo,
      );
      const params = new URL(url).searchParams;
      assert.ok(
        [arch, "all"].includes(unique(params.getAll("arch"), pkg.name)),
      );
      const [source, version = pkg.versionInfo] = (
        params.get("upstream") ?? pkg.name
      ).split("@");
      rows.push([pkg.name, pkg.versionInfo, source, version].join("\t"));
    }
  }
  assert.ok(rows.length, "Inventaire Debian absent");
  return rows.sort();
}

// Syft reads APK's installed database independently of the manifest assembled
// at build time. Keep the upstream name when validating split Wolfi packages.
function wolfiRows(sbom, arch) {
  const rows = new Map();
  for (const pkg of sbom.packages) {
    const purls = (pkg.externalRefs ?? [])
      .filter((r) => r.referenceType === "purl")
      .map((r) => r.referenceLocator);
    for (const url of purls) {
      assert.ok(!url.startsWith("pkg:deb/"), "Paquet Debian dans Wolfi");
      if (!url.startsWith("pkg:apk/")) continue;
      assert.equal(purls.length, 1, "Identifiant APK ambigu");
      assert.equal(
        decodeURIComponent(url.split("?")[0]),
        "pkg:apk/wolfi/" + pkg.name + "@" + pkg.versionInfo,
      );
      const params = new URL(url).searchParams;
      assert.deepEqual(params.getAll("distro"), ["wolfi-20230201"]);
      assert.deepEqual(params.getAll("arch"), [
        arch === "amd64" ? "x86_64" : "aarch64",
      ]);
      assert.ok(!rows.has(pkg.name), "Paquet Wolfi en double");
      assert.ok(params.getAll("upstream").length <= 1);
      const source = params.get("upstream") ?? pkg.name;
      rows.set(pkg.name, [pkg.name, pkg.versionInfo, source].join("\t"));
    }
  }
  return rows;
}

function checkWolfi(name, sbom, proof, requireFile) {
  const rows = wolfiRows(sbom, proof.arch);
  const versions = proof.versions;
  for (const pkg of Object.keys(versions))
    assert.ok(rows.has(pkg), "Identifiant Wolfi absent pour " + pkg);
  assert.equal(versions["glibc-2.44-locale-posix"], versions["glibc-2.44"]);
  assert.equal(versions.libgcc, versions["libstdc++"]);
  assert.equal(
    versions["openssl-4.0-libcrypto"],
    "4.0.5_git20261229-r0",
    "Révision OpenSSL Wolfi non vérifiée",
  );
  for (const pkg of rows.keys())
    assert.doesNotMatch(pkg, /^(?:apk-tools|busybox|openssl-3\.|perl(?:-|$))/);
  proof.distribution = "wolfi";
  proof.wolfiSha256 = sha256([...rows.values()].sort().join("\n"));
  requireFile("usr/lib/apk/db/installed");
  requireFile("usr/lib/libc.so.6", "glibc-2.44");
  requireFile("usr/lib/libgcc_s.so.1", "libgcc");
  requireFile("usr/lib/libcrypto.so.4", "openssl-4.0-libcrypto");
  if (name === "runtime") {
    const sql = unique(
      sbom.packages.filter((p) => p.name === "sqlcipher"),
      "SQLCipher",
    );
    const crypto = sbom.packages.find(
      (p) => p.name === "openssl-4.0-libcrypto",
    );
    assert.ok(sql.SPDXID && crypto.SPDXID);
    unique(
      sbom.relationships.filter(
        (edge) =>
          edge.relationshipType === "STATIC_LINK" &&
          edge.spdxElementId === sql.SPDXID &&
          edge.relatedSpdxElement === crypto.SPDXID,
      ),
      "Lien statique SQLCipher vers OpenSSL",
    );
    requireFile("usr/share/peritumia/libcrypto.a.sha256");
    requireFile("usr/share/peritumia/openssl-4.0-dev.spdx.json");
    requireFile("usr/share/tessdata/fra.traineddata", "tesseract-fra");
    requireFile("usr/share/tessdata/eng.traineddata", "tesseract-eng");
    requireFile("usr/share/fonts/ttf-dejavu/DejaVuSans.ttf", "ttf-dejavu");
  } else {
    assert.equal(
      versions["openssl-4.0-libssl"],
      versions["openssl-4.0-libcrypto"],
    );
    requireFile("usr/lib/libssl.so.4", "openssl-4.0-libssl");
    requireFile("usr/share/peritumia/clamav/Cargo.lock");
    requireFile("usr/bin/clamd");
    requireFile("usr/bin/freshclam");
  }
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
  const wolfi =
    name !== "caddy" &&
    sbom.packages.some((p) => p.name === "wolfi-baselayout");
  const unwanted = wolfi ? wolfiExcluded : excluded;
  const lib = wolfi
    ? "usr/lib/"
    : "usr/lib/" + (arch === "amd64" ? "x86_64" : "aarch64") + "-linux-gnu/";
  // With file selection "all", Syft records directories as OTHER with a
  // zero SHA1. Match Docker export's trailing slash for these placeholders.
  // Leave their original paths in the SBOM. The export independently checks
  // every regular file and symlink, including ones outside the package DB.
  const paths = sbom.files.map((file) => {
    if (
      wolfi &&
      file.fileTypes?.length === 1 &&
      file.fileTypes[0] === "OTHER" &&
      file.checksums?.length === 1 &&
      file.checksums[0].algorithm === "SHA1" &&
      file.checksums[0].checksumValue === "0".repeat(40)
    )
      return file.fileName + "/";
    return file.fileName;
  });
  checkPaths(name, paths);
  const versions = {};
  const scratch =
    name === "caddy" && !sbom.packages.some((p) => p.name === "busybox");
  // Keep the historical perl-base inventories verifiable. New releases
  // additionally require the minimal layout in the audit and release gates.
  const minimal =
    name !== "caddy" && !sbom.packages.some((p) => p.name === "perl-base");
  if (wolfi) assert.ok(minimal, "Wolfi non minimal");
  const required = wolfi
    ? [
        ...wolfiRequired,
        ...(name === "runtime"
          ? [
              "libatomic",
              "ttf-dejavu",
              "tesseract-eng",
              "tesseract-fra",
              "tzdata",
            ]
          : [
              "libcurl-minimal",
              "libxml2-16",
              "openssl-4.0-libssl",
              "libbz2-1",
            ]),
      ]
    : minimal
      ? [
          ...packages[name].filter((p) => p !== "perl-base"),
          "libc6",
          "libc-bin",
          "libgcc-s1",
          "libstdc++6",
          ...sslPackages,
        ]
      : packages[name];
  for (const pkg of scratch ? [] : required) {
    const { versionInfo } = unique(
      sbom.packages.filter((p) => p.name === pkg),
      pkg,
    );
    assert.match(
      versionInfo,
      wolfi ? /^[0-9][a-zA-Z0-9._+~-]*$/ : /^[0-9][a-zA-Z0-9.+:~-]*$/,
    );
    versions[pkg] = versionInfo;
  }
  const files = {};
  function requireFile(path, owner) {
    const file = unique(
      sbom.files.filter((f) => f.fileName === path),
      path,
    );
    files[path] = checksum(file, path);
    if (owner) {
      const pkg = unique(
        sbom.packages.filter((p) => p.name === owner),
        owner,
      );
      assert.ok(pkg.SPDXID && file.SPDXID, "Identifiants SPDX absents");
      const edge = unique(
        sbom.relationships.filter(
          (r) =>
            r.relationshipType === "CONTAINS" &&
            r.relatedSpdxElement === file.SPDXID,
        ),
        path,
      );
      assert.equal(
        edge.spdxElementId,
        pkg.SPDXID,
        "Propriétaire SPDX incorrect : " + path,
      );
    }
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
    const pm = modules(paths);
    if (minimal) {
      proof.layout = "minimal";
      checkMinimalPaths(paths, wolfi);
      assert.equal(pm.length, 0, "Module Perl inattendu");
      for (const pkg of sbom.packages)
        assert.ok(
          !unwanted.includes(pkg.name),
          "Paquet indésirable : " + pkg.name,
        );
      if (wolfi) checkWolfi(name, sbom, proof, requireFile);
      else {
        for (const pkg of sslPackages)
          assert.equal(
            versions[pkg],
            "3.5.10-1~deb13u1+peritumia1",
            "Rétroportage OpenSSL absent",
          );
        proof.debianSha256 = sha256(debianRows(sbom, arch).join("\n"));
        requireFile(lib + "libc.so.6", "libc6");
        requireFile(lib + "libcrypto.so.3", "libssl3t64");
        requireFile(lib + "libssl.so.3", "libssl3t64");
      }
      requireFile("usr/lib/locale/C.utf8/LC_CTYPE");
      requireFile(
        unique(
          paths.filter(
            (p) => p.startsWith(lib + "libstdc++.so.6.0.") && /\.\d+$/.test(p),
          ),
          "libstdc++",
        ),
        wolfi ? "libstdc++" : "libstdc++6",
      );
    } else {
      requireFile("usr/bin/perl");
      for (const file of ["strict.pm", "warnings.pm"])
        assert.ok(
          pm.includes(lib + "perl-base/" + file),
          "Inventaire Perl incomplet",
        );
    }
    proof.perlModules = pm.length;
    proof.perlModulesSha256 = sha256(pm.join("\n") + "\n");
    proof.absent = minimal ? [...perl, ...unwanted] : [...perl];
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
          wolfi
            ? library === "libcurl"
              ? "libcurl-minimal"
              : "libxml2-16"
            : undefined,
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
  const wolfi = proof.distribution === "wolfi";
  if (proof.layout === "minimal") checkMinimalPaths(paths, wolfi);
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
    if (wolfi) {
      const rows = lines.map((row) => {
        const fields = row.split("\t");
        assert.equal(fields.length, 5, "Ligne Wolfi incomplète");
        assert.match(fields[3], /^[0-9a-f]{40}$/);
        assert.match(fields[4], /\S/);
        return fields.slice(0, 3).join("\t");
      });
      assert.equal(
        sha256(rows.sort().join("\n")),
        proof.wolfiSha256,
        "Inventaire Wolfi différent de SPDX",
      );
    } else if (proof.layout === "minimal") {
      const rows = lines.map((row) =>
        row.replace(new RegExp(":" + arch + "\\t"), "\t"),
      );
      assert.equal(
        sha256(rows.sort().join("\n")),
        proof.debianSha256,
        "Inventaire Debian différent de SPDX",
      );
    } else assert.equal(lines.length, 0, "Sortie de contrôle inattendue");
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
  const locale =
    proof.layout === "minimal"
      ? 'test "$LANG" = C.UTF-8 && test "$LC_ALL" = C.UTF-8 && test -z "${NLSPATH-}${LOCPATH-}${GCONV_PATH-}" || exit 1\n'
      : "";
  const commands =
    locale +
    'sha256sum "$@"' +
    (name === "caddy" ? "\n/bin/busybox --list" : "") +
    (proof.distribution === "wolfi"
      ? "\ncat /usr/share/peritumia/wolfi.tsv"
      : proof.layout === "minimal"
        ? "\ncat /usr/share/peritumia/debian.tsv"
        : "");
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
      // tar appends a slash to directories. A directory such as Hono's
      // middleware/mount/ is not a mount executable. Keep files and links.
      paths = listing.split("\n").map((p) => p.replace(/^\.\//, ""));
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
