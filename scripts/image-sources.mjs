// Offline by default. Only --refresh contacts GitHub and GHCR (OCI metadata
// and provenance, never image layers). Run from the repository root.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const read = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const office = "ghcr.io/euro-office/documentserver";
const upstream = "https://github.com/Euro-Office/DocumentServer";
const digest = /^sha256:[a-f0-9]{64}$/;
const ledger = "third-party/euro-office-source.json";
const notices = "THIRD_PARTY_NOTICES.md";
const refreshHint =
  "Exécuter node scripts/image-sources.mjs --refresh et vérifier le diff.";

function curlSources(source) {
  const fetch = /^RUN <<'CURL_SOURCE'\n([\s\S]*?)^CURL_SOURCE$/m.exec(
    source,
  )?.[1];
  assert.ok(fetch, "Sources curl absentes");
  assert.match(fetch, /echo "\$sha  \$file\.part" \| sha256sum -c -; then/);
  const lines = /^done <<'SOURCES'\n([\s\S]*?)\nSOURCES$/m.exec(fetch)?.[1];
  assert.ok(lines, "Inventaire des sources curl absent");
  const names = lines.split("\n").map((line) => {
    const entry = /^(curl_[\w.~-]+) [a-f0-9]{64} [a-f0-9]{40}$/.exec(line);
    assert.ok(
      entry,
      "Fichier, empreinte SHA-256 ou référence Debian curl invalide",
    );
    return entry[1];
  });
  const dsc = /^dpkg-source -x curl_(\d+\.\d+\.\d+)-(\d+)\.dsc$/m.exec(fetch);
  assert.ok(dsc, "Version source de curl absente");
  const [, version, revision] = dsc;
  assert.deepEqual(names, [
    `curl_${version}-${revision}.dsc`,
    `curl_${version}.orig.tar.gz`,
    `curl_${version}.orig.tar.gz.asc`,
    `curl_${version}-${revision}.debian.tar.xz`,
  ]);
}

// Compose uses local derivatives. Their upstream references live only in
// the corresponding Dockerfiles so Dependabot can refresh each pin once.
function reference(service, pattern, dockerfile) {
  const file = "deploy/images/" + service + "/Dockerfile";
  const source = dockerfile ?? read(file);
  const stages = source.split("\n").filter((line) => /^\s*FROM\s/i.test(line));
  const caddy = service === "caddy";
  const clamav = service === "clamav";
  assert.equal(stages.length, clamav ? 5 : caddy ? 3 : 1, file);
  if (clamav) {
    assert.equal(stages[1], "FROM upstream AS build");
    assert.match(
      stages[2],
      /^FROM debian:trixie-slim@sha256:[a-f0-9]{64} AS ssl$/,
    );
    assert.equal(stages[3], "FROM upstream AS system");
    assert.equal(stages[4], "FROM scratch AS runtime");
    assert.match(source, /^COPY --from=system \/rootfs\/ \/$/m);
    assert.match(source, /^RUN --network=none sh \/build-openssl\.sh build$/m);
    assert.match(source, /^sha=[a-f0-9]{64}$/m);
    assert.match(
      source,
      /echo "\$sha  noble\.tar\.xz\.part" \| sha256sum -c -; then/,
    );
    curlSources(source);
  }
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
  assert.equal(Boolean(match[3]), caddy || clamav);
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

// Release verification can target a different Git revision than the checkout.
export function officeReference(dockerfile) {
  return reference(
    "euro-office",
    /^ghcr\.io\/euro-office\/documentserver:v9\.\d+\.\d+$/,
    dockerfile,
  );
}

export function serviceImages() {
  return {
    caddy: reference("caddy", /^caddy:2\.\d+\.\d+-alpine$/),
    clamav: reference("clamav", /^clamav\/clamav:1\.\d+\.\d+-debian$/),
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
  if (
    indexDigest !==
    "sha256:cf72abbbd8a1b2ab0516eb5f5a486c826debe763e1b73cf287d332443d03e486"
  )
    return { submodules: gitModules };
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
