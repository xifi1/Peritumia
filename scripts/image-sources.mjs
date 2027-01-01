// Offline by default. Only --refresh contacts GitHub and GHCR (OCI metadata
// and provenance, never image layers). Run from the repository root.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const read = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const office = "ghcr.io/euro-office/documentserver";
const officeIndex =
  "sha256:cf72abbbd8a1b2ab0516eb5f5a486c826debe763e1b73cf287d332443d03e486";
const upstream = "https://github.com/Euro-Office/DocumentServer";
const digest = /^sha256:[a-f0-9]{64}$/;
const ledger = "third-party/euro-office-source.json";
const notices = "THIRD_PARTY_NOTICES.md";
const refreshHint =
  "Exécuter node scripts/image-sources.mjs --refresh et vérifier le diff.";

// ClamAV is compiled from source. Its signatures and standard licence texts come
// from the official image. Keep the hashes checked by BuildKit anchored to
// this review even when the verifier reads a Dockerfile from another commit.
export const clamavVersion = "1.5.5";
export const clamavArchiveSha256 =
  "90284644e5568732c15fc4f4312fd0f09ac14c14e5b29fba3909d4da4e281b1e";
export const cargoLockSha256 =
  "3153fd3c5c1683587cfca06ee52d9d4dd535d65d34cb43831193c648936f0f12";
const helpers = {
  "fetch-sources.sh":
    "5e9d8f034df6522e6a1b403ec2ca32ab246bb0c6a4419afb9e49d6c07e74936b",
  "vendor.py":
    "6af091181a43bf3f59d60942e7640e625e0d1ef138ba1c105f9ea5e239306666",
};

export function clamavReference(dockerfile) {
  const dir = "deploy/images/clamav/";
  if (dockerfile === undefined) {
    dockerfile = read(dir + "Dockerfile");
    const fetch = read(dir + "fetch-sources.sh").split("\n");
    assert.ok(fetch.includes("archive=clamav-" + clamavVersion + ".tar.gz"));
    assert.ok(fetch.includes("sha=" + clamavArchiveSha256));
    for (const [file, hash] of Object.entries(helpers)) {
      assert.equal(
        createHash("sha256")
          .update(read(dir + file))
          .digest("hex"),
        hash,
        "Source ClamAV modifiée " + file,
      );
    }
  }
  const lines = dockerfile.replaceAll("\r\n", "\n").split("\n");
  const stages = lines.filter((line) => /^\s*FROM\s/i.test(line));
  const upstream =
    /^FROM (clamav\/clamav:([\d.]+)-debian@sha256:[a-f0-9]{64}) AS upstream$/.exec(
      stages[0],
    );
  assert.equal(
    upstream?.[2],
    clamavVersion,
    "Référence de signatures ClamAV inattendue",
  );
  const wolfi =
    /^FROM (cgr\.dev\/chainguard\/wolfi-base@sha256:[a-f0-9]{64}) AS sources$/.exec(
      stages[1],
    );
  assert.ok(wolfi, "Source Wolfi de ClamAV absente");
  assert.deepEqual(stages, [
    stages[0],
    ...["sources", "builder", "system"].map(
      (stage) => "FROM " + wolfi[1] + " AS " + stage,
    ),
    "FROM scratch AS runtime",
  ]);
  assert.deepEqual(
    lines.filter((line) => line.includes("--from=upstream")),
    [
      "COPY --from=upstream /usr/share/common-licenses/ /usr/share/common-licenses/",
      "COPY --from=upstream --chown=1000:1000 /var/lib/clamav/ /var/lib/clamav/",
    ],
  );
  // Validate order too: pin both helpers before execution and verify Cargo.lock
  // on either side of the offline build. Cargo must not fetch dependencies.
  const verify = (file, hash) =>
    "echo '" + hash + "  " + file + "' | sha256sum -c -";
  const lock = "    && " + verify("Cargo.lock", cargoLockSha256);
  let index = 0;
  for (const line of [
    "COPY fetch-sources.sh /fetch-sources.sh",
    "RUN --network=none " +
      verify("/fetch-sources.sh", helpers["fetch-sources.sh"]),
    "RUN sh /fetch-sources.sh",
    stages[2],
    "COPY --from=sources /src/clamav-" + clamavVersion + ".tar.gz .",
    "COPY --from=sources /crates /crates",
    "COPY vendor.py /vendor.py",
    "ENV CARGO_NET_OFFLINE=true CARGO_BUILD_JOBS=2",
    "RUN --network=none " + verify("/vendor.py", helpers["vendor.py"]) + " \\",
    "    && python3.14 /vendor.py \\",
    "    && cargo metadata --format-version 1 --offline >/dev/null \\",
    lock,
    "RUN --network=none cmake -S . -B /build -D CMAKE_BUILD_TYPE=Release \\",
    "    && cmake --build /build --parallel 2 && DESTDIR=/m cmake --install /build \\",
    lock,
    "cp -a /m/etc/clamav/certs /bundle/etc/clamav/",
    stages[3],
    "COPY --from=builder /bundle/ /r/",
    stages[4],
    "COPY --from=system /r/ /",
    "USER clamav",
  ]) {
    index = lines.indexOf(line, index) + 1;
    assert.ok(index, "Étape ClamAV manquante ou déplacée " + line);
  }
  return upstream[1];
}

// Compose uses local derivatives. Their upstream references live only in
// the corresponding Dockerfiles so Dependabot can refresh each pin once.
function reference(service, pattern, dockerfile) {
  const file = "deploy/images/" + service + "/Dockerfile";
  const source = dockerfile ?? read(file);
  const stages = source.split("\n").filter((line) => /^\s*FROM\s/i.test(line));
  const caddy = service === "caddy";
  assert.equal(stages.length, caddy ? 3 : 1, file);
  if (caddy) {
    assert.match(
      stages[1],
      /^FROM golang:1\.\d+\.\d+-alpine\d+\.\d+@sha256:[a-f0-9]{64} AS build$/,
    );
    assert.equal(stages[2], "FROM scratch AS runtime");
    assert.match(source, /^ENV CGO_ENABLED=0 /m);
    assert.match(
      source,
      /^COPY --from=build \/build\/caddy \/usr\/bin\/caddy$/m,
    );
  }
  const match = /^FROM ([^@\s]+)@(sha256:[a-f0-9]{64})( AS upstream)?$/.exec(
    stages[0],
  );
  assert.ok(
    match,
    file + " doit épingler une image par son empreinte SHA-256.",
  );
  assert.match(match[1], pattern);
  assert.equal(Boolean(match[3]), caddy);
  if (caddy) {
    const version = match[1].slice("caddy:".length).split("-")[0];
    const runtime = source.split("\nFROM scratch AS runtime\n")[1];
    assert.equal(
      runtime.split("\n")[0],
      "ENV CADDY_VERSION=v" +
        version +
        " XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data",
      "Version ou chemins de Caddy incohérents",
    );
  }
  return match[1] + "@" + match[2];
}

// Only PostgreSQL and RabbitMQ fetch archives directly. Verify their complete
// acquisition, verification and extraction instructions, including the shell
// heredocs. Merely looking up a URL and a checksum would also accept a build
// which executed the checks too late or ignored the result.
function checkOfficeDownloads(postgres, rabbit) {
  for (const [label, body, expected] of [
    [
      "PostgreSQL 19.0",
      postgres,
      "8da2e63d12b0fa360978fe0e5113783d16314dcdf90f02a90689175b7f6eaaa8",
    ],
    [
      "RabbitMQ 4.4.2",
      rabbit,
      "ebdd639550fbcf76be5cd9dca6749affe455cde63eed84a1a45eb320950e7174",
    ],
  ]) {
    assert.equal(
      createHash("sha256").update(body).digest("hex"),
      expected,
      "Vérifier la source, les empreintes et la construction de " + label,
    );
  }
}

// Release verification can target a different Git revision than the checkout.
// Validate the full recipe before allowing it to select an inventory format.
function officeRecipe(
  dockerfile = read("deploy/images/euro-office/Dockerfile"),
) {
  const source = dockerfile.replaceAll("\r\n", "\n");
  assert.doesNotMatch(source, /^\s*#\s*(?:syntax|escape)\s*=/im);
  const lines = source.split("\n").filter((line) => !/^\s*(#|$)/.test(line));
  const stages = lines.filter((line) => /^\s*FROM\b/i.test(line));
  assert.equal(lines[0], stages[0], "Source initiale Euro-Office inattendue");
  if (stages.length === 1) {
    // Historical releases used a single Ubuntu-based upstream stage.
    assert.doesNotMatch(
      source,
      /^\s*(?:ADD|COPY|ONBUILD)\b|--mount=|wolfi-base/im,
    );
    return {
      reference: reference(
        "euro-office",
        /^ghcr\.io\/euro-office\/documentserver:v9\.\d+\.\d+$/,
        source,
      ),
      wolfi: false,
    };
  }
  const pinned = office + ":v9.3.10@" + officeIndex;
  const base =
    "cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1";
  assert.deepEqual(
    stages,
    [
      "FROM " + pinned + " AS upstream",
      "FROM " + base + " AS pg-build",
      "FROM scratch AS pg",
      "FROM " + base + " AS rabbit",
      "FROM " + base + " AS system",
      "FROM pg-build AS utilities",
      "FROM scratch AS runtime",
    ],
    "Étapes ou empreintes Euro-Office inattendues",
  );
  const positions = stages.map((stage) => lines.indexOf(stage));
  const bodies = positions.map((start, i) =>
    lines.slice(start + 1, positions[i + 1]).join("\n"),
  );
  const [editor, pgBuild, pg, rabbit, system, utilities, runtime] = bodies;
  checkOfficeDownloads(pgBuild, rabbit);
  assert.equal(pg, "COPY --from=pg-build /bundle/opt/pgsql/ /opt/pgsql/");
  assert.ok(
    editor.includes(
      "dpkg-query -W -f='${Package}\\t${Version}\\t${Architecture}\\n' euro-office-documentserver > /proof/office.tsv;",
    ),
  );
  assert.ok(editor.includes('test "$(cut -f2 /proof/office.tsv)" = 9.3.10-0;'));
  assert.ok(
    editor.includes(
      "cp /var/lib/dpkg/info/euro-office-documentserver.list /proof/office.list;",
    ),
  );
  assert.ok(
    editor.includes(
      "cp /var/lib/dpkg/info/euro-office-documentserver.md5sums /proof/office.md5sums;",
    ),
  );
  // Only install named packages from the repositories and signing keys of
  // the pinned Wolfi base. Exclude local APKs and alternate repository flags.
  const instructions = (part) => part.replaceAll(/\\\n[ \t]*/g, "");
  const install = instructions(system);
  const prefix =
    "RUN mkdir -p /r/etc/apk /r/usr/bin && ln -s dash /r/usr/bin/sh && cp -a /etc/apk/keys /etc/apk/repositories /r/etc/apk/ && apk add --initdb --no-cache --root /r ";
  assert.ok(install.startsWith(prefix), "Source APK Euro-Office inattendue");
  const packages = install.slice(prefix.length).split(" ");
  assert.equal(packages[0], "wolfi-baselayout");
  assert.ok(packages.includes("erlang-29=29.2.1-r0"));
  for (const pkg of packages)
    assert.match(pkg, /^[a-zA-Z0-9][a-zA-Z0-9.+_-]*(?:=[a-zA-Z0-9.+_-]+)?$/);
  // Local configuration files may evolve independently. Only the reviewed
  // stages can supply binaries or other cross-stage inputs.
  for (const part of [editor, utilities, runtime].map(instructions)) {
    assert.doesNotMatch(part, /^\s*(?:ADD|ONBUILD)\b|--mount\b|:\/\//im);
    for (const line of part.split("\n"))
      if (/^\s*RUN\b/i.test(line))
        assert.match(line, /^RUN --network=none [a-z]/);
  }
  assert.doesNotMatch(instructions(editor), /^\s*COPY\b/im);
  assert.match(
    utilities,
    /^RUN --network=none cc .* -o \/office-session \/session\.c$/m,
  );
  const copies = (part) =>
    instructions(part)
      .split("\n")
      .filter((line) => /^\s*COPY\b|--from\b/i.test(line));
  assert.deepEqual(copies(utilities), ["COPY session.c /session.c"]);
  assert.deepEqual(
    copies(runtime),
    [
      "COPY --from=system /r/ /",
      ...[
        "/var/www/euro-office/documentserver/",
        "/var/lib/euro-office/documentserver/",
        "/etc/euro-office/documentserver/",
        "/etc/nginx/includes/",
        "/usr/share/doc/euro-office-documentserver/",
        "/usr/local/lib/euro-office/",
      ].map((path) => "COPY --from=upstream " + path + " " + path),
      "COPY --from=upstream /usr/bin/documentserver-prepare4shutdown.sh /usr/bin/documentserver-generate-allfonts.sh /usr/bin/documentserver-flush-cache.sh /usr/bin/documentserver-pluginsmanager.sh /usr/bin/",
      "COPY --from=upstream /proof/ /usr/share/peritumia/",
      "COPY --from=upstream /configure-office /usr/local/lib/euro-office/configure",
      "COPY --from=pg /opt/pgsql/ /opt/pgsql/",
      "COPY --from=rabbit /opt/rabbitmq/ /opt/rabbitmq/",
      "COPY --from=utilities /office-session /usr/local/bin/office-session",
      "COPY nginx.conf /etc/nginx/nginx.conf",
      "COPY setup.sh /usr/local/lib/euro-office/setup.sh",
      "COPY --chmod=755 start.sh /usr/local/bin/start-office",
    ],
    "Provenance des fichiers Euro-Office incohérente",
  );
  return { reference: pinned, wolfi: true };
}

export function officeReference(dockerfile) {
  return officeRecipe(dockerfile).reference;
}

export function officeUsesWolfi(dockerfile) {
  return officeRecipe(dockerfile).wolfi;
}

export function serviceImages() {
  return {
    caddy: reference("caddy", /^caddy:2\.\d+\.\d+-alpine$/),
    clamav: clamavReference(),
    "euro-office": officeReference(),
  };
}

async function json(url, headers = {}, expected) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(new URL(url).hostname + " HTTP " + res.status);
  const bytes = await res.bytes();
  if (expected)
    assert.equal(
      "sha256:" + createHash("sha256").update(bytes).digest("hex"),
      expected,
    );
  return JSON.parse(new TextDecoder().decode(bytes));
}

// In 9.3.10, upstream's build.yml checks out main for these two repositories
// before recording BUILD_COMMITS. Accept only the reviewed Git and build SHAs
// for this index. All other submodules must match Git on both platforms.
function reviewedSubmodules(indexDigest, sha, gitModules) {
  if (indexDigest !== officeIndex) return { submodules: gitModules };
  assert.equal(sha, "97b6f07887597602553b40d33b3c7914fbde897f");
  const tagSubmoduleDifferences = {
    dictionaries: "0020f5ed5174e2a213171c4c7da9ec06ca140869",
    "document-templates": "40cc88d509bac3283539b80b9534a41191d7c4ff",
  };
  const builds = new Map([
    ["dictionaries", "4743579990510ca71f443abf8a20d584d41be9dd"],
    ["document-templates", "84b70ef069a6306ff500a1a88591a1d1fd17f137"],
  ]);
  for (const [name, commit] of Object.entries(tagSubmoduleDifferences))
    assert.equal(gitModules.find((m) => m.path === name)?.commit, commit);
  return {
    submodules: gitModules.map(({ path, commit }) => ({
      path,
      commit: builds.get(path) ?? commit,
    })),
    tagSubmoduleDifferences,
  };
}

async function provenance(ref) {
  const [tag, indexDigest] = ref.slice(office.length + 1).split("@");
  const { token } = await json(
    "https://ghcr.io/token?service=ghcr.io&scope=repository:euro-office/documentserver:pull",
  );
  const headers = {
    Authorization: "Bearer " + token,
    Accept:
      "application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json",
  };
  const get = (kind, hash, id = hash) => {
    assert.match(hash, digest);
    return json(
      "https://ghcr.io/v2/euro-office/documentserver/" + kind + "/" + id,
      headers,
      hash,
    );
  };
  const { manifests } = await get("manifests", indexDigest, tag);
  const api = "https://api.github.com/repos/Euro-Office/DocumentServer/";
  const { sha } = await json(api + "commits/" + tag);
  assert.match(sha, /^[a-f0-9]{40}$/);
  const { tree, truncated } = await json(api + "git/trees/" + sha);
  assert.equal(truncated, false);
  const gitModules = tree
    .filter((entry) => entry.type === "commit")
    .map(({ path, sha: commit }) => ({ path, commit }));
  assert.ok(gitModules.length);
  const reviewed = reviewedSubmodules(indexDigest, sha, gitModules);
  const platformAttestations = {};
  for (const arch of ["amd64", "arm64"]) {
    const image = manifests.find(
      (m) => m.platform.os === "linux" && m.platform.architecture === arch,
    );
    assert.match(image.digest, digest);
    const manifest = manifests.find(
      (m) =>
        m.annotations?.["vnd.docker.reference.type"] ===
          "attestation-manifest" &&
        m.annotations["vnd.docker.reference.digest"] === image.digest,
    );
    const { layers } = await get("manifests", manifest.digest);
    const slsa = "https://slsa.dev/provenance/v1";
    const layer = layers.find(
      (l) => l.annotations?.["in-toto.io/predicate-type"] === slsa,
    );
    const proof = await get("blobs", layer.digest);
    assert.equal(proof.predicateType, slsa);
    assert.ok(
      proof.subject.some((s) => "sha256:" + s.digest.sha256 === image.digest),
    );
    const args =
      proof.predicate.buildDefinition.externalParameters.request.args;
    const recorded = args["build-arg:BUILD_COMMITS"].trim().split(/\s+/);
    assert.deepEqual(
      recorded.sort(),
      [
        "DocumentServer=" + sha,
        ...reviewed.submodules.map((m) => m.path + "=" + m.commit),
      ].sort(),
    );
    platformAttestations[arch] = manifest.digest;
  }
  const source = upstream + "/tree/" + sha;
  return {
    reviewedAt: new Date().toISOString().slice(0, 10),
    image: office,
    tag,
    indexDigest,
    upstreamProvenanceRevision: sha,
    source,
    buildInstructions: source + "/build",
    platformAttestations,
    ...reviewed,
    limitation:
      "Upstream OCI provenance inspected; binary not independently rebuilt or compared.",
  };
}

function check(images, record, text) {
  assert.equal(
    record.image + ":" + record.tag + "@" + record.indexDigest,
    images["euro-office"],
    refreshHint,
  );
  assert.match(record.upstreamProvenanceRevision, /^[a-f0-9]{40}$/);
  assert.equal(
    record.source,
    upstream + "/tree/" + record.upstreamProvenanceRevision,
  );
  assert.equal(record.buildInstructions, record.source + "/build");
  for (const arch of ["amd64", "arm64"])
    assert.match(record.platformAttestations[arch], digest);
  assert.notEqual(
    record.platformAttestations.amd64,
    record.platformAttestations.arm64,
  );
  const names = new Set(record.submodules.map((m) => m.path));
  assert.equal(names.size, record.submodules.length);
  assert.ok(names.has("server") && names.has("core"));
  for (const m of record.submodules) assert.match(m.commit, /^[a-f0-9]{40}$/);
  const gitModules = record.submodules.map(({ path, commit }) => ({
    path,
    commit: record.tagSubmoduleDifferences?.[path] ?? commit,
  }));
  const reviewed = reviewedSubmodules(
    record.indexDigest,
    record.upstreamProvenanceRevision,
    gitModules,
  );
  assert.deepEqual(
    record.tagSubmoduleDifferences,
    reviewed.tagSubmoduleDifferences,
  );
  assert.deepEqual(record.submodules, reviewed.submodules);
  const caddy = images.caddy.slice("caddy:".length).split("-")[0];
  for (const needle of [
    images["euro-office"],
    record.upstreamProvenanceRevision,
    "Caddy " + caddy,
    "caddyserver/caddy/tree/v" + caddy + ")",
    "caddyserver/caddy/blob/v" + caddy + "/LICENSE",
  ])
    assert.ok(text.includes(needle), refreshHint);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const images = serviceImages();
  const record = JSON.parse(read(ledger));
  const text = read(notices);
  if (process.argv[2] === "--refresh") {
    const next = await provenance(images["euro-office"]);
    const caddy = images.caddy.slice("caddy:".length).split("-")[0];
    const updated = text
      .replace(
        /ghcr\.io\/euro-office\/documentserver(?::v[\d.]+)?@sha256:[a-f0-9]{64}/,
        images["euro-office"],
      )
      .replaceAll(
        record.upstreamProvenanceRevision,
        next.upstreamProvenanceRevision,
      )
      .replace(
        /(Caddy |caddyserver\/caddy\/(?:tree|blob)\/v)\d+\.\d+\.\d+/g,
        "$1" + caddy,
      );
    check(images, next, updated);
    writeFileSync(ledger, JSON.stringify(next, null, 2) + "\n");
    writeFileSync(notices, updated);
  } else {
    assert.equal(process.argv.length, 2);
    check(images, record, text);
  }
}
