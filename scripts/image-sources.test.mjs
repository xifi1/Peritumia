import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { officeReference, officeUsesWolfi } from "./image-sources.mjs";

const current = readFileSync(
  "deploy/images/euro-office/Dockerfile",
  "utf8",
).replaceAll("\r\n", "\n");
const upstream =
  "ghcr.io/euro-office/documentserver:v9.3.10@sha256:cf72abbbd8a1b2ab0516eb5f5a486c826debe763e1b73cf287d332443d03e486";
const previous =
  "ghcr.io/euro-office/documentserver:v9.3.8@sha256:0f19cb676d48f85b826e199ac9e773ea12130f7d32bfc9a45e86aea320441b8a";

function reject(recipe) {
  for (const check of [officeReference, officeUsesWolfi]) {
    assert.throws(() => check(recipe), assert.AssertionError);
  }
}

function rejectChange(from, to) {
  const changed = current.replace(from, to);
  assert.notEqual(changed, current, "Instruction de référence absente " + from);
  reject(changed);
}

test("Euro-Office distingue les images historiques du profil Wolfi à version identique", () => {
  for (const ref of [previous, upstream]) {
    const archived = "# Ancienne image\r\nFROM " + ref + "\r\nRUN set -eu\r\n";
    assert.equal(officeReference(archived), ref);
    assert.equal(officeUsesWolfi(archived), false);
  }
  assert.equal(officeReference(), upstream);
  assert.equal(officeUsesWolfi(), true);
  const archived = current.replaceAll("\n", "\r\n");
  assert.equal(officeReference(archived), upstream);
  assert.equal(officeUsesWolfi(archived), true);
});

test("Euro-Office refuse une origine historique incomplète ou ambiguë", () => {
  for (const invalid of [
    "",
    previous.split("@")[0],
    previous.slice(0, -1),
    previous.replace("ghcr.io", "example.org"),
    previous.replace("v9.3.8", "latest"),
    previous + " AS upstream",
    previous + "\nCOPY --from=elsewhere / /",
    previous + "\nFROM scratch",
  ])
    reject("FROM " + invalid);
});

test("Euro-Office impose les sept étapes, leurs origines et leur ordre", () => {
  const stages = current.match(/^FROM .+$/gm);
  assert.equal(stages.length, 7);
  for (const stage of stages) {
    rejectChange(stage, "");
    rejectChange(stage, stage + "\n" + stage);
    rejectChange(stage, stage.replace(/ AS .+$/, " AS other"));
    if (stage.includes("@sha256:")) {
      rejectChange(
        stage,
        stage.replace(/@sha256:\w+/, "@sha256:" + "0".repeat(64)),
      );
    }
  }
  rejectChange(stages[0], "FROM " + previous + " AS upstream");
  rejectChange("FROM ", "FROM --platform=linux/amd64 ");
  reject("# syntax=other/builder\n" + current);
  reject(current + "\n  from scratch\n");
});

test("Euro-Office vérifie les téléchargements, leurs empreintes et les inventaires", () => {
  for (const [from, to] of [
    [
      "https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2;",
      "https://example.org/pg;",
    ],
    ["a89fd70efbad6a08", "a89fd70efbad6a09"],
    ["sha256sum -c -", "sha256sum -c - || true"],
    ["RUN --network=none <<'PG_BUNDLE'", "RUN <<'PG_BUNDLE'"],
    ['"$meta/SHA256SUMS"', '"/tmp/ignored"'],
    ["version=4.4.2", "version=4.4.1"],
    ["https://github.com/rabbitmq/", "https://example.org/rabbitmq/"],
    ["sha=0760d7f6", "sha=1760d7f6"],
    ['echo "$sha  /tmp/$file" | sha256sum -c -', "true"],
    ["-eq 81", "-eq 80"],
  ])
    rejectChange(from, to);
});

test("Euro-Office refuse les sources additionnelles et les preuves manquantes", () => {
  for (const [from, to] of [
    ["${Architecture}", "${Maintainer}"],
    ["9.3.10-0;", "9.3.9-0;"],
    ["euro-office-documentserver.list", "other.list"],
    ["euro-office-documentserver.md5sums", "other.md5sums"],
    ["cp -a /etc/apk/keys", "cp -a /tmp/keys"],
    ["apk add --initdb", "apk add --allow-untrusted --initdb"],
    ["wolfi-baselayout dash", "wolfi-baselayout /tmp/dash.apk"],
    ["wolfi-baselayout dash", "wolfi-baselayout -X /tmp/repo dash"],
    ["erlang-29=29.2.1-r0", "erlang-29"],
    ["COPY session.c", "COPY other.c"],
    ["RUN --network=none cc ", "RUN cc "],
    ["COPY --from=pg-build", "COPY --from=pg"],
    ["COPY --from=upstream /proof/", "COPY --from=upstream /tmp/"],
    ["COPY --from=pg ", "COPY --from=pg-build "],
    ["COPY --from=rabbit ", "COPY --from=other "],
    ["COPY --from=system ", "COPY --from=utilities "],
    ["COPY --from=utilities ", "COPY --from=system "],
  ])
    rejectChange(from, to);
  for (const extra of [
    "ADD extra.tar /opt/",
    "AD\\\nD extra.tar /opt/",
    "COPY other /opt/pgsql/",
    "COPY --from=other /lib/ /lib/",
    "RUN --network=none --mount=from=other true",
    "RUN --network=none --network=default true",
    "RUN sh /tmp/get-more.sh",
    "ONBUILD COPY . /",
  ])
    reject(current + "\n" + extra);
});

test("Euro-Office exige le mode hors ligne pour la collecte et tous les correctifs de l’éditeur", () => {
  const editor = current.split("\nFROM ")[0];
  const runs = [...editor.matchAll(/^RUN --network=none /gm)];
  assert.equal(runs.length, 5);
  for (const { index } of runs) {
    reject(
      current.slice(0, index) +
        current.slice(index).replace("RUN --network=none ", "RUN "),
    );
  }
});
